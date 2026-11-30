// Raah frontend - voice first. Uses browser Web Speech API (no key needed).
const $ = (s) => document.querySelector(s);
const state = { profile: null, matches: [], iv: null, logs: load("raah_logs", []) };

function load(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }
function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
function toast(msg) { const t = document.createElement("div"); t.className = "toast"; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), 2600); }
async function api(path, body) {
  const r = await fetch(path, body ? { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body) } : {});
  if (!r.ok) throw new Error(await r.text()); return r.json();
}
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---------- voice ----------
// Two speech-to-text engines:
//  1) Whisper via /api/transcribe (when the server has a key) - best for Indian accents and Hinglish
//  2) Browser Web Speech API (free, no key) - fallback
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let STT_SERVER = false;
const lang = () => $("#lang").value;

function speak(text) {
  return new Promise((res) => {
    if (!("speechSynthesis" in window) || !text) return res();
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const want = lang() === "hi-IN" ? "hi-IN" : "en-IN";
    const vs = speechSynthesis.getVoices();
    const v = vs.find((v) => v.lang === want) || vs.find((v) => v.lang === "en-IN") || vs.find((v) => v.lang.startsWith("en"));
    if (v) u.voice = v; u.lang = v ? v.lang : "en-IN"; u.rate = 1;
    u.onend = res; u.onerror = res; speechSynthesis.speak(u);
    setTimeout(res, 12000); // never block the UI if the browser has no voices
  });
}
function pill(text, busy) {
  const p = $("#listenPill");
  if (!text) { p.hidden = true; return; }
  p.hidden = false; p.className = "pill" + (busy ? " busy" : "");
  p.innerHTML = (busy ? "⏳ " : '<span class="dot"></span>') + esc(text);
}

let active = null; // { stop(), btn }
function listen(btn, field, onDone) {
  if (active) { active.stop(); return; }            // second tap = stop
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  if (STT_SERVER && navigator.mediaDevices && window.MediaRecorder) return recordWhisper(btn, field, onDone);
  if (SR) return browserSR(btn, field, onDone);
  toast("Voice input isn't supported in this browser. Use Chrome or Edge, or type instead."); field.focus();
}

function finish(btn, field, onDone) {
  btn.classList.remove("listening", "busy"); active = null; pill("");
  if (onDone && field.value.trim()) onDone(field.value.trim());
}

async function recordWhisper(btn, field, onDone) {
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch { toast("Microphone permission denied."); return; }
  const mime = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "";
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : {});
  const chunks = []; const before = field.value.trim();
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.onstop = async () => {
    stream.getTracks().forEach((t) => t.stop());
    btn.classList.remove("listening"); btn.classList.add("busy"); pill("Transcribing...", true);
    try {
      const fd = new FormData(); fd.append("audio", new Blob(chunks, { type: rec.mimeType || "audio/webm" }), "speech.webm");
      const r = await fetch("/api/transcribe?language=" + (lang() === "hi-IN" ? "hi" : ""), { method: "POST", body: fd });
      if (!r.ok) throw new Error(r.status);
      const { text } = await r.json();
      if (!text) toast("Didn't catch that, please try again.");
      field.value = (before ? before + " " : "") + (text || "");
    } catch {
      toast("Server transcription failed. Switching to browser voice.");
      STT_SERVER = false;
    }
    finish(btn, field, onDone);
  };
  active = { stop: () => rec.state !== "inactive" && rec.stop(), btn };
  btn.classList.add("listening"); pill("Listening... tap the mic again to stop");
  rec.start();
  setTimeout(() => active && active.btn === btn && active.stop(), 60000); // safety stop at 60 s
}

function browserSR(btn, field, onDone) {
  const rec = new SR(); rec.lang = lang(); rec.interimResults = true; rec.continuous = true;
  const start = field.value ? field.value.trim() + " " : ""; let finalText = "";
  rec.onresult = (e) => {
    let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const t = e.results[i][0].transcript;
      if (e.results[i].isFinal) finalText += t + " "; else interim += t;
    }
    field.value = start + finalText + interim;
  };
  rec.onerror = (e) => { if (e.error !== "aborted" && e.error !== "no-speech") toast("Didn't catch that, please try again (" + e.error + ")."); };
  rec.onend = () => finish(btn, field, onDone);
  active = { stop: () => rec.stop(), btn };
  btn.classList.add("listening"); pill("Listening... tap the mic again to stop");
  rec.start();
}

function wireMic(btn) {
  btn.addEventListener("click", () => {
    const field = document.getElementById(btn.dataset.target), auto = btn.dataset.auto;
    if (!active && (auto === "filter" || auto === "log" || auto === "cmd")) field.value = "";
    listen(btn, field, auto === "filter" || auto === "cmd" ? handleCommand : auto === "log" ? addLog : null);
  });
}
// Clear button next to every voice field (fix misheard transcripts; the field itself is editable)
function addClear(row) {
  const field = row.querySelector("textarea, input");
  if (!field || row.querySelector(".clearbtn")) return;
  const b = document.createElement("button"); b.className = "clearbtn"; b.type = "button"; b.textContent = "✕ Clear";
  b.title = "Clear the text. You can also click into the text to edit it.";
  b.onclick = () => { field.value = ""; field.focus(); };
  row.appendChild(b);
}
document.querySelectorAll(".mic[data-target]").forEach(wireMic);
document.querySelectorAll(".mic-row").forEach(addClear);

// ---------- tabs ----------
function showTab(id) {
  document.querySelectorAll("nav button").forEach((b) => b.classList.toggle("active", b.dataset.tab === id));
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.id === id));
  window.scrollTo(0, 0);
}
document.querySelectorAll("nav button").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));

// ---------- status ----------
api("/api/status").then((s) => {
  STT_SERVER = !!s.stt;
  $("#banner").textContent = (s.stt ? "✅ " : "🎙 ") + s.message +
    (!s.stt && !SR ? " · For voice, open in Chrome or Edge." : "");
}).catch(() => { $("#banner").textContent = "🎙 Free mode: browser voice"; });

// ---------- profile ----------
const DEMO = "Hi, my name is Priya. I am a final year ECE student from Patna. I know Python and embedded C, " +
  "and I did a project on ESP32 smart energy meter with IoT. I also know digital electronics basics. " +
  "Mujhe government exams bhi dekhne hai and private company jobs bhi, both are fine. " +
  "I prefer Hyderabad or Bengaluru. I have about 10 days before my next application deadline.";
$("#btnDemo").onclick = () => { $("#profileText").value = DEMO; buildProfile(); };
$("#btnProfile").onclick = buildProfile;

async function buildProfile() {
  const text = $("#profileText").value.trim();
  if (!text) { toast("Speak or type something about yourself first."); return; }
  pill("Building your profile...", true);
  try {
    state.profile = await api("/api/profile", { text });
    state.matches = await api("/api/match", { profile: state.profile });
  } catch { pill(""); toast("Something went wrong. Please try again."); return; }
  pill("");
  save("raah_profile", state.profile);
  renderProfile(); renderOpps(); renderPrepHome(); renderToday();
  const p = state.profile, g = state.matches.filter((m) => m.fit === "green").length,
        o = state.matches.filter((m) => m.fit === "orange").length;
  const who = [p.year, p.branch].filter(Boolean).join(" ");
  const sk = (p.skills || []).slice(0, 3).join(", ");
  let msg = `Got it${p.name ? ", " + p.name : ""}. ` + (who ? `You are a ${who} student. ` : "") +
    (sk ? `Your skills include ${sk}. ` : "") + `I found ${g} strong matches and ${o} partial matches.`;
  if (!(p.skills || []).length) msg += " Tell me your skills and projects for better matches.";
  else if (p.skills_assumed) msg += " I assumed common skills for your branch. Tell me your real skills to improve this.";
  toast(`Profile ready: ${g} green, ${o} orange matches`);
  await speak(msg);
}
function renderProfile() {
  const p = state.profile, chips = (a) => (a && a.length ? a.map((x) => `<span class="chip">${esc(x)}</span>`).join("") : "<i>-</i>");
  $("#profileCards").innerHTML = `
    <div class="pcard"><b>Name</b>${esc(p.name) || "-"}</div>
    <div class="pcard"><b>Branch / year</b>${esc(p.branch) || "-"} · ${esc(p.year) || "-"}</div>
    <div class="pcard"><b>Looking for</b>${esc(p.sector)}</div>
    <div class="pcard"><b>Timeline</b>${esc(p.timeline) || "-"}</div>
    <div class="pcard"><b>Skills</b>${chips(p.skills)}${p.skills_assumed ? '<div class="note">Assumed from your branch. Say your real skills to improve matches.</div>' : ""}</div>
    <div class="pcard"><b>Projects</b>${chips(p.projects)}</div>
    <div class="pcard"><b>Locations</b>${chips(p.locations)}</div>
    <div class="pcard"><button class="primary small" onclick="showTab('opps')">See opportunities →</button></div>`;
}

// ---------- opportunities ----------
state.all = [];
api("/api/opportunities").then((o) => { state.all = o; fillRolePicker(); renderPrepHome(); }).catch(() => {});
["#fType", "#fFit", "#fRegion"].forEach((x) => $(x).addEventListener("change", renderOpps));
$("#btnClear").onclick = () => { $("#fType").value = $("#fFit").value = $("#fRegion").value = ""; $("#filterText").value = ""; renderOpps(); };
$("#filterText").addEventListener("keydown", (e) => { if (e.key === "Enter") handleCommand(e.target.value); });
$("#cmdText").addEventListener("keydown", (e) => { if (e.key === "Enter") handleCommand(e.target.value); });

const oppById = (id) => state.matches.find((m) => m.id === id) || state.all.find((m) => m.id === id);
const urgency = (d) => d < 0 ? ["u3", "Closed"] : d <= 7 ? ["u3", `Urgent · ${d} days left`] : d <= 21 ? ["u2", `Soon · ${d} days left`] : ["u1", `${d} days left`];
const linksHtml = (links) => `<div class="links">${(links || []).map((l) =>
  `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)} ↗</a>`).join("")}</div>`;

// Voice/typed commands: jump to interview prep or sprint for a role, or filter the list
const ALIASES = { "bel-pe": ["bel", "bharat electronics"], "drdo-ceptam": ["drdo", "ceptam"], "isro-sc": ["isro"],
  gate: ["gate"], "ssc-je": ["ssc"], "rrb-je": ["rrb", "railway"], "ntpc-et": ["ntpc"], "ibps-it": ["ibps", "bank"],
  "bpsc-ae": ["bpsc", "bihar"], "tspsc-ae": ["tspsc", "tgpsc", "telangana"], "embedded-eng": ["embedded", "firmware"],
  "edge-ai": ["edge ai", "edge"], "vlsi-verif": ["vlsi", "verification"], "data-analyst": ["data analyst", "analyst"],
  "iot-dev": ["iot"], "ml-eng": ["ml engineer", "machine learning"], "sde-1": ["sde", "software engineer"],
  "pcb-design": ["pcb", "hardware"], "web-dev": ["frontend", "web"], "tech-support": ["network", "support"] };
function findOpp(t) {
  let best = null, bestLen = 0;
  for (const [id, words] of Object.entries(ALIASES))
    for (const w of words) if (new RegExp("\\b" + w + "\\b").test(t) && w.length > bestLen) { best = id; bestLen = w.length; }
  return best;
}
function handleCommand(text) {
  const t = (text || "").toLowerCase();
  if (!t.trim()) return;
  const id = findOpp(t);
  if (id && /interview|prepare|prep|practice|practise|mock/.test(t)) { openPrep(id); return; }
  if (id && /sprint|plan/.test(t)) {
    if (!state.profile) { toast("Build your profile first."); showTab("profile"); speak("Please build your profile first."); return; }
    planSprint(id); return;
  }
  if (/dashboard|today|home/.test(t)) { showTab("today"); renderToday(); return; }
  if (/interview|mock/.test(t)) { showTab("interview"); renderPrepHome(); speak("Pick a role to practise."); return; }
  voiceFilter(t);
}
function voiceFilter(text) {
  const t = text.toLowerCase();
  $("#fFit").value = /green/.test(t) ? "green" : /orange|partial/.test(t) ? "orange" : /\bred\b/.test(t) ? "red" : "";
  $("#fType").value = /government|govt|sarkari|psu|exam/.test(t) ? "government" : /private|company|startup/.test(t) ? "private" : "";
  $("#fRegion").value = /south|hyderabad|bengaluru|bangalore|chennai/.test(t) ? "south" : /north|delhi|noida/.test(t) ? "north"
    : /east|bihar|patna|kolkata/.test(t) ? "east" : /west|pune|mumbai/.test(t) ? "west" : "";
  showTab("opps"); renderOpps();
  if (!state.matches.length) { speak("Build your profile first, then I can filter your matches."); return; }
  speak(`Showing ${filtered().length} opportunities.`);
}
function filtered() {
  const ty = $("#fType").value, fi = $("#fFit").value, re = $("#fRegion").value;
  return state.matches.filter((m) => (!ty || m.type === ty) && (!fi || m.fit === fi) && (!re || m.region === re || m.region === "all"));
}
function renderOpps() {
  if (!state.matches.length) { $("#summary").innerHTML = ""; $("#oppList").innerHTML = `<p class="hint">Build your profile first (tab 1): speak, upload a resume, or use the demo.</p>`; return; }
  const c = (f) => state.matches.filter((m) => m.fit === f).length;
  $("#summary").innerHTML = `<span>🟢 ${c("green")} strong</span><span>🟠 ${c("orange")} partial</span><span>🔴 ${c("red")} not now</span>`;
  $("#oppList").innerHTML = filtered().map((m) => { const [uc, ut] = urgency(m.days_left); return `
    <div class="opp ${m.fit}">
      <h3>${esc(m.title)} <span class="badge ${m.fit}">${m.fit}</span></h3>
      <div class="meta">${esc(m.org)} · ${m.type === "government" ? "Government" : "Private"} · ${esc(m.location)} ·
        Deadline ${esc(m.deadline)} <span class="urg ${uc}">${ut}</span></div>
      <div class="reason">${esc(m.description)} ${esc(m.reason)}</div>
      ${linksHtml(m.links)}
      <div class="row">
        <button class="primary small" onclick="openPrep('${m.id}')">🎤 Prepare &amp; mock interview</button>
        ${m.fit === "orange" ? `<button class="ghost small" onclick="planSprint('${m.id}')">Plan sprint</button>` : ""}
      </div>
    </div>`; }).join("") || `<p class="hint">No matches for this filter.</p>`;
}

// ---------- sprint ----------
async function planSprint(id) {
  const s = await api("/api/sprint", { profile: state.profile, opp_id: id });
  const key = "raah_sprint_" + id, done = load(key, []);
  $("#sprintBox").innerHTML = `<div class="plan">
    <h3>${esc(s.opp)} - ${s.days}-day plan</h3>
    <div class="progress"><div id="prog"></div></div>
    ${s.plan.map((d) => `<label class="day ${done.includes(d.day) ? "done" : ""}" data-day="${d.day}">
       <input type="checkbox" ${done.includes(d.day) ? "checked" : ""}> <span><b>Day ${d.day}:</b> ${esc(d.task)}</span></label>`).join("")}
    <div class="bullet"><b>Suggested resume bullet:</b><br>${esc(s.resume_bullet)}</div>
    <div class="mic-row small" style="margin-top:14px"><button class="mic" id="sprintMic">🎤</button>
      <input id="sprintText" placeholder='Say "finished day 2"'></div></div>`;
  addClear($("#sprintMic").closest(".mic-row"));
  const update = () => { const d = load(key, []); $("#prog").style.width = (100 * d.length / s.days) + "%";
    document.querySelectorAll(".day").forEach((el) => { const on = d.includes(+el.dataset.day);
      el.classList.toggle("done", on); el.querySelector("input").checked = on; }); };
  document.querySelectorAll(".day input").forEach((cb) => cb.addEventListener("change", () => {
    const day = +cb.closest(".day").dataset.day, d = new Set(load(key, []));
    cb.checked ? d.add(day) : d.delete(day); save(key, [...d]); update(); }));
  $("#sprintMic").onclick = () => listen($("#sprintMic"), $("#sprintText"), (t) => {
    const m = t.toLowerCase().match(/day\s*(\d+)|(\d+)/); if (!m) { toast("Say which day you finished."); return; }
    const day = +(m[1] || m[2]), d = new Set(load(key, [])); d.add(day); save(key, [...d]); update();
    speak(`Great, day ${day} marked done.`); $("#sprintText").value = ""; });
  update(); showTab("sprint");
  speak(`Here is your ${s.days} day plan for ${s.opp}.`);
}

// ---------- interview: prep home, prep screen, rounds ----------
const STEPS = `<ol class="steps">
  <li><b>Pick the role and a focus area:</b> core technical, HR/behavioural, or scenario/troubleshooting.</li>
  <li><b>Answer out loud:</b> tap 🎤, speak, then tap again to stop. Edit or clear the text if it misheard you. The app reads each question and your feedback aloud.</li>
  <li><b>Check your match:</b> see which skills you already have and which are gaps for this role.</li>
  <li><b>Repeat or close the gaps:</b> run another round, or open the Sprint tab for a day-by-day plan.</li></ol>`;
function fillRolePicker() { /* options are built inside renderPrepHome */ }
function renderPrepHome() {
  if (state.iv && state.iv.running) return;
  const list = (state.matches.length ? state.matches : state.all);
  $("#ivBox").innerHTML = `<div class="qbox"><h3>What to do</h3>${STEPS}
    <div class="row"><select id="rolePick">${list.map((o) => `<option value="${o.id}">${esc(o.title)}${o.fit ? " · " + o.fit : ""}</option>`).join("")}</select>
    <button class="primary" id="btnPrep">Prepare</button></div>
    <p class="meta">Tip: say "mock interview for BEL" in the voice command bar at the top.</p></div>`;
  $("#btnPrep").onclick = () => openPrep($("#rolePick").value);
}

async function openPrep(id, focus) {
  const opp = oppById(id); if (!opp) return;
  focus = focus || (state.prep && state.prep.id === id ? state.prep.focus : "core");
  const data = await api("/api/interview/questions", { profile: state.profile || {}, opp_id: id, focus });
  state.prep = { id, focus, opp, data }; state.iv = null;
  const [uc, ut] = urgency(data.days_left);
  const doneKey = "raah_topics_" + id, done = load(doneKey, []);
  const fitTxt = opp.fit ? `<span class="badge ${opp.fit}">${opp.fit}</span>` : "";
  $("#ivBox").innerHTML = `<div class="qbox prep">
    <div class="meta">Interview prep</div>
    <h3>${esc(opp.title)} ${fitTxt}</h3>
    <div class="meta">${esc(opp.org)} · Deadline ${esc(data.deadline)} <span class="urg ${uc}">${ut}</span></div>
    <div class="section"><b>What to do</b>${STEPS}</div>
    <div class="section"><b>1. Choose a focus area</b><div class="focus">
      ${[["core", "Core technical"], ["hr", "HR / behavioural"], ["scenario", "Scenario / troubleshooting"]].map(([v, l]) =>
        `<label class="${v === focus ? "on" : ""}"><input type="radio" name="focus" value="${v}" ${v === focus ? "checked" : ""}>${l}</label>`).join("")}
    </div></div>
    <div class="section"><b>3. Your skill match</b>
      ${state.profile ? "" : `<div class="note">Build your profile first to see your real match.</div>`}
      <div>${data.matched.map((x) => `<span class="chip ok">✓ ${esc(x)}</span>`).join("")}
           ${data.gaps.map((x) => `<span class="chip gap">✗ ${esc(x)}</span>`).join("")}</div></div>
    <div class="section topics"><b>Key topics to revise</b>
      ${data.topics.map((t, i) => `<label><input type="checkbox" data-i="${i}" ${done.includes(i) ? "checked" : ""}>${esc(t)}</label>`).join("")}</div>
    <div class="section"><b>Where to check officially</b>${linksHtml(data.links)}
      <div class="meta">Listings are sample data for this prototype. Always confirm dates and eligibility on the official site.</div></div>
    <div class="row section">
      <button class="primary" id="btnStart">🎤 2. Start ${data.questions.length}-question round</button>
      <button class="ghost" id="btnRead">🔊 Read aloud</button>
      <button class="ghost" id="btnCopy">📋 Copy prep summary</button>
      ${opp.fit === "orange" || data.gaps.length ? `<button class="ghost" id="btnSprint">4. Plan sprint</button>` : ""}
    </div></div>`;
  document.querySelectorAll('input[name="focus"]').forEach((r) => r.onchange = () => openPrep(id, r.value));
  document.querySelectorAll(".topics input").forEach((cb) => cb.onchange = () => {
    const d = new Set(load(doneKey, [])); cb.checked ? d.add(+cb.dataset.i) : d.delete(+cb.dataset.i); save(doneKey, [...d]); });
  $("#btnStart").onclick = () => startRound();
  $("#btnRead").onclick = () => speak(prepSummary(true));
  $("#btnCopy").onclick = async () => { try { await navigator.clipboard.writeText(prepSummary()); toast("Prep summary copied."); }
    catch { toast("Copy not allowed here. Select the text manually."); } };
  if ($("#btnSprint")) $("#btnSprint").onclick = () => state.profile ? planSprint(id) : (toast("Build your profile first."), showTab("profile"));
  showTab("interview");
  speak(`Interview prep for ${opp.title}. ${ut}. ${data.gaps.length ? "Focus on " + data.gaps.slice(0, 2).join(" and ") + "." : "You match the key skills."} Tap start when ready.`);
}
function prepSummary(spoken) {
  const { opp, data } = state.prep;
  if (spoken) return `${opp.title} at ${opp.org}. Deadline ${data.deadline}, ${data.days_left} days left. Revise: ${data.topics.join(", ")}. ` +
    (data.gaps.length ? `Your gaps: ${data.gaps.join(", ")}.` : "No major skill gaps.");
  return [`Raah prep summary: ${opp.title} (${opp.org})`, `Deadline: ${data.deadline} (${data.days_left} days left)`,
    `Matched skills: ${data.matched.join(", ") || "-"}`, `Gaps: ${data.gaps.join(", ") || "-"}`,
    `Topics to revise: ${data.topics.join("; ")}`, `Practice questions:`, ...data.questions.map((q, i) => `  ${i + 1}. ${q.q}`),
    `Official links:`, ...data.links.map((l) => `  - ${l.label}: ${l.url}`), `(Sample listing - verify on the official site.)`].join("\n");
}

function startRound() {
  const { id, opp, data, focus } = state.prep;
  state.iv = { id, opp, focus, questions: data.questions, i: 0, results: [], running: true };
  askQuestion();
}
// kept for older buttons
function startInterview(id) { openPrep(id); }

async function askQuestion() {
  const iv = state.iv, q = iv.questions[iv.i];
  $("#ivBox").innerHTML = `<div class="qbox">
    <div class="meta">${esc(iv.opp.title)} · ${esc({ core: "Core technical", hr: "HR / behavioural", scenario: "Scenario" }[iv.focus])} · Question ${iv.i + 1} of ${iv.questions.length}</div>
    <div class="q">${esc(q.q)}</div>
    <div class="mic-row"><button class="mic" id="ivMic">🎤</button>
      <textarea id="ivAns" placeholder="Tap the mic and answer out loud... (you can edit the text)"></textarea></div>
    <div class="row"><button class="ghost" id="ivRepeat">🔊 Repeat question</button>
      <button class="primary" id="ivSubmit">Submit answer</button>
      <button class="ghost" id="ivBack">← Back to prep</button></div>
    <div id="ivFb"></div></div>`;
  $("#ivMic").onclick = () => listen($("#ivMic"), $("#ivAns"));
  addClear($("#ivMic").closest(".mic-row"));
  $("#ivRepeat").onclick = () => speak(q.q);
  $("#ivSubmit").onclick = submitAnswer;
  $("#ivBack").onclick = () => { state.iv = null; openPrep(iv.id, iv.focus); };
  showTab("interview");
  await speak(q.q);
}
async function submitAnswer() {
  if (active) active.stop();
  const iv = state.iv, q = iv.questions[iv.i], answer = $("#ivAns").value.trim();
  if (!answer) { toast("Answer by voice (or type) first."); return; }
  const fb = await api("/api/interview/feedback", { opp_id: iv.id, question: q.q, answer, keys: q.keys || [], sample: q.sample || "" });
  iv.results.push(fb);
  const last = iv.i === iv.questions.length - 1;
  $("#ivFb").innerHTML = `<div class="fb">
    <div class="scores">Content <span>${fb.content}/5</span> · Clarity <span>${fb.clarity}/5</span></div>
    <p><b>What went well:</b> ${fb.good.map(esc).join(" ")}</p><p><b>What to add:</b> ${fb.improve.map(esc).join(" ")}</p>
    <p><b>Sample strong answer:</b> ${esc(fb.sample)}</p>
    <div class="row"><button class="ghost small" id="ivHear">🔊 Hear sample answer</button>
    <button class="primary" id="ivNext">${last ? "See summary" : "Next question →"}</button></div></div>`;
  $("#ivSubmit").disabled = true;
  $("#ivHear").onclick = () => speak(fb.sample);
  $("#ivNext").onclick = () => { if (last) summary(); else { iv.i++; askQuestion(); } };
  speak(`Content ${fb.content} out of 5, clarity ${fb.clarity} out of 5. ${fb.improve[0] || ""}`);
}
function summary() {
  const iv = state.iv, n = iv.results.length;
  const c = (iv.results.reduce((a, r) => a + r.content, 0) / n).toFixed(1);
  const cl = (iv.results.reduce((a, r) => a + r.clarity, 0) / n).toFixed(1);
  let fit = iv.opp.fit || "orange", note = iv.opp.fit ? "Your fit stays " + fit + "." : "";
  if (fit === "orange" && c >= 4) { fit = "green"; note = "Strong answers: fit upgraded from Orange to Green!"; }
  if (fit === "green" && c < 2.5) { note = "Green on paper, but practise more before applying."; }
  const top = [...new Set(iv.results.flatMap((r) => r.improve))].slice(0, 3);
  iv.running = false;
  $("#ivBox").innerHTML = `<div class="qbox"><h3>Round summary · ${esc(iv.opp.title)}</h3>
    <div class="scores">Avg content <span>${c}/5</span> · Avg clarity <span>${cl}/5</span></div>
    ${iv.opp.fit ? `<p><span class="badge ${fit}">${fit}</span> ${esc(note)}</p>` : ""}
    <p><b>Top things to work on:</b></p><ul>${top.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
    <div class="row"><button class="primary" id="sAgain">Another round</button>
    <button class="ghost" id="sFocus">Try another focus area</button>
    <button class="ghost" id="sSprint">Go to Sprint</button></div></div>`;
  $("#sAgain").onclick = () => openPrep(iv.id, iv.focus);
  $("#sFocus").onclick = () => openPrep(iv.id, iv.focus === "core" ? "hr" : iv.focus === "hr" ? "scenario" : "core");
  $("#sSprint").onclick = () => state.profile ? planSprint(iv.id) : (toast("Build your profile first."), showTab("profile"));
  state.logs.unshift({ text: `Mock interview: ${iv.opp.title} (${iv.focus}, content ${c}/5)`, tag: "learned", logged_at: new Date().toISOString().slice(0, 16) });
  save("raah_logs", state.logs); renderLogs();
  speak(`Round done. Average content ${c}, clarity ${cl}. ${note}`);
}

// ---------- resume (demo) ----------
async function useResume(file, demo) {
  pill("Reading your resume...", true);
  try {
    const fd = new FormData(); if (file) fd.append("file", file);
    const r = await fetch("/api/resume" + (demo ? "?demo=true" : ""), { method: "POST", body: fd });
    if (!r.ok) throw new Error((await r.json()).detail || r.status);
    const res = await r.json(); pill("");
    const p = res.profile, old = state.profile;
    if (old) { // merge with the spoken profile
      p.skills = [...new Set([...(old.skills || []), ...(p.skills || [])])].sort();
      p.projects = [...new Set([...(old.projects || []), ...(p.projects || [])])];
      ["name", "branch", "year", "timeline"].forEach((k) => { if (!p[k]) p[k] = old[k]; });
    }
    p.skills_assumed = false;
    state.profile = p;
    $("#resumeInfo").textContent = `✓ Read ${res.source} (${res.chars} characters). Profile updated.`;
    state.matches = await api("/api/match", { profile: p });
    save("raah_profile", p); save("raah_resume", res.source);
    renderProfile(); renderOpps(); renderPrepHome(); renderToday();
    const g = state.matches.filter((m) => m.fit === "green").length;
    speak(`Resume read. I found ${p.skills.length} skills and ${g} strong matches.`);
  } catch (e) { pill(""); toast(String(e.message || e)); }
}
$("#resumeFile").onchange = (e) => e.target.files[0] && useResume(e.target.files[0], false);
$("#btnDemoResume").onclick = () => useResume(null, true);

// ---------- TODAY: personal dashboard ----------
state.apps = load("raah_apps", {});           // id -> {status, date, asked:[], weak:[]}
const todayKey = () => new Date().toISOString().slice(0, 10);
const saveApps = () => save("raah_apps", state.apps);
function setStatus(id, status) {
  state.apps[id] = { ...(state.apps[id] || {}), status, date: todayKey() };
  saveApps();
  const o = oppById(id);
  if (status === "Applied") { state.logs.unshift({ text: `Applied manually: ${o.title}`, tag: "applied", logged_at: new Date().toISOString().slice(0, 16) }); save("raah_logs", state.logs); renderLogs(); }
  renderToday();
}
function openApply(id) {
  const o = oppById(id), link = (o.links || [])[0];
  if (link) window.open(link.url, "_blank", "noopener");
  if (!state.apps[id]) { state.apps[id] = { status: "Saved", date: todayKey() }; saveApps(); }
  toast("Opened the official page. Apply there yourself, then tap \"I applied\".");
  renderToday();
}
function streak() {
  const days = new Set(state.logs.map((l) => (l.logged_at || "").slice(0, 10)));
  let n = 0; const d = new Date();
  while (days.has(d.toISOString().slice(0, 10))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function dailyTasks() {
  const pool = state.matches.filter((m) => m.fit !== "red" && m.days_left >= 0 && !(state.apps[m.id] && state.apps[m.id].status !== "Saved"))
    .sort((a, b) => a.days_left - b.days_left);
  const first = pool[0], gapOpp = state.matches.find((m) => m.fit === "orange");
  return [
    first ? { id: "apply", text: `Apply to ${first.title} (${first.days_left} days left)`, go: () => openApply(first.id) } :
            { id: "apply", text: "Review your saved applications", go: () => {} },
    gapOpp ? { id: "learn", text: `Revise "${gapOpp.gaps[0] || gapOpp.topics[0]}" for ${gapOpp.title}`, go: () => openPrep(gapOpp.id) } :
             { id: "learn", text: "Revise one key topic", go: () => showTab("interview") },
    { id: "mock", text: "Do one 5-question voice mock round", go: () => openPrep((first || state.matches[0]).id) },
  ];
}
function renderToday() {
  const box = $("#todayBox"); if (!box) return;
  const dateStr = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
  if (!state.profile) {
    box.innerHTML = `<div class="panel"><h3>👋 Welcome to Raah · ${esc(dateStr)}</h3>
      <p>This is your personal dashboard. Set up your profile once and every day you'll see suitable openings, your tasks and your interview progress.</p>
      <div class="row"><button class="primary" onclick="showTab('profile')">🎤 Speak my profile</button>
      <button class="ghost" onclick="useResume(null,true)">📄 Use demo resume</button>
      <button class="ghost" onclick="$('#profileText').value=DEMO;showTab('profile');buildProfile()">Use demo student</button></div>
      <div class="section"><b>Connected</b>${connHtml()}</div></div>`;
    return;
  }
  const p = state.profile, apps = state.apps;
  const applied = Object.values(apps).filter((a) => ["Applied", "Interview", "Offer"].includes(a.status)).length;
  const interviews = Object.values(apps).filter((a) => a.status === "Interview").length;
  const mocks = state.logs.filter((l) => /^Mock interview/.test(l.text)).length;
  const openings = state.matches.filter((m) => m.fit !== "red" && m.days_left >= 0 && !apps[m.id])
    .sort((a, b) => (a.fit === b.fit ? 0 : a.fit === "green" ? -1 : 1) || a.days_left - b.days_left).slice(0, 5);
  const tKey = "raah_tasks_" + todayKey(), tDone = load(tKey, []), tasks = dailyTasks();
  const tracked = Object.entries(apps).map(([id, a]) => ({ id, a, o: oppById(id) })).filter((x) => x.o);
  const upcoming = state.matches.filter((m) => m.fit !== "red" && m.days_left >= 0).sort((a, b) => a.days_left - b.days_left).slice(0, 3);
  box.innerHTML = `
    <div class="hello"><div><h2>Good ${new Date().getHours() < 12 ? "morning" : new Date().getHours() < 17 ? "afternoon" : "evening"}${p.name ? ", " + esc(p.name) : ""} 👋</h2>
      <div class="meta">${esc(dateStr)} · ${esc([p.year, p.branch].filter(Boolean).join(" ")) || "Your profile"}</div></div>
      <button class="ghost small" id="tRead">🔊 Read my day</button></div>
    <div class="stats">
      <div class="stat"><b>${applied}</b><span>Applied</span></div>
      <div class="stat"><b>${interviews}</b><span>Interviews</span></div>
      <div class="stat"><b>${mocks}</b><span>Mock rounds</span></div>
      <div class="stat"><b>${streak()}🔥</b><span>Day streak</span></div></div>

    <div class="panel"><h3>✅ Today's 3 tasks</h3>
      ${tasks.map((t) => `<label class="task ${tDone.includes(t.id) ? "done" : ""}"><input type="checkbox" data-t="${t.id}" ${tDone.includes(t.id) ? "checked" : ""}>
        <span>${esc(t.text)}</span> <button class="ghost small" data-go="${t.id}" style="margin-left:auto">Go</button></label>`).join("")}</div>

    <div class="panel"><h3>💼 Today's openings for you <span class="meta">You apply yourself; Raah never auto-applies</span></h3>
      ${openings.map((m) => { const [uc, ut] = urgency(m.days_left); return `<div class="orow">
        <div class="t"><b>${esc(m.title)} <span class="badge ${m.fit}">${m.fit}</span></b>
          <span class="meta">${esc(m.org)} · ${esc(m.location)}</span> <span class="urg ${uc}">${ut}</span></div>
        <button class="primary small" onclick="openApply('${m.id}')">Apply manually ↗</button>
        <button class="ghost small" onclick="openPrep('${m.id}')">Prepare</button></div>`; }).join("") ||
        `<p class="meta">You've acted on all your matches. 🎉 Check the Opportunities tab for more.</p>`}
      <p class="meta">Sample listings for this prototype. "Apply manually" opens the official or search page.</p></div>

    <div class="panel"><h3>📋 My applications</h3>
      ${tracked.length ? tracked.map(({ id, a, o }) => `<div class="orow">
        <div class="t"><b>${esc(o.title)}</b><span class="meta">${esc(o.org)} · updated ${esc(a.date)}</span>
          ${(a.asked || []).length ? `<div class="qasked"><b>They asked:</b> ${a.asked.map(esc).join("; ")}${(a.weak || []).length ? `<br><b>Weak areas:</b> ${a.weak.map(esc).join("; ")}` : ""}</div>` : ""}</div>
        <span class="status ${a.status}">${a.status}</span>
        ${a.status === "Saved" ? `<button class="primary small" onclick="setStatus('${id}','Applied')">✓ I applied</button>` : ""}
        <select class="mini" onchange="setStatus('${id}', this.value)">${["Saved", "Applied", "Interview", "Offer", "Rejected"].map((s) =>
          `<option ${s === a.status ? "selected" : ""}>${s}</option>`).join("")}</select>
        <button class="ghost small" onclick="openPrep('${id}')">Prepare</button></div>`).join("") :
        `<p class="meta">Nothing tracked yet. Tap "Apply manually" on an opening to start.</p>`}</div>

    <div class="panel"><h3>🎙 Interview debrief</h3>
      <p class="meta">Had an interview today? Just say it, e.g. "Today I had my first interview with BEL. They asked about ADC and interrupts. I was weak on RTOS."</p>
      <div class="mic-row small"><button class="mic" id="dbMic">🎤</button><textarea id="dbText" style="min-height:70px" placeholder="Speak your debrief..."></textarea></div>
      <div class="row"><button class="primary" id="dbSave">Save debrief</button></div><div id="dbOut"></div></div>

    <div class="panel"><h3>⏰ Upcoming deadlines</h3>
      ${upcoming.map((m) => { const [uc, ut] = urgency(m.days_left); return `<div class="orow"><div class="t"><b>${esc(m.title)}</b><span class="meta">${esc(m.deadline)}</span></div><span class="urg ${uc}">${ut}</span></div>`; }).join("")}</div>

    <div class="panel"><h3>🔗 Connected accounts</h3>${connHtml()}
      <p class="meta">GitHub and LinkedIn will auto-update your skills and projects (coming soon).</p></div>`;
  box.querySelectorAll(".task input").forEach((cb) => cb.onchange = () => {
    const d = new Set(load(tKey, [])); cb.checked ? d.add(cb.dataset.t) : d.delete(cb.dataset.t); save(tKey, [...d]); renderToday(); });
  box.querySelectorAll("[data-go]").forEach((b) => b.onclick = (e) => { e.preventDefault(); tasks.find((t) => t.id === b.dataset.go).go(); });
  $("#dbMic").onclick = () => listen($("#dbMic"), $("#dbText"));
  addClear($("#dbMic").closest(".mic-row"));
  $("#dbSave").onclick = () => saveDebrief($("#dbText").value.trim());
  $("#tRead").onclick = () => speak(`${p.name ? "Hi " + p.name + ". " : ""}You have ${openings.length} suitable openings today. ` +
    (openings[0] ? `Top one: ${openings[0].title}, ${openings[0].days_left} days left. ` : "") +
    `Your tasks: ${tasks.map((t) => t.text).join(". ")}.`);
}
function connHtml() {
  const res = load("raah_resume", "");
  return `<div class="conn"><span class="on">🎤 Voice ✓</span><span class="${res ? "on" : ""}">📄 Resume ${res ? "✓" : "· not added"}</span>
    <span>🐙 GitHub · coming soon</span><span>💼 LinkedIn · coming soon</span></div>`;
}
async function saveDebrief(text) {
  if (!text) { toast("Speak or type your debrief first."); return; }
  const t = text.toLowerCase(), id = findOpp(t);
  const grab = (re) => { const m = text.match(re); return m ? m[1].split(/,| and /i).map((x) => x.trim().replace(/\.$/, "")).filter((x) => x.length > 1) : []; };
  const asked = grab(/asked (?:me )?(?:about )?([^.]+)/i), weak = grab(/(?:weak (?:on|in|at)|struggled (?:with|on)|couldn'?t answer|could not answer)\s+([^.]+)/i);
  const e = await api("/api/log", { text }); state.logs.unshift({ ...e, tag: "interview" }); save("raah_logs", state.logs); renderLogs();
  let msg;
  if (id) {
    state.apps[id] = { ...(state.apps[id] || {}), status: "Interview", date: todayKey(),
      asked: [...new Set([...(state.apps[id]?.asked || []), ...asked])], weak: [...new Set([...(state.apps[id]?.weak || []), ...weak])] };
    saveApps();
    const o = oppById(id);
    msg = `Saved your interview with ${o.org}.` + (weak.length ? ` Next, practise ${weak.join(" and ")}.` : asked.length ? ` Next, practise ${asked[0]}.` : "");
  } else msg = "Saved your debrief. Mention the company name (for example BEL or DRDO) to link it to an application.";
  renderToday();
  $("#dbOut").innerHTML = `<div class="fb">${esc(msg)} ${id ? `<button class="primary small" onclick="openPrep('${id}')">Practise now</button>` : ""}</div>`;
  speak(msg);
}

// ---------- daily log ----------
$("#btnLog").onclick = () => addLog($("#logText").value.trim());
async function addLog(text) {
  if (!text) return;
  const e = await api("/api/log", { text }); state.logs.unshift(e); save("raah_logs", state.logs);
  $("#logText").value = ""; renderLogs(); renderToday();
  speak(`Logged as ${e.tag}${e.when ? ", " + e.when : ""}.`);
}
function renderLogs() {
  const c = (t) => state.logs.filter((l) => l.tag === t).length;
  $("#logStats").innerHTML = `<span>✅ Applied: ${state.logs.filter((l) => l.tag === "applied").reduce((a, l) => a + (l.count || 1), 0)}</span>
    <span>🗓 Interviews: ${c("interview")}</span><span>📘 Learning: ${c("learned")}</span>`;
  $("#logList").innerHTML = state.logs.map((l) => `<li><span class="tag ${l.tag}">${l.tag}</span>
    <span>${esc(l.text)}${l.when ? ` <i class="meta">(${esc(l.when)})</i>` : ""}</span>
    <span class="meta" style="margin-left:auto">${esc((l.logged_at || "").replace("T", " "))}</span></li>`).join("");
}
renderLogs(); renderOpps(); renderToday();
(async () => {   // restore saved profile -> dashboard ready on every visit
  const saved = load("raah_profile", null);
  if (!saved) return;
  state.profile = saved;
  try { state.matches = await api("/api/match", { profile: saved }); } catch { return; }
  renderProfile(); renderOpps(); renderPrepHome(); renderToday();
})();
if ("speechSynthesis" in window) speechSynthesis.onvoiceschanged = () => {};

$("#resetDemo").onclick = (e) => { e.preventDefault();
  try { Object.keys(localStorage).filter((k) => k.startsWith("raah_")).forEach((k) => localStorage.removeItem(k)); } catch {}
  location.reload(); };
