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
  thinking: "Đang phân tích JSON sinh cơ học...",
  speaking: "Đang phản hồi tư vấn kỹ thuật",
};

export function CoachAvatar3D({ state, mood, providerLabel, isVoicing, onToggleVoice, canVoice }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ rx: 4, ry: -6 });

  function onMove(e: MouseEvent<HTMLDivElement>) {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -y * 26, ry: x * 28 });
  }

  function onLeave() {
    setTilt({ rx: 4, ry: -6 });
  }

  const active = state === "thinking" || state === "speaking" || isVoicing;

  return (
    <div className={`coach3d-stage mood-${mood} state-${state}`}>
      <div
        ref={stageRef}
        className="coach3d-rig-wrap"
        onMouseMove={onMove}
        onMouseLeave={onLeave}
        title="Rê chuột để xoay Trợ lý HLV AI 3D"
      >
        <div
          className="coach3d-rig"
          style={{ transform: `rotateX(${tilt.rx.toFixed(1)}deg) rotateY(${tilt.ry.toFixed(1)}deg)` }}
        >
          {/* Outer 3D Orbit Rings */}
          <div className="coach3d-ring ring-a" />
          <div className="coach3d-ring ring-b" />

          {/* Levitating 3D Bot Head / Core */}
          <div className="coach3d-core">
            <div className="coach3d-visor">
              <div className="coach3d-eyes">
                <span className="coach3d-eye" />
                <span className="coach3d-eye" />
              </div>
              <div className={`coach3d-wave ${active ? "active" : ""}`} aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
                <i />
              </div>
            </div>
          </div>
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
