# Raah (राह): a voice-first career and exam companion for Bharat

**Build for Bharat (Wispr Flow) · Round 2 prototype · Team Awaaz · Varada Sasidhar**

**Pitch deck:** [docs/Raah_TeamAwaaz_Deck.pdf](docs/Raah_TeamAwaaz_Deck.pdf)

**🎥 Demo video:** https://youtu.be/22vNaeGCgPA

**Live demo:** _https://raah-wiserflow.onrender.com/_

**🏠 Today: a personal dashboard.** Each time you open Raah you see a greeting, today's suitable openings with an **Apply manually** button (Raah opens the official or search page; you apply yourself, with no auto-applying), an application tracker (Saved, Applied, Interview, Offer, Rejected), today's 3 tasks, a streak, upcoming deadlines, and a **voice interview debrief** ("Today I had my interview with BEL, they asked about ADC, I was weak on RTOS"). The debrief updates the tracker and suggests what to practise. Your profile is saved in the browser. Connected accounts: Voice ✓, Resume ✓; GitHub and LinkedIn coming soon.

Students and job seekers in India often don't know which government exams and private jobs fit them. Raah lets them **speak** about themselves (Hindi-English mix is fine). It then:

1. **Builds a profile** from speech: branch, year, skills, projects, government/private preference, location and timeline.
2. **Shows matching government exams and private roles** with an honest fit badge: 🟢 **Green** (strong fit), 🟠 **Orange** (partial fit, with the exact gaps listed) and 🔴 **Red** (not right now, with the reason). The user can also filter by voice, e.g. *"show only green government exams in south India"*.
3. **Plans a gap-closing sprint** for Orange roles: a day-by-day plan up to the deadline plus a suggested resume bullet. Progress can be logged by voice (*"finished day 2"*).
4. **Runs a voice mock interview.** The interviewer speaks 5 role-specific questions, the user answers out loud, and Raah scores content and clarity, suggests a better answer and can upgrade the fit from Orange to Green.
5. **Interview prep for every role.** Each prep screen shows clear "what to do" steps, three focus areas (core technical, HR/behavioural, scenario/troubleshooting), your skill match and gaps, key topics to revise, deadline urgency, official links, and **Read aloud** / **Copy prep summary** buttons. Feedback includes what went well, what to add, and a sample strong answer, and it works without any key thanks to a built-in question bank with model answers.
6. **Official links on every card.** These go to official sites (BEL, DRDO, ISRO, SSC, IBPS, BPSC, NTPC) or to clearly labelled search links (syllabus, real LinkedIn openings) so users can verify the real exam or role.
7. **Voice commands.** Say *"mock interview for BEL"*, *"plan sprint for Edge AI"* or *"show green government exams"*.
8. **Resume upload (demo).** Upload a text PDF or TXT, or use the demo resume, to auto-fill the profile. **Connect GitHub / LinkedIn: coming soon.**
9. **Keeps a daily voice log.** Updates like *"Applied to 3 jobs today"* or *"Interview with BEL on Monday"* are tagged and tracked automatically.

## Run it (one command)

```bash
docker compose up --build
```

Then open **http://localhost:8000** in **Chrome or Edge** and allow microphone access.

### Two modes

| Mode | What you need | Speech-to-text | Matching and feedback |
|---|---|---|---|
| **Free mode** (default) | Nothing: no `.env`, no key | Browser Web Speech API (`en-IN` or `hi-IN`) | Built-in rules |
| **AI mode** | One free Groq key in `.env` | **Whisper** (`whisper-large-v3-turbo`), which is much better for Indian accents and Hindi-English | LLM (falls back to rules on any error) |

The banner at the top of the page shows which mode is running. The full flow (profile, opportunities, sprint, mock interview, log) works in both modes.

### Turn on AI mode (optional)

```bash
cp .env.example .env
nano .env                      # set LLM_API_KEY=<your Groq key>
docker compose down
docker compose up --build
```

To get a key, go to https://console.groq.com/keys (free). Any OpenAI-compatible provider also works: set `LLM_BASE_URL`, `LLM_MODEL` and `STT_MODEL` (for OpenAI, use `whisper-1`). On Render, add `LLM_API_KEY` under **Environment** instead of using a `.env` file.

**Security:** keys are read only from environment variables. Nothing is hardcoded, `.env` is git-ignored, and `.env.example` contains only placeholders.

### Run without Docker

```bash
pip install -r requirements.txt
uvicorn app.main:app --port 8000
```

## Deploy (free live link on Render)

1. Push this repo to GitHub.
2. On [render.com](https://render.com), go to **New**, then **Web Service**, and connect the GitHub repo. Render detects the `Dockerfile` (or `render.yaml`).
3. Choose the **Free** instance type and click **Deploy**. Adding `LLM_API_KEY` is optional.
4. Open the `https://...onrender.com` link. Microphone access works because Render serves the page over HTTPS.

The free tier sleeps when idle, so the first load can take about 50 seconds.

## Quick demo path

1. **Profile** tab: tap 🎤 (a red **Listening...** pill appears), speak, then tap 🎤 again to stop. Fix any misheard words by editing the text, or use **✕ Clear**. Then tap **Build my profile**, or use **Use demo student**. Raah reads a short summary aloud.
2. **Opportunities** tab: see the Green/Orange/Red list, then tap 🎤 and say *"show only orange private jobs"*.
3. On an Orange card, tap **Plan sprint**, then say *"finished day 1"*.
4. Say *"mock interview for BEL"* in the top voice bar, or tap **🎤 Prepare & mock interview** on any card. Choose a focus area, check your match and topics, then tap **Start round** and answer the questions out loud.
5. **Daily log** tab: say *"Applied to 2 jobs today"*.

## Architecture

```
Browser (Chrome/Edge, mobile-friendly)
  ├─ Web Speech API: speech-to-text (en-IN) + speech synthesis for the interviewer's voice
  └─ static/app.js: tabs, voice filters, sprint tracker, interview flow, log (localStorage)
        │  JSON over HTTP
FastAPI server (app/main.py)
  ├─ /api/transcribe           audio → text with Whisper (AI mode only; otherwise the browser handles speech)
  ├─ /api/profile              speech transcript → structured profile  (LLM if key, else rules)
  ├─ /api/match                profile × opportunities → Green/Orange/Red + gaps + reason
  ├─ /api/sprint               gaps + deadline → day-by-day plan + resume bullet
  ├─ /api/interview/questions  role + focus (core/hr/scenario) → questions with key points and model answers, match, topics, links
  ├─ /api/interview/feedback   answer → content/clarity scores, tips, better answer (LLM if key)
  ├─ /api/resume               resume (PDF/TXT) or demo resume → profile
  ├─ /api/log                  spoken update → tag (applied / interview / learned / note)
  ├─ app/qbank.py              built-in interview question bank (works without keys)
  └─ data/opportunities.json   20 sample government exams + private roles, with official links and key topics
```

**Fit logic:** fit is based on how many of the role's required skills the user has (≥60% is Green, ≥25% is Orange, otherwise Red). Branch eligibility is checked for government exams, and roles whose deadline has passed are marked Red.

## Important notes

- **The opportunity data is a sample dataset for the prototype.** The exam names are real, but the dates, eligibility details and private companies are illustrative. A production version would pull from official notifications and job APIs.
- No secrets are committed. `.env` is git-ignored, and `.env.example` contains only placeholders.
- You can also dictate into any text box with the **Wispr Flow** desktop app. The page accepts any speech-to-text input.
- Voice quality depends on the browser's speech engine. Hindi-English mixed speech works best in Chrome with the `en-IN` language setting.
