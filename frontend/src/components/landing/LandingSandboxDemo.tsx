"use client";

import { useState } from "react";
import { FormScoreRing } from "../FormScoreRing";

type ScenarioKey = "optimal" | "shallow" | "lean";

type Scenario = {
  id: ScenarioKey;
  tab: string;
  badge: string;
  tone: "ok" | "warn";
  score: number;
  kneeDeg: number;
  trunkDeg: number;
  smoothness: number;
  tempo: string;
  pose: {
    shoulder: [number, number];
    hip: [number, number];
    knee: [number, number];
    ankle: [number, number];
  };
  good: string;
  fix: string;
  coachQuote: string;
  drill: string;
};

const SCENARIOS: Record<ScenarioKey, Scenario> = {
  optimal: {
    id: "optimal",
    tab: "Squat đạt chuẩn",
    badge: "ĐẠT NGƯỠNG THAM CHIẾU",
    tone: "ok",
    score: 94,
    kneeDeg: 86.2,
    trunkDeg: 31.5,
    smoothness: 89,
    tempo: "1.4s hạ / 1.1s đẩy",
    pose: {
      shoulder: [116, 82],
      hip: [82, 128],
      knee: [140, 136],
      ankle: [112, 180],
    },
    good: "Độ sâu gối đạt 86.2° (≤ 100°), thân người giữ ổn định 31.5° và nhịp hạ–đẩy rất mượt.",
    fix: "Chưa phát hiện sai lệch nổi bật so với ngưỡng thử nghiệm. Duy trì kiểm soát tốt ở các hiệp sau.",
    coachQuote:
      "Tuyệt vời! Quỹ đạo thân và ống chân gần như song song ở điểm đáy (86.2°). Bạn có thể giữ nhịp Tempo 2-1-1 này để tăng dần mức tạ an toàn.",
    drill: "Khởi động khớp hông – cổ chân 5 phút & giữ nhịp Tempo 2-1-1.",
  },
  shallow: {
    id: "shallow",
    tab: "Lỗi Squat hơi nông",
    badge: "CẦN XEM LẠI ĐỘ SÂU",
    tone: "warn",
    score: 68,
    kneeDeg: 114.6,
    trunkDeg: 34.0,
    smoothness: 81,
    tempo: "0.9s hạ / 0.8s đẩy",
    pose: {
      shoulder: [115, 62],
      hip: [92, 108],
      knee: [134, 136],
      ankle: [112, 180],
    },
    good: "Thân người giữ thẳng tốt (34.0° ≤ 45°), không bị đổ lưng về trước.",
    fix: "Điểm đáy dừng ở góc gối 114.6° (vượt ngưỡng tham chiếu 100°) và pha hạ xuống hơi nhanh (0.9s).",
    coachQuote:
      "Lưng bạn rất ổn định (34°), nhưng hông dừng hơi sớm ở 114.6°. Hãy giảm tốc độ hạ xuống còn 2 giây và thử ngồi chạm ghế thấp để quen cảm giác độ sâu.",
    drill: "Goblet Squat dừng 2 giây ở đáy hoặc Box Squat ngang gối.",
  },
  lean: {
    id: "lean",
    tab: "Lỗi đổ thân về trước",
    badge: "CẦN XEM LẠI ĐỘ NGẢ THÂN",
    tone: "warn",
    score: 62,
    kneeDeg: 93.4,
    trunkDeg: 53.8,
    smoothness: 74,
    tempo: "1.2s hạ / 1.5s đẩy",
    pose: {
      shoulder: [144, 96],
      hip: [78, 126],
      knee: [132, 138],
      ankle: [112, 180],
    },
    good: "Độ sâu gối đạt 93.4° (trong ngưỡng thử nghiệm ≤ 100°).",
    fix: "Độ ngả thân đạt 53.8° (vượt ngưỡng tham chiếu 45°), có xu hướng gập hông sớm khi bắt đầu đẩy lên.",
    coachQuote:
      "Bạn xuống đủ sâu (93.4°), nhưng thân người đổ về trước 53.8° khi rời đáy. Hãy hít sâu gồng chặt bụng (bracing) và mở ngực trước khi hạ người.",
    drill: "Giãn cổ chân (Ankle Dorsiflexion) 5 phút + Front/Goblet Squat giữ ngực cao.",
  },
};

export function LandingSandboxDemo() {
  const [activeKey, setActiveKey] = useState<ScenarioKey>("optimal");
  const sc = SCENARIOS[activeKey];
  const [sx, sy] = sc.pose.shoulder;
  const [hx, hy] = sc.pose.hip;
  const [kx, ky] = sc.pose.knee;
  const [ax, ay] = sc.pose.ankle;

  const kneeOk = sc.kneeDeg <= 100;
  const trunkOk = sc.trunkDeg <= 45;

  return (
    <div className="sandbox-shell">
      <div className="sandbox-top-bar">
        <div className="sandbox-tabs" role="tablist" aria-label="Kịch bản Squat mô phỏng">
          {(Object.keys(SCENARIOS) as ScenarioKey[]).map((key) => {
            const item = SCENARIOS[key];
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={activeKey === key}
                className={`sandbox-tab ${activeKey === key ? "active" : ""}`}
                onClick={() => setActiveKey(key)}
              >
                <i className={`sb-dot ${item.tone}`} />
                {item.tab}
              </button>
            );
          })}
        </div>
        <span className="sandbox-sim-badge">DỮ LIỆU MÔ PHỎNG MINH HỌA</span>
      </div>

      <div className="sandbox-grid">
        {/* Left: Live Pose Visualization */}
        <div className="sandbox-visual-panel">
          <div className="sandbox-visual-head">
            <span>MÔ PHỎNG KHUNG XƯƠNG ĐIỂM ĐÁY</span>
            <b className={`sb-pill ${sc.tone}`}>{sc.badge}</b>
          </div>

          <div className="sandbox-stage">
            <svg viewBox="0 0 240 205" className="sandbox-svg" role="img" aria-label={sc.tab}>
              {/* Subtle grid */}
              <line x1="24" y1="184" x2="216" y2="184" stroke="rgba(216,243,112,0.28)" strokeWidth="1.5" />
              <line x1={ax} y1="22" x2={ax} y2="184" stroke="rgba(255,255,255,0.22)" strokeDasharray="4 4" strokeWidth="1.2" />

              {/* Trunk */}
              <line
                x1={sx}
                y1={sy}
                x2={hx}
                y2={hy}
                stroke={trunkOk ? "#34d399" : "#f59e0b"}
                strokeWidth="5.5"
                strokeLinecap="round"
                style={{ transition: "all 0.45s cubic-bezier(.22,1,.36,1)" }}
              />
              {/* Thigh & Shin */}
              <line
                x1={hx}
                y1={hy}
                x2={kx}
                y2={ky}
                stroke={kneeOk ? "#d8f370" : "#f59e0b"}
                strokeWidth="5.5"
                strokeLinecap="round"
                style={{ transition: "all 0.45s cubic-bezier(.22,1,.36,1)" }}
              />
              <line
                x1={kx}
                y1={ky}
                x2={ax}
                y2={ay}
                stroke="#38bdf8"
                strokeWidth="5.5"
                strokeLinecap="round"
                style={{ transition: "all 0.45s cubic-bezier(.22,1,.36,1)" }}
              />
              {/* Foot */}
              <line x1={ax} y1={ay} x2={ax + 24} y2={ay + 3} stroke="#38bdf8" strokeWidth="4" strokeLinecap="round" />

              {/* Head */}
              <circle
                cx={sx + 8}
                cy={sy - 16}
                r="11"
                fill="rgba(216,243,112,0.16)"
                stroke="#d8f370"
                strokeWidth="2.2"
                style={{ transition: "all 0.45s cubic-bezier(.22,1,.36,1)" }}
              />

              {/* Keypoints */}
              {[
                [sx, sy],
                [hx, hy],
                [kx, ky],
                [ax, ay],
              ].map(([x, y], i) => (
                <g key={i} style={{ transition: "all 0.45s cubic-bezier(.22,1,.36,1)" }}>
                  <circle cx={x} cy={y} r="8" fill="rgba(216,243,112,0.22)" />
                  <circle cx={x} cy={y} r="4.5" fill="#fff" stroke="#071a14" strokeWidth="2" />
                </g>
              ))}

              {/* Angle Tags */}
              <rect x={kx + 12} y={ky - 13} width="64" height="22" rx="6" fill="rgba(7,24,18,0.9)" stroke={kneeOk ? "#4ade80" : "#f59e0b"} strokeWidth="1.2" />
              <text x={kx + 44} y={ky + 2} textAnchor="middle" fontSize="10.5" fontWeight="800" fill={kneeOk ? "#4ade80" : "#fbbf24"}>
                Gối {sc.kneeDeg}°
              </text>

              <rect x={Math.max(12, sx - 76)} y={sy - 10} width="68" height="22" rx="6" fill="rgba(7,24,18,0.9)" stroke={trunkOk ? "#34d399" : "#f59e0b"} strokeWidth="1.2" />
              <text x={Math.max(46, sx - 42)} y={sy + 5} textAnchor="middle" fontSize="10.5" fontWeight="800" fill={trunkOk ? "#34d399" : "#fbbf24"}>
                Thân {sc.trunkDeg}°
              </text>
            </svg>
          </div>

          <div className="sandbox-metrics-bar">
            <div>
              <span>GÓC GỐI</span>
              <strong className={kneeOk ? "sb-ok" : "sb-warn"}>{sc.kneeDeg}°</strong>
            </div>
            <div>
              <span>NGẢ THÂN</span>
              <strong className={trunkOk ? "sb-ok" : "sb-warn"}>{sc.trunkDeg}°</strong>
            </div>
            <div>
              <span>ĐỘ MƯỢT</span>
              <strong>{sc.smoothness}/100</strong>
            </div>
            <div>
              <span>NHỊP TEMPO</span>
              <strong>{sc.tempo}</strong>
            </div>
          </div>
        </div>

        {/* Right: Beginner Summary + AI Coach Response */}
        <div className="sandbox-coach-panel">
          <div className="sandbox-score-top">
            <FormScoreRing score={sc.score} size={94} label="ĐIỂM FORM (MÔ PHỎNG)" />
            <div className="sandbox-verdict">
              <div className="sb-verdict-row">
                <span className="sb-tag-ok">● ĐIỂM LÀM TỐT</span>
                <p>{sc.good}</p>
              </div>
              <div className="sb-verdict-row">
                <span className="sb-tag-warn">● 1 ĐIỂM ƯU TIÊN SỬA</span>
                <p>{sc.fix}</p>
              </div>
            </div>
          </div>

          <div className="sandbox-ai-bubble">
            <div className="sandbox-ai-head">
              <b>HLV AI Agent (Grounded JSON)</b>
              <span>Gemini / OpenAI</span>
            </div>
            <p>“{sc.coachQuote}”</p>
            <div className="sandbox-drill">
              <b>Bài tập bổ trợ đề xuất:</b> {sc.drill}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
