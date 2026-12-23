"use client";

import { useRef, useState, type MouseEvent } from "react";

export type CoachAvatarState = "idle" | "thinking" | "speaking";
export type CoachMood = "positive" | "caution" | "neutral";

type Props = {
  state: CoachAvatarState;
  mood: CoachMood;
  providerLabel: string;
  isVoicing: boolean;
  onToggleVoice: () => void;
  canVoice: boolean;
};

const stateCopy: Record<CoachAvatarState, string> = {
  idle: "Sẵn sàng giải đáp theo số đo thật",
  thinking: "Đang đọc số đo sinh cơ học...",
  speaking: "Đang phản hồi tư vấn kỹ thuật",
};

export function CoachAvatar3D({ state, mood, providerLabel, isVoicing, onToggleVoice, canVoice }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ rx: 3, ry: -5 });
  const [boop, setBoop] = useState(false);

  function onMove(e: MouseEvent<HTMLDivElement>) {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -y * 22, ry: x * 24 });
  }

  function onLeave() {
    setTilt({ rx: 3, ry: -5 });
  }

  function handleBoop() {
    setBoop(true);
    setTimeout(() => setBoop(false), 520);
  }

  const speaking = state === "speaking" || isVoicing;
  const thinking = state === "thinking";
  const active = thinking || speaking;
  const happyEyes = (mood === "positive" && !thinking) || boop;

  return (
    <div className={`coach3d-stage mood-${mood} state-${state}`}>
      <div
        ref={stageRef}
        className="coach3d-rig-wrap"
        onMouseMove={onMove}
        onMouseLeave={onLeave}
        onClick={handleBoop}
        title="Rê chuột hoặc bấm nhẹ vào HLV AI"
      >
        <div
          className={`coach3d-rig ${boop ? "boop" : ""}`}
          style={{ transform: `rotateX(${tilt.rx.toFixed(1)}deg) rotateY(${tilt.ry.toFixed(1)}deg)` }}
        >
          {/* Soft floating aura */}
          <div className="coach3d-aura" aria-hidden="true" />

          {/* Cute Chibi 3D Gym Coach Mascot */}
          <svg
            className={`coach3d-mascot ${speaking ? "talking" : ""} ${thinking ? "thinking" : ""}`}
            width="78"
            height="78"
            viewBox="0 0 88 88"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="chibiShell" x1="16" y1="14" x2="72" y2="74" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#f5fff9" />
                <stop offset="55%" stopColor="#d5f6e3" />
                <stop offset="100%" stopColor="#9ce0bd" />
              </linearGradient>
              <linearGradient id="chibiFace" x1="24" y1="30" x2="64" y2="66" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#164334" />
                <stop offset="100%" stopColor="#0c261e" />
              </linearGradient>
              <linearGradient id="chibiPod" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#d8f370" />
                <stop offset="100%" stopColor="#34d399" />
              </linearGradient>
              <radialGradient id="chibiOrb" cx="35%" cy="30%" r="65%">
                <stop offset="0%" stopColor="#f6ffad" />
                <stop offset="100%" stopColor="#a3e635" />
              </radialGradient>
            </defs>

            {/* Cute bouncy antenna */}
            <g className="coach3d-antenna">
              <path d="M44 21 L44 12" stroke="#9ce0bd" strokeWidth="3.2" strokeLinecap="round" />
              <circle cx="44" cy="9.5" r="5" fill="url(#chibiOrb)" stroke="#ffffff" strokeWidth="1.2" />
              <circle cx="42.4" cy="8" r="1.4" fill="#ffffff" opacity="0.85" />
            </g>

            {/* Cute rounded ear-pods */}
            <rect x="9" y="38" width="9" height="18" rx="4.5" fill="url(#chibiPod)" />
            <rect x="70" y="38" width="9" height="18" rx="4.5" fill="url(#chibiPod)" />

            {/* Glossy 3D pill head */}
            <rect
              x="16"
              y="21"
              width="56"
              height="48"
              rx="23"
              fill="url(#chibiShell)"
              stroke="#ffffff"
              strokeWidth="1.6"
            />
            {/* Top specular highlight */}
            <path d="M29 25.5 C36 23 52 23 59 25.5" stroke="#ffffff" strokeWidth="2.8" strokeLinecap="round" opacity="0.75" />

            {/* Friendly rounded visor screen */}
            <rect x="23" y="30" width="42" height="31" rx="14" fill="url(#chibiFace)" />
            {/* Soft glass sheen */}
            <path d="M29 33.5 C35 32 45 32 51 33.5" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" opacity="0.18" />

            {/* Rosy chibi blush cheeks */}
            <ellipse cx="30" cy="51.5" rx="4.2" ry="2.5" fill="#ff8fab" opacity="0.62" />
            <ellipse cx="58" cy="51.5" rx="4.2" ry="2.5" fill="#ff8fab" opacity="0.62" />

            {/* Expressive Cute Eyes */}
            {happyEyes ? (
              <g stroke="#d8f370" strokeWidth="3.2" strokeLinecap="round" fill="none">
                <path d="M31 45.5 Q35.5 39.5 40 45.5" />
                <path d="M48 45.5 Q52.5 39.5 57 45.5" />
              </g>
            ) : (
              <g className="coach3d-eye-group">
                {/* Left big glossy eye */}
                <circle cx="35.5" cy="44" r="4.6" fill="#7cf5c2" />
                <circle cx="35.5" cy="44" r="2.7" fill="#0d2c22" />
                <circle cx="33.8" cy="42.2" r="1.6" fill="#ffffff" />
                <circle cx="37.2" cy="45.6" r="0.8" fill="#ffffff" opacity="0.85" />
                {/* Right big glossy eye */}
                <circle cx="52.5" cy="44" r="4.6" fill="#7cf5c2" />
                <circle cx="52.5" cy="44" r="2.7" fill="#0d2c22" />
                <circle cx="50.8" cy="42.2" r="1.6" fill="#ffffff" />
                <circle cx="54.2" cy="45.6" r="0.8" fill="#ffffff" opacity="0.85" />
              </g>
            )}

            {/* Cute Mouth (smiles, talks, or thinks) */}
            {speaking ? (
              <ellipse className="coach3d-mouth-talk" cx="44" cy="53" rx="4.2" ry="3.2" fill="#d8f370" />
            ) : thinking ? (
              <g fill="#7dd3fc">
                <circle className="coach3d-think-dot d1" cx="40" cy="53" r="1.7" />
                <circle className="coach3d-think-dot d2" cx="44" cy="53" r="1.7" />
                <circle className="coach3d-think-dot d3" cx="48" cy="53" r="1.7" />
              </g>
            ) : (
              <path
                d="M39.5 51.5 Q44 56 48.5 51.5"
                stroke="#d8f370"
                strokeWidth="2.6"
                strokeLinecap="round"
                fill="none"
              />
            )}

            {/* Little floating ground shadow */}
            <ellipse className="coach3d-shadow" cx="44" cy="79" rx="18" ry="3.2" fill="#000000" opacity="0.28" />
          </svg>
        </div>
      </div>

      <div className="coach3d-meta">
        <div className="coach3d-top-row">
          <strong>HLV AI 3D</strong>
          <span className="coach3d-provider">{providerLabel}</span>
        </div>
        <p className="coach3d-status">
          <i className={`coach3d-dot ${active ? "live" : ""}`} />
          <span>{isVoicing ? "Đang đọc phản hồi bằng giọng nói..." : stateCopy[state]}</span>
        </p>
        {canVoice && (
          <button type="button" className={`coach3d-voice-btn ${isVoicing ? "on" : ""}`} onClick={onToggleVoice}>
            {isVoicing ? "■ Dừng đọc" : "🔊 Nghe HLV đọc"}
          </button>
        )}
      </div>
    </div>
  );
}
