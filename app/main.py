"""Raah - voice-first career and exam companion (Build for Bharat prototype).

Works fully without API keys (rule-based "demo mode").
If LLM_API_KEY is set, an OpenAI-compatible LLM improves profile extraction
and interview feedback. Any LLM error falls back to the rule-based logic.
"""
import json
import os
import re
from datetime import date, datetime
from pathlib import Path

import httpx
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from app import qbank

ROOT = Path(__file__).resolve().parent.parent
OPPS = json.loads((ROOT / "data" / "opportunities.json").read_text())
OPP_BY_ID = {o["id"]: o for o in OPPS}

LLM_API_KEY = os.getenv("LLM_API_KEY", "").strip()
LLM_BASE_URL = os.getenv("LLM_BASE_URL", "https://api.groq.com/openai/v1").rstrip("/")
LLM_MODEL = os.getenv("LLM_MODEL", "llama-3.1-8b-instant")
# Speech-to-text (Whisper). Uses the same key/base URL by default (Groq gives free Whisper access).
STT_API_KEY = os.getenv("STT_API_KEY", "").strip() or LLM_API_KEY
STT_BASE_URL = os.getenv("STT_BASE_URL", "").strip().rstrip("/") or LLM_BASE_URL
STT_MODEL = os.getenv("STT_MODEL", "whisper-large-v3-turbo")

app = FastAPI(title="Raah")

# ---------------------------------------------------------------- vocab ----
SKILLS = {
    "python": ["python"], "c": [" c ", "c language", "embedded c", "c programming"],
    "c++": ["c++", "cpp"], "java": ["java "], "javascript": ["javascript", " js "],
    "react": ["react"], "html": ["html"], "css": ["css"],
    "embedded": ["embedded", "microcontroller", "firmware", "stm32"],
    "esp32": ["esp32", "esp 32"], "iot": ["iot", "internet of things"],
    "arduino": ["arduino"], "rtos": ["rtos", "freertos"], "mqtt": ["mqtt"],
    "verilog": ["verilog"], "systemverilog": ["systemverilog", "system verilog"],
    "uvm": ["uvm"], "vlsi": ["vlsi"], "pcb": ["pcb"], "kicad": ["kicad"],
    "machine learning": ["machine learning", " ml ", "ai ml", "ai/ml"],
    "deep learning": ["deep learning", "neural network", "cnn", "transformer"],
    "tinyml": ["tinyml", "tiny ml", "edge ai"],
    "signal processing": ["signal processing", "dsp"],
    "signals": ["signals and systems", "signals"],
    "sql": ["sql", "database"], "excel": ["excel"],
    "statistics": ["statistics"], "data analysis": ["data analysis", "data analytics", "pandas"],
    "dsa": ["dsa", "data structures", "algorithms", "leetcode"],
    "networking": ["networking", "computer networks", "tcp"],
    "linux": ["linux", "ubuntu"], "git": ["git", "github"], "cloud": ["cloud", "aws", "azure"],
    "digital electronics": ["digital electronics", "digital logic", "logic design"],
    "electronics": ["electronics", "analog", "circuits"],
    "communication": ["communication", "communications"],
    "power systems": ["power systems", "power system"],
    "electrical machines": ["electrical machines", "machines", "motors"],
    "maths": ["maths", "math", "mathematics", "aptitude"],
    "general studies": ["general studies", "current affairs", "gk"],
    "debugging": ["debugging", "debug"], "gate": ["gate"],
}
BRANCHES = {
    "ECE": ["ece", "electronics and communication", "electronics & communication"],
    "EEE": ["eee", "electrical"], "CSE": ["cse", "computer science"],
    "IT": [" it ", "information technology"], "MECH": ["mechanical"], "CIVIL": ["civil"],
}
REGIONS = {
    "south": ["hyderabad", "bengaluru", "bangalore", "chennai", "telangana", "karnataka", "kerala", "south"],
    "north": ["delhi", "noida", "gurgaon", "ncr", "lucknow", "north"],
    "east": ["patna", "bihar", "kolkata", "bengal", "east"],
    "west": ["pune", "mumbai", "maharashtra", "gujarat", "west"],
}
# Typical core-subject skills assumed from branch when the user names no skills (short voice input)
BRANCH_DEFAULT_SKILLS = {
    "ECE": ["electronics", "digital electronics", "communication", "c"],
    "EEE": ["electronics", "electrical machines", "power systems", "maths"],
    "CSE": ["dsa", "java", "sql", "git"],
    "IT": ["dsa", "sql", "networking", "javascript"],
    "MECH": ["maths", "general studies"],
    "CIVIL": ["maths", "general studies"],
}
FILLERS = ["um", "uh", "umm", "like", "basically", "actually", "matlab", "you know", "so so"]


# -------------------------------------------------------------- helpers ----
def _norm(text: str) -> str:
    return " " + re.sub(r"[^a-z0-9+/&\s]", " ", text.lower()) + " "


def llm_json(system: str, user: str):
    """Call an OpenAI-compatible chat API and parse JSON. Returns None on any failure."""
    if not LLM_API_KEY:
        return None
    try:
        r = httpx.post(
            f"{LLM_BASE_URL}/chat/completions",
            headers={"Authorization": f"Bearer {LLM_API_KEY}"},
            json={
                "model": LLM_MODEL,
                "temperature": 0.2,
                "response_format": {"type": "json_object"},
                "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
            },
            timeout=20,
        )
        r.raise_for_status()
        return json.loads(r.json()["choices"][0]["message"]["content"])
    except Exception:
        return None


def has(t: str, kw: str) -> bool:
    kw = kw.strip()
    return re.search(r"(?<![a-z0-9+])" + re.escape(kw) + r"(?![a-z0-9+])", t) is not None


def days_until(d: str) -> int:
    return (datetime.strptime(d, "%Y-%m-%d").date() - date.today()).days


def rule_profile(text: str) -> dict:
    t = _norm(text)
    skills = sorted({k for k, keys in SKILLS.items() if any(has(t, kw) for kw in keys)})
    if "esp32" in skills or "arduino" in skills:
        skills = sorted(set(skills) | {"embedded"})
    branch = next((b for b, keys in BRANCHES.items() if any(has(t, kw) for kw in keys)), "")
    govt = any(has(t, w) for w in ["government", "govt", "sarkari", "psu", "exam", "exams", "public sector"])
    pvt = any(has(t, w) for w in ["private", "company", "startup", "corporate", "mnc"])
    sector = "both" if (govt and pvt) or not (govt or pvt) else ("government" if govt else "private")
    regions = [r for r, keys in REGIONS.items() if any(has(t, kw) for kw in keys)]
    locs = [kw.title() for keys in REGIONS.values() for kw in keys if has(t, kw) and kw not in REGIONS]
    timeline = ""
    m = re.search(r"(\d+)\s*(day|days|din|week|weeks|month|months)", t)
    if m:
        timeline = f"{m.group(1)} {m.group(2)}"
    year = ""
    for k, v in [("final year", "Final year"), ("fourth year", "Final year"), ("4th year", "Final year"),
                 ("third year", "3rd year"), ("3rd year", "3rd year"), ("graduate", "Graduate"),
                 ("working", "Working professional"), ("job", "")]:
        if k in t and v:
            year = v
            break
    projects = []
    for m in re.finditer(r"(?:project on|project in|built an?|made an?)\s+([^.,;!?]{3,80})", text.lower()):
        p = re.split(r"\s+(?:and i|i also|and|but|which|so)\s+", m.group(1))[0]
        projects.append(" ".join(p.split()[:7]))
    name = ""
    nm = re.search(r"(?:my name is|mera naam|naam hai|this is)\s+([a-z]+)", text.lower())
    if nm and nm.group(1) not in {"a", "an", "the", "final", "looking", "doing", "from", "in", "open"}:
        name = nm.group(1).title()
    assumed = False
    if not skills and branch:
        skills, assumed = BRANCH_DEFAULT_SKILLS.get(branch, []), True
    return {"name": name, "branch": branch, "year": year, "skills": skills, "skills_assumed": assumed,
            "projects": projects[:3], "sector": sector,
            "regions": regions, "locations": sorted(set(locs)), "timeline": timeline}


def fit_for(profile: dict, opp: dict) -> dict:
    have = set(profile.get("skills", []))
    need = opp["skills"]
    matched = [s for s in need if s in have]
    missing = [s for s in need if s not in have]
    score = len(matched) / len(need) if need else 0
    branch = profile.get("branch", "")
    if opp["branches"] and branch and branch not in opp["branches"]:
        return {"fit": "red", "score": round(score, 2), "matched": matched, "gaps": [],
                "reason": f"Eligibility needs {'/'.join(opp['branches'])}; your branch is {branch}."}
    if days_until(opp["deadline"]) < 0:
        return {"fit": "red", "score": round(score, 2), "matched": matched, "gaps": missing[:3],
                "reason": "The deadline for this one has passed."}
    if score >= 0.66:
        fit, reason = "green", f"Strong match: you already have {', '.join(matched)}."
    elif score >= 0.25:
        fit, reason = "orange", f"Partial match. Close these gaps: {', '.join(missing[:3])}."
    else:
        fit, reason = "red", "Not a good fit right now: most required skills are missing."
    return {"fit": fit, "score": round(score, 2), "matched": matched, "gaps": missing[:3], "reason": reason}


# --------------------------------------------------------------- models ----
class TextIn(BaseModel):
    text: str


class ProfileIn(BaseModel):
    profile: dict


class OppIn(BaseModel):
    profile: dict
    opp_id: str


class QuestionsIn(BaseModel):
    profile: dict
    opp_id: str
    focus: str = "core"   # core | hr | scenario


class AnswerIn(BaseModel):
    opp_id: str
    question: str
    answer: str
    keys: list = []
    sample: str = ""


# ------------------------------------------------------------------ api ----
@app.get("/api/status")
def status():
    stt = bool(STT_API_KEY)
    if stt and LLM_API_KEY:
        msg = "AI mode: Whisper speech-to-text + AI matching and feedback"
    elif stt:
        msg = "Whisper speech-to-text on · built-in matching and feedback"
    else:
        msg = "Free mode: browser voice + built-in matching (works fully without any key)"
    return {"llm": bool(LLM_API_KEY), "stt": stt, "mode": "ai" if LLM_API_KEY else "free", "message": msg}


@app.post("/api/transcribe")
async def transcribe(audio: UploadFile = File(...), language: str = ""):
    """Speech-to-text with Whisper (OpenAI-compatible /audio/transcriptions). 503 if no key."""
    if not STT_API_KEY:
        raise HTTPException(503, "No speech-to-text key set; browser speech recognition is used instead.")
    data = await audio.read()
    if len(data) < 1000:
        return {"text": ""}
    form = {"model": STT_MODEL, "response_format": "json",
            "prompt": "Indian student talking about studies, skills, exams and jobs. May mix Hindi and English."}
    if language in ("en", "hi"):
        form["language"] = language
    try:
        r = httpx.post(f"{STT_BASE_URL}/audio/transcriptions",
                       headers={"Authorization": f"Bearer {STT_API_KEY}"},
                       files={"file": (audio.filename or "speech.webm", data, audio.content_type or "audio/webm")},
                       data=form, timeout=60)
        r.raise_for_status()
        return {"text": r.json().get("text", "").strip()}
    except Exception as e:
        raise HTTPException(502, f"Transcription failed: {type(e).__name__}")


@app.get("/api/opportunities")
def opportunities():
    return OPPS


@app.post("/api/profile")
def profile(inp: TextIn):
    base = rule_profile(inp.text)
    out = llm_json(
        "Extract a career profile from an Indian student's spoken self-introduction "
        "(may be Hindi-English mixed). Return JSON with keys: name, branch (one of ECE,EEE,CSE,IT,MECH,CIVIL or ''), "
        "year, skills (lowercase list), projects (list), sector (government|private|both), "
        "regions (subset of south,north,east,west), locations (list), timeline.",
        inp.text,
    )
    if isinstance(out, dict):
        for k, v in out.items():
            if v:
                base[k] = v
        base["skills"] = sorted(set(s.lower() for s in base.get("skills", [])))
    return base


@app.post("/api/match")
def match(inp: ProfileIn):
    order = {"green": 0, "orange": 1, "red": 2}
    res = []
    for o in OPPS:
        f = fit_for(inp.profile, o)
        res.append({**o, **f, "days_left": days_until(o["deadline"])})
    res.sort(key=lambda r: (order[r["fit"]], -r["score"]))
    return res


@app.post("/api/sprint")
def sprint(inp: OppIn):
    opp = OPP_BY_ID.get(inp.opp_id)
    if not opp:
        raise HTTPException(404)
    f = fit_for(inp.profile, opp)
    gaps = f["gaps"] or ["revision"]
    days = max(3, min(7, days_until(opp["deadline"]) - 1))
    plan = []
    for i in range(days):
        if i < len(gaps):
            plan.append({"day": i + 1, "task": f"Learn the basics of {gaps[i]}: one tutorial + 10 practice problems."})
        elif i == days - 1:
            plan.append({"day": i + 1, "task": "Update resume, push project to GitHub, do one mock interview."})
        else:
            plan.append({"day": i + 1, "task": f"Mini-project: {opp['project']} (part {i - len(gaps) + 1})."})
    bullet = f"Built: {opp['project']}, applying {', '.join(gaps[:2])} in a {days}-day sprint."
    return {"opp": opp["title"], "days": days, "plan": plan, "resume_bullet": bullet}


@app.post("/api/interview/questions")
def questions(inp: QuestionsIn):
    opp = OPP_BY_ID.get(inp.opp_id)
    if not opp:
        raise HTTPException(404)
    projects = inp.profile.get("projects") or []
    if inp.focus == "hr":
        qs = qbank.HR[:]
        qs[1] = {**qs[1], "q": f"Why do you want to join {opp['org']} as {opp['title']}?"}
        qs.append(qbank.generic(f"What do you know about {opp['org']} and this role?"))
    elif inp.focus == "scenario":
        qs = qbank.SCENARIO[:] + [qbank.generic(opp["questions"][1])]
    else:
        qs = [qbank.generic(opp["questions"][0])]
        for sk in opp["skills"]:
            for item in qbank.CORE.get(sk, []):
                if item not in qs and len(qs) < 4:
                    qs.append(item)
        if len(qs) < 4:
            qs.append(qbank.generic(opp["questions"][1]))
        proj = projects[0] if projects else "a project you are proud of"
        qs.append({"q": f"Tell me about {('your project on ' + proj) if projects else proj}. What was your role and what did you learn?",
                   "keys": ["problem", "my role", "how", "result", "learned"],
                   "sample": "Explain the problem in one line, what you personally built, the key technical choice and "
                             "why, the result (numbers if possible), and one thing you would improve."})
    have = set(inp.profile.get("skills", []))
    return {"focus": inp.focus, "questions": qs[:5],
            "matched": [s for s in opp["skills"] if s in have],
            "gaps": [s for s in opp["skills"] if s not in have],
            "topics": opp.get("topics", []), "links": opp.get("links", []),
            "deadline": opp["deadline"], "days_left": days_until(opp["deadline"])}


def rule_feedback(opp: dict, question: str, answer: str, qkeys=None, sample="") -> dict:
    t = _norm(answer)
    words = len(answer.split())
    keys = set(k.lower() for k in (qkeys or [])) or (set(opp["skills"]) | set(re.findall(r"[a-z]{5,}", question.lower())))
    hits = [k for k in keys if k in t]
    missing = [k for k in keys if k not in t]
    fillers = sum(t.count(f" {f} ") for f in FILLERS)
    structure = sum(w in t for w in [" because ", " for example ", " result", " first", " then ", " so "])
    content = 1 + min(2, len(hits) if not qkeys else round(2 * len(hits) / max(1, len(keys)) + 0.4)) + (1 if words >= 40 else 0) + (1 if structure >= 2 else 0)
    clarity = 5 - min(3, fillers // 2) - (1 if words < 20 else 0)
    good, improve = [], []
    if words >= 40:
        good.append("Good length and detail.")
    else:
        improve.append("Answer is short; aim for 40-90 words.")
    if hits:
        good.append(f"Covered key points: {', '.join(hits[:3])}.")
    else:
        improve.append("Mention key technical terms for this role.")
    if structure >= 2:
        good.append("Clear structure with reasons/examples.")
    else:
        improve.append("Use a simple structure: point, reason, example, result.")
    if fillers >= 2:
        improve.append(f"Reduce filler words ({fillers} found).")
    if missing and qkeys:
        improve.insert(0, "Add these points: " + ", ".join(missing[:3]) + ".")
    return {"content": max(1, min(5, content)), "clarity": max(1, min(5, clarity)),
            "good": good or ["You attempted the answer - keep practising."], "improve": improve or ["Great answer."],
            "sample": sample or "Start with a one-line direct answer, give one reason, add a real example from "
                      "your own project, and end with the result or what you learned."}


@app.post("/api/interview/feedback")
def feedback(inp: AnswerIn):
    opp = OPP_BY_ID.get(inp.opp_id)
    if not opp:
        raise HTTPException(404)
    base = rule_feedback(opp, inp.question, inp.answer, inp.keys, inp.sample)
    out = llm_json(
        f"You are a supportive interviewer for the role '{opp['title']}' in India. The candidate answered by voice "
        "(transcript may be Hindi-English mixed). Return JSON: content (1-5), clarity (1-5), good (list of short "
        "strings), improve (list of short strings), sample (a better 60-word sample answer in simple English).",
        f"Question: {inp.question}\nAnswer: {inp.answer}",
    )
    if isinstance(out, dict) and "content" in out:
        base.update({k: out[k] for k in ["content", "clarity", "good", "improve", "sample"] if k in out})
    return base


DEMO_RESUME = """PRIYA KUMARI | Final-year B.Tech, Electronics and Communication (ECE) | Patna, Bihar
Skills: Embedded C, Python, ESP32, Arduino, IoT, MQTT, Digital Electronics, Git, Linux
Projects:
- Built an ESP32 smart energy meter with IoT cloud dashboard (MQTT)
- Made a line-following robot using Arduino and IR sensors
Interests: government exams (PSU) and private embedded jobs. Preferred: Hyderabad, Bengaluru."""


@app.post("/api/resume")
async def resume(file: UploadFile = File(None), demo: bool = False):
    """Demo resume parser: TXT or PDF text -> same rule-based profile extractor (+ LLM if key)."""
    if demo or file is None:
        text, source = DEMO_RESUME, "demo resume"
    else:
        data = await file.read()
        name = (file.filename or "").lower()
        text, source = "", file.filename
        if name.endswith(".pdf"):
            try:
                import io
                from pypdf import PdfReader
                text = "\n".join((pg.extract_text() or "") for pg in PdfReader(io.BytesIO(data)).pages[:4])
            except Exception:
                text = ""
        else:
            text = data.decode("utf-8", errors="ignore")
        if len(text.strip()) < 20:
            raise HTTPException(422, "Couldn't read text from this file. Try a text-based PDF or TXT, or use the demo resume.")
    prof = profile(TextIn(text=text[:6000]))
    if not prof.get("name"):
        first = text.strip().splitlines()[0].split("|")[0].strip()
        if 1 <= len(first.split()) <= 3 and first.replace(" ", "").isalpha():
            prof["name"] = first.title()
    return {"source": source, "chars": len(text), "preview": text[:400], "profile": prof}


@app.post("/api/log")
def log(inp: TextIn):
    t = _norm(inp.text)
    if "interview" in t:
        tag = "interview"
    elif any(w in t for w in ["applied", "apply", "application", "submitted"]):
        tag = "applied"
    elif any(w in t for w in ["learned", "learnt", "studied", "finished", "completed", "practised", "practiced", "seekha"]):
        tag = "learned"
    else:
        tag = "note"
    n = re.search(r"\b(\d+)\b", t)
    day = next((d.title() for d in ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday",
                                     "sunday", "tomorrow", "today"] if d in t), "")
    return {"text": inp.text.strip(), "tag": tag, "count": int(n.group(1)) if n else None,
            "when": day, "logged_at": datetime.now().isoformat(timespec="minutes")}


# --------------------------------------------------------------- static ----
app.mount("/static", StaticFiles(directory=ROOT / "static"), name="static")


@app.get("/")
def index():
    return FileResponse(ROOT / "static" / "index.html")
