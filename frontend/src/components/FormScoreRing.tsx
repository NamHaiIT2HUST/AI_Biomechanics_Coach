"use client";

type Props = {
  score: number | null;
  size?: number;
  label?: string;
  sublabel?: string;
};

export function FormScoreRing({ score, size = 108, label = "ĐIỂM FORM", sublabel }: Props) {
  const safe = score == null ? 0 : Math.max(0, Math.min(100, Math.round(score)));
  const stroke = 9;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const dash = score == null ? 0 : (safe / 100) * circ;

  const color =
    score == null
      ? "var(--ring-muted, #9cb2a4)"
      : safe >= 80
      ? "var(--ring-good, #2e8b57)"
      : safe >= 60
      ? "var(--ring-mid, #d97706)"
      : "var(--ring-warn, #c2410c)";

  const tier =
    score == null
      ? "Chưa có dữ liệu"
      : safe >= 80
      ? "Rất ổn định"
      : safe >= 60
      ? "Khá tốt"
      : "Cần chú ý";

  return (
    <div className="score-ring-wrap">
      <div className="score-ring-svg-box" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="var(--ring-track, #e4eee2)"
            strokeWidth={stroke}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${dash} ${circ}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
            style={{ transition: "stroke-dasharray 0.55s ease" }}
          />
        </svg>
        <div className="score-ring-center">
          <strong style={{ color }}>{score == null ? "—" : safe}</strong>
          <span>/100</span>
        </div>
      </div>
      <div className="score-ring-meta">
        <span className="score-ring-label">{label}</span>
        <b style={{ color }}>{sublabel || tier}</b>
      </div>
    </div>
  );
}
