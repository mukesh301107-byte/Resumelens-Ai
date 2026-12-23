/* ResumeLens AI - frontend logic (vanilla JS).
   Talks to: PHP API (XAMPP), Python service (Flask), and Gemini through php/gemini.php.
   If the Python service or Gemini key is missing, rule-based scoring/feedback keeps the demo working. */

const HOST = location.hostname || 'localhost';
const CFG = {
  API: `http://${HOST}/resumelens/php`,   // XAMPP: C:\xampp\htdocs\resumelens
  PY: 'http://127.0.0.1:5000',            // python python/service.py
};

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
let ME = null;

/* ---------- UI helpers ---------- */
function toast(msg, type = 'ok') {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.className = 'show ' + type; t.textContent = msg;
  clearTimeout(toast._t); toast._t = setTimeout(() => { t.className = ''; }, 4200);
}
function fmtDate(s) {
  const d = new Date(String(s).replace(' ', 'T'));
  return isNaN(d) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

async function api(path, opt = {}) {
  const o = { method: opt.method || 'GET', credentials: 'include', headers: {} };
  if (opt.body !== undefined) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(opt.body); }
  let r;
  try { r = await fetch(`${CFG.API}/${path}`, o); }
  catch (e) { throw new Error('Cannot reach the PHP server. Start Apache and MySQL in XAMPP and keep this project in htdocs/resumelens.'); }
  let j;
  try { j = await r.json(); }
  catch (e) { throw new Error('The server sent an unreadable response. Check the PHP error log in XAMPP.'); }
  if (!j.ok) throw new Error(j.error || 'Request failed');
  return j;
}

function renderNav() {
  const links = ME
    ? [['dashboard.html', 'Dashboard'], ['jobs.html', 'Jobs'], ['profile.html', 'Profile']]
    : [['index.html', 'Home'], ['login.html', 'Log in'], ['signup.html', 'Sign up']];
  const cur = location.pathname.split('/').pop() || 'index.html';
  $('#nav').innerHTML = `<a class="brand" href="index.html"><span class="logo"></span>ResumeLens <b>AI</b></a>
    <nav class="links" aria-label="Main">${links.map(([h, t]) => `<a href="${h}" class="${h === cur ? 'active' : ''}">${t}</a>`).join('')}
    ${ME ? `<span class="user">${esc(ME.name)}</span><button class="btn ghost sm" id="logoutBtn">Log out</button>` : ''}</nav>`;
  const lo = $('#logoutBtn');
  if (lo) lo.addEventListener('click', async () => { try { await api('auth.php?action=logout', { method: 'POST' }); } finally { location.href = 'login.html'; } });
}

document.addEventListener('DOMContentLoaded', async () => {
  const page = document.body.dataset.page;
  try { ME = (await api('auth.php?action=me')).user; } catch (e) { ME = null; if (['dashboard', 'jobs', 'profile'].includes(page)) toast(e.message, 'err'); }
  const needsAuth = ['dashboard', 'jobs', 'profile'].includes(page);
  if (needsAuth && !ME) { setTimeout(() => { location.href = 'login.html'; }, 1500); renderNav(); return; }
  if (ME && ['login', 'signup'].includes(page)) { location.href = 'dashboard.html'; return; }
  renderNav();
  const init = { home: initHome, login: initLogin, signup: initSignup, jobs: initJobs, profile: initProfile, dashboard: initDashboard }[page];
  if (init) { try { await init(); } catch (e) { toast(e.message, 'err'); } }
});

/* ---------- Home / auth ---------- */
function initHome() {
  if (ME) $('#cta').innerHTML = '<a class="btn primary" href="dashboard.html">Open dashboard</a><a class="btn" href="jobs.html">Browse roles</a>';
}

function initLogin() {
  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const email = $('#email').value.trim(), password = $('#password').value;
    if (!email || !password) return toast('Enter your email and password', 'err');
    try { await api('auth.php?action=login', { method: 'POST', body: { email, password } }); location.href = 'dashboard.html'; }
    catch (err) { toast(err.message, 'err'); }
  });
}

function initSignup() {
  $('#signupForm').addEventListener('submit', async e => {
    e.preventDefault();
    const name = $('#name').value.trim(), email = $('#email').value.trim(), password = $('#password').value;
    if (!name) return toast('Enter your name', 'err');
    if (password.length < 6) return toast('Password must be at least 6 characters', 'err');
    if (password !== $('#password2').value) return toast('Passwords do not match', 'err');
    try { await api('auth.php?action=signup', { method: 'POST', body: { name, email, password } }); location.href = 'dashboard.html'; }
    catch (err) { toast(err.message, 'err'); }
  });
}

/* ---------- Jobs ---------- */
async function initJobs() {
  let jobs = (await api('jobs.php')).jobs;
  const grid = $('#jobGrid'), dlg = $('#jobDlg');
  const draw = () => {
    const q = $('#q').value.trim().toLowerCase();
    const list = jobs.filter(j => (j.title + ' ' + j.required_skills.join(' ')).toLowerCase().includes(q));
    grid.innerHTML = list.map(j => `
      <article class="panel job-card">
        <h3>${esc(j.title)}</h3>
        <div class="meta">${j.required_skills.length} required skills, ${j.min_exp}+ years</div>
        <p class="muted" style="margin:0;font-size:.92rem">${esc(j.description || '')}</p>
        <div class="chips">${j.required_skills.map(s => `<span class="chip">${esc(s)}</span>`).join('')}</div>
        <div class="actions"><button class="btn sm" data-edit="${j.id}">Edit</button><button class="btn sm danger" data-del="${j.id}">Delete</button></div>
      </article>`).join('') || '<p class="muted">No roles match your search.</p>';
  };
  const openDlg = j => {
    $('#dlgTitle').textContent = j ? 'Edit job' : 'Add a job';
    $('#jobId').value = j ? j.id : '';
    $('#jTitle').value = j ? j.title : '';
    $('#jSkills').value = j ? j.required_skills.join(', ') : '';
    $('#jExp').value = j ? j.min_exp : 0;
    $('#jDesc').value = j ? j.description : '';
    dlg.showModal();
  };
  $('#q').addEventListener('input', draw);
  $('#addJob').addEventListener('click', () => openDlg(null));
  $('#dlgCancel').addEventListener('click', () => dlg.close());
  grid.addEventListener('click', async e => {
    const ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
    if (ed) openDlg(jobs.find(j => j.id == ed.dataset.edit));
    if (del) {
      const j = jobs.find(x => x.id == del.dataset.del);
      if (!confirm(`Delete "${j.title}"? Analyses that used this role are deleted too.`)) return;
      try { await api(`jobs.php?id=${j.id}`, { method: 'DELETE' }); jobs = jobs.filter(x => x.id !== j.id); draw(); toast('Job deleted'); }
      catch (err) { toast(err.message, 'err'); }
    }
  });
  $('#jobForm').addEventListener('submit', async e => {
    e.preventDefault();
    const id = $('#jobId').value;
    const body = { title: $('#jTitle').value.trim(), required_skills: $('#jSkills').value, min_exp: parseFloat($('#jExp').value) || 0, description: $('#jDesc').value.trim() };
    if (!body.title) return toast('Enter a job title', 'err');
    try {
      if (id) { body.id = +id; const r = await api('jobs.php', { method: 'PUT', body }); jobs = jobs.map(j => j.id == id ? r.job : j); }
      else { const r = await api('jobs.php', { method: 'POST', body }); jobs.push(r.job); }
      dlg.close(); draw(); toast('Job saved');
    } catch (err) { toast(err.message, 'err'); }
  });
  draw();
}

/* ---------- Profile ---------- */
async function initProfile() {
  const fill = p => {
    $('#pName').value = p.name; $('#pEmail').value = p.email; $('#pPhone').value = p.phone || '';
    $('#pEdu').value = p.education || ''; $('#pExp').value = p.exp_years || 0; $('#pSkills').value = (p.skills || []).join(', ');
    preview();
  };
  const preview = () => {
    const sk = $('#pSkills').value.split(/[,\n]+/).map(s => s.trim()).filter(Boolean);
    $('#skillPreview').innerHTML = sk.map(s => `<span class="chip">${esc(s)}</span>`).join('');
  };
  const drawResumes = list => {
    $('#resumeList').innerHTML = list.length ? `<div class="table-wrap"><table><thead><tr><th>File</th><th>Uploaded</th><th></th></tr></thead><tbody>${list.map(r =>
      `<tr><td>${esc(r.file_name)}<div class="muted" style="font-size:.8rem">${r.chars} characters</div></td><td>${fmtDate(r.uploaded_at)}</td><td><button class="btn sm danger" data-rdel="${r.id}">Delete</button></td></tr>`).join('')}</tbody></table></div>`
      : '<p class="muted">No resumes yet. Upload one from the dashboard.</p>';
  };
  const load = async () => { const r = await api('profile.php'); fill(r.profile); drawResumes(r.resumes); };
  $('#pSkills').addEventListener('input', preview);
  $('#profileForm').addEventListener('submit', async e => {
    e.preventDefault();
    try {
      await api('profile.php', { method: 'PUT', body: { name: $('#pName').value, phone: $('#pPhone').value, education: $('#pEdu').value, exp_years: parseFloat($('#pExp').value) || 0, skills: $('#pSkills').value } });
      toast('Profile saved'); await load();
    } catch (err) { toast(err.message, 'err'); }
  });
  $('#resetProfile').addEventListener('click', async () => {
    if (!confirm('Clear phone, education, experience and skills from your profile?')) return;
    try { fill((await api('profile.php', { method: 'DELETE' })).profile); toast('Profile details cleared'); } catch (err) { toast(err.message, 'err'); }
  });
  $('#resumeList').addEventListener('click', async e => {
    const b = e.target.closest('[data-rdel]'); if (!b) return;
    if (!confirm('Delete this resume and its analyses?')) return;
    try { await api(`profile.php?resume_id=${b.dataset.rdel}`, { method: 'DELETE' }); toast('Resume deleted'); await load(); } catch (err) { toast(err.message, 'err'); }
  });
  await load();
}

/* =====================================================================
   Dashboard: parse -> score -> AI feedback -> save -> render
   ===================================================================== */
const D = { jobs: [], history: [], resumeCount: 0, charts: {} };

async function initDashboard() {
  $('#hello').textContent = `Welcome, ${ME.name.split(' ')[0]}`;
  const [j, h, p] = await Promise.all([api('jobs.php'), api('analysis.php'), api('profile.php')]);
  D.jobs = j.jobs; D.history = h.analyses; D.resumeCount = p.resumes.length;
  $('#jobSel').innerHTML = D.jobs.map(x => `<option value="${x.id}">${esc(x.title)}</option>`).join('');
  const info = () => { const jb = D.jobs.find(x => x.id == $('#jobSel').value); $('#jobInfo').textContent = jb ? `${jb.required_skills.length} required skills, ${jb.min_exp}+ years of experience` : ''; };
  $('#jobSel').addEventListener('change', info); info();

  const file = $('#file'), drop = $('#drop');
  const showName = () => { $('#dropText').innerHTML = file.files[0] ? `<b>${esc(file.files[0].name)}</b><br>${(file.files[0].size / 1024).toFixed(0)} KB, ready to analyse` : '<b>Choose a PDF resume</b><br>or drag it here (max 10 MB)'; };
  file.addEventListener('change', showName);
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f && /pdf$/i.test(f.name)) { const dt = new DataTransfer(); dt.items.add(f); file.files = dt.files; showName(); } else toast('Please drop a PDF file', 'err'); });
  $('#analyzeBtn').addEventListener('click', analyze);
  $('#histTable').addEventListener('click', async e => {
    const v = e.target.closest('[data-view]'), d = e.target.closest('[data-hdel]');
    if (v) viewHistory(+v.dataset.view);
    if (d) {
      if (!confirm('Delete this analysis?')) return;
      try { await api(`analysis.php?id=${d.dataset.hdel}`, { method: 'DELETE' }); await refreshHistory(); toast('Analysis deleted'); } catch (err) { toast(err.message, 'err'); }
    }
  });
  if (window.Chart) { Chart.defaults.color = '#8d9bb8'; Chart.defaults.borderColor = '#25324f'; Chart.defaults.font.family = 'Public Sans, system-ui, sans-serif'; }
  drawHistory();
}

const step = t => { $('#progress').hidden = !t; $('#progressText').textContent = t || ''; };
const vocab = () => [...new Set(D.jobs.flatMap(j => j.required_skills))];

async function analyze() {
  const job = D.jobs.find(x => x.id == $('#jobSel').value);
  if (!job) return toast('Pick a target role', 'err');
  const file = $('#file').files[0], pasted = $('#pasteText').value.trim();
  if (!file && pasted.length < 40) return toast('Upload a PDF or paste at least a few lines of resume text', 'err');
  if (file && file.size > 10 * 1024 * 1024) return toast('This PDF is larger than 10 MB', 'err');
  const btn = $('#analyzeBtn'); btn.disabled = true;
  try {
    step('Reading your resume');
    const parsed = file ? await readPdf(file) : localParse(pasted, vocab());
    const text = parsed.raw_text;

    step('Saving resume');
    const saved = await api('profile.php?action=resume', { method: 'POST', body: { file_name: file ? file.name : 'pasted-text.txt', raw_text: text } });
    api('profile.php?action=autofill', { method: 'POST', body: { phone: parsed.phone, education: parsed.education, exp_years: parsed.exp_years, skills: parsed.skills } }).catch(() => {});

    step('Scoring against the role');
    let sc;
    try { sc = await pyScore(text, job); } catch (e) { sc = ruleScore(text, job); }

    step('Writing feedback');
    const g = await askGemini(text, job);
    let ai, aiSource;
    if (g.data) { ai = normAI(g.data, sc); aiSource = 'Gemini AI feedback'; }
    else { ai = ruleFeedback(text, job, D.jobs, sc); aiSource = 'Rule-based feedback'; if (g.reason) toast(g.reason, 'ok'); }

    const scSave = { ...sc, parsed: { ...(sc.parsed || {}), raw_text: undefined } };
    await api('analysis.php', { method: 'POST', body: { resume_id: saved.resume_id, job_id: job.id, score: sc.score, breakdown: scSave, missing_skills: sc.missing_skills, feedback: { source: aiSource, ai } } });
    D.resumeCount++;
    await refreshHistory();
    renderResult({ score: sc.score, sc, ai, job, aiSource });
    $('#result').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) { toast(err.message, 'err'); }
  finally { step(''); btn.disabled = false; }
}

/* ---------- service calls with fallbacks ---------- */
async function pyParse(file) {
  const fd = new FormData(); fd.append('file', file);
  const r = await fetch(`${CFG.PY}/parse`, { method: 'POST', body: fd });
  if (!r.ok) throw new Error('parse failed');
  return r.json();
}
async function pyScore(text, job) {
  const r = await fetch(`${CFG.PY}/score`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ resume_text: text, job }) });
  if (!r.ok) throw new Error('score failed');
  return r.json();
}
async function readPdf(file) {
  try { return await pyParse(file); } catch (e) { /* Python service offline or could not read: use the browser PDF reader */ }
  if (!window.pdfjsLib) throw new Error('Could not read the PDF. Start the Python service or paste the text instead.');
  const text = await pdfJsText(file);
  if (text.trim().length < 40) throw new Error('No readable text found in this PDF (it may be a scanned image). Paste the text instead.');
  return localParse(text, vocab());
}
async function pdfJsText(file) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  let out = '';
  for (let i = 1; i <= pdf.numPages; i++) {
    const c = await (await pdf.getPage(i)).getTextContent();
    out += c.items.map(x => x.str + (x.hasEOL ? '\n' : ' ')).join('') + '\n';
  }
  return out;
}
async function askGemini(text, job) {
  try {
    const r = await api('gemini.php', { method: 'POST', body: { resume_text: text, job_id: job.id } });
    return r.fallback ? { reason: r.reason } : { data: r.data };
  } catch (e) { return { reason: e.message }; }
}

/* ---------- rule-based engine (used when Python or Gemini is unavailable) ---------- */
const ALIAS = { js: 'javascript', reactjs: 'react', 'react.js': 'react', nodejs: 'node.js', node: 'node.js', postgres: 'postgresql', k8s: 'kubernetes', sklearn: 'scikit-learn', ml: 'machine learning', nextjs: 'next.js', tailwind: 'tailwind css', expressjs: 'express', mongo: 'mongodb', powerbi: 'power bi', ga4: 'google analytics', cicd: 'ci/cd', 'ci cd': 'ci/cd', ts: 'typescript', 'restful api': 'rest api', 'rest apis': 'rest api', llms: 'llm', 'ab testing': 'a/b testing', 'ux research': 'user research' };
const escRe = s => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const wordRe = t => new RegExp(`(?<![a-z0-9+#.])${escRe(t)}(?![a-z0-9+#])`);
function hasSkill(low, skill) {
  if (wordRe(skill).test(low)) return true;
  return Object.entries(ALIAS).some(([a, c]) => c === skill && wordRe(a).test(low));
}
function eduLevel(t) {
  t = t.toLowerCase();
  if (/\b(ph\.?d|doctorate|doctoral)\b/.test(t)) return 4;
  if (/\b(m\.?tech|m\.?sc|mba|mca|pgdm|post[- ]?graduate|master of)\b|\bmaster(?:'?s)?\b/.test(t)) return 3;
  if (/\b(b\.?tech|b\.e\.?|b\.?sc|b\.?s|b\.?a|b\.?com|bca|bba|b\.?des|bachelor of|undergraduate)\b|\bbachelor(?:'?s)?\b/.test(t)) return 2;
  if (/\b(diploma|polytechnic|associate degree)\b/.test(t)) return 1;
  return 0;
}
const EDU_NAMES = ['No degree detected', 'Diploma', "Bachelor's degree", "Master's degree", 'PhD'];
const EDU_SCORE = [30, 55, 80, 95, 100];
const detectExp = t => { let b = 0; for (const m of t.toLowerCase().matchAll(/(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years?|yrs?)\b/g)) { const v = parseFloat(m[1]); if (v <= 40) b = Math.max(b, v); } return b; };
const STOP = new Set('a an the and or of to in for with on at by is are was were be as from that this it its your you we our their will can into using use used over per etc have has had not but all any more most such than then them they who what when where which while years year work team role looking'.split(' '));
const toks = t => (t.toLowerCase().match(/[a-z][a-z+#.]+/g) || []).map(w => w.replace(/\.+$/, '')).filter(w => w.length > 2 && !STOP.has(w));
function cosine(a, b) {
  const f = t => { const m = {}; toks(t).forEach(w => { m[w] = (m[w] || 0) + 1; }); return m; };
  const A = f(a), B = f(b); let d = 0, na = 0, nb = 0;
  for (const k in A) { na += A[k] ** 2; if (B[k]) d += A[k] * B[k]; }
  for (const k in B) nb += B[k] ** 2;
  return na && nb ? d / Math.sqrt(na * nb) : 0;
}

function localParse(text, vocabList) {
  const lines = text.split(/\n+/).map(s => s.trim()).filter(Boolean);
  const email = (text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/) || [''])[0];
  let phone = '';
  for (const m of text.matchAll(/\+?\d[\d\s().-]{8,}\d/g)) { const n = m[0].replace(/\D/g, '').length; if (n >= 10 && n <= 13) { phone = m[0].trim(); break; } }
  const name = lines.slice(0, 8).find(l => /^[A-Za-z][A-Za-z.' -]{2,40}$/.test(l) && l.split(/\s+/).length >= 2 && l.split(/\s+/).length <= 4 && !/resume|curriculum|summary|profile|skills|experience|education/i.test(l)) || '';
  const eduLine = lines.find(l => /(?<![a-z])(b\.?tech|b\.e\.|b\.?sc|bca|bba|b\.?com|bachelor|m\.?tech|m\.?sc|mca|mba|master(?!ed)|ph\.?d|diploma)(?![a-z])/i.test(l)) || '';
  const low = text.toLowerCase();
  return { name, email, phone, education: (eduLine || EDU_NAMES[eduLevel(text)]).slice(0, 150), exp_years: detectExp(text), skills: vocabList.filter(s => hasSkill(low, s)), raw_text: text };
}

function ruleScore(text, job) {
  const low = text.toLowerCase(), req = job.required_skills;
  const have = req.filter(s => hasSkill(low, s)), missing = req.filter(s => !have.includes(s));
  const skillP = req.length ? have.length / req.length : 1;
  const cos = cosine(text, `${job.title} ${job.description} ${req.join(' ')}`), simP = Math.min(1, cos / 0.6);
  const exp = detectExp(text), expP = job.min_exp > 0 ? Math.min(1, exp / job.min_exp) : 1;
  const lvl = eduLevel(text), eduP = EDU_SCORE[lvl] / 100;
  const W = { skills: .4, similarity: .25, experience: .2, education: .15 };
  const part = (k, p, why) => ({ score: Math.round(p * 100), weight: W[k], points: Math.round(1000 * W[k] * p) / 10, why });
  return {
    score: Math.round(100 * (W.skills * skillP + W.similarity * simP + W.experience * expP + W.education * eduP)),
    source: 'rule-based',
    breakdown: {
      skills: part('skills', skillP, `${have.length} of ${req.length} required skills found${have.length ? ' (' + have.slice(0, 8).join(', ') + ')' : ''}${missing.length ? '. Missing: ' + missing.slice(0, 8).join(', ') : '. Nothing missing.'}`),
      similarity: part('similarity', simP, `Word-overlap cosine similarity between your resume and the job description is ${cos.toFixed(2)}; 0.60 or more counts as a full match, so this scores ${Math.round(simP * 100)}/100. Mirror the job's wording (where truthful) to raise it.`),
      experience: part('experience', expP, job.min_exp > 0 ? `Detected ${exp} year(s) of experience against ${job.min_exp} required${expP >= 1 ? ' - requirement met.' : ` - ${Math.round(expP * 100)}% of the requirement.`}` : `Detected ${exp} year(s); this job has no minimum experience.`),
      education: part('education', eduP, `Highest qualification detected: ${EDU_NAMES[lvl]} (scores ${EDU_SCORE[lvl]}/100). Add your degree line (degree, college, year) if it is missing.`),
    },
    have_skills: have, missing_skills: missing, ml: null, parsed: { exp_years: exp, education_level: lvl },
  };
}

function ruleFeedback(text, job, jobs, sc) {
  const low = text.toLowerCase(), words = text.split(/\s+/).filter(Boolean).length, miss = sc.missing_skills, n = miss.length;
  const prio = i => (i < Math.ceil(n * .4) ? 'High' : i < Math.ceil(n * .75) ? 'Medium' : 'Low');
  const missing_skills = miss.map((s, i) => ({ skill: s, priority: prio(i), what_to_learn: `Learn the fundamentals of ${s} from its official docs, then build one small project that uses it and add the project to your resume.` }));
  const top5_best_jobs = jobs.map(j => { const h = j.required_skills.filter(s => hasSkill(low, s)).length; return { role: j.title, match: Math.round(100 * h / Math.max(1, j.required_skills.length)), reason: `${h} of ${j.required_skills.length} required skills appear in your resume.` }; })
    .sort((a, b) => b.match - a.match).slice(0, 5);
  const resumeToks = new Set(toks(text));
  const jdWords = [...new Set(toks(`${job.title} ${job.description}`))].filter(w => w.length > 3 && !resumeToks.has(w)).slice(0, 6);
  const missing_keywords = [...new Set([...miss, ...jdWords])];

  const checks = [
    [/[\w.+-]+@[\w-]+\.[\w.-]+/.test(text), 'Email address found', 'No email address detected'],
    [/\+?\d[\d\s().-]{8,}\d/.test(text), 'Phone number found', 'No phone number detected'],
    [/experience/i.test(text), 'Experience section found', 'No "Experience" heading found'],
    [/education/i.test(text), 'Education section found', 'No "Education" heading found'],
    [/skills/i.test(text), 'Skills section found', 'No "Skills" heading found'],
    [words >= 200 && words <= 900, `Length is reasonable (${words} words)`, words < 200 ? `Resume is very short (${words} words)` : `Resume is long (${words} words); aim for 1-2 pages`],
    [sc.have_skills.length >= Math.ceil(job.required_skills.length / 2), 'At least half of the job keywords appear', 'Fewer than half of the job keywords appear'],
    [/(^|\n)\s*[-\u2022*]\s/.test(text), 'Bullet points used for achievements', 'No bullet points detected; use bullets for achievements'],
  ];
  const ats_check = { score: Math.round(100 * checks.filter(c => c[0]).length / checks.length), passed: checks.filter(c => c[0]).map(c => c[1]), issues: checks.filter(c => !c[0]).map(c => c[2]) };

  const imp = [];
  if (n) imp.push(`Add the missing skills you genuinely have, starting with ${miss.slice(0, 4).join(', ')}.`);
  if (!/\d+\s?%|\$\s?\d|\b\d{2,}\+?\s?(users|clients|customers|requests|projects|people)/i.test(text)) imp.push('Quantify results (percentages, users, time or cost saved) in at least three bullets.');
  if (!/(^|\n)\s*[-\u2022*]?\s*(built|developed|designed|led|managed|optimi[sz]ed|implemented|created|launched|automated|delivered|improved)/i.test(text)) imp.push('Start bullets with strong action verbs such as Built, Led, Optimized or Delivered.');
  if (words < 250) imp.push('Add detail: aim for 350-700 words with 3-4 bullets per role.');
  if (words > 900) imp.push('Trim to 1-2 pages and remove older or unrelated roles.');
  if (!/github\.com|linkedin\.com|portfolio/i.test(text)) imp.push('Add LinkedIn and GitHub or portfolio links in the header.');
  if (!/summary|objective|profile/i.test(text)) imp.push(`Add a 2-3 line summary that names the ${job.title} role and your strongest skills.`);
  if (!/projects?/i.test(text)) imp.push('Add a Projects section with 2-3 relevant projects and the tools used.');
  if (!/education/i.test(text)) imp.push('Add an Education section with degree, college and year.');
  if (jdWords.length) imp.push(`Where it is true, use the job's own wording, for example: ${jdWords.slice(0, 4).join(', ')}.`);
  ['Put the skills most relevant to this role first in your skills list.', 'Save as a text-based PDF (not a scanned image) so applicant tracking systems can read it.', 'Use one date format and one tense style throughout.', 'Keep contact details, section names and fonts simple and consistent.']
    .forEach(g => { if (imp.length < 5) imp.push(g); });

  const learn = (list, verb) => list.map(s => `${verb} ${s}`);
  const hi = miss.slice(0, 3), mid = miss.slice(3, 6), lo = miss.slice(6, 10);
  const roadmap = {
    day30: [...learn(hi, 'Learn the basics of'), 'Rewrite your resume bullets with numbers and add the new skills you can back up'].slice(0, 5),
    day60: mid.length ? learn(mid, 'Build a small project using') : [`Build one end-to-end project for a ${job.title} role and publish it`],
    day90: [...(lo.length ? learn(lo, 'Get hands-on practice with') : []), `Apply to 10 ${job.title} openings with a tailored resume`, 'Do two mock interviews on your weakest skills'],
  };
  return { match_percent: sc.score, have_skills: sc.have_skills, missing_skills, top5_best_jobs, improvements: imp.slice(0, 10), missing_keywords, ats_check, roadmap };
}

function normAI(a, sc) {
  const arr = v => Array.isArray(v) ? v : [];
  const num = (v, d) => clamp(Math.round(Number(v)), 0, 100) || d;
  const ms = arr(a.missing_skills).map(m => {
    if (typeof m === 'string') return { skill: m, priority: 'Medium', what_to_learn: '' };
    const p = String(m.priority || '').toLowerCase();
    return { skill: String(m.skill || ''), priority: p.startsWith('h') ? 'High' : p.startsWith('l') ? 'Low' : 'Medium', what_to_learn: String(m.what_to_learn || '') };
  }).filter(m => m.skill);
  const ats = a.ats_check || {};
  const rm = a.roadmap || {};
  return {
    match_percent: num(a.match_percent, sc.score),
    have_skills: arr(a.have_skills).map(String),
    missing_skills: ms,
    top5_best_jobs: arr(a.top5_best_jobs).slice(0, 5).map(x => ({ role: String(x.role || ''), match: num(x.match, 0), reason: String(x.reason || '') })),
    improvements: arr(a.improvements).map(String).slice(0, 10),
    missing_keywords: arr(a.missing_keywords).map(String),
    ats_check: { score: num(ats.score, 0), issues: arr(ats.issues).map(String), passed: arr(ats.passed).map(String) },
    roadmap: { day30: arr(rm.day30).map(String), day60: arr(rm.day60).map(String), day90: arr(rm.day90).map(String) },
  };
}

/* ---------- rendering ---------- */
const scoreClass = n => n >= 75 ? 'good' : n >= 50 ? 'warn' : 'bad';
function ring(score) {
  const c = 2 * Math.PI * 52;
  return `<svg class="ring" viewBox="0 0 120 120" role="img" aria-label="Match score ${score} out of 100"><circle class="ring-bg" cx="60" cy="60" r="52"/>
    <circle class="ring-fg ${scoreClass(score)}" cx="60" cy="60" r="52" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - score / 100)).toFixed(1)}"/>
    <text x="60" y="66" font-size="32" font-weight="700">${score}</text><text x="60" y="84" font-size="11" style="fill:var(--muted)">of 100</text></svg>`;
}
const chips = (list, cls) => list.length ? `<div class="chips">${list.map(s => `<span class="chip ${cls}">${esc(s)}</span>`).join('')}</div>` : '<p class="muted" style="margin:0">None</p>';
const li = list => list.length ? `<ul class="clean">${list.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted" style="margin:0">Nothing to show.</p>';

function renderResult({ score, sc, ai, job, aiSource }) {
  const bd = sc.breakdown;
  const parts = [['skills', 'Skill match', '40%'], ['similarity', 'Resume and job-description similarity', '25%'], ['experience', 'Experience', '20%'], ['education', 'Education', '15%']];
  const order = { High: 0, Medium: 1, Low: 2 };
  const missing = [...ai.missing_skills].sort((a, b) => order[a.priority] - order[b.priority]);
  const have = ai.have_skills.length ? ai.have_skills : sc.have_skills;
  const el = $('#result'); el.hidden = false;
  el.innerHTML = `
  <div class="panel result-head">
    ${ring(score)}
    <div class="grow">
      <h2 style="margin-bottom:.2em">${esc(job.title)}</h2>
      <p class="muted" style="font-size:.9rem">Score = 0.40 skills + 0.25 similarity + 0.20 experience + 0.15 education</p>
      <div class="chips" style="margin-bottom:12px"><span class="tag">${sc.source === 'rule-based' ? 'Rule-based scoring (Python service offline)' : 'Python ML scoring'}</span><span class="tag ai">${esc(aiSource)}</span></div>
      ${sc.ml ? `<p style="margin:0 0 4px">Closest role by the ML classifier: <b>${esc(sc.ml.best_role)}</b> (${sc.ml.role_confidence}% confidence). Resume quality: <b>${sc.ml.quality_score}/100</b>.</p>` : ''}
      <p style="margin:0">AI match estimate: <b>${ai.match_percent}%</b></p>
    </div>
  </div>

  <div class="grid g2" style="align-items:start">
    <div class="panel"><h3>Score breakdown</h3><canvas id="bdChart" height="210" aria-label="Score breakdown chart"></canvas></div>
    <div class="panel"><h3>Why this score</h3>
      ${parts.map(([k, t, w]) => `<div class="why"><div class="top"><span>${t} <span class="muted" style="font-weight:400">(${w})</span></span><span>${bd[k].score}/100</span></div><div class="bar"><i style="width:${bd[k].score}%"></i></div><p>${esc(bd[k].why)}</p></div>`).join('')}
    </div>
  </div>

  <div class="panel"><h3>Skills</h3>
    <p class="muted" style="margin-bottom:6px">Green: found in your resume. Red: missing for this role.</p>
    <div class="chips">${have.map(s => `<span class="chip good">${esc(s)}</span>`).join('')}${(missing.length ? missing.map(m => m.skill) : sc.missing_skills).map(s => `<span class="chip bad">${esc(s)}</span>`).join('')}</div>
  </div>

  <div class="panel"><h3>Missing skills and what to learn</h3>
    ${missing.length ? `<div class="table-wrap"><table><thead><tr><th>Skill</th><th>Priority</th><th>What to learn</th></tr></thead><tbody>${missing.map(m => `<tr><td><b>${esc(m.skill)}</b></td><td><span class="badge ${m.priority.toLowerCase()}">${m.priority}</span></td><td>${esc(m.what_to_learn)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted" style="margin:0">No missing skills. Your resume covers every required skill for this role.</p>'}
  </div>

  <div class="panel"><h3>30-60-90 day roadmap</h3>
    <div class="roadmap">
      <div><h3>First 30 days</h3>${li(ai.roadmap.day30)}</div>
      <div><h3>Days 31-60</h3>${li(ai.roadmap.day60)}</div>
      <div><h3>Days 61-90</h3>${li(ai.roadmap.day90)}</div>
    </div>
  </div>

  <div class="grid g2" style="align-items:start">
    <div class="panel"><h3>Your five best-fit roles</h3>
      ${ai.top5_best_jobs.map(j => `<div class="why"><div class="top"><span>${esc(j.role)}</span><span>${j.match}%</span></div><div class="bar"><i style="width:${j.match}%"></i></div><p>${esc(j.reason)}</p></div>`).join('') || '<p class="muted">No comparison available.</p>'}
    </div>
    <div class="panel"><h3>How to improve this resume</h3>${ai.improvements.length ? `<ol class="clean">${ai.improvements.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : '<p class="muted">No suggestions.</p>'}</div>
  </div>

  <div class="grid g2" style="align-items:start">
    <div class="panel"><h3>Missing keywords</h3>${chips(ai.missing_keywords, 'bad')}</div>
    <div class="panel"><h3>ATS check <span class="badge ${scoreClass(ai.ats_check.score) === 'good' ? 'low' : scoreClass(ai.ats_check.score) === 'warn' ? 'medium' : 'high'}" style="margin-left:6px">${ai.ats_check.score}/100</span></h3>
      <ul class="clean ats">${ai.ats_check.passed.map(x => `<li class="ok">${esc(x)}</li>`).join('')}${ai.ats_check.issues.map(x => `<li class="no">${esc(x)}</li>`).join('')}</ul>
    </div>
  </div>`;

  if (window.Chart) {
    D.charts.bd?.destroy();
    D.charts.bd = new Chart($('#bdChart'), {
      type: 'bar',
      data: { labels: ['Skills', 'Similarity', 'Experience', 'Education'], datasets: [{ data: parts.map(([k]) => bd[k].score), backgroundColor: parts.map(([k]) => ({ good: '#3ddc97', warn: '#f5b84b', bad: '#ff6b7f' }[scoreClass(bd[k].score)])), borderRadius: 6 }] },
      options: { indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { min: 0, max: 100 } } },
    });
  }
}

/* ---------- history ---------- */
async function refreshHistory() { D.history = (await api('analysis.php')).analyses; drawHistory(); }

function drawHistory() {
  const h = D.history, scores = h.map(x => x.score);
  $('#stats').innerHTML = [
    [h.length, 'analyses run'], [h.length ? Math.round(scores.reduce((a, b) => a + b, 0) / h.length) : '-', 'average score'],
    [h.length ? Math.max(...scores) : '-', 'best score'], [D.resumeCount, 'resumes uploaded'],
  ].map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('');

  $('#histTable').innerHTML = h.length ? `<table><thead><tr><th>Date</th><th>Role</th><th>Resume</th><th>Score</th><th></th></tr></thead><tbody>${h.slice(0, 12).map(r =>
    `<tr><td>${fmtDate(r.created_at)}</td><td>${esc(r.job_title)}</td><td>${esc(r.file_name)}</td><td><b>${r.score}</b></td>
     <td style="white-space:nowrap"><button class="btn sm" data-view="${r.id}">View</button> <button class="btn sm danger" data-hdel="${r.id}">Delete</button></td></tr>`).join('')}</tbody></table>`
    : '<p class="muted center" style="margin:30px 0">No analyses yet. Upload a resume above to start.</p>';

  $('#histEmpty').hidden = h.length > 0;
  $('#histChart').hidden = h.length === 0;
  if (window.Chart) {
    D.charts.hist?.destroy();
    if (h.length) {
      const asc = [...h].reverse();
      D.charts.hist = new Chart($('#histChart'), {
        type: 'line',
        data: { labels: asc.map(x => fmtDate(x.created_at)), datasets: [{ label: 'Score', data: asc.map(x => x.score), borderColor: '#6fb1ff', backgroundColor: 'rgba(111,177,255,.15)', fill: true, tension: .3, pointRadius: 4 }] },
        options: { plugins: { legend: { display: false } }, scales: { y: { min: 0, max: 100 } } },
      });
    }
  }
}

function viewHistory(id) {
  const r = D.history.find(x => x.id === id); if (!r) return;
  const job = D.jobs.find(j => j.id === r.job_id) || { title: r.job_title, required_skills: [], min_exp: 0, description: '' };
  const sc = r.breakdown && r.breakdown.breakdown ? r.breakdown : null;
  if (!sc) return toast('This older analysis has no saved details', 'err');
  const fb = r.feedback || {};
  const ai = fb.ai || normAI({}, sc);
  renderResult({ score: r.score, sc, ai, job, aiSource: fb.source || 'Saved feedback' });
  $('#result').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
/* === ResumeLens AI: Full-Blown Parallax + Spotlight + Scroll-Reveal FX === */
(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  // 1. Inject multi-layer ambient parallax backdrop (zero HTML edits required)
  const bg = document.createElement('div');
  bg.className = 'fx-bg';
  bg.setAttribute('aria-hidden', 'true');
  bg.innerHTML =
    '<div class="fx-orb fx-orb-1"></div>' +
    '<div class="fx-orb fx-orb-2"></div>' +
    '<div class="fx-orb fx-orb-3"></div>' +
    '<div class="fx-lens fx-lens-1"></div>' +
    '<div class="fx-lens fx-lens-2"></div>';
  document.body.prepend(bg);

  // 2. Damped 60fps scroll & pointer parallax engine
  const root = document.documentElement;
  let tSy = scrollY, tMx = 0, tMy = 0;
  let cSy = tSy, cMx = 0, cMy = 0, raf = 0;

  const tick = () => {
    cSy += (tSy - cSy) * 0.12;
    cMx += (tMx - cMx) * 0.08;
    cMy += (tMy - cMy) * 0.08;

    root.style.setProperty('--sy', cSy.toFixed(2));
    root.style.setProperty('--mx', cMx.toFixed(4));
    root.style.setProperty('--my', cMy.toFixed(4));

    if (Math.abs(tSy - cSy) > 0.15 || Math.abs(tMx - cMx) > 0.0005 || Math.abs(tMy - cMy) > 0.0005) {
      raf = requestAnimationFrame(tick);
    } else {
      raf = 0;
    }
  };
  const wake = () => { if (!raf) raf = requestAnimationFrame(tick); };

  addEventListener('scroll', () => { tSy = scrollY; wake(); }, { passive: true });
  addEventListener('pointermove', e => {
    tMx = e.clientX / innerWidth - 0.5;
    tMy = e.clientY / innerHeight - 0.5;
    wake();

    // 3. Cursor spotlight inside cards/panels
    const card = e.target.closest('.panel, .feature, .job-card, .stat');
    if (card) {
      const r = card.getBoundingClientRect();
      card.style.setProperty('--lx', `${(e.clientX - r.left).toFixed(1)}px`);
      card.style.setProperty('--ly', `${(e.clientY - r.top).toFixed(1)}px`);
    }
  }, { passive: true });

  // 4. Scroll-reveal for static & dynamically rendered elements
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en, idx) => {
      if (!en.isIntersecting) return;
      en.target.style.transitionDelay = `${Math.min(idx * 45, 220)}ms`;
      en.target.dataset.fx = 'in';
      io.unobserve(en.target);
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' });

  const watchTargets = (scope = document) => {
    scope.querySelectorAll('.feature, .steps-list li, .stat, .job-card, #result > .panel').forEach(el => {
      if (el.dataset.fx) return;
      const r = el.getBoundingClientRect();
      if (r.top < innerHeight * 0.92) {
        el.dataset.fx = 'in';
      } else {
        el.dataset.fx = 'wait';
        io.observe(el);
      }
    });
  };

  watchTargets();
  new MutationObserver(() => watchTargets()).observe(document.body, { childList: true, subtree: true });
})();