"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";

export function HeroBiomechanics3D() {
  const stageRef = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ rx: 6, ry: -10 });
  const [scanning, setScanning] = useState(false);
  const [phase, setPhase] = useState(0); // 0..1 smooth squat cycle

  // Smooth continuous squat animation for the holographic skeleton
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = ((now - start) % 3400) / 3400; // 3.4s per rep
      const squatDepth = 0.5 - 0.5 * Math.cos(t * Math.PI * 2); // 0 (stand) -> 1 (bottom) -> 0
      setPhase(squatDepth);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  function onMove(e: MouseEvent<HTMLDivElement>) {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -y * 26, ry: x * 30 });
  }

  function onLeave() {
    setTilt({ rx: 6, ry: -10 });
  }

  function triggerScan() {
    setScanning(true);
    setTimeout(() => setScanning(false), 1100);
  }

  // Kinematic side-view skeleton coordinates driven by phase (0=stand, 1=deep squat)
  const ankle = { x: 112, y: 174 };
  const knee = { x: 118 + phase * 22, y: 128 + phase * 10 };
  const hip = { x: 108 - phase * 28, y: 86 + phase * 42 };
  const shoulder = { x: 110 + phase * 6, y: 38 + phase * 46 };
  const head = { x: shoulder.x + 4 + phase * 5, y: shoulder.y - 16 };

  const kneeDeg = Math.round(172 - phase * 85); // 172° -> 87°
  const trunkDeg = Math.round(6 + phase * 26); // 6° -> 32°
  const isDeep = kneeDeg <= 100;

  return (
    <div
      ref={stageRef}
      className="hero-3d-container"
      onMouseMove={onMove}
      onMouseLeave={onLeave}
      onClick={triggerScan}
      title="Rê chuột để xoay mô hình 3D • Nhấn để quét xung sinh cơ học"
    >
      <div className="hero-3d-glow" aria-hidden="true" />

      <div
        className="hero-3d-stage"
        style={{
          transform: `rotateX(${tilt.rx.toFixed(1)}deg) rotateY(${tilt.ry.toFixed(1)}deg)`,
        }}
      >
        {/* Core Holographic Sphere */}
        <div className="hero-3d-sphere">
          <div className={`hero-3d-sweep ${scanning ? "fast" : ""}`} />
          <div className="hero-3d-ring ring-outer" />
          <div className="hero-3d-ring ring-mid" />
          <div className="hero-3d-ring ring-inner" />
        </div>

        {/* 3D Rotating Wireframe Cage */}
        <div className="hero-3d-wireframe">
          <div className="wf-circle wf-y0" />
          <div className="wf-circle wf-y45" />
          <div className="wf-circle wf-y90" />
          <div className="wf-circle wf-y135" />
          <div className="wf-circle wf-equator" />
        </div>

        {/* Orbiting Telemetry Badges */}
        <div className="hero-3d-orbit orbit-1">
          <div className="orbit-badge badge-lime">MediaPipe 33D</div>
        </div>
        <div className="hero-3d-orbit orbit-2">
          <div className="orbit-badge badge-cyan">Sav-Gol 30FPS</div>
        </div>

        {/* Floating Live Squat Skeleton Layer (elevated in Z-space) */}
        <div className="hero-3d-skeleton-layer">
          <svg viewBox="0 0 220 200" className="hero-3d-svg" aria-hidden="true">
            {/* Vertical plumb line */}
            <line
              x1={ankle.x}
              y1="20"
              x2={ankle.x}
              y2="184"
              stroke="rgba(216,243,112,0.28)"
              strokeDasharray="4 4"
              strokeWidth="1.2"
            />
            {/* Floor line */}
            <line x1="48" y1="180" x2="172" y2="180" stroke="rgba(52,211,153,0.4)" strokeWidth="1.5" />

            {/* Trunk bone */}
            <line
              x1={shoulder.x}
              y1={shoulder.y}
              x2={hip.x}
              y2={hip.y}
              stroke="#38bdf8"
              strokeWidth="4.5"
              strokeLinecap="round"
            />
            {/* Thigh & Shin bones */}
            <polyline
              points={`${hip.x},${hip.y} ${knee.x},${knee.y} ${ankle.x},${ankle.y}`}
              fill="none"
              stroke={isDeep ? "#4ade80" : "#d8f370"}
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Foot */}
            <line
              x1={ankle.x}
              y1={ankle.y}
              x2={ankle.x + 22}
              y2={ankle.y + 4}
              stroke="#34d399"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            {/* Head */}
            <circle cx={head.x} cy={head.y} r="10" fill="rgba(216,243,112,0.18)" stroke="#d8f370" strokeWidth="2.2" />

            {/* Joints */}
            {[shoulder, hip, knee, ankle].map((pt, i) => (
              <g key={i}>
                <circle cx={pt.x} cy={pt.y} r="7.5" fill="rgba(216,243,112,0.22)" />
                <circle cx={pt.x} cy={pt.y} r="4" fill="#fff" stroke="#081a14" strokeWidth="1.8" />
              </g>
            ))}

            {/* Dynamic Knee Angle Callout */}
            <rect x={knee.x + 10} y={knee.y - 12} width="54" height="20" rx="6" fill="rgba(7,24,18,0.88)" stroke={isDeep ? "#4ade80" : "#d8f370"} strokeWidth="1" />
            <text x={knee.x + 37} y={knee.y + 2} textAnchor="middle" fontSize="10.5" fontWeight="800" fill={isDeep ? "#4ade80" : "#d8f370"}>
              {kneeDeg}°
            </text>
          </svg>
        </div>

        {/* Floating Live HUD Cards */}
        <div className="hero-3d-hud hud-left">
          <span>GÓC GỐI</span>
          <strong className={isDeep ? "text-emerald" : ""}>{kneeDeg}°</strong>
        </div>
        <div className="hero-3d-hud hud-right">
          <span>NGẢ THÂN</span>
          <strong>{trunkDeg}°</strong>
        </div>
        <div className="hero-3d-hud hud-bottom">
          <i className={`hud-dot ${isDeep ? "deep" : ""}`} />
          <span>{isDeep ? "DEMO v1.0: SQUAT • ĐẠT NGƯỠNG" : "ĐỘNG CƠ PHÂN TÍCH ĐA BÀI TẬP"}</span>
        </div>
      </div>
    </div>
  );
}
