import os
import uuid
import json
import time
import random
import asyncio
import tempfile
import subprocess
from pathlib import Path
from typing import Optional
from datetime import datetime

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
import uvicorn

# ─── App Setup ────────────────────────────────────────────────────────────────
app = FastAPI(title="VoiceIQ Interview API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─── In-Memory Session Store ───────────────────────────────────────────────────
sessions: dict = {}

# ─── Interview Question Banks ──────────────────────────────────────────────────
QUESTION_BANKS = {
    "hr": [
        "Tell me about yourself and your professional background.",
        "Why are you interested in this position?",
        "What's your greatest professional achievement?",
        "Describe a time you handled a conflict with a colleague.",
        "Where do you see yourself in 5 years?",
        "What are your biggest strengths and areas for growth?",
        "Why are you leaving your current role?",
        "How do you handle working under pressure?",
        "Describe your ideal work environment.",
        "What motivates you professionally?",
    ],
    "technical": [
        "Explain the difference between REST and GraphQL APIs.",
        "How does garbage collection work in modern programming languages?",
        "Describe the SOLID principles and give an example.",
        "What is the difference between SQL and NoSQL databases?",
        "Explain what Docker and containerization are.",
        "How would you optimize a slow database query?",
        "What is the CAP theorem?",
        "Explain microservices architecture and its trade-offs.",
        "How do you approach debugging a production issue?",
        "What is CI/CD and why is it important?",
    ],
    "domain": [
        "How do you stay updated with industry trends?",
        "Describe a complex project you led from start to finish.",
        "What methodologies do you follow in your work?",
        "How do you prioritize when multiple deadlines conflict?",
        "Describe your experience with cross-functional teams.",
        "What tools and technologies do you rely on most?",
        "How do you measure success in your role?",
        "Describe a failure and what you learned from it.",
        "How do you mentor junior team members?",
        "What's the most technically challenging problem you've solved?",
    ],
}

HUMANIZED_TRANSITIONS = [
    "Great, thank you for sharing that.",
    "Interesting perspective! Let me ask you about something else.",
    "I appreciate your thoughtful answer.",
    "That's helpful context, thank you.",
    "Understood, that gives me a good picture.",
    "Perfect, let's move on.",
    "Thank you for that detailed response.",
    "Got it, very insightful.",
]

FILLER_SOUNDS = ["Hmm... ", "I see... ", "Right, so... ", "Interesting... ", ""]

# ─── TTS using espeak (open source) ───────────────────────────────────────────
def text_to_speech(text: str, output_path: str, voice: str = "en+f3") -> bool:
    """Convert text to speech using espeak-ng (open source)"""
    try:
        # Use espeak-ng for TTS
        cmd = [
            "espeak-ng",
            "-v", voice,
            "-s", "145",       # speed (words per minute)
            "-p", "52",        # pitch
            "-a", "180",       # amplitude
            "-w", output_path, # write to wav file
            text
        ]
        result = subprocess.run(cmd, capture_output=True, timeout=30)
        return result.returncode == 0
    except Exception as e:
        print(f"TTS error: {e}")
        return False

# ─── STT using whisper.cpp or vosk (open source) ──────────────────────────────
def speech_to_text(audio_path: str) -> str:
    """Convert speech to text using whisper (if installed) or vosk"""
    try:
        # Try whisper first
        result = subprocess.run(
            ["whisper", audio_path, "--model", "base", "--output_format", "txt", "--output_dir", "/tmp"],
            capture_output=True, text=True, timeout=120
        )
        if result.returncode == 0:
            txt_path = f"/tmp/{Path(audio_path).stem}.txt"
            if os.path.exists(txt_path):
                with open(txt_path) as f:
                    return f.read().strip()
    except FileNotFoundError:
        pass

    try:
        # Fallback: vosk
        import vosk
        import wave
        model_path = "/opt/vosk-model"
        if os.path.exists(model_path):
            model = vosk.Model(model_path)
            wf = wave.open(audio_path, "rb")
            rec = vosk.KaldiRecognizer(model, wf.getframerate())
            result_text = []
            while True:
                data = wf.readframes(4000)
                if len(data) == 0:
                    break
                if rec.AcceptWaveform(data):
                    r = json.loads(rec.Result())
                    result_text.append(r.get("text", ""))
            r = json.loads(rec.FinalResult())
            result_text.append(r.get("text", ""))
            return " ".join(result_text).strip()
    except Exception as e:
        print(f"Vosk error: {e}")

    return "[Speech recognition unavailable - please type your response]"

# ─── AI Interview Logic ────────────────────────────────────────────────────────
def generate_follow_up(question: str, answer: str, interview_type: str) -> str:
    """Generate contextual follow-up using rule-based AI (no external API)"""
    answer_lower = answer.lower()
    
    follow_ups = []
    
    # Keyword-based follow-ups
    if any(w in answer_lower for w in ["team", "collaborated", "worked with"]):
        follow_ups.append("Can you tell me more about your specific role within that team?")
    if any(w in answer_lower for w in ["challenge", "difficult", "problem", "issue"]):
        follow_ups.append("What was the key insight that helped you overcome that challenge?")
    if any(w in answer_lower for w in ["led", "managed", "owned", "responsible"]):
        follow_ups.append("How did you measure the success of that initiative?")
    if any(w in answer_lower for w in ["learned", "mistake", "failure", "wrong"]):
        follow_ups.append("How has that experience shaped your approach going forward?")
    if any(w in answer_lower for w in ["technical", "code", "system", "architecture"]):
        follow_ups.append("Can you walk me through the technical decision-making process?")
    
    if follow_ups:
        return random.choice(follow_ups)
    return None

def score_answer(question: str, answer: str) -> dict:
    """Simple scoring based on answer quality signals"""
    score = 50  # base
    feedback = []
    
    word_count = len(answer.split())
    
    if word_count < 20:
        score -= 15
        feedback.append("Answer was too brief - try to elaborate more.")
    elif word_count > 50:
        score += 10
        feedback.append("Good level of detail provided.")
    
    # STAR method signals
    situation_words = ["when", "situation", "time", "project", "role"]
    action_words = ["i", "decided", "implemented", "created", "built", "led"]
    result_words = ["result", "outcome", "achieved", "improved", "increased", "reduced"]
    
    if any(w in answer.lower() for w in situation_words):
        score += 10
    if any(w in answer.lower() for w in action_words):
        score += 10
    if any(w in answer.lower() for w in result_words):
        score += 15
        feedback.append("Great - you mentioned outcomes!")
    
    score = max(10, min(100, score))
    
    if score >= 80:
        rating = "Excellent"
    elif score >= 60:
        rating = "Good"
    elif score >= 40:
        rating = "Fair"
    else:
        rating = "Needs Improvement"
    
    return {"score": score, "rating": rating, "feedback": feedback}

# ─── API Routes ────────────────────────────────────────────────────────────────

@app.get("/health")
async def health():
    return {"status": "ok", "version": "1.0.0"}

@app.post("/api/session/create")
async def create_session(data: dict):
    session_id = str(uuid.uuid4())
    interview_types = data.get("interview_types", ["hr"])
    candidate_name = data.get("candidate_name", "Candidate")
    role = data.get("role", "Software Engineer")
    
    # Build question list from selected types
    questions = []
    for itype in interview_types:
        bank = QUESTION_BANKS.get(itype, [])
        selected = random.sample(bank, min(4, len(bank)))
        questions.extend(selected)
    
    random.shuffle(questions)
    
    sessions[session_id] = {
        "id": session_id,
        "candidate_name": candidate_name,
        "role": role,
        "interview_types": interview_types,
        "questions": questions,
        "current_index": 0,
        "answers": [],
        "scores": [],
        "start_time": datetime.now().isoformat(),
        "status": "active",
    }
    
    return {
        "session_id": session_id,
        "total_questions": len(questions),
        "candidate_name": candidate_name,
    }

@app.get("/api/session/{session_id}")
async def get_session(session_id: str):
    if session_id not in sessions:
        raise HTTPException(404, "Session not found")
    s = sessions[session_id]
    return {
        "session_id": session_id,
        "current_index": s["current_index"],
        "total_questions": len(s["questions"]),
        "status": s["status"],
    }

@app.get("/api/session/{session_id}/question")
async def get_current_question(session_id: str):
    if session_id not in sessions:
        raise HTTPException(404, "Session not found")
    s = sessions[session_id]
    idx = s["current_index"]
    if idx >= len(s["questions"]):
        return {"done": True}
    
    question = s["questions"][idx]
    transition = random.choice(HUMANIZED_TRANSITIONS) if idx > 0 else ""
    filler = random.choice(FILLER_SOUNDS)
    
    return {
        "done": False,
        "question_index": idx,
        "total": len(s["questions"]),
        "question": question,
        "transition": transition,
        "filler": filler,
        "full_text": f"{transition} {filler}{question}".strip(),
    }

@app.post("/api/session/{session_id}/answer")
async def submit_answer(session_id: str, data: dict):
    if session_id not in sessions:
        raise HTTPException(404, "Session not found")
    s = sessions[session_id]
    idx = s["current_index"]
    
    if idx >= len(s["questions"]):
        return {"done": True}
    
    question = s["questions"][idx]
    answer_text = data.get("answer", "")
    
    # Score the answer
    score_data = score_answer(question, answer_text)
    
    # Check for follow-up
    follow_up = generate_follow_up(question, answer_text, s["interview_types"][0] if s["interview_types"] else "hr")
    
    # Store answer
    s["answers"].append({
        "question": question,
        "answer": answer_text,
        "score": score_data,
        "timestamp": datetime.now().isoformat(),
    })
    s["scores"].append(score_data["score"])
    
    if follow_up and data.get("allow_followup", True):
        return {
            "follow_up": True,
            "follow_up_question": follow_up,
            "score_preview": score_data,
        }
    
    # Advance to next question
    s["current_index"] += 1
    
    return {
        "follow_up": False,
        "score": score_data,
        "next_index": s["current_index"],
        "done": s["current_index"] >= len(s["questions"]),
    }

@app.post("/api/session/{session_id}/skip-followup")
async def skip_followup(session_id: str):
    if session_id not in sessions:
        raise HTTPException(404, "Session not found")
    s = sessions[session_id]
    s["current_index"] += 1
    return {"next_index": s["current_index"], "done": s["current_index"] >= len(s["questions"])}

@app.get("/api/session/{session_id}/report")
async def get_report(session_id: str):
    if session_id not in sessions:
        raise HTTPException(404, "Session not found")
    s = sessions[session_id]
    
    if not s["scores"]:
        return {"error": "No answers recorded"}
    
    avg_score = sum(s["scores"]) / len(s["scores"])
    
    category_scores = {}
    all_feedback = []
    for entry in s["answers"]:
        all_feedback.extend(entry["score"].get("feedback", []))
    
    strengths = []
    improvements = []
    for fb in all_feedback:
        if "Great" in fb or "Good" in fb:
            strengths.append(fb)
        else:
            improvements.append(fb)
    
    if avg_score >= 80:
        recommendation = "Strong Hire"
        rec_color = "green"
    elif avg_score >= 65:
        recommendation = "Hire"
        rec_color = "blue"
    elif avg_score >= 50:
        recommendation = "Consider"
        rec_color = "yellow"
    else:
        recommendation = "Pass"
        rec_color = "red"
    
    s["status"] = "completed"
    
    return {
        "session_id": session_id,
        "candidate_name": s["candidate_name"],
        "role": s["role"],
        "interview_types": s["interview_types"],
        "total_questions": len(s["questions"]),
        "answered": len(s["answers"]),
        "average_score": round(avg_score, 1),
        "recommendation": recommendation,
        "recommendation_color": rec_color,
        "strengths": list(set(strengths)),
        "improvements": list(set(improvements)),
        "answers": s["answers"],
        "start_time": s["start_time"],
        "end_time": datetime.now().isoformat(),
    }

@app.post("/api/tts")
async def synthesize_speech(data: dict):
    """Convert text to speech, return audio file"""
    text = data.get("text", "")
    if not text:
        raise HTTPException(400, "No text provided")
    
    output_path = f"/tmp/tts_{uuid.uuid4()}.wav"
    success = text_to_speech(text, output_path)
    
    if success and os.path.exists(output_path):
        return FileResponse(output_path, media_type="audio/wav", filename="speech.wav")
    else:
        raise HTTPException(500, "TTS generation failed - ensure espeak-ng is installed")

@app.post("/api/stt")
async def transcribe_audio(file: UploadFile = File(...)):
    """Convert uploaded audio to text"""
    with tempfile.NamedTemporaryFile(delete=False, suffix=".wav") as tmp:
        content = await file.read()
        tmp.write(content)
        tmp_path = tmp.name
    
    try:
        text = speech_to_text(tmp_path)
        return {"transcript": text}
    finally:
        os.unlink(tmp_path)

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
