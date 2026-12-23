"""ResumeLens AI - Python parsing + scoring service.

Run:   python python/service.py        (listens on http://127.0.0.1:5000)
Needs: models/tfidf.pkl, models/classifier.pkl, models/regressor.pkl  (created by the Colab notebook).
Without the .pkl files it still parses and scores (using a TF-IDF fitted on the fly); ML role/quality are then null.

Score = 0.40*Skill + 0.25*Cosine(TF-IDF resume vs JD) + 0.20*Experience + 0.15*Education
"""
import io
import os

import joblib
import numpy as np
from flask import Flask, jsonify, request
from flask_cors import CORS
from pypdf import PdfReader
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

import resume_utils as ru

BASE = os.path.dirname(os.path.abspath(__file__))
MODEL_DIR = os.path.normpath(os.path.join(BASE, "..", "models"))
SIM_FULL = 0.60          # cosine at/above this counts as a full 100% similarity score
WEIGHTS = {"skills": 0.40, "similarity": 0.25, "experience": 0.20, "education": 0.15}

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 10 * 1024 * 1024
CORS(app)


def load_models():
    found = {}
    for key in ("tfidf", "classifier", "regressor"):
        path = os.path.join(MODEL_DIR, key + ".pkl")
        if os.path.exists(path):
            try:
                found[key] = joblib.load(path)
            except Exception as exc:  # version mismatch etc.
                print(f"[warn] could not load {key}.pkl: {exc}")
    return found


MODELS = load_models()
print("[models loaded]", sorted(MODELS) or "none - running without ML (rule + TF-IDF scoring only)")


def pdf_text(raw):
    reader = PdfReader(io.BytesIO(raw))
    return "\n".join((page.extract_text() or "") for page in reader.pages)


def ml_predict(text):
    if not all(k in MODELS for k in ("tfidf", "classifier", "regressor")):
        return None
    X = ru.build_features([text], MODELS["tfidf"])
    clf = MODELS["classifier"]
    proba = clf.predict_proba(X)[0]
    order = np.argsort(proba)[::-1][:3]
    top = [{"role": str(clf.classes_[i]), "confidence": round(float(proba[i]) * 100, 1)} for i in order]
    quality = float(np.clip(MODELS["regressor"].predict(X)[0], 0, 100))
    return {"best_role": top[0]["role"], "role_confidence": top[0]["confidence"],
            "top_roles": top, "quality_score": round(quality)}


def similarity(resume, jd):
    a, b = ru.clean_text(resume), ru.clean_text(jd)
    if "tfidf" in MODELS:
        vec = MODELS["tfidf"]
        return float(cosine_similarity(vec.transform([a]), vec.transform([b]))[0, 0])
    vec = TfidfVectorizer(ngram_range=(1, 2), stop_words="english", sublinear_tf=True)
    m = vec.fit_transform([a, b])
    return float(cosine_similarity(m[0], m[1])[0, 0])


@app.get("/health")
def health():
    return jsonify(ok=True, models=sorted(MODELS))


@app.post("/parse")
def parse():
    f = request.files.get("file")
    if not f:
        return jsonify(error="No file uploaded"), 400
    try:
        text = pdf_text(f.read())
    except Exception as exc:
        return jsonify(error=f"Could not read this PDF: {exc}"), 422
    if len(text.strip()) < 40:
        return jsonify(error="No readable text found (scanned image PDF?). Paste the text instead."), 422
    parsed = ru.parse_resume(text)
    parsed["raw_text"] = text
    parsed["ml"] = ml_predict(text)
    return jsonify(parsed)


@app.post("/score")
def score():
    d = request.get_json(force=True, silent=True) or {}
    text = d.get("resume_text") or ""
    job = d.get("job") or {}
    if len(text.strip()) < 20:
        return jsonify(error="resume_text is empty"), 400

    required = [str(s).lower().strip() for s in job.get("required_skills", []) if str(s).strip()]
    min_exp = float(job.get("min_exp") or 0)
    jd = f"{job.get('title', '')} {job.get('description', '')} {' '.join(required)}"

    have, missing = ru.match_skills(text, required)
    skill_p = len(have) / len(required) if required else 1.0

    cos = similarity(text, jd)
    sim_p = min(1.0, cos / SIM_FULL)

    exp = ru.detect_exp(text)
    exp_p = min(1.0, exp / min_exp) if min_exp > 0 else 1.0

    lvl = ru.edu_level(text)
    edu_p = ru.EDU_SCORE[lvl] / 100.0

    total = round(100 * (WEIGHTS["skills"] * skill_p + WEIGHTS["similarity"] * sim_p
                         + WEIGHTS["experience"] * exp_p + WEIGHTS["education"] * edu_p))

    def part(key, pct, why):
        return {"score": round(pct * 100), "weight": WEIGHTS[key], "points": round(100 * WEIGHTS[key] * pct, 1), "why": why}

    breakdown = {
        "skills": part("skills", skill_p,
                       f"{len(have)} of {len(required)} required skills found" + (f" ({', '.join(have[:8])})" if have else "")
                       + (f". Missing: {', '.join(missing[:8])}" if missing else ". Nothing missing.")),
        "similarity": part("similarity", sim_p,
                           f"TF-IDF cosine similarity between your resume and the job description is {cos:.2f}; "
                           f"{SIM_FULL:.2f} or more counts as a full match, so this scores {round(sim_p * 100)}/100. "
                           "Mirror the job's wording (where truthful) to raise it."),
        "experience": part("experience", exp_p,
                           f"Detected {exp:g} year(s) of experience against {min_exp:g} required"
                           + (" - requirement met." if exp_p >= 1 else f" - {round(exp_p * 100)}% of the requirement.")
                           if min_exp > 0 else f"Detected {exp:g} year(s); this job has no minimum experience."),
        "education": part("education", edu_p,
                          f"Highest qualification detected: {ru.EDU_NAMES[lvl]} (scores {ru.EDU_SCORE[lvl]}/100). "
                          "Add your degree line (degree, college, year) if it is missing."),
    }
    parsed = ru.parse_resume(text)
    return jsonify(score=int(total), source="python-ml", breakdown=breakdown, have_skills=have,
                   missing_skills=missing, ml=ml_predict(text), parsed=parsed)


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=False)
