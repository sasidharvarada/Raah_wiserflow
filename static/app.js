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
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
function speak(text) {
  return new Promise((res) => {
    if (!("speechSynthesis" in window)) return res();
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const v = speechSynthesis.getVoices().find((v) => v.lang === "en-IN") ||
              speechSynthesis.getVoices().find((v) => v.lang.startsWith("en"));
    if (v) u.voice = v; u.lang = "en-IN"; u.rate = 1;
    u.onend = res; u.onerror = res; speechSynthesis.speak(u);
  });
}
let active = null;
function listen(btn, field, onDone) {
  if (!SR) { toast("Voice not supported in this browser - use Chrome/Edge, or type instead."); field.focus(); return; }
  if (active) { active.stop(); return; }
  const rec = new SR(); rec.lang = "en-IN"; rec.interimResults = true; rec.continuous = true;
  const start = field.value ? field.value.trim() + " " : "";
  let finalText = "";
  rec.onresult = (e) => {
    let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const t = e.results[i][0].transcript;
      if (e.results[i].isFinal) finalText += t + " "; else interim += t;
    }
    field.value = start + finalText + interim;
  };
  rec.onerror = (e) => { if (e.error !== "aborted") toast("Didn't catch that, please try again (" + e.error + ")."); };
  rec.onend = () => { btn.classList.remove("listening"); active = null; if (onDone && field.value.trim()) onDone(field.value.trim()); };
  btn.classList.add("listening"); active = rec; rec.start();
}
document.querySelectorAll(".mic[data-target]").forEach((btn) => btn.addEventListener("click", () => {
  const field = document.getElementById(btn.dataset.target);
  const auto = btn.dataset.auto;
  if (auto === "filter") field.value = "";
  if (auto === "log") field.value = "";
  listen(btn, field, auto === "filter" ? voiceFilter : auto === "log" ? addLog : null);
}));

// ---------- tabs ----------
function showTab(id) {
  document.querySelectorAll("nav button").forEach((b) => b.classList.toggle("active", b.dataset.tab === id));
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.id === id));
  window.scrollTo(0, 0);
}
document.querySelectorAll("nav button").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));

// ---------- status ----------
api("/api/status").then((s) => { const b = $("#banner"); b.textContent = (s.llm ? "✅ " : "ℹ️ ") + s.message +
  (SR ? "" : " · This browser has no speech recognition: use Chrome/Edge or type."); if (!s.llm) b.classList.add("warn"); })
  .catch(() => {});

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
  state.profile = await api("/api/profile", { text });
  renderProfile();
  state.matches = await api("/api/match", { profile: state.profile });
  renderOpps();
  const g = state.matches.filter((m) => m.fit === "green").length, o = state.matches.filter((m) => m.fit === "orange").length;
  await speak(`Got it${state.profile.name ? ", " + state.profile.name : ""}. I found ${g} strong matches and ${o} partial matches for you.`);
}
function renderProfile() {
  const p = state.profile, chips = (a) => (a && a.length ? a.map((x) => `<span class="chip">${esc(x)}</span>`).join("") : "<i>-</i>");
  $("#profileCards").innerHTML = `
    <div class="pcard"><b>Name</b>${esc(p.name) || "-"}</div>
    <div class="pcard"><b>Branch / year</b>${esc(p.branch) || "-"} · ${esc(p.year) || "-"}</div>
    <div class="pcard"><b>Looking for</b>${esc(p.sector)}</div>
    <div class="pcard"><b>Timeline</b>${esc(p.timeline) || "-"}</div>
    <div class="pcard"><b>Skills</b>${chips(p.skills)}</div>
    <div class="pcard"><b>Projects</b>${chips(p.projects)}</div>
    <div class="pcard"><b>Locations</b>${chips(p.locations)}</div>
    <div class="pcard"><button class="primary small" onclick="showTab('opps')">See opportunities →</button></div>`;
}

// ---------- opportunities ----------
["#fType", "#fFit", "#fRegion"].forEach((s) => $(s).addEventListener("change", renderOpps));
$("#btnClear").onclick = () => { $("#fType").value = $("#fFit").value = $("#fRegion").value = ""; $("#filterText").value = ""; renderOpps(); };
$("#filterText").addEventListener("keydown", (e) => { if (e.key === "Enter") voiceFilter(e.target.value); });

function voiceFilter(text) {
  const t = text.toLowerCase();
  $("#fFit").value = /green/.test(t) ? "green" : /orange|partial/.test(t) ? "orange" : /red/.test(t) ? "red" : "";
  $("#fType").value = /government|govt|sarkari|psu/.test(t) ? "government" : /private|company|startup/.test(t) ? "private" : "";
  $("#fRegion").value = /south|hyderabad|bengaluru|bangalore|chennai/.test(t) ? "south" : /north|delhi|noida/.test(t) ? "north"
    : /east|bihar|patna|kolkata/.test(t) ? "east" : /west|pune|mumbai/.test(t) ? "west" : "";
  renderOpps();
  const n = filtered().length; speak(`Showing ${n} opportunities.`);
}
function filtered() {
  const ty = $("#fType").value, fi = $("#fFit").value, re = $("#fRegion").value;
  return state.matches.filter((m) => (!ty || m.type === ty) && (!fi || m.fit === fi) && (!re || m.region === re || m.region === "all"));
}
function renderOpps() {
  if (!state.matches.length) { $("#oppList").innerHTML = `<p class="hint">Build your profile first (tab 1).</p>`; return; }
  const c = (f) => state.matches.filter((m) => m.fit === f).length;
  $("#summary").innerHTML = `<span>🟢 ${c("green")} strong</span><span>🟠 ${c("orange")} partial</span><span>🔴 ${c("red")} not now</span>`;
  const list = filtered();
  $("#oppList").innerHTML = list.map((m) => `
    <div class="opp ${m.fit}">
      <h3>${esc(m.title)} <span class="badge ${m.fit}">${m.fit}</span></h3>
      <div class="meta">${esc(m.org)} · ${m.type === "government" ? "Government" : "Private"} · ${esc(m.location)} ·
        Deadline ${esc(m.deadline)} (${m.days_left >= 0 ? m.days_left + " days left" : "closed"})</div>
      <div class="reason">${esc(m.reason)}</div>
      <div class="row">
        ${m.fit === "orange" ? `<button class="primary small" onclick="planSprint('${m.id}')">Plan sprint</button>` : ""}
        ${m.fit !== "red" ? `<button class="ghost small" onclick="startInterview('${m.id}')">🎤 Mock interview</button>` : ""}
      </div>
    </div>`).join("") || `<p class="hint">No matches for this filter.</p>`;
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

// ---------- interview ----------
async function startInterview(id) {
  const opp = state.matches.find((m) => m.id === id);
  const { questions } = await api("/api/interview/questions", { profile: state.profile, opp_id: id });
  state.iv = { id, opp, questions, i: 0, results: [] };
  showTab("interview"); askQuestion();
}
async function askQuestion() {
  const iv = state.iv, q = iv.questions[iv.i];
  $("#ivBox").innerHTML = `<div class="qbox">
    <div class="meta">${esc(iv.opp.title)} · Question ${iv.i + 1} of ${iv.questions.length}</div>
    <div class="q">${esc(q)}</div>
    <div class="mic-row"><button class="mic" id="ivMic">🎤</button>
      <textarea id="ivAns" placeholder="Tap the mic and answer out loud..."></textarea></div>
    <div class="row"><button class="ghost" id="ivRepeat">🔊 Repeat question</button>
      <button class="primary" id="ivSubmit">Submit answer</button></div>
    <div id="ivFb"></div></div>`;
  $("#ivMic").onclick = () => listen($("#ivMic"), $("#ivAns"));
  $("#ivRepeat").onclick = () => speak(q);
  $("#ivSubmit").onclick = submitAnswer;
  await speak(q);
}
async function submitAnswer() {
  if (active) active.stop();
  const iv = state.iv, answer = $("#ivAns").value.trim();
  if (!answer) { toast("Answer by voice (or type) first."); return; }
  const fb = await api("/api/interview/feedback", { opp_id: iv.id, question: iv.questions[iv.i], answer });
  iv.results.push(fb);
  const last = iv.i === iv.questions.length - 1;
  $("#ivFb").innerHTML = `<div class="fb">
    <div class="scores">Content <span>${fb.content}/5</span> · Clarity <span>${fb.clarity}/5</span></div>
    <p><b>Good:</b> ${fb.good.map(esc).join(" ")}</p><p><b>Improve:</b> ${fb.improve.map(esc).join(" ")}</p>
    <p><b>Better answer:</b> ${esc(fb.sample)}</p>
    <button class="primary" id="ivNext">${last ? "See summary" : "Next question →"}</button></div>`;
  $("#ivSubmit").disabled = true;
  $("#ivNext").onclick = () => { if (last) summary(); else { iv.i++; askQuestion(); } };
  speak(`Content ${fb.content} out of 5, clarity ${fb.clarity} out of 5. ${fb.improve[0] || ""}`);
}
function summary() {
  const iv = state.iv, n = iv.results.length;
  const c = (iv.results.reduce((a, r) => a + r.content, 0) / n).toFixed(1);
  const cl = (iv.results.reduce((a, r) => a + r.clarity, 0) / n).toFixed(1);
  let fit = iv.opp.fit, note = "Your fit stays " + fit + ".";
  if (fit === "orange" && c >= 4) { fit = "green"; note = "Strong answers - fit upgraded from Orange to Green!"; }
  if (fit === "green" && c < 2.5) { note = "Fit is Green on paper, but practise answers more before applying."; }
  const top = [...new Set(iv.results.flatMap((r) => r.improve))].slice(0, 3);
  $("#ivBox").innerHTML = `<div class="qbox"><h3>Interview summary - ${esc(iv.opp.title)}</h3>
    <div class="scores">Avg content <span>${c}/5</span> · Avg clarity <span>${cl}/5</span></div>
    <p><span class="badge ${fit}">${fit}</span> ${esc(note)}</p>
    <p><b>Top things to work on:</b></p><ul>${top.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
    <button class="primary" onclick="startInterview('${iv.id}')">Practise again</button></div>`;
  state.logs.unshift({ text: `Mock interview: ${iv.opp.title} (content ${c}/5)`, tag: "learned", logged_at: new Date().toISOString().slice(0, 16) });
  save("raah_logs", state.logs); renderLogs();
  speak(`Interview done. Average content ${c}, clarity ${cl}. ${note}`);
}

// ---------- daily log ----------
$("#btnLog").onclick = () => addLog($("#logText").value.trim());
async function addLog(text) {
  if (!text) return;
  const e = await api("/api/log", { text }); state.logs.unshift(e); save("raah_logs", state.logs);
  $("#logText").value = ""; renderLogs();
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
renderLogs(); renderOpps();
if ("speechSynthesis" in window) speechSynthesis.onvoiceschanged = () => {};
