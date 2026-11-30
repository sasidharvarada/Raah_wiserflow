# Raah (राह): a voice-first career and exam companion for Bharat

**Build for Bharat (Wispr Flow) · Round 2 prototype**

Students and job seekers in India often don't know which government exams and private jobs fit them. Raah lets them **speak** about themselves (Hindi-English mix is fine). It then:

1. **Builds a profile** from speech: branch, year, skills, projects, government/private preference, location and timeline.
2. **Shows matching government exams and private roles** with an honest fit badge: 🟢 **Green** (strong fit), 🟠 **Orange** (partial fit, with the exact gaps listed) and 🔴 **Red** (not right now, with the reason). The user can also filter by voice, e.g. *"show only green government exams in south India"*.
3. **Plans a gap-closing sprint** for Orange roles: a day-by-day plan up to the deadline plus a suggested resume bullet. Progress can be logged by voice (*"finished day 2"*).
4. **Runs a voice mock interview.** The interviewer speaks 5 role-specific questions, the user answers out loud, and Raah scores content and clarity, suggests a better answer and can upgrade the fit from Orange to Green.
5. **Keeps a daily voice log.** Updates like *"Applied to 3 jobs today"* or *"Interview with BEL on Monday"* are tagged and tracked automatically.

## Run it (one command)

```bash
docker compose up --build
```

Then open **http://localhost:8000** in **Chrome or Edge** (these browsers support the Web Speech API) and allow microphone access.

**No API key or `.env` file is needed.** Without a key, Raah runs in **demo mode**: the browser handles speech-to-text and text-to-speech, and the server uses rule-based logic for profiles, fit, sprints and interview feedback. A banner at the top of the page shows which mode is active.

### Optional: enable the LLM

```bash
cp .env.example .env    # then set LLM_API_KEY
docker compose up --build
```

Any OpenAI-compatible API works (Groq by default; OpenAI or OpenRouter also work if you set `LLM_BASE_URL` and `LLM_MODEL`). The LLM improves profile extraction from code-mixed speech and gives richer interview feedback. If an LLM call fails, the app falls back to the rule-based logic automatically.

### Run without Docker

```bash
pip install -r requirements.txt
uvicorn app.main:app --port 8000
```

## Quick demo path

1. **Profile** tab: tap 🎤 and speak, or tap **Use demo student**.
2. **Opportunities** tab: see the Green/Orange/Red list, then tap 🎤 and say *"show only orange private jobs"*.
3. On an Orange card, tap **Plan sprint**, then say *"finished day 1"*.
4. On any Green or Orange card, tap **🎤 Mock interview** and answer the questions out loud.
5. **Daily log** tab: say *"Applied to 2 jobs today"*.

## Architecture

```
Browser (Chrome/Edge, mobile-friendly)
  ├─ Web Speech API: speech-to-text (en-IN) + speech synthesis for the interviewer's voice
  └─ static/app.js: tabs, voice filters, sprint tracker, interview flow, log (localStorage)
        │  JSON over HTTP
FastAPI server (app/main.py)
  ├─ /api/profile              speech transcript → structured profile  (LLM if key, else rules)
  ├─ /api/match                profile × opportunities → Green/Orange/Red + gaps + reason
  ├─ /api/sprint               gaps + deadline → day-by-day plan + resume bullet
  ├─ /api/interview/questions  role + profile → 5 questions
  ├─ /api/interview/feedback   answer → content/clarity scores, tips, better answer (LLM if key)
  ├─ /api/log                  spoken update → tag (applied / interview / learned / note)
  └─ data/opportunities.json   20 sample government exams + private roles
```

**Fit logic:** fit is based on how many of the role's required skills the user has (≥60% is Green, ≥25% is Orange, otherwise Red). Branch eligibility is checked for government exams, and roles whose deadline has passed are marked Red.

## Important notes

- **The opportunity data is a sample dataset for the prototype.** The exam names are real, but the dates, eligibility details and private companies are illustrative. A production version would pull from official notifications and job APIs.
- No secrets are committed. `.env` is git-ignored, and `.env.example` contains only placeholders.
- Voice quality depends on the browser's speech engine. Hindi-English mixed speech works best in Chrome with the `en-IN` language setting.
