# 🎙️ VoiceIQ — Humanized Voice AI Interview Platform

> A fully open-source, deployable AI interview platform with voice recognition, 
> text-to-speech, contextual follow-ups, and detailed scoring reports.

---

## 🏗️ Architecture

```
Browser (React + Web Speech API)
        │  HTTP REST
        ▼
  Nginx (Port 80)
        │
  ┌─────┴──────────────────────┐
  │ React Frontend (Static)    │  ← Served by Nginx
  └────────────────────────────┘
        │  /api proxy
        ▼
  FastAPI (Port 8000, Uvicorn)
        ├── /api/session/create     → Start session
        ├── /api/session/{id}/question → Get question + TTS text
        ├── /api/session/{id}/answer   → Submit answer + scoring
        ├── /api/session/{id}/report   → Full interview report
        ├── /api/tts                   → espeak-ng TTS
        └── /api/stt                   → Whisper STT
```

## 📁 Project Structure

```
voice-interview/
├── backend/
│   ├── main.py              # FastAPI backend (all logic)
│   └── requirements.txt     
├── frontend/
│   ├── src/
│   │   ├── App.jsx          # Full React UI
│   │   └── main.jsx         # Entry point
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── nginx/
│   └── voiceiq.conf         # Nginx reverse proxy config
└── scripts/
    ├── deploy.sh            # One-command EC2 deploy
    └── voiceiq.service      # Systemd service file
```

---

## 🚀 AWS EC2 Deployment (Step by Step)

### Step 1 — Launch EC2 Instance
- **AMI**: Ubuntu Server 22.04 LTS
- **Instance type**: `t3.medium` (recommended) or `t3.small`
- **Storage**: 20GB gp3 SSD
- **Security Group**:
  - Port 22  — SSH (your IP)
  - Port 80  — HTTP (0.0.0.0/0)
  - Port 443 — HTTPS (optional, if adding SSL)

### Step 2 — SSH into Instance
```bash
ssh -i your-key.pem ubuntu@<EC2-PUBLIC-IP>
```

### Step 3 — Clone & Deploy
```bash
# Clone the project
git clone https://github.com/your-repo/voice-interview.git
cd voice-interview

# Run one-command deploy
chmod +x scripts/deploy.sh
sudo bash scripts/deploy.sh
```

### Step 4 — Access the App
Open: `http://<EC2-PUBLIC-IP>`

---

## 🛠️ Local Development

### Backend
```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

### Frontend
```bash
cd frontend
npm install
npm run dev    # Runs on http://localhost:3000
```

---

## 🎙️ Open-Source Voice Stack

| Component | Tool | Notes |
|-----------|------|-------|
| **Speech-to-Text** | OpenAI Whisper | Runs locally, no API needed |
| **Text-to-Speech** | espeak-ng + Web Speech API | System TTS + browser TTS |
| **AI Logic** | Rule-based NLP | No external AI API required |
| **Web Framework** | FastAPI + React | Modern, fast, production-ready |

---

## 🎯 Features

### Interview Tracks
- **HR / Behavioral** — Soft skills, culture fit, motivation
- **Technical** — Systems design, coding concepts, architecture
- **Domain-Specific** — Project management, decision-making, leadership

### Humanization Features
- 🗣️ Natural speech with Web Speech API (browser TTS)
- ⏸️ Contextual transitions between questions ("Great answer! Now...")
- 🤔 AI-generated follow-up questions based on your answer keywords
- 🎵 Filler sounds for natural pacing ("Hmm...", "I see...")
- 🔊 Live waveform visualization

### Scoring & Reporting
- Per-question scoring (0–100)
- STAR method detection
- Answer depth analysis
- Final recommendation: Strong Hire / Hire / Consider / Pass
- Full answer breakdown with feedback

---

## 📈 Upgrade Path (Adding Real AI)

To upgrade from rule-based to LLM-powered follow-ups:

```python
# In main.py, replace generate_follow_up() with:
import anthropic

def generate_follow_up_ai(question: str, answer: str) -> str:
    client = anthropic.Anthropic(api_key=os.environ["ANTHROPIC_API_KEY"])
    msg = client.messages.create(
        model="claude-opus-4-6",
        max_tokens=150,
        messages=[{
            "role": "user",
            "content": f"Interview Q: {question}\nAnswer: {answer}\nAsk one natural follow-up question (max 20 words):"
        }]
    )
    return msg.content[0].text
```

For better TTS, replace espeak-ng with Coqui TTS:
```bash
pip install TTS
# Then update text_to_speech() in main.py to use Coqui
```

---

## 🔧 Useful Commands

```bash
# Check service status
systemctl status voiceiq

# View live logs
journalctl -u voiceiq -f

# Restart backend
systemctl restart voiceiq

# Rebuild frontend
cd /opt/voiceiq/frontend && npm run build && cp -r dist/* /var/www/voiceiq/

# Test API health
curl http://localhost:8000/health
```

---

## 🔒 Security Notes
- All data stored in-memory (resets on restart) — add Redis/PostgreSQL for persistence
- No API keys required in default open-source mode
- Add SSL with: `sudo apt install certbot python3-certbot-nginx && certbot --nginx`
