"""ResumeLens AI - shared helpers.

This SAME file is used by the Colab notebook (training) and python/service.py (serving),
so features at training time and prediction time are identical.
"""
import re
from functools import lru_cache

# --------------------------------------------------------------------------------------
# Skill vocabulary (2025-26).  "core" lists are identical to the job seed in sql/resumelens.sql
# --------------------------------------------------------------------------------------
ROLE_SKILLS = {
    "Frontend Developer": {
        "core": ["html", "css", "javascript", "typescript", "react", "next.js", "tailwind css", "git", "responsive design", "accessibility"],
        "extra": ["vue", "vite", "webpack", "jest", "cypress", "redux", "figma", "rest api", "graphql", "sass"]},
    "Backend Developer": {
        "core": ["python", "node.js", "sql", "postgresql", "rest api", "docker", "redis", "microservices", "git", "aws"],
        "extra": ["java", "spring boot", "fastapi", "django", "graphql", "kafka", "mongodb", "ci/cd", "kubernetes", "rabbitmq"]},
    "Full Stack Developer": {
        "core": ["javascript", "typescript", "react", "node.js", "express", "mongodb", "postgresql", "docker", "rest api", "git"],
        "extra": ["next.js", "aws", "graphql", "redis", "tailwind css", "html", "css", "jest", "ci/cd", "prisma"]},
    "Data Analyst": {
        "core": ["sql", "excel", "power bi", "tableau", "python", "pandas", "data visualization", "statistics", "etl", "google analytics"],
        "extra": ["looker studio", "numpy", "data cleaning", "dashboards", "a/b testing", "bigquery", "snowflake", "dbt", "power query", "matplotlib"]},
    "Data Scientist": {
        "core": ["python", "pandas", "numpy", "scikit-learn", "statistics", "machine learning", "sql", "deep learning", "feature engineering", "data visualization"],
        "extra": ["tensorflow", "pytorch", "a/b testing", "nlp", "xgboost", "spark", "jupyter", "time series", "hypothesis testing", "matplotlib"]},
    "ML Engineer": {
        "core": ["python", "pytorch", "tensorflow", "mlops", "docker", "kubernetes", "deep learning", "llm", "model deployment", "aws"],
        "extra": ["langchain", "rag", "vector databases", "fastapi", "mlflow", "hugging face", "transformers", "scikit-learn", "airflow", "onnx"]},
    "UI/UX Designer": {
        "core": ["figma", "user research", "wireframing", "prototyping", "design systems", "usability testing", "information architecture", "accessibility", "interaction design", "visual design"],
        "extra": ["adobe xd", "user personas", "journey mapping", "a/b testing", "sketch", "miro", "design thinking", "html", "css", "framer"]},
    "DevOps Engineer": {
        "core": ["docker", "kubernetes", "terraform", "aws", "ci/cd", "linux", "github actions", "ansible", "prometheus", "grafana"],
        "extra": ["jenkins", "bash", "python", "azure", "helm", "argo cd", "gitlab ci", "nginx", "datadog", "git"]},
    "QA Engineer": {
        "core": ["selenium", "cypress", "playwright", "test automation", "api testing", "postman", "jira", "manual testing", "sql", "ci/cd"],
        "extra": ["test cases", "bug tracking", "performance testing", "jmeter", "testng", "pytest", "bdd", "cucumber", "regression testing", "python"]},
    "Product Manager": {
        "core": ["product roadmap", "agile", "scrum", "user stories", "jira", "stakeholder management", "a/b testing", "market research", "prioritization", "product analytics"],
        "extra": ["okrs", "sql", "figma", "go-to-market", "customer interviews", "mixpanel", "confluence", "kpis", "competitive analysis", "backlog grooming"]},
    "HR Manager": {
        "core": ["recruitment", "talent acquisition", "onboarding", "employee engagement", "performance management", "hris", "payroll", "labor law", "compensation and benefits", "interviewing"],
        "extra": ["workday", "applicant tracking system", "succession planning", "conflict resolution", "learning and development", "hr analytics", "employer branding", "exit interviews", "diversity and inclusion", "policy drafting"]},
    "Marketing Manager": {
        "core": ["seo", "google analytics", "content marketing", "social media marketing", "email marketing", "google ads", "meta ads", "copywriting", "marketing automation", "hubspot"],
        "extra": ["brand strategy", "crm", "a/b testing", "canva", "market research", "campaign management", "sem", "influencer marketing", "google tag manager", "conversion optimization"]},
}
COMMON_SKILLS = ["communication", "teamwork", "problem solving", "leadership", "time management", "critical thinking"]

ALL_SKILLS = sorted({s for g in ROLE_SKILLS.values() for s in g["core"] + g["extra"]} | set(COMMON_SKILLS))

# alias -> canonical skill
ALIASES = {
    "js": "javascript", "reactjs": "react", "react.js": "react", "nodejs": "node.js", "node": "node.js",
    "postgres": "postgresql", "k8s": "kubernetes", "sklearn": "scikit-learn", "ml": "machine learning",
    "nextjs": "next.js", "tailwind": "tailwind css", "expressjs": "express", "mongo": "mongodb",
    "powerbi": "power bi", "ga4": "google analytics", "cicd": "ci/cd", "ci cd": "ci/cd", "ts": "typescript",
    "restful api": "rest api", "restful apis": "rest api", "rest apis": "rest api", "llms": "llm",
    "large language models": "llm", "gh actions": "github actions", "ab testing": "a/b testing",
    "ux research": "user research", "data viz": "data visualization", "responsive web design": "responsive design",
    "a11y": "accessibility", "tf": "tensorflow", "dl": "deep learning", "human resources information system": "hris",
}
_ALIASES_OF = {}
for _a, _c in ALIASES.items():
    _ALIASES_OF.setdefault(_c, []).append(_a)

EDU_NAMES = ["No degree detected", "Diploma", "Bachelor's degree", "Master's degree", "PhD"]
EDU_SCORE = [30, 55, 80, 95, 100]

# --------------------------------------------------------------------------------------
# Text helpers
# --------------------------------------------------------------------------------------
def clean_text(t):
    """Lower-case, keep tech characters (+ # . / -), drop everything else, collapse whitespace."""
    t = (t or "").lower()
    t = re.sub(r"https?://\S+|www\.\S+|[\w.+-]+@[\w-]+\.[\w.-]+", " ", t)
    t = re.sub(r"[^a-z0-9+#./\- \n]", " ", t)
    return re.sub(r"\s+", " ", t).strip()


@lru_cache(maxsize=2048)
def _pat(term):
    return re.compile(r"(?<![a-z0-9+#.])" + re.escape(term) + r"(?![a-z0-9+#])")


def has_skill(text_lower, skill):
    """True if the skill (or one of its aliases) appears as a whole token/phrase."""
    if _pat(skill).search(text_lower):
        return True
    return any(_pat(a).search(text_lower) for a in _ALIASES_OF.get(skill, []))


def extract_skills(text, vocab=None):
    low = (text or "").lower()
    return sorted(s for s in (vocab or ALL_SKILLS) if has_skill(low, s))


def match_skills(text, required):
    """Split a job's required skills into (have, missing) for this resume text."""
    low = (text or "").lower()
    have = [s for s in required if has_skill(low, s)]
    return have, [s for s in required if s not in have]


def edu_level(text):
    """0 none, 1 diploma, 2 bachelor, 3 master, 4 phd."""
    t = (text or "").lower()
    if re.search(r"\b(ph\.?d|doctorate|doctoral)\b", t): return 4
    if re.search(r"\b(m\.?tech|m\.?sc|mba|mca|pgdm|post[- ]?graduate|master of)\b|\bmaster(?:'?s)?\b", t): return 3
    if re.search(r"\b(b\.?tech|b\.e\.?|b\.?sc|b\.?s|b\.?a|b\.?com|bca|bba|b\.?des|bachelor of|undergraduate)\b|\bbachelor(?:'?s)?\b", t):
        return 2
    if re.search(r"\b(diploma|polytechnic|associate degree)\b", t): return 1
    return 0


def detect_exp(text):
    """Largest 'N years' / 'N yrs' figure in the text (0 if none, fresher)."""
    best = 0.0
    for m in re.finditer(r"(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years?|yrs?)\b", (text or "").lower()):
        v = float(m.group(1))
        if v <= 40:
            best = max(best, v)
    return best


def numeric_feats(exp, edu, n_skills, n_words, core_cov=0.0, metric_ratio=0.0, sections=0.0):
    return [min(exp, 15) / 15.0, edu / 4.0, min(n_skills, 30) / 30.0, min(n_words, 900) / 900.0,
            core_cov, metric_ratio, sections]


def quality_feats(text, found):
    """core_cov: best skill coverage of any one role's core list; metric_ratio: share of bullets containing numbers;
    sections: share of the 5 standard sections present."""
    fs = set(found)
    core_cov = max(len(fs & set(g["core"])) / len(g["core"]) for g in ROLE_SKILLS.values())
    bullets = [l for l in (text or "").splitlines() if re.match(r"\s*[-\u2022*]\s", l)]
    metric_ratio = sum(bool(re.search(r"\d", l)) for l in bullets) / len(bullets) if bullets else 0.0
    low = (text or "").lower()
    sections = sum(bool(re.search(p, low)) for p in (r"\b(summary|objective|profile)\b", r"\bskills\b", r"\bexperience\b",
                                                      r"\beducation\b", r"\bprojects?\b")) / 5.0
    return core_cov, metric_ratio, sections


def build_features(texts, tfidf):
    """TF-IDF (5000, 1-2 grams) + 7 numeric features -> sparse matrix. Used for training AND prediction."""
    import numpy as np
    from scipy.sparse import csr_matrix, hstack
    X = tfidf.transform([clean_text(t) for t in texts])
    rows = []
    for t in texts:
        found = extract_skills(t)
        rows.append(numeric_feats(detect_exp(t), edu_level(t), len(found), len(t.split()), *quality_feats(t, found)))
    return hstack([X, csr_matrix(np.array(rows))]).tocsr()


# --------------------------------------------------------------------------------------
# Resume field parser
# --------------------------------------------------------------------------------------
_HEADINGS = {"resume", "curriculum vitae", "cv", "summary", "profile", "skills", "experience", "education",
             "objective", "contact", "projects", "work experience", "professional summary", "career objective"}
_EDU_LINE = re.compile(r"(?<![a-z])(b\.?tech|b\.e\.|b\.?sc|bca|bba|b\.?com|b\.?des|bachelor|m\.?tech|m\.?sc|mca|mba|pgdm|master(?!ed)|ph\.?d|doctorate|diploma|polytechnic)(?![a-z])", re.I)


def parse_resume(text):
    lines = [l.strip() for l in (text or "").splitlines() if l.strip()]
    m = re.search(r"[\w.+-]+@[\w-]+\.[\w.-]+", text or "")
    email = m.group(0) if m else ""

    phone = ""
    for pm in re.finditer(r"\+?\d[\d\s().-]{8,}\d", text or ""):
        digits = re.sub(r"\D", "", pm.group(0))
        if 10 <= len(digits) <= 13:
            phone = pm.group(0).strip()
            break

    name = ""
    for l in lines[:8]:
        words = l.split()
        if re.fullmatch(r"[A-Za-z][A-Za-z.'\- ]{2,40}", l) and 2 <= len(words) <= 4 and l.lower() not in _HEADINGS:
            name = l.title() if l.isupper() else l
            break
    if not name and email:
        name = re.sub(r"[._\-\d]+", " ", email.split("@")[0]).strip().title()

    education = ""
    for l in lines:
        if _EDU_LINE.search(l):
            education = l[:150]
            break

    lvl = edu_level(text)
    return {
        "name": name, "email": email, "phone": phone,
        "education": education or EDU_NAMES[lvl], "education_level": lvl,
        "exp_years": detect_exp(text), "skills": extract_skills(text),
        "word_count": len((text or "").split()),
    }
