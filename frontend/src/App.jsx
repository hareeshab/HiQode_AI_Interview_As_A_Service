import { useState, useEffect, useRef, useCallback } from "react";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";

// ─── Waveform Visualizer ──────────────────────────────────────────────────────
function WaveformBar({ active, delay }) {
  return (
    <div
      style={{
        width: 3,
        background: active ? "#00e5ff" : "#1a3040",
        borderRadius: 8,
        animationDelay: `${delay}ms`,
        animation: active ? "waveform 0.8s ease-in-out infinite alternate" : "none",
        minHeight: 4,
        height: active ? undefined : 12,
      }}
      className={active ? "waveform-bar" : ""}
    />
  );
}

function Waveform({ active }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 3, height: 40 }}>
      {Array.from({ length: 20 }, (_, i) => (
        <WaveformBar key={i} active={active} delay={i * 40} />
      ))}
    </div>
  );
}

// ─── Score Badge ──────────────────────────────────────────────────────────────
function ScoreBadge({ score, rating }) {
  const color =
    score >= 80 ? "#00e5ff" : score >= 60 ? "#4caf50" : score >= 40 ? "#ff9800" : "#f44336";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <div
        style={{
          width: 48,
          height: 48,
          borderRadius: "50%",
          border: `2px solid ${color}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 13,
          fontWeight: 700,
          color,
          fontFamily: "monospace",
        }}
      >
        {score}
      </div>
      <span style={{ color, fontSize: 12, fontWeight: 600, letterSpacing: 1 }}>{rating}</span>
    </div>
  );
}

// ─── Setup Screen ─────────────────────────────────────────────────────────────
function SetupScreen({ onStart }) {
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [types, setTypes] = useState({ hr: true, technical: false, domain: false });

  const toggleType = (t) => setTypes((p) => ({ ...p, [t]: !p[t] }));
  const selectedTypes = Object.entries(types)
    .filter(([, v]) => v)
    .map(([k]) => k);

  const handleStart = async () => {
    if (!name.trim() || !role.trim() || selectedTypes.length === 0) return;
    const res = await fetch(`${API_BASE}/api/session/create`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ candidate_name: name, role, interview_types: selectedTypes }),
    });
    const data = await res.json();
    onStart(data.session_id, data.total_questions, name);
  };

  return (
    <div className="screen setup-screen">
      <div className="logo-area">
        <div className="logo-icon">
          <svg viewBox="0 0 48 48" width="48" height="48" fill="none">
            <circle cx="24" cy="24" r="22" stroke="#00e5ff" strokeWidth="2" />
            <path d="M14 24 Q24 12 34 24 Q24 36 14 24Z" fill="#00e5ff" opacity="0.2" />
            <circle cx="24" cy="24" r="5" fill="#00e5ff" />
          </svg>
        </div>
        <div>
          <h1 className="logo-text">VoiceIQ</h1>
          <p className="logo-sub">AI Interview Platform</p>
        </div>
      </div>

      <div className="card setup-card">
        <h2 className="section-title">Start Your Interview</h2>

        <div className="field-group">
          <label className="field-label">Candidate Name</label>
          <input
            className="field-input"
            placeholder="Enter your full name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="field-group">
          <label className="field-label">Role Applied For</label>
          <input
            className="field-input"
            placeholder="e.g. Senior Software Engineer"
            value={role}
            onChange={(e) => setRole(e.target.value)}
          />
        </div>

        <div className="field-group">
          <label className="field-label">Interview Tracks</label>
          <div className="track-grid">
            {[
              { key: "hr", label: "HR / Behavioral", icon: "🤝" },
              { key: "technical", label: "Technical", icon: "⚙️" },
              { key: "domain", label: "Domain-Specific", icon: "🎯" },
            ].map(({ key, label, icon }) => (
              <button
                key={key}
                className={`track-btn ${types[key] ? "selected" : ""}`}
                onClick={() => toggleType(key)}
              >
                <span className="track-icon">{icon}</span>
                <span>{label}</span>
                {types[key] && <span className="track-check">✓</span>}
              </button>
            ))}
          </div>
        </div>

        <button
          className="btn-primary"
          onClick={handleStart}
          disabled={!name.trim() || !role.trim() || selectedTypes.length === 0}
        >
          Begin Interview →
        </button>
      </div>

      <p className="footer-note">
        Powered by open-source STT & TTS — no data leaves your server
      </p>
    </div>
  );
}

// ─── Interview Screen ─────────────────────────────────────────────────────────
function InterviewScreen({ sessionId, totalQuestions, candidateName, onFinish }) {
  const [phase, setPhase] = useState("loading"); // loading | speaking | listening | processing | followup | done
  const [question, setQuestion] = useState(null);
  const [fullText, setFullText] = useState("");
  const [questionIndex, setQuestionIndex] = useState(0);
  const [isRecording, setIsRecording] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [lastScore, setLastScore] = useState(null);
  const [followUpQuestion, setFollowUpQuestion] = useState("");
  const [followUpAnswered, setFollowUpAnswered] = useState(false);
  const [typedAnswer, setTypedAnswer] = useState("");
  const [inputMode, setInputMode] = useState("text"); // text | voice
  const [ttsAvailable, setTtsAvailable] = useState(false);

  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const synthRef = useRef(null);

  // Check TTS availability
  useEffect(() => {
    setTtsAvailable("speechSynthesis" in window);
  }, []);

  const speakText = useCallback((text, onEnd) => {
    if (!ttsAvailable) {
      setTimeout(() => onEnd && onEnd(), 1000);
      return;
    }
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(text);
    utt.rate = 0.92;
    utt.pitch = 1.05;
    utt.volume = 1;
    const voices = window.speechSynthesis.getVoices();
    const preferred = voices.find(
      (v) => v.name.includes("Female") || v.name.includes("Samantha") || v.name.includes("Google UK")
    );
    if (preferred) utt.voice = preferred;
    utt.onend = () => onEnd && onEnd();
    synthRef.current = utt;
    window.speechSynthesis.speak(utt);
  }, [ttsAvailable]);

  const fetchQuestion = useCallback(async () => {
    setPhase("loading");
    const res = await fetch(`${API_BASE}/api/session/${sessionId}/question`);
    const data = await res.json();

    if (data.done) {
      setPhase("done");
      onFinish();
      return;
    }

    setQuestion(data.question);
    setFullText(data.full_text);
    setQuestionIndex(data.question_index);
    setLastScore(null);
    setTranscript("");
    setTypedAnswer("");
    setFollowUpAnswered(false);

    setPhase("speaking");
    speakText(data.full_text, () => setPhase("listening"));
  }, [sessionId, speakText, onFinish]);

  useEffect(() => {
    fetchQuestion();
    return () => window.speechSynthesis?.cancel();
  }, []);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      audioChunksRef.current = [];
      mr.ondataavailable = (e) => audioChunksRef.current.push(e.data);
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        await transcribeAudio(blob);
      };
      mr.start();
      mediaRecorderRef.current = mr;
      setIsRecording(true);
    } catch {
      alert("Microphone access denied. Please use text input mode.");
      setInputMode("text");
    }
  };

  const stopRecording = () => {
    mediaRecorderRef.current?.stop();
    setIsRecording(false);
  };

  const transcribeAudio = async (blob) => {
    setPhase("processing");
    const formData = new FormData();
    formData.append("file", blob, "recording.webm");
    try {
      const res = await fetch(`${API_BASE}/api/stt`, { method: "POST", body: formData });
      const data = await res.json();
      setTranscript(data.transcript || "");
    } catch {
      setTranscript("Could not transcribe audio.");
    }
    setPhase("listening");
  };

  const submitAnswer = async (answerText, isFollowUp = false) => {
    if (!answerText.trim()) return;
    setPhase("processing");

    if (isFollowUp) {
      // Just move on after follow-up
      await fetch(`${API_BASE}/api/session/${sessionId}/skip-followup`, { method: "POST" });
      setFollowUpAnswered(true);
      await fetchQuestion();
      return;
    }

    const res = await fetch(`${API_BASE}/api/session/${sessionId}/answer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answer: answerText, allow_followup: true }),
    });
    const data = await res.json();

    if (data.follow_up) {
      setLastScore(data.score_preview);
      setFollowUpQuestion(data.follow_up_question);
      setTranscript("");
      setTypedAnswer("");
      setPhase("followup");
      speakText(data.follow_up_question, () => setPhase("listening"));
    } else if (data.done) {
      onFinish();
    } else {
      setLastScore(data.score);
      setTimeout(() => fetchQuestion(), 1500);
    }
  };

  const currentAnswer = inputMode === "voice" ? transcript : typedAnswer;
  const progress = ((questionIndex) / totalQuestions) * 100;

  return (
    <div className="screen interview-screen">
      {/* Header */}
      <div className="interview-header">
        <div className="candidate-chip">
          <div className="avatar">{candidateName[0]}</div>
          <span>{candidateName}</span>
        </div>
        <div className="progress-area">
          <span className="progress-label">
            Question {questionIndex + 1} of {totalQuestions}
          </span>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${progress}%` }} />
          </div>
        </div>
        <div className="status-dot-area">
          <div className={`status-dot ${phase === "speaking" || phase === "listening" ? "active" : ""}`} />
          <span className="status-text">
            {phase === "speaking" && "Interviewer Speaking"}
            {phase === "listening" && "Your Turn"}
            {phase === "processing" && "Processing..."}
            {phase === "loading" && "Loading..."}
            {phase === "followup" && "Follow-up"}
          </span>
        </div>
      </div>

      {/* Main Area */}
      <div className="interview-main">
        {/* AI Interviewer Panel */}
        <div className="card interviewer-panel">
          <div className="interviewer-avatar">
            <div className="avatar-ring">
              <div className={`avatar-core ${phase === "speaking" ? "speaking" : ""}`}>
                <svg viewBox="0 0 80 80" width="80" height="80">
                  <circle cx="40" cy="40" r="38" fill="#0a1929" stroke="#00e5ff" strokeWidth="1.5" />
                  <circle cx="40" cy="32" r="14" fill="#00e5ff" opacity="0.15" />
                  <circle cx="40" cy="32" r="10" fill="#00e5ff" opacity="0.3" />
                  <circle cx="40" cy="32" r="6" fill="#00e5ff" />
                  <path d="M22 60 Q40 48 58 60" fill="#00e5ff" opacity="0.2" />
                  <path d="M26 62 Q40 52 54 62" stroke="#00e5ff" strokeWidth="1.5" fill="none" />
                </svg>
              </div>
            </div>
            <div className="interviewer-name">ARIA</div>
            <div className="interviewer-title">AI Interview Assistant</div>
          </div>

          <Waveform active={phase === "speaking"} />

          <div className="question-bubble">
            {phase === "loading" && (
              <div className="loading-dots">
                <span /><span /><span />
              </div>
            )}
            {phase !== "loading" && (
              <p className="question-text">
                {phase === "followup" ? followUpQuestion : (fullText || question)}
              </p>
            )}
          </div>

          {lastScore && (
            <div className="score-preview">
              <ScoreBadge score={lastScore.score} rating={lastScore.rating} />
            </div>
          )}
        </div>

        {/* Candidate Panel */}
        <div className="card candidate-panel">
          <div className="input-mode-toggle">
            <button
              className={`mode-btn ${inputMode === "text" ? "active" : ""}`}
              onClick={() => setInputMode("text")}
            >
              ⌨️ Type
            </button>
            <button
              className={`mode-btn ${inputMode === "voice" ? "active" : ""}`}
              onClick={() => setInputMode("voice")}
            >
              🎙️ Voice
            </button>
          </div>

          {inputMode === "voice" && (
            <div className="voice-area">
              <Waveform active={isRecording} />
              <div className="record-controls">
                {!isRecording ? (
                  <button
                    className="btn-record"
                    onClick={startRecording}
                    disabled={phase !== "listening" && phase !== "followup"}
                  >
                    <span className="record-dot" /> Start Recording
                  </button>
                ) : (
                  <button className="btn-stop" onClick={stopRecording}>
                    <span className="stop-square" /> Stop Recording
                  </button>
                )}
              </div>
              {transcript && (
                <div className="transcript-box">
                  <p className="transcript-label">Your Answer:</p>
                  <p className="transcript-text">{transcript}</p>
                </div>
              )}
            </div>
          )}

          {inputMode === "text" && (
            <div className="text-area-wrap">
              <textarea
                className="answer-textarea"
                placeholder="Type your answer here... Be specific and use examples where possible."
                value={typedAnswer}
                onChange={(e) => setTypedAnswer(e.target.value)}
                disabled={phase === "processing" || phase === "speaking" || phase === "loading"}
                rows={7}
              />
            </div>
          )}

          <div className="answer-actions">
            <button
              className="btn-primary"
              onClick={() => submitAnswer(currentAnswer, phase === "followup")}
              disabled={!currentAnswer.trim() || phase === "processing" || phase === "loading" || phase === "speaking"}
            >
              {phase === "processing" ? "Processing..." : phase === "followup" ? "Answer Follow-up →" : "Submit Answer →"}
            </button>
            {phase === "followup" && (
              <button
                className="btn-secondary"
                onClick={async () => {
                  await fetch(`${API_BASE}/api/session/${sessionId}/skip-followup`, { method: "POST" });
                  fetchQuestion();
                }}
              >
                Skip Follow-up
              </button>
            )}
          </div>

          <div className="tips-box">
            <p className="tips-title">💡 Tips</p>
            <ul className="tips-list">
              <li>Use the STAR method: Situation, Task, Action, Result</li>
              <li>Be specific — give concrete examples</li>
              <li>Quantify outcomes when possible</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Report Screen ─────────────────────────────────────────────────────────────
function ReportScreen({ sessionId, onRestart }) {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const res = await fetch(`${API_BASE}/api/session/${sessionId}/report`);
      const data = await res.json();
      setReport(data);
      setLoading(false);
    })();
  }, [sessionId]);

  if (loading) return <div className="screen center"><div className="loading-spinner" /></div>;
  if (!report) return <div className="screen center"><p>Failed to load report</p></div>;

  const recColors = {
    green: "#4caf50",
    blue: "#00e5ff",
    yellow: "#ff9800",
    red: "#f44336",
  };
  const recColor = recColors[report.recommendation_color] || "#00e5ff";

  return (
    <div className="screen report-screen">
      <div className="report-header">
        <h1 className="report-title">Interview Complete</h1>
        <p className="report-sub">
          {report.candidate_name} · {report.role}
        </p>
      </div>

      <div className="report-grid">
        {/* Score Card */}
        <div className="card score-card">
          <div className="score-ring-wrap">
            <svg viewBox="0 0 120 120" width="160" height="160">
              <circle cx="60" cy="60" r="52" fill="none" stroke="#1a3040" strokeWidth="8" />
              <circle
                cx="60" cy="60" r="52"
                fill="none"
                stroke={recColor}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={`${2 * Math.PI * 52 * report.average_score / 100} ${2 * Math.PI * 52}`}
                transform="rotate(-90 60 60)"
                style={{ transition: "stroke-dasharray 1.5s ease" }}
              />
              <text x="60" y="55" textAnchor="middle" fill="white" fontSize="28" fontWeight="700" fontFamily="monospace">
                {report.average_score}
              </text>
              <text x="60" y="72" textAnchor="middle" fill="#80a8c0" fontSize="10" fontFamily="monospace">
                / 100
              </text>
            </svg>
          </div>
          <div className="recommendation-badge" style={{ color: recColor, borderColor: recColor }}>
            {report.recommendation}
          </div>
          <div className="report-stats">
            <div className="stat">
              <span className="stat-val">{report.answered}</span>
              <span className="stat-label">Answered</span>
            </div>
            <div className="stat-divider" />
            <div className="stat">
              <span className="stat-val">{report.total_questions}</span>
              <span className="stat-label">Total Qs</span>
            </div>
          </div>
        </div>

        {/* Strengths & Improvements */}
        <div className="side-cards">
          {report.strengths.length > 0 && (
            <div className="card feedback-card strengths">
              <h3 className="feedback-title">✅ Strengths</h3>
              {report.strengths.map((s, i) => (
                <p key={i} className="feedback-item">{s}</p>
              ))}
            </div>
          )}
          {report.improvements.length > 0 && (
            <div className="card feedback-card improvements">
              <h3 className="feedback-title">📈 Areas to Improve</h3>
              {report.improvements.map((s, i) => (
                <p key={i} className="feedback-item">{s}</p>
              ))}
            </div>
          )}
          {report.strengths.length === 0 && report.improvements.length === 0 && (
            <div className="card feedback-card">
              <p style={{ color: "#80a8c0", fontSize: 14 }}>
                Complete more questions to see detailed feedback.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Answer breakdown */}
      <div className="card answers-card">
        <h3 className="section-title">Answer Breakdown</h3>
        <div className="answer-list">
          {report.answers.map((entry, i) => (
            <div key={i} className="answer-entry">
              <div className="answer-entry-header">
                <span className="answer-q-num">Q{i + 1}</span>
                <p className="answer-question">{entry.question}</p>
                <ScoreBadge score={entry.score.score} rating={entry.score.rating} />
              </div>
              <p className="answer-text-preview">{entry.answer || "(no answer)"}</p>
            </div>
          ))}
        </div>
      </div>

      <button className="btn-primary restart-btn" onClick={onRestart}>
        Start New Interview
      </button>
    </div>
  );
}

// ─── Root App ─────────────────────────────────────────────────────────────────
export default function App() {
  const [screen, setScreen] = useState("setup"); // setup | interview | report
  const [sessionId, setSessionId] = useState(null);
  const [totalQuestions, setTotalQuestions] = useState(0);
  const [candidateName, setCandidateName] = useState("");

  const handleStart = (sid, total, name) => {
    setSessionId(sid);
    setTotalQuestions(total);
    setCandidateName(name);
    setScreen("interview");
  };

  const handleFinish = () => setScreen("report");
  const handleRestart = () => setScreen("setup");

  return (
    <>
      <style>{`
        * { box-sizing: border-box; margin: 0; padding: 0; }

        body {
          background: #050e18;
          color: #e0f0ff;
          font-family: 'Sora', 'Segoe UI', sans-serif;
          min-height: 100vh;
        }

        @import url('https://fonts.googleapis.com/css2?family=Sora:wght@300;400;600;700&family=Space+Mono:wght@400;700&display=swap');

        .screen {
          min-height: 100vh;
          padding: 32px 24px;
          max-width: 1100px;
          margin: 0 auto;
        }
        .screen.center {
          display: flex; align-items: center; justify-content: center;
        }

        /* Logo */
        .logo-area {
          display: flex; align-items: center; gap: 16px; margin-bottom: 40px;
        }
        .logo-text {
          font-family: 'Space Mono', monospace;
          font-size: 28px;
          font-weight: 700;
          color: #00e5ff;
          letter-spacing: 2px;
        }
        .logo-sub { color: #4a7090; font-size: 12px; letter-spacing: 1px; margin-top: 2px; }

        /* Cards */
        .card {
          background: #0a1929;
          border: 1px solid #1a3040;
          border-radius: 16px;
          padding: 28px;
        }

        /* Setup */
        .setup-card { max-width: 560px; }
        .section-title {
          font-family: 'Space Mono', monospace;
          font-size: 18px;
          color: #00e5ff;
          margin-bottom: 24px;
          letter-spacing: 1px;
        }
        .field-group { margin-bottom: 20px; }
        .field-label {
          display: block;
          font-size: 11px;
          color: #4a7090;
          letter-spacing: 1.5px;
          text-transform: uppercase;
          margin-bottom: 8px;
          font-weight: 600;
        }
        .field-input {
          width: 100%;
          background: #050e18;
          border: 1px solid #1a3040;
          border-radius: 8px;
          padding: 12px 16px;
          color: #e0f0ff;
          font-size: 14px;
          font-family: inherit;
          outline: none;
          transition: border-color 0.2s;
        }
        .field-input:focus { border-color: #00e5ff; }

        .track-grid {
          display: flex; gap: 10px; flex-wrap: wrap;
        }
        .track-btn {
          flex: 1; min-width: 140px;
          background: #050e18;
          border: 1px solid #1a3040;
          border-radius: 10px;
          padding: 12px 16px;
          color: #80a8c0;
          font-size: 13px;
          cursor: pointer;
          display: flex; align-items: center; gap: 8px;
          transition: all 0.2s;
          font-family: inherit;
        }
        .track-btn:hover { border-color: #00e5ff40; color: #e0f0ff; }
        .track-btn.selected {
          border-color: #00e5ff;
          color: #00e5ff;
          background: #00e5ff10;
        }
        .track-check { margin-left: auto; }
        .track-icon { font-size: 16px; }

        /* Buttons */
        .btn-primary {
          background: #00e5ff;
          color: #050e18;
          border: none;
          border-radius: 10px;
          padding: 14px 28px;
          font-size: 14px;
          font-weight: 700;
          cursor: pointer;
          font-family: 'Space Mono', monospace;
          letter-spacing: 0.5px;
          transition: all 0.2s;
          width: 100%;
          margin-top: 8px;
        }
        .btn-primary:hover:not(:disabled) { background: #33ecff; transform: translateY(-1px); }
        .btn-primary:disabled { opacity: 0.4; cursor: not-allowed; }
        .btn-secondary {
          background: transparent;
          color: #80a8c0;
          border: 1px solid #1a3040;
          border-radius: 10px;
          padding: 12px 20px;
          font-size: 13px;
          cursor: pointer;
          font-family: inherit;
          transition: all 0.2s;
        }
        .btn-secondary:hover { border-color: #4a7090; color: #e0f0ff; }

        .footer-note {
          text-align: center;
          color: #2a4050;
          font-size: 12px;
          margin-top: 24px;
        }

        /* Interview Header */
        .interview-header {
          display: flex; align-items: center; gap: 16px;
          margin-bottom: 24px; flex-wrap: wrap;
        }
        .candidate-chip {
          display: flex; align-items: center; gap: 8px;
          background: #0a1929; border: 1px solid #1a3040;
          border-radius: 100px; padding: 8px 16px 8px 8px;
        }
        .avatar {
          width: 32px; height: 32px; border-radius: 50%;
          background: #00e5ff20; border: 1px solid #00e5ff;
          display: flex; align-items: center; justify-content: center;
          font-size: 14px; font-weight: 700; color: #00e5ff;
        }
        .progress-area { flex: 1; min-width: 200px; }
        .progress-label { font-size: 11px; color: #4a7090; margin-bottom: 6px; display: block; }
        .progress-track {
          height: 4px; background: #1a3040; border-radius: 4px; overflow: hidden;
        }
        .progress-fill {
          height: 100%; background: linear-gradient(90deg, #00e5ff, #0090ff);
          border-radius: 4px; transition: width 0.8s ease;
        }
        .status-dot-area { display: flex; align-items: center; gap: 8px; }
        .status-dot {
          width: 8px; height: 8px; border-radius: 50%; background: #1a3040;
          transition: background 0.3s;
        }
        .status-dot.active { background: #00e5ff; box-shadow: 0 0 8px #00e5ff80; animation: pulse 1.5s infinite; }
        .status-text { font-size: 12px; color: #4a7090; }

        /* Interview Main */
        .interview-main { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
        @media (max-width: 700px) { .interview-main { grid-template-columns: 1fr; } }

        /* Interviewer Panel */
        .interviewer-panel { display: flex; flex-direction: column; align-items: center; gap: 20px; }
        .interviewer-avatar { text-align: center; }
        .avatar-ring {
          width: 100px; height: 100px;
          border-radius: 50%;
          border: 2px solid #00e5ff20;
          display: flex; align-items: center; justify-content: center;
          margin: 0 auto 8px;
          box-shadow: 0 0 30px #00e5ff10;
        }
        .avatar-core { border-radius: 50%; }
        .avatar-core.speaking {
          animation: avatarPulse 1s ease-in-out infinite alternate;
        }
        .interviewer-name {
          font-family: 'Space Mono', monospace;
          font-size: 16px; font-weight: 700;
          color: #00e5ff; letter-spacing: 3px;
        }
        .interviewer-title { font-size: 11px; color: #4a7090; margin-top: 4px; letter-spacing: 1px; }

        .question-bubble {
          background: #050e18;
          border: 1px solid #1a3040;
          border-radius: 12px;
          padding: 16px 20px;
          width: 100%;
          min-height: 80px;
          display: flex; align-items: center; justify-content: center;
        }
        .question-text { font-size: 14px; line-height: 1.7; color: #c0d8f0; text-align: center; }

        .score-preview {
          display: flex; justify-content: center;
          padding: 8px; background: #050e18;
          border-radius: 8px; width: 100%;
        }

        /* Candidate Panel */
        .candidate-panel { display: flex; flex-direction: column; gap: 16px; }
        .input-mode-toggle {
          display: flex; gap: 8px;
          background: #050e18; border-radius: 8px; padding: 4px;
          width: fit-content;
        }
        .mode-btn {
          padding: 8px 16px; border-radius: 6px;
          background: transparent; border: none;
          color: #4a7090; font-size: 13px;
          cursor: pointer; transition: all 0.2s;
          font-family: inherit;
        }
        .mode-btn.active { background: #1a3040; color: #00e5ff; }

        .voice-area { display: flex; flex-direction: column; gap: 16px; align-items: center; }
        .record-controls { display: flex; gap: 12px; }
        .btn-record {
          background: #00e5ff10; border: 1px solid #00e5ff40;
          color: #00e5ff; border-radius: 10px;
          padding: 12px 20px; font-size: 13px; cursor: pointer;
          display: flex; align-items: center; gap: 8px;
          font-family: inherit; transition: all 0.2s;
        }
        .btn-record:hover { background: #00e5ff20; }
        .btn-record:disabled { opacity: 0.4; cursor: not-allowed; }
        .record-dot {
          width: 8px; height: 8px; border-radius: 50%; background: #00e5ff;
          animation: pulse 1.2s infinite;
        }
        .btn-stop {
          background: #f4433610; border: 1px solid #f4433640;
          color: #f44336; border-radius: 10px;
          padding: 12px 20px; font-size: 13px; cursor: pointer;
          display: flex; align-items: center; gap: 8px;
          font-family: inherit;
        }
        .stop-square { width: 8px; height: 8px; background: #f44336; border-radius: 1px; }

        .transcript-box {
          background: #050e18; border: 1px solid #1a3040;
          border-radius: 8px; padding: 12px 16px; width: 100%;
        }
        .transcript-label { font-size: 10px; color: #4a7090; margin-bottom: 4px; text-transform: uppercase; letter-spacing: 1px; }
        .transcript-text { font-size: 13px; color: #c0d8f0; line-height: 1.6; }

        .text-area-wrap { flex: 1; }
        .answer-textarea {
          width: 100%; background: #050e18;
          border: 1px solid #1a3040; border-radius: 10px;
          padding: 14px 16px; color: #e0f0ff;
          font-size: 14px; font-family: inherit;
          resize: none; outline: none; transition: border-color 0.2s;
          line-height: 1.7;
        }
        .answer-textarea:focus { border-color: #00e5ff40; }
        .answer-textarea:disabled { opacity: 0.5; }

        .answer-actions { display: flex; gap: 10px; flex-wrap: wrap; }
        .answer-actions .btn-primary { width: auto; flex: 1; margin-top: 0; }

        .tips-box {
          background: #050e18; border: 1px solid #1a3040;
          border-radius: 8px; padding: 12px 16px;
        }
        .tips-title { font-size: 11px; color: #4a7090; margin-bottom: 6px; font-weight: 600; }
        .tips-list { list-style: none; }
        .tips-list li {
          font-size: 12px; color: #3a6080;
          padding: 2px 0; padding-left: 12px; position: relative;
        }
        .tips-list li::before { content: "—"; position: absolute; left: 0; }

        /* Report */
        .report-header { text-align: center; margin-bottom: 32px; }
        .report-title {
          font-family: 'Space Mono', monospace;
          font-size: 28px; font-weight: 700; color: #00e5ff;
          letter-spacing: 2px; margin-bottom: 8px;
        }
        .report-sub { color: #4a7090; font-size: 14px; }

        .report-grid { display: grid; grid-template-columns: auto 1fr; gap: 20px; margin-bottom: 20px; }
        @media (max-width: 600px) { .report-grid { grid-template-columns: 1fr; } }

        .score-card {
          display: flex; flex-direction: column;
          align-items: center; gap: 16px; min-width: 200px;
        }
        .score-ring-wrap { position: relative; }
        .recommendation-badge {
          border: 1.5px solid;
          border-radius: 100px;
          padding: 6px 20px;
          font-family: 'Space Mono', monospace;
          font-size: 12px; font-weight: 700;
          letter-spacing: 2px;
          text-transform: uppercase;
        }
        .report-stats { display: flex; align-items: center; gap: 16px; }
        .stat { text-align: center; }
        .stat-val { display: block; font-size: 24px; font-weight: 700; color: #e0f0ff; font-family: 'Space Mono', monospace; }
        .stat-label { font-size: 10px; color: #4a7090; letter-spacing: 1px; }
        .stat-divider { width: 1px; height: 36px; background: #1a3040; }

        .side-cards { display: flex; flex-direction: column; gap: 12px; }
        .feedback-card { }
        .feedback-title { font-size: 12px; font-weight: 700; color: #80a8c0; margin-bottom: 10px; letter-spacing: 0.5px; }
        .feedback-item { font-size: 13px; color: #c0d8f0; line-height: 1.6; margin-bottom: 4px; }

        .answers-card { margin-bottom: 24px; }
        .answer-list { display: flex; flex-direction: column; gap: 16px; margin-top: 16px; }
        .answer-entry {
          border: 1px solid #1a3040; border-radius: 10px; padding: 16px;
        }
        .answer-entry-header { display: flex; align-items: flex-start; gap: 12px; margin-bottom: 8px; }
        .answer-q-num {
          font-family: 'Space Mono', monospace; font-size: 11px;
          color: #00e5ff; background: #00e5ff10;
          border: 1px solid #00e5ff30; border-radius: 4px;
          padding: 2px 8px; white-space: nowrap; margin-top: 2px;
        }
        .answer-question { flex: 1; font-size: 13px; color: #80a8c0; line-height: 1.5; }
        .answer-text-preview { font-size: 13px; color: #4a7090; line-height: 1.6; padding-left: 44px; font-style: italic; }

        .restart-btn { max-width: 280px; margin: 0 auto; display: block; width: 100%; }

        /* Loading */
        .loading-dots { display: flex; gap: 6px; }
        .loading-dots span {
          width: 6px; height: 6px; border-radius: 50%; background: #1a3040;
          animation: dotBounce 1s ease-in-out infinite;
        }
        .loading-dots span:nth-child(2) { animation-delay: 0.2s; }
        .loading-dots span:nth-child(3) { animation-delay: 0.4s; }

        .loading-spinner {
          width: 40px; height: 40px; border-radius: 50%;
          border: 2px solid #1a3040; border-top-color: #00e5ff;
          animation: spin 0.8s linear infinite;
        }

        /* Animations */
        @keyframes waveform {
          0% { height: 6px; }
          100% { height: 36px; }
        }
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.4; }
        }
        @keyframes avatarPulse {
          0% { filter: drop-shadow(0 0 4px #00e5ff40); }
          100% { filter: drop-shadow(0 0 16px #00e5ff80); }
        }
        @keyframes dotBounce {
          0%, 80%, 100% { transform: scale(0.8); background: #1a3040; }
          40% { transform: scale(1.2); background: #00e5ff; }
        }
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>

      {screen === "setup" && <SetupScreen onStart={handleStart} />}
      {screen === "interview" && (
        <InterviewScreen
          sessionId={sessionId}
          totalQuestions={totalQuestions}
          candidateName={candidateName}
          onFinish={handleFinish}
        />
      )}
      {screen === "report" && <ReportScreen sessionId={sessionId} onRestart={handleRestart} />}
    </>
  );
}
