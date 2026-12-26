"use strict";
let S = { tab: "study", drafts: {}, quiz: {}, open: {} };
let items = {};
const ready = true;
const busy = {}, errors = {}, chains = {};
const $ = id => document.getElementById(id);

function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k.startsWith("on")) e[k] = v;
    else if (k === "class") e.className = v;
    else if (v !== false && v != null) e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...kids.flat().filter(x => x != null && x !== false));
  return e;
}
function field(key, props) {
  const e = h("input", { ...props, "data-key": key, "aria-label": props.placeholder || key });
  e.value = S.drafts[key] || "";
  e.oninput = () => { S.drafts[key] = e.value; };
  return e;
}
function picker(key, options) {
  const e = h("select", { "data-key": key, "aria-label": key }, options.map(([v, t]) => h("option", { value: v }, t)));
  e.value = S.drafts[key] ?? options[0][0];
  e.onchange = () => { S.drafts[key] = e.value; };
  return e;
}
const uid = p => p + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const list = type => Object.values(items).filter(i => i.type === type).sort((a, b) => b.created - a.created);

function persist() {
  try { localStorage.setItem("skilltrack", JSON.stringify(items)); }
  catch { $("notice").textContent = "Phone storage is full. The last change was not saved."; }
}
function save(doc) { items[doc.id] = doc; persist(); render(); }
function drop(id) { delete items[id]; persist(); render(); }
const change = (id, fn) => { if (!items[id]) return; const d = JSON.parse(JSON.stringify(items[id])); fn(d); save(d); };

// Certificate files live in IndexedDB, which holds far more than localStorage.
function files(mode, action) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("skilltrack", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("files");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction("files", mode);
      const req = action(tx.objectStore("files"));
      tx.oncomplete = () => { open.result.close(); resolve(req.result); };
      tx.onerror = tx.onabort = () => { open.result.close(); reject(tx.error); };
    };
  });
}

function delButton(key, label, action) {
  const b = h("button", { class: "link" }, label);
  b.onclick = () => {
    if (b.dataset.sure) return action();
    b.dataset.sure = "1"; b.textContent = "Tap again to delete";
    setTimeout(() => { delete b.dataset.sure; b.textContent = label; }, 3000);
  };
  return b;
}

async function ai(key, prompt) {
  busy[key] = true; delete errors[key]; render();
  try {
    const r = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, passcode: localStorage.getItem("skilltrack-pass") || "" }) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || "The AI could not answer. Please try again.");
    return data.result;
  } catch (e) {
    errors[key] = navigator.onLine ? e.message : "You are offline. AI features need internet.";
    return null;
  } finally { busy[key] = false; render(); }
}
const aiButton = (key, label, fn, cls) => h("button", { class: cls, disabled: !!busy[key] || !ready, onclick: fn }, busy[key] ? "Thinking…" : label);
const errLine = key => errors[key] ? h("div", { class: "err" }, errors[key]) : null;

async function makePlan(id) {
  const s = items[id];
  const r = await ai("plan" + id, `You are a study coach. The student wants to study: ${JSON.stringify(s.name)} (${s.kind}). Topics already covered: ${JSON.stringify(s.topics)}. Give an ordered study plan of 6 to 10 concrete steps, from basics to practice, ending with a small project or exercise. Reply with JSON only: {"steps":["..."]}`);
  if (!r) return;
  if (!Array.isArray(r.steps) || !r.steps.length) { errors["plan" + id] = "No plan came back. Please try again."; return render(); }
  S.open[id] = true;
  change(id, d => d.plan = r.steps.slice(0, 12).map(t => ({ t: String(t), done: false })));
}
async function makeQuiz(id) {
  const s = items[id];
  const covered = [...s.topics, ...s.plan.filter(p => p.done).map(p => p.t)];
  const r = await ai("quiz" + id, `Write 5 multiple-choice questions that check real understanding of ${JSON.stringify(s.name)}. Focus on these studied topics if any: ${JSON.stringify(covered)}. Each has 4 options and exactly one correct. Reply with JSON only: {"questions":[{"q":"...","correct":"...","wrong":["...","...","..."]}]}`);
  if (!r) return;
  const qs = (Array.isArray(r.questions) ? r.questions : []).filter(q => q && q.q && q.correct && Array.isArray(q.wrong)).slice(0, 5).map(q => {
    const options = [q.correct, ...q.wrong.slice(0, 3)].map(String).sort(() => Math.random() - .5);
    return { q: String(q.q), options, answer: options.indexOf(String(q.correct)) };
  });
  if (!qs.length) { errors["quiz" + id] = "No questions came back. Please try again."; return render(); }
  S.quiz[id] = { qs, picks: {}, result: null };
  render();
}
function submitQuiz(id) {
  const z = S.quiz[id];
  if (Object.keys(z.picks).length < z.qs.length) { z.warn = true; return render(); }
  z.warn = false;
  z.result = z.qs.filter((q, i) => z.picks[i] === q.answer).length;
  change(id, d => {
    d.score = { got: z.result, of: z.qs.length };
    if (z.result / z.qs.length >= .8) d.status = "verified";
  });
}

function quizView(id) {
  const z = S.quiz[id];
  if (!z) return null;
  const done = z.result != null;
  return h("div", { class: "card" }, h("h3", {}, "Skill check"),
    z.qs.map((q, i) => h("fieldset", { style: "border:0;padding:0;margin:12px 0" },
      h("legend", {}, `${i + 1}. ${q.q}`),
      q.options.map((o, j) => h("label", { class: "step" },
        h("input", { type: "radio", name: id + i, checked: z.picks[i] === j, disabled: done, onchange: () => { z.picks[i] = j; } }),
        h("span", {}, o, done && j === q.answer ? " ✓ correct" : done && z.picks[i] === j ? " ✗ your answer" : ""))))),
    z.warn ? h("div", { class: "err" }, "Answer every question first.") : null,
    done ? h("p", {}, `You scored ${z.result}/${z.qs.length}. ` + (z.result / z.qs.length >= .8 ? "Skill verified." : "You need 80% to verify. Revise and try again.")) : null,
    h("div", { class: "row" },
      done ? null : h("button", { class: "pri", onclick: () => submitQuiz(id) }, "Submit answers"),
      h("button", { onclick: () => { delete S.quiz[id]; render(); } }, "Close")));
}

function skillCard(s) {
  const done = s.plan.filter(p => p.done).length;
  const badge = s.status === "verified" ? h("span", { class: "tag" }, "Verified by quiz")
    : s.status === "studied" ? h("span", { class: "tag w" }, "Studied, not verified") : h("span", { class: "tag w" }, "Learning");
  const addTopic = () => {
    const v = (S.drafts["t" + s.id] || "").trim();
    if (!v) return;
    delete S.drafts["t" + s.id];
    change(s.id, d => d.topics.push(v));
  };
  const topic = field("t" + s.id, { placeholder: "Add a topic you studied", class: "grow", maxlength: 200 });
  topic.onkeydown = e => { if (e.key === "Enter") addTopic(); };
  return h("div", { class: "card" },
    h("div", { class: "row" }, h("h3", { class: "grow" }, s.name), h("span", { class: "mute" }, s.kind), badge),
    s.score ? h("div", { class: "mute" }, `Last quiz: ${s.score.got}/${s.score.of}`) : null,
    s.topics.length ? h("div", { class: "row", style: "margin-top:8px" }, s.topics.map((t, i) =>
      h("button", { class: "tag", title: "Remove topic", "aria-label": "Remove topic " + t, onclick: () => change(s.id, d => d.topics.splice(i, 1)) }, t + " ×"))) : null,
    h("div", { class: "row", style: "margin-top:8px" }, topic, h("button", { onclick: addTopic }, "Add")),
    s.plan.length ? h("div", { style: "margin-top:8px" },
      h("button", { class: "link", "aria-expanded": !!S.open[s.id], onclick: () => { S.open[s.id] = !S.open[s.id]; render(); } }, `${S.open[s.id] ? "▾" : "▸"} Study plan: ${done}/${s.plan.length} done`),
      S.open[s.id] ? s.plan.map((p, i) => h("label", { class: "step" },
        h("input", { type: "checkbox", checked: p.done, onchange: e => { const on = e.target.checked; change(s.id, d => d.plan[i].done = on); } }),
        h("span", {}, p.t))) : null) : null,
    h("div", { class: "row", style: "margin-top:10px" },
      aiButton("plan" + s.id, s.plan.length ? "New study plan" : "What should I study?", () => makePlan(s.id)),
      aiButton("quiz" + s.id, "I finished it, test me", () => makeQuiz(s.id), "pri"),
      s.status === "learning" ? h("button", { onclick: () => change(s.id, d => d.status = "studied") }, "Mark as studied") : null,
      delButton(s.id, "Delete", () => drop(s.id))),
    errLine("plan" + s.id), errLine("quiz" + s.id), quizView(s.id));
}

function studyView() {
  const add = () => {
    const name = (S.drafts.name || "").trim();
    if (!name || !ready) return;
    delete S.drafts.name;
    save({ id: uid("skill"), type: "skill", name, kind: S.drafts.kind || "Skill", status: S.drafts.state || "learning", topics: [], plan: [], score: null, created: Date.now() });
  };
  const name = field("name", { placeholder: "e.g. Python, Excel, Spanish, Thermodynamics ch. 2", class: "grow", maxlength: 120 });
  name.onkeydown = e => { if (e.key === "Enter") add(); };
  const skills = list("skill");
  return [h("div", { class: "card" }, h("div", { class: "row" }, name,
      picker("kind", [["Skill", "Skill"], ["Language", "Language"], ["Course", "Course"], ["Chapter", "Chapter"]]),
      picker("state", [["learning", "I'm starting it"], ["studied", "I've studied it"]]),
      h("button", { class: "pri", disabled: !ready, onclick: add }, "Add"))),
    skills.length ? skills.map(skillCard) : h("p", { class: "mute" }, ready ? "Nothing here yet. Add the first thing you are studying above." : "")];
}

async function findJobs() {
  const skills = list("skill").map(s => ({ name: s.name, kind: s.kind, status: s.status, topics: s.topics }));
  const certs = list("cert").map(c => ({ title: c.title, issuer: c.issuer }));
  const goal = (S.drafts.goal || "").trim();
  const r = await ai("jobs", `You are a careful career advisor. Based on this learner's record, suggest 3 to 5 realistic job or internship roles. "verified" means they passed a short quiz, "studied" is self-reported, "learning" is unfinished. Be honest: if the skills are not enough to be hired yet, say so. Skills: ${JSON.stringify(skills)}. Certificates: ${JSON.stringify(certs)}. Their interest or location: ${JSON.stringify(goal)}. Reply with JSON only: {"summary":"two sentences","roles":[{"title":"...","readiness":"Ready to apply|Almost there|Long way to go","why":"...","have":["..."],"missing":["..."]}]}`);
  if (!r) return;
  if (!Array.isArray(r.roles)) { errors.jobs = "No roles came back. Please try again."; return render(); }
  const strs = a => (Array.isArray(a) ? a : []).map(String);
  save({ id: "jobs", type: "jobs", created: Date.now(), summary: String(r.summary || ""), roles: r.roles.slice(0, 5).map(x => ({ title: String(x.title || ""), readiness: String(x.readiness || ""), why: String(x.why || ""), have: strs(x.have), missing: strs(x.missing) })) });
}
function jobsView() {
  const j = items.jobs, any = list("skill").length;
  const learn = name => { if (!list("skill").some(s => s.name.toLowerCase() === name.toLowerCase())) save({ id: uid("skill"), type: "skill", name, kind: "Skill", status: "learning", topics: [], plan: [], score: null, created: Date.now() }); S.tab = "study"; render(); };
  return [h("div", { class: "card" },
      h("div", { class: "row" }, field("goal", { placeholder: "Field you like or city (optional)", class: "grow", maxlength: 120 }),
        any ? aiButton("jobs", j ? "Check again" : "Find jobs for my skills", findJobs, "pri") : null),
      any ? null : h("div", { class: "mute" }, "Add at least one skill first."), errLine("jobs")),
    j ? [h("p", {}, j.summary), h("div", { class: "mute" }, `Suggested on ${new Date(j.created).toLocaleDateString()}. These are AI estimates, not job offers. Compare them with real job listings.`),
      j.roles.map(r => h("div", { class: "card" },
        h("div", { class: "row" }, h("h3", { class: "grow" }, r.title), h("span", { class: r.readiness.startsWith("Ready") ? "tag" : "tag w" }, r.readiness)),
        h("p", {}, r.why),
        r.have.length ? h("div", {}, h("b", {}, "You have: "), r.have.join(", ")) : null,
        r.missing.length ? h("div", { class: "row", style: "margin-top:8px" }, h("b", {}, "Learn next:"), r.missing.map(m => h("button", { class: "tag", onclick: () => learn(m) }, "+ " + m))) : null,
        h("p", {}, h("a", { href: "https://www.linkedin.com/jobs/search/?keywords=" + encodeURIComponent(r.title), target: "_blank", rel: "noopener" }, "See openings on LinkedIn"))))] : null];
}

function certsView() {
  const file = h("input", { type: "file", accept: "application/pdf,image/*", "aria-label": "Certificate file" });
  if (S.file) { try { const t = new DataTransfer(); t.items.add(S.file); file.files = t.files; } catch {} }
  file.onchange = () => { S.file = file.files[0]; };
  const upload = async () => {
    const title = (S.drafts.ctitle || "").trim();
    if (!title || !S.file) { errors.cert = "Choose a file and type the certificate name."; return render(); }
    busy.cert = true; delete errors.cert; render();
    try {
      const id = uid("cert"), chosen = S.file;
      await files("readwrite", s => s.put(chosen, id));
      const doc = { id, type: "cert", title, issuer: (S.drafts.cissuer || "").trim(), date: S.drafts.cdate || "", skill: S.drafts.cskill || "", fileName: chosen.name, created: Date.now() };
      delete S.drafts.ctitle; delete S.drafts.cissuer; delete S.drafts.cdate; S.file = null;
      busy.cert = false; save(doc);
    } catch { busy.cert = false; errors.cert = "Could not save the file. Check your phone storage."; render(); }
  };
  const download = async c => {
    const blob = await files("readonly", s => s.get(c.id)).catch(() => null);
    if (!blob) { errors.cert = "That file is missing from this phone."; return render(); }
    saveFile(blob, c.fileName || c.title);
  };
  const skills = list("skill"), certs = list("cert");
  return [h("div", { class: "card" },
      h("div", { class: "row" }, field("ctitle", { placeholder: "Certificate name", class: "grow", maxlength: 150 }), field("cissuer", { placeholder: "Issued by", class: "grow", maxlength: 100 })),
      h("div", { class: "row", style: "margin-top:8px" }, field("cdate", { type: "date" }), picker("cskill", [["", "No linked skill"], ...skills.map(s => [s.name, s.name])]), file),
      h("div", { class: "row", style: "margin-top:8px" }, h("button", { class: "pri", disabled: !!busy.cert, onclick: upload }, busy.cert ? "Saving…" : "Add certificate")),
      errLine("cert")),
    certs.length ? certs.map(c => h("div", { class: "card" },
      h("div", { class: "row" }, h("h3", { class: "grow" }, c.title), c.skill ? h("span", { class: "tag" }, c.skill) : null),
      h("div", { class: "mute" }, [c.issuer, c.date].filter(Boolean).join(" · ")),
      h("div", { class: "row" }, h("button", { onclick: () => download(c) }, "Download file"),
        delButton(c.id, "Delete", async () => { try { await files("readwrite", s => s.delete(c.id)); } catch {} drop(c.id); }))))
      : h("p", { class: "mute" }, "No certificates added yet.")];
}

function saveFile(blob, name) {
  const a = h("a", { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const toDataUrl = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
async function backup() {
  const out = { items, files: {} };
  for (const c of list("cert")) {
    const blob = await files("readonly", s => s.get(c.id));
    if (blob) out.files[c.id] = await toDataUrl(blob);
  }
  saveFile(new Blob([JSON.stringify(out)], { type: "application/json" }), "skilltrack-backup.json");
}
async function restore(file) {
  try {
    const data = JSON.parse(await file.text());
    if (!data.items) throw new Error();
    for (const [id, url] of Object.entries(data.files || {})) {
      if (!url.startsWith("data:")) continue;
      const blob = await (await fetch(url)).blob();
      await files("readwrite", s => s.put(blob, id));
    }
    Object.assign(items, data.items); persist();
    errors.backup = "Backup restored.";
  } catch { errors.backup = "That file is not a SkillTrack backup."; }
  render();
}
function settingsView() {
  const pass = h("input", { type: "password", class: "grow", "data-key": "pass", "aria-label": "App passcode", placeholder: "App passcode" });
  pass.value = localStorage.getItem("skilltrack-pass") || "";
  pass.oninput = () => localStorage.setItem("skilltrack-pass", pass.value);
  const pick = h("input", { type: "file", accept: ".json,application/json", "aria-label": "Backup file" });
  pick.onchange = () => pick.files[0] && restore(pick.files[0]);
  return [h("div", { class: "card" }, h("h3", {}, "AI passcode"),
      h("p", { class: "mute" }, "Type the same passcode you set in Vercel (APP_PASSCODE)."), h("div", { class: "row" }, pass)),
    h("div", { class: "card" }, h("h3", {}, "Backup"),
      h("p", { class: "mute" }, "Your data is stored only on this device. Download a backup often."),
      h("div", { class: "row" }, h("button", { class: "pri", onclick: backup }, "Download backup")),
      h("p", { class: "mute" }, "Restore from a backup file:"), pick, errLine("backup"))];
}

function render() {
  const a = document.activeElement, key = a?.dataset?.key;
  let pos = null; try { pos = a.selectionStart; } catch {}
  const skills = list("skill");
  $("stats").replaceChildren(...[`${skills.length} skills`, `${skills.filter(s => s.status === "verified").length} verified`, `${list("cert").length} certificates`].map(t => h("span", { class: "tag" }, t)));
  document.querySelectorAll("nav button").forEach(b => b.setAttribute("aria-selected", b.dataset.tab === S.tab));
  const view = { study: studyView, jobs: jobsView, certs: certsView, settings: settingsView }[S.tab]();
  $("view").replaceChildren(...view.flat(2).filter(Boolean));
  if (key) { const e = document.querySelector(`[data-key="${CSS.escape(key)}"]`); if (e) { e.focus(); try { if (pos != null) e.setSelectionRange(pos, pos); } catch {} } }
}
document.querySelectorAll("nav button").forEach(b => b.onclick = () => { S.tab = b.dataset.tab; render(); });

try { items = JSON.parse(localStorage.getItem("skilltrack")) || {}; } catch {}
$("notice").textContent = "";
navigator.storage?.persist?.();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js");
render();
