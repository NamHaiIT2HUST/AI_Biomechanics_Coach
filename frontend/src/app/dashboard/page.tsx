"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppShell, type AppLang } from "../../components/AppShell";
import { FormScoreRing } from "../../components/FormScoreRing";
import { OnboardingGuideModal } from "../../components/OnboardingGuideModal";
import {
  apiFetch,
  fitnessLevelLabels,
  fitnessLevelLabelsEn,
  trainingGoalLabels,
  trainingGoalLabelsEn,
  updateProfile,
  type User,
} from "../../lib/auth";

type AnalysisItem = {
  id: string;
  status: "queued" | "processing" | "completed" | "failed";
  created_at: string;
  camera_view: string;
  exercise_id?: string;
  source_type?: "video" | "live";
  original_filename: string | null;
  detected_rep_count: number;
  duration_s?: number | null;
  form_score?: number | null;
  mean_knee_depth_deg: number | null;
  mean_trunk_lean_deg: number | null;
  smoothness_avg: number | null;
  findings_count?: number;
  fatigue_indicator: boolean;
};

type TrendPoint = {
  id: string;
  created_at: string;
  label: string;
  rep_count: number;
  form_score?: number | null;
  mean_knee_depth_deg: number | null;
  mean_trunk_lean_deg: number | null;
  smoothness_avg?: number | null;
  fatigue_indicator?: boolean;
};

type DashboardSummary = {
  total_sessions: number;
  completed_sessions: number;
  total_reps: number;
  avg_form_score: number | null;
  avg_knee_depth_deg: number | null;
  avg_trunk_lean_deg: number | null;
  avg_smoothness_score: number | null;
  fatigue_sessions: number;
  recent_trend: TrendPoint[];
};

const statusLabelVi: Record<AnalysisItem["status"], string> = {
  queued: "Chờ xử lý",
  processing: "Đang xử lý",
  completed: "Hoàn tất",
  failed: "Lỗi",
};

const statusLabelEn: Record<AnalysisItem["status"], string> = {
  queued: "Queued",
  processing: "Processing",
  completed: "Completed",
  failed: "Failed",
};

const VI_WEEKDAYS = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
const VI_WEEKDAYS_SHORT = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const EN_WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function localDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatFullDayHeading(dateKey: string, isEn: boolean): {
  full: string;
  weekdayShort: string;
  dayNum: string;
  monthLabel: string;
  relativeTag: string | null;
} {
  const [yStr, mStr, dStr] = dateKey.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const day = Number(dStr);
  const dateObj = new Date(y, (m || 1) - 1, day || 1);

  const now = new Date();
  const todayKey = localDateKey(now.toISOString());
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  const yestKey = localDateKey(yest.toISOString());

  let relativeTag: string | null = null;
  if (dateKey === todayKey) relativeTag = isEn ? "Today" : "Hôm nay";
  else if (dateKey === yestKey) relativeTag = isEn ? "Yesterday" : "Hôm qua";

  if (Number.isNaN(dateObj.getTime())) {
    return { full: dateKey, weekdayShort: "", dayNum: dStr || "", monthLabel: mStr || "", relativeTag };
  }

  const dow = dateObj.getDay();
  if (isEn) {
    const full = dateObj.toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    });
    const monthLabel = dateObj.toLocaleDateString("en-US", { month: "short" }).toUpperCase();
    return {
      full,
      weekdayShort: EN_WEEKDAYS_SHORT[dow],
      dayNum: String(day).padStart(2, "0"),
      monthLabel,
      relativeTag,
    };
  }

  return {
    full: `${VI_WEEKDAYS[dow]}, ngày ${String(day).padStart(2, "0")} tháng ${String(m).padStart(2, "0")} năm ${y}`,
    weekdayShort: VI_WEEKDAYS_SHORT[dow],
    dayNum: String(day).padStart(2, "0"),
    monthLabel: `THG ${m}`,
    relativeTag,
  };
}

function fmtTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
  } catch {
    return "";
  }
}

function fmtDuration(sec: number | null | undefined, isEn: boolean): string | null {
  if (sec == null || !Number.isFinite(sec) || sec <= 0) return null;
  if (sec >= 60) {
    const mins = Math.floor(sec / 60);
    const rem = Math.round(sec % 60);
    return isEn ? `${mins}m ${rem}s` : `${mins}p ${rem}s`;
  }
  return `${round1(sec)}s`;
}

function fmtDate(iso: string, isEn: boolean): string {
  try {
    return new Date(iso).toLocaleDateString(isEn ? "en-GB" : "vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "2-digit",
    });
  } catch {
    return iso;
  }
}

function fmtShortDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
  } catch {
    return "";
  }
}

/**
 * Fritsch-Carlson monotone cubic Hermite spline -> SVG path.
 * Produces smooth curves through every data point without overshoot!
 */
function buildMonotoneSplinePath(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  if (pts.length === 2) {
    const dx = (pts[1].x - pts[0].x) * 0.36;
    return `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)} C${(pts[0].x + dx).toFixed(1)},${pts[0].y.toFixed(1)} ${(pts[1].x - dx).toFixed(1)},${pts[1].y.toFixed(1)} ${pts[1].x.toFixed(1)},${pts[1].y.toFixed(1)}`;
  }

  const n = pts.length;
  const dxs: number[] = [];
  const dys: number[] = [];
  const ms: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = Math.max(1e-3, pts[i + 1].x - pts[i].x);
    const dy = pts[i + 1].y - pts[i].y;
    dxs.push(dx);
    dys.push(dy);
    ms.push(dy / dx);
  }

  const c1s: number[] = [ms[0]];
  for (let i = 0; i < dxs.length - 1; i++) {
    const m = ms[i];
    const mNext = ms[i + 1];
    if (m * mNext <= 0) {
      c1s.push(0);
    } else {
      const dx = dxs[i];
      const dxNext = dxs[i + 1];
      const common = dx + dxNext;
      c1s.push((3 * common) / ((common + dxNext) / m + (common + dx) / mNext));
    }
  }
  c1s.push(ms[ms.length - 1]);

  let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < c1s.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const dx = dxs[i] / 3;
    const cp1x = p0.x + dx;
    const cp1y = p0.y + c1s[i] * dx;
    const cp2x = p1.x - dx;
    const cp2y = p1.y - c1s[i + 1] * dx;
    d += ` C${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p1.x.toFixed(1)},${p1.y.toFixed(1)}`;
  }
  return d;
}

function ProgressTrendChart({
  points,
  lang,
  onSelect,
}: {
  points: TrendPoint[];
  lang: AppLang;
  onSelect: (id: string) => void;
}) {
  const isEn = lang === "en";
  const [chartMode, setChartMode] = useState<"score" | "angles">("score");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const validRaw = points.filter(
    (p) => p.mean_knee_depth_deg != null || p.mean_trunk_lean_deg != null || p.form_score != null,
  );

  // Aggregate by calendar day so 1 training day = 1 scientific X-axis point (matches Daily Workout Log!)
  const dailyMap = new Map<string, TrendPoint[]>();
  for (const p of validRaw) {
    const dk = localDateKey(p.created_at);
    const list = dailyMap.get(dk);
    if (list) list.push(p);
    else dailyMap.set(dk, [p]);
  }

  type DailyTrendPoint = {
    dateKey: string;
    latestId: string;
    created_at: string;
    sessionCount: number;
    rep_count: number;
    form_score: number | null;
    mean_knee_depth_deg: number | null;
    mean_trunk_lean_deg: number | null;
    label: string;
  };

  const valid: DailyTrendPoint[] = Array.from(dailyMap.entries())
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([dateKey, arr]) => {
      const scores = arr.map((x) => x.form_score).filter((v): v is number => v != null);
      const knees = arr.map((x) => x.mean_knee_depth_deg).filter((v): v is number => v != null);
      const trunks = arr.map((x) => x.mean_trunk_lean_deg).filter((v): v is number => v != null);
      const latestItem = arr[arr.length - 1];
      return {
        dateKey,
        latestId: latestItem.id,
        created_at: latestItem.created_at,
        sessionCount: arr.length,
        rep_count: arr.reduce((sum, x) => sum + (x.rep_count || 0), 0),
        form_score: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
        mean_knee_depth_deg: knees.length ? round1(knees.reduce((a, b) => a + b, 0) / knees.length) : null,
        mean_trunk_lean_deg: trunks.length ? round1(trunks.reduce((a, b) => a + b, 0) / trunks.length) : null,
        label: arr.length === 1 ? latestItem.label : `${arr.length} ${isEn ? "sessions" : "phiên tập"}`,
      };
    });

  if (valid.length === 0) {
    return (
      <div className="bento-empty">
        <p>{isEn ? "No completed workouts yet to plot your progress curve." : "Chưa có buổi tập hoàn tất để vẽ đồ thị xu hướng."}</p>
        <Link href="/studio" className="app-btn-primary">
          {isEn ? "Analyze first video →" : "Phân tích video đầu tiên →"}
        </Link>
      </div>
    );
  }

  const first = valid[0];
  const latest = valid[valid.length - 1];
  const scoreDelta =
    valid.length >= 2 && latest.form_score != null && first.form_score != null
      ? latest.form_score - first.form_score
      : null;
  const kneeDelta =
    valid.length >= 2 && latest.mean_knee_depth_deg != null && first.mean_knee_depth_deg != null
      ? round1(latest.mean_knee_depth_deg - first.mean_knee_depth_deg)
      : null;

  const W = 580;
  const H = 208;
  // Inner horizontal margin prevents first/last X labels or dots from clipping!
  const pad = { l: 42, r: 24, t: 18, b: 34 };
  const innerX = 26;
  const plotW = W - pad.l - pad.r;
  const usableW = plotW - innerX * 2;
  const plotH = H - pad.t - pad.b;
  const baseY = pad.t + plotH;

  const yMin = chartMode === "score" ? 20 : 0;
  const yMax = chartMode === "score" ? 105 : 125;

  const xLabels = valid.map((p, idx) => fmtShortDate(p.created_at) || `#${idx + 1}`);

  const xFor = (idx: number) =>
    valid.length === 1 ? pad.l + plotW / 2 : pad.l + innerX + (idx / (valid.length - 1)) * usableW;
  const yFor = (val: number) => {
    const clamped = Math.max(yMin, Math.min(yMax, val));
    return pad.t + plotH - ((clamped - yMin) / (yMax - yMin)) * plotH;
  };

  const kneeCoords = valid
    .map((p, idx) => (p.mean_knee_depth_deg != null ? { x: xFor(idx), y: yFor(p.mean_knee_depth_deg), idx, p } : null))
    .filter((v): v is { x: number; y: number; idx: number; p: DailyTrendPoint } => v !== null);
  const trunkCoords = valid
    .map((p, idx) => (p.mean_trunk_lean_deg != null ? { x: xFor(idx), y: yFor(p.mean_trunk_lean_deg), idx, p } : null))
    .filter((v): v is { x: number; y: number; idx: number; p: DailyTrendPoint } => v !== null);
  const scoreCoords = valid
    .map((p, idx) => (p.form_score != null ? { x: xFor(idx), y: yFor(p.form_score), idx, p } : null))
    .filter((v): v is { x: number; y: number; idx: number; p: DailyTrendPoint } => v !== null);

  const kneePath = buildMonotoneSplinePath(kneeCoords);
  const trunkPath = buildMonotoneSplinePath(trunkCoords);
  const scorePath = buildMonotoneSplinePath(scoreCoords);

  const kneeArea =
    kneeCoords.length > 1
      ? `${kneePath} L${kneeCoords[kneeCoords.length - 1].x.toFixed(1)},${baseY.toFixed(1)} L${kneeCoords[0].x.toFixed(1)},${baseY.toFixed(1)} Z`
      : "";
  const trunkArea =
    trunkCoords.length > 1
      ? `${trunkPath} L${trunkCoords[trunkCoords.length - 1].x.toFixed(1)},${baseY.toFixed(1)} L${trunkCoords[0].x.toFixed(1)},${baseY.toFixed(1)} Z`
      : "";
  const scoreArea =
    scoreCoords.length > 1
      ? `${scorePath} L${scoreCoords[scoreCoords.length - 1].x.toFixed(1)},${baseY.toFixed(1)} L${scoreCoords[0].x.toFixed(1)},${baseY.toFixed(1)} Z`
      : "";

  const hovered = hoverIdx != null ? valid[hoverIdx] : null;
  const hoverXPct = hoverIdx != null ? Math.min(82, Math.max(18, (xFor(hoverIdx) / W) * 100)) : 50;

  return (
    <div className="trend-v3 evil-chart-host">
      {/* Single crisp toolbar: inline legend + compact mode switcher */}
      <div className="trend-v3-bar">
        <div className="trend-v2-legend">
          {chartMode === "angles" ? (
            <>
              <span>
                <i style={{ background: "var(--chart-knee, #d8f370)" }} />
                {isEn ? "Knee (≤ 100°)" : "Góc gối (≤ 100°)"}
              </span>
              <span>
                <i style={{ background: "var(--chart-trunk, #38bdf8)" }} />
                {isEn ? "Trunk (≤ 45°)" : "Ngả thân (≤ 45°)"}
              </span>
            </>
          ) : (
            <span>
              <i style={{ background: "#34d399" }} />
              {isEn ? "Form Score (0–100)" : "Điểm Form (0–100)"}
              {scoreDelta != null && scoreDelta !== 0 && (
                <em className={`trend-inline-delta ${scoreDelta > 0 ? "up" : "warn"}`}>
                  {scoreDelta > 0 ? `+${scoreDelta}` : scoreDelta}
                </em>
              )}
            </span>
          )}
          {chartMode === "angles" && kneeDelta != null && Math.abs(kneeDelta) >= 0.5 && (
            <em className={`trend-inline-delta ${kneeDelta <= 0 ? "up" : "warn"}`}>
              {isEn ? "Knee" : "Gối"} {kneeDelta > 0 ? `+${kneeDelta}°` : `${kneeDelta}°`}
            </em>
          )}
        </div>

        <div className="trend-mode-pills" role="tablist">
          <button
            type="button"
            className={chartMode === "score" ? "active" : ""}
            onClick={() => setChartMode("score")}
          >
            {isEn ? "Form Score" : "Điểm Form"}
          </button>
          <button
            type="button"
            className={chartMode === "angles" ? "active" : ""}
            onClick={() => setChartMode("angles")}
          >
            {isEn ? "Angles (°)" : "Góc khớp (°)"}
          </button>
        </div>
      </div>

      {/* SVG Plot + Floating Liquid Glass Tooltip */}
      <div className="evil-svg-wrap">
        {hovered && (
          <div className="evil-tooltip trend-v3-tooltip" style={{ left: `${hoverXPct}%` }}>
            <span className="evil-tt-time">
              {fmtShortDate(hovered.created_at)} · {hovered.sessionCount} {isEn ? "sess" : "phiên"} · {hovered.rep_count} rep
            </span>
            <div className="trend-tt-file">{hovered.label}</div>
            {hovered.form_score != null && (
              <div>
                <i style={{ width: 7, height: 7, borderRadius: "50%", background: "#34d399", display: "inline-block" }} />
                {isEn ? "Score" : "Điểm Form"}: <b>{hovered.form_score}/100</b>
              </div>
            )}
            {hovered.mean_knee_depth_deg != null && (
              <div>
                <i style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--chart-knee, #d8f370)", display: "inline-block" }} />
                {isEn ? "Knee" : "Góc gối"}: <b>{hovered.mean_knee_depth_deg}°</b>
              </div>
            )}
            {hovered.mean_trunk_lean_deg != null && (
              <div>
                <i style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--chart-trunk, #38bdf8)", display: "inline-block" }} />
                {isEn ? "Trunk" : "Ngả thân"}: <b>{hovered.mean_trunk_lean_deg}°</b>
              </div>
            )}
            <small className="trend-tt-cta">{isEn ? "Click point to open Studio →" : "Nhấn để mở phân tích →"}</small>
          </div>
        )}

        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="trend-v2-svg"
          role="img"
          aria-label={isEn ? "Squat progress trend chart" : "Biểu đồ xu hướng tiến bộ Squat"}
        >
          <defs>
            <linearGradient id="dashKneeAreaV3" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-knee, #d8f370)" stopOpacity="0.28" />
              <stop offset="78%" stopColor="var(--chart-knee, #d8f370)" stopOpacity="0.04" />
              <stop offset="100%" stopColor="var(--chart-knee, #d8f370)" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="dashTrunkAreaV3" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-trunk, #38bdf8)" stopOpacity="0.24" />
              <stop offset="80%" stopColor="var(--chart-trunk, #38bdf8)" stopOpacity="0.03" />
              <stop offset="100%" stopColor="var(--chart-trunk, #38bdf8)" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="dashScoreAreaV3" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#34d399" stopOpacity="0.34" />
              <stop offset="80%" stopColor="#34d399" stopOpacity="0.04" />
              <stop offset="100%" stopColor="#34d399" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Target optimal zone shading */}
          {chartMode === "angles" ? (
            <rect
              x={pad.l}
              y={yFor(100)}
              width={plotW}
              height={Math.max(0, yFor(55) - yFor(100))}
              rx="6"
              fill="rgba(52, 211, 153, 0.05)"
            />
          ) : (
            <rect
              x={pad.l}
              y={yFor(100)}
              width={plotW}
              height={Math.max(0, yFor(80) - yFor(100))}
              rx="6"
              fill="rgba(52, 211, 153, 0.06)"
            />
          )}

          {/* Horizontal reference lines */}
          {(chartMode === "angles" ? [100, 70, 45, 20] : [100, 80, 60, 40]).map((deg) => {
            const isTarget = (chartMode === "angles" && (deg === 100 || deg === 45)) || (chartMode === "score" && deg === 80);
            return (
              <g key={deg}>
                <line
                  x1={pad.l}
                  x2={W - pad.r}
                  y1={yFor(deg)}
                  y2={yFor(deg)}
                  stroke={
                    deg === 100 && chartMode === "angles"
                      ? "rgba(216,243,112,0.34)"
                      : deg === 45 && chartMode === "angles"
                      ? "rgba(56,189,248,0.28)"
                      : isTarget
                      ? "rgba(52,211,153,0.38)"
                      : "currentColor"
                  }
                  strokeOpacity={isTarget ? 1 : 0.1}
                  strokeDasharray={isTarget ? "4 4" : undefined}
                />
                <text
                  x={pad.l - 8}
                  y={yFor(deg) + 3.5}
                  textAnchor="end"
                  fontSize="10"
                  fill="var(--chart-axis, currentColor)"
                  opacity="0.62"
                >
                  {chartMode === "angles" ? `${deg}°` : deg}
                </text>
              </g>
            );
          })}

          {/* Baseline axis */}
          <line x1={pad.l} x2={W - pad.r} y1={baseY} y2={baseY} stroke="currentColor" strokeOpacity="0.14" />

          {/* Active hover vertical crosshair */}
          {hoverIdx != null && (
            <line
              x1={xFor(hoverIdx)}
              x2={xFor(hoverIdx)}
              y1={pad.t}
              y2={baseY}
              stroke="rgba(216,243,112,0.45)"
              strokeWidth="1.2"
              strokeDasharray="3 3"
            />
          )}

          {chartMode === "angles" ? (
            <>
              {kneeArea && <path d={kneeArea} fill="url(#dashKneeAreaV3)" />}
              {trunkArea && <path d={trunkArea} fill="url(#dashTrunkAreaV3)" />}
              {kneePath && (
                <path
                  d={kneePath}
                  fill="none"
                  stroke="var(--chart-knee, #d8f370)"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {trunkPath && (
                <path
                  d={trunkPath}
                  fill="none"
                  stroke="var(--chart-trunk, #38bdf8)"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {kneeCoords.map((c) => {
                const active = hoverIdx === c.idx;
                return (
                  <g
                    key={`k-${c.p.dateKey}`}
                    style={{ cursor: "pointer" }}
                    onMouseEnter={() => setHoverIdx(c.idx)}
                    onMouseLeave={() => setHoverIdx(null)}
                    onClick={() => onSelect(c.p.latestId)}
                  >
                    <circle cx={c.x} cy={c.y} r="13" fill="transparent" />
                    {(active || valid.length === 1) && (
                      <circle cx={c.x} cy={c.y} r="9.5" fill="var(--chart-knee, #d8f370)" opacity="0.22" />
                    )}
                    <circle
                      cx={c.x}
                      cy={c.y}
                      r={active ? "5.6" : "4.3"}
                      fill="var(--chart-knee, #d8f370)"
                      stroke="#081813"
                      strokeWidth="1.8"
                    />
                  </g>
                );
              })}

              {trunkCoords.map((c) => {
                const active = hoverIdx === c.idx;
                return (
                  <g
                    key={`t-${c.p.dateKey}`}
                    style={{ cursor: "pointer" }}
                    onMouseEnter={() => setHoverIdx(c.idx)}
                    onMouseLeave={() => setHoverIdx(null)}
                    onClick={() => onSelect(c.p.latestId)}
                  >
                    <circle cx={c.x} cy={c.y} r="13" fill="transparent" />
                    {(active || valid.length === 1) && (
                      <circle cx={c.x} cy={c.y} r="9" fill="var(--chart-trunk, #38bdf8)" opacity="0.22" />
                    )}
                    <circle
                      cx={c.x}
                      cy={c.y}
                      r={active ? "5.2" : "4"}
                      fill="var(--chart-trunk, #38bdf8)"
                      stroke="#081813"
                      strokeWidth="1.8"
                    />
                  </g>
                );
              })}
            </>
          ) : (
            <>
              {scoreArea && <path d={scoreArea} fill="url(#dashScoreAreaV3)" />}
              {scorePath && (
                <path
                  d={scorePath}
                  fill="none"
                  stroke="#34d399"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {scoreCoords.map((c) => {
                const active = hoverIdx === c.idx;
                return (
                  <g
                    key={`s-${c.p.dateKey}`}
                    style={{ cursor: "pointer" }}
                    onMouseEnter={() => setHoverIdx(c.idx)}
                    onMouseLeave={() => setHoverIdx(null)}
                    onClick={() => onSelect(c.p.latestId)}
                  >
                    <circle cx={c.x} cy={c.y} r="13" fill="transparent" />
                    {(active || valid.length === 1) && (
                      <circle cx={c.x} cy={c.y} r="10" fill="#34d399" opacity="0.24" />
                    )}
                    <circle
                      cx={c.x}
                      cy={c.y}
                      r={active ? "5.8" : "4.5"}
                      fill="#34d399"
                      stroke="#081813"
                      strokeWidth="1.8"
                    />
                  </g>
                );
              })}
            </>
          )}

          {/* X-axis session date labels — centered safely inside innerX */}
          {valid.map((p, idx) => {
            const showLabel = valid.length <= 7 || idx === 0 || idx === valid.length - 1 || idx % 2 === 0;
            if (!showLabel) return null;
            return (
              <text
                key={`x-${p.dateKey}`}
                x={xFor(idx)}
                y={H - 10}
                textAnchor="middle"
                fontSize="10.5"
                fontWeight={hoverIdx === idx ? "800" : "600"}
                fill={hoverIdx === idx ? "var(--app-accent)" : "var(--chart-axis, currentColor)"}
                opacity={hoverIdx === idx ? "1" : "0.72"}
              >
                {xLabels[idx]}
              </text>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

type DayGroup = {
  dateKey: string;
  sessions: AnalysisItem[];
  completedCount: number;
  videoCount: number;
  liveCount: number;
  totalReps: number;
  totalDurationS: number;
  avgScore: number | null;
  bestKnee: number | null;
  avgTrunk: number | null;
  hasFatigue: boolean;
};

function groupSessionsByDay(items: AnalysisItem[]): DayGroup[] {
  const map = new Map<string, AnalysisItem[]>();
  for (const item of items) {
    const key = localDateKey(item.created_at);
    const arr = map.get(key);
    if (arr) arr.push(item);
    else map.set(key, [item]);
  }

  const groups: DayGroup[] = [];
  for (const [dateKey, sessions] of map.entries()) {
    const completed = sessions.filter((s) => s.status === "completed");
    const scores = completed.map((s) => s.form_score).filter((v): v is number => v != null);
    const knees = completed.map((s) => s.mean_knee_depth_deg).filter((v): v is number => v != null);
    const trunks = completed.map((s) => s.mean_trunk_lean_deg).filter((v): v is number => v != null);
    const durs = sessions.map((s) => s.duration_s).filter((v): v is number => v != null && v > 0);

    groups.push({
      dateKey,
      sessions,
      completedCount: completed.length,
      videoCount: sessions.filter((s) => (s.source_type || "video") === "video").length,
      liveCount: sessions.filter((s) => s.source_type === "live").length,
      totalReps: completed.reduce((acc, s) => acc + (s.detected_rep_count || 0), 0),
      totalDurationS: round1(durs.reduce((a, b) => a + b, 0)),
      avgScore: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
      bestKnee: knees.length ? round1(Math.min(...knees)) : null,
      avgTrunk: trunks.length ? round1(trunks.reduce((a, b) => a + b, 0) / trunks.length) : null,
      hasFatigue: completed.some((s) => s.fatigue_indicator),
    });
  }

  return groups.sort((a, b) => (a.dateKey < b.dateKey ? 1 : a.dateKey > b.dateKey ? -1 : 0));
}

function DashboardContent({
  user,
  setUser,
  lang,
  openProfileModal,
}: {
  user: User;
  setUser: (u: User) => void;
  lang: AppLang;
  openProfileModal: () => void;
}) {
  const isEn = lang === "en";
  const statusLabel = isEn ? statusLabelEn : statusLabelVi;
  const router = useRouter();

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [items, setItems] = useState<AnalysisItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);

  // Quick inline height & weight editor right under greeting
  const [quickBodyOpen, setQuickBodyOpen] = useState(false);
  const [quickH, setQuickH] = useState(user.height_cm != null ? String(user.height_cm) : "");
  const [quickW, setQuickW] = useState(user.weight_kg != null ? String(user.weight_kg) : "");
  const [savingBody, setSavingBody] = useState(false);

  // Smart Daily Training Log state
  const [logView, setLogView] = useState<"daily" | "table">("daily");
  const [selectedDayFilter, setSelectedDayFilter] = useState<string | null>(null);
  const [dateMenuOpen, setDateMenuOpen] = useState(false);
  const [dateQuery, setDateQuery] = useState("");
  const dateMenuRef = useRef<HTMLDivElement>(null);
  const [expandedDays, setExpandedDays] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!dateMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (dateMenuRef.current && !dateMenuRef.current.contains(e.target as Node)) {
        setDateMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDateMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [dateMenuOpen]);

  useEffect(() => {
    setQuickH(user.height_cm != null ? String(user.height_cm) : "");
    setQuickW(user.weight_kg != null ? String(user.weight_kg) : "");
  }, [user.height_cm, user.weight_kg]);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [sumRes, listRes] = await Promise.all([
        apiFetch("/api/v1/dashboard/summary"),
        apiFetch("/api/v1/analyses?limit=60"),
      ]);
      if (!sumRes.ok || !listRes.ok) throw new Error("Không thể tải dữ liệu từ máy chủ.");
      setSummary((await sumRes.json()) as DashboardSummary);
      const listData = (await listRes.json()) as { items: AnalysisItem[] };
      const fetched = listData.items || [];
      setItems(fetched);
      if (fetched.length > 0) {
        const newestDay = localDateKey(fetched[0].created_at);
        setExpandedDays((prev) => (Object.keys(prev).length === 0 ? { [newestDay]: true } : prev));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đã có lỗi xảy ra.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (loading || typeof window === "undefined") return;
    if (!user.profile_completed) return; // Wait until required profile modal is finished
    const key = `bmc_onboarded_${user.id}`;
    if (!window.localStorage.getItem(key) && (summary?.total_sessions ?? 0) === 0) {
      setShowOnboarding(true);
    }
  }, [loading, summary?.total_sessions, user.id, user.profile_completed]);

  function closeOnboarding() {
    setShowOnboarding(false);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(`bmc_onboarded_${user.id}`, "1");
    }
  }

  async function handleSaveQuickBody(e: React.FormEvent) {
    e.preventDefault();
    const hVal = quickH.trim() ? Number(quickH) : null;
    const wVal = quickW.trim() ? Number(quickW) : null;
    if (hVal != null && (!Number.isFinite(hVal) || hVal < 100 || hVal > 250)) {
      setError(isEn ? "Height must be 100–250 cm." : "Chiều cao cần nằm trong khoảng 100 – 250 cm.");
      return;
    }
    if (wVal != null && (!Number.isFinite(wVal) || wVal < 25 || wVal > 300)) {
      setError(isEn ? "Weight must be 25–300 kg." : "Cân nặng cần nằm trong khoảng 25 – 300 kg.");
      return;
    }
    setSavingBody(true);
    setError(null);
    try {
      const updated = await updateProfile({
        height_cm: hVal,
        weight_kg: wVal,
      });
      setUser(updated);
      setQuickBodyOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể cập nhật chỉ số cơ thể.");
    } finally {
      setSavingBody(false);
    }
  }

  async function handleDelete(id: string) {
    setConfirmDeleteId(null);
    setDeletingId(id);
    try {
      const res = await apiFetch(`/api/v1/analyses/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(isEn ? "Could not delete session." : "Không thể xóa phiên này.");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi xóa phiên.");
    } finally {
      setDeletingId(null);
    }
  }

  const dayGroups = useMemo(() => groupSessionsByDay(items), [items]);
  const visibleDayGroups = useMemo(
    () => (selectedDayFilter ? dayGroups.filter((g) => g.dateKey === selectedDayFilter) : dayGroups),
    [dayGroups, selectedDayFilter],
  );
  const filteredDateOptions = useMemo(() => {
    const q = dateQuery.trim().toLowerCase();
    if (!q) return dayGroups;
    return dayGroups.filter((g) => {
      const h = formatFullDayHeading(g.dateKey, isEn);
      const ddmmyyyy = `${g.dateKey.slice(8, 10)}/${g.dateKey.slice(5, 7)}/${g.dateKey.slice(0, 4)}`;
      return (
        g.dateKey.includes(q) ||
        ddmmyyyy.includes(q) ||
        h.full.toLowerCase().includes(q) ||
        (h.relativeTag && h.relativeTag.toLowerCase().includes(q))
      );
    });
  }, [dayGroups, dateQuery, isEn]);

  function pickDateFromMenu(dateKey: string | null) {
    setSelectedDayFilter(dateKey);
    if (dateKey) {
      setExpandedDays((prev) => ({ ...prev, [dateKey]: true }));
    }
    setDateMenuOpen(false);
    setDateQuery("");
  }

  const bmiValue =
    user.height_cm && user.weight_kg && user.height_cm >= 100
      ? (user.weight_kg / Math.pow(user.height_cm / 100, 2)).toFixed(1)
      : null;

  function toggleDay(dateKey: string) {
    setExpandedDays((prev) => ({ ...prev, [dateKey]: !prev[dateKey] }));
  }

  const levelText = isEn ? fitnessLevelLabelsEn[user.fitness_level] : fitnessLevelLabels[user.fitness_level];
  const goalText = isEn
    ? trainingGoalLabelsEn[user.training_goal || "technique"]
    : trainingGoalLabels[user.training_goal || "technique"];

  return (
    <div className="v2-page-stack v2-stack-tight">
      {/* Clean Borderless Page Header + Inline Editable Body Metrics */}
      <header className="v2-clean-header">
        <div className="v2-page-head">
          <div>
            <h1>{isEn ? `Welcome, ${user.full_name}` : `Xin chào, ${user.full_name}`}</h1>
            <div className="v2-inline-meta">
              <span>{levelText}</span>
              <i>·</i>
              <span>{goalText}</span>
              <i>·</i>
              <button
                type="button"
                className={`v2-meta-chip ${!user.height_cm ? "missing" : ""}`}
                onClick={() => setQuickBodyOpen((v) => !v)}
                title={isEn ? "Click to edit height & weight" : "Nhấn để cập nhật chiều cao & cân nặng"}
              >
                {user.height_cm != null ? `${user.height_cm} cm` : isEn ? "+ Height" : "+ Chiều cao"}
              </button>
              <button
                type="button"
                className={`v2-meta-chip ${!user.weight_kg ? "missing" : ""}`}
                onClick={() => setQuickBodyOpen((v) => !v)}
                title={isEn ? "Click to edit height & weight" : "Nhấn để cập nhật chiều cao & cân nặng"}
              >
                {user.weight_kg != null ? `${user.weight_kg} kg` : isEn ? "+ Weight" : "+ Cân nặng"}
              </button>
              {bmiValue && <span className="v2-meta-bmi">BMI {bmiValue}</span>}
              <button type="button" className="v2-meta-edit" onClick={() => setQuickBodyOpen((v) => !v)}>
                {quickBodyOpen ? (isEn ? "Close" : "Đóng") : isEn ? "Edit" : "Sửa"}
              </button>
            </div>
          </div>

          <div className="v2-head-actions">
            <button type="button" className="app-btn-ghost guide-trigger-btn" onClick={() => setShowOnboarding(true)}>
              <span className="guide-ico-wrap" aria-hidden="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="9.5" />
                  <path d="M9.4 9.5a2.7 2.7 0 0 1 5.1.9c0 1.7-2.5 2.2-2.5 3.6" />
                  <circle cx="12" cy="17.2" r="0.8" fill="currentColor" stroke="none" />
                </svg>
              </span>
              <span>{isEn ? "Guide" : "Hướng dẫn"}</span>
            </button>
            <Link href="/studio" className="app-btn-primary">
              {isEn ? "+ Analyze Video" : "+ Phân tích video"}
            </Link>
          </div>
        </div>

        {quickBodyOpen && (
          <form onSubmit={handleSaveQuickBody} className="quick-body-form panel-enter">
            <div className="auth-v2-field">
              <label htmlFor="qb-height">{isEn ? "Height (cm)" : "Chiều cao (cm)"}</label>
              <input
                id="qb-height"
                type="number"
                min={100}
                max={250}
                step="0.5"
                placeholder="172"
                value={quickH}
                onChange={(e) => setQuickH(e.target.value)}
              />
            </div>
            <div className="auth-v2-field">
              <label htmlFor="qb-weight">{isEn ? "Current weight (kg)" : "Cân nặng hiện tại (kg)"}</label>
              <input
                id="qb-weight"
                type="number"
                min={25}
                max={300}
                step="0.1"
                placeholder="68.5"
                value={quickW}
                onChange={(e) => setQuickW(e.target.value)}
              />
            </div>
            <div className="quick-body-btns">
              <button type="submit" className="app-btn-primary" disabled={savingBody}>
                {savingBody ? (isEn ? "Saving..." : "Đang lưu...") : isEn ? "Save" : "Lưu"}
              </button>
              <button type="button" className="app-btn-ghost" onClick={openProfileModal}>
                {isEn ? "Full Profile" : "Hồ sơ đầy đủ"}
              </button>
            </div>
          </form>
        )}
      </header>

      <OnboardingGuideModal userName={user.full_name} open={showOnboarding} lang={lang} onClose={closeOnboarding} />

      {error && <div className="app-alert-error">{error}</div>}

      {loading ? (
        <div className="v2-bento-top">
          <div className="v2-card v2-skel" style={{ height: 260 }} />
          <div className="v2-card v2-skel" style={{ height: 260 }} />
        </div>
      ) : (
        <>
          {(summary?.total_sessions ?? 0) === 0 && (
            <section className="v2-card onb-strip">
              <div className="onb-strip-head">
                <div>
                  <span className="overline">{isEn ? "QUICK START" : "BẮT ĐẦU NHANH CHO TÀI KHOẢN MỚI"}</span>
                  <h3>
                    {isEn
                      ? "3 simple steps to get your first Squat biomechanics report"
                      : "Chỉ 3 bước để có báo cáo Squat đầu tiên của bạn"}
                  </h3>
                </div>
                <button type="button" className="app-btn-ghost" onClick={() => setShowOnboarding(true)}>
                  {isEn ? "Detailed Guide" : "Xem hướng dẫn chi tiết"}
                </button>
              </div>
              <div className="onb-strip-steps">
                <div className="onb-step-pill">
                  <b>1</b>
                  <div>
                    <strong>{isEn ? "Film at 90° side view" : "Quay góc ngang hông 90°"}</strong>
                    <span>{isEn ? "2–3m away, full body visible head to toe." : "Cách máy 2–3 m, thấy trọn đầu tới bàn chân."}</span>
                  </div>
                </div>
                <div className="onb-step-pill">
                  <b>2</b>
                  <div>
                    <strong>{isEn ? "Upload clip or open Live Mirror" : "Tải video hoặc mở Gương Live"}</strong>
                    <span>{isEn ? "AI counts reps, extracts 33 joints & measures angles." : "AI tự đếm rep, vẽ 33 khớp và đo góc gối – lưng."}</span>
                  </div>
                </div>
                <div className="onb-step-pill">
                  <b>3</b>
                  <div>
                    <strong>{isEn ? "Get corrective drills from AI Coach" : "Nhận bài bổ trợ từ HLV AI"}</strong>
                    <span>{isEn ? "Click any Rep chip to jump straight to bottom frame." : "Bấm chip Rep để tua video đúng điểm đáy cần sửa."}</span>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Asymmetric Bento Top Row: Overview Metrics + Upgraded Spline Progress Chart */}
          <div className="v2-bento-top">
            <section className="v2-card v2-score-bento">
              <div className="v2-card-title">
                <span>{isEn ? "OVERVIEW METRICS" : "CHỈ SỐ TỔNG QUAN"}</span>
                <small>{dayGroups.length} {isEn ? "training days" : "ngày tập"}</small>
              </div>
              <FormScoreRing
                score={summary?.avg_form_score ?? null}
                size={106}
                label={isEn ? "AVG FORM SCORE" : "ĐIỂM FORM TB"}
              />
              <div className="v2-mini-kpis">
                <div>
                  <span>{isEn ? "SESSIONS" : "BUỔI TẬP"}</span>
                  <b>{summary?.completed_sessions ?? 0}</b>
                </div>
                <div>
                  <span>{isEn ? "TOTAL REPS" : "TỔNG REP"}</span>
                  <b>{summary?.total_reps ?? 0}</b>
                </div>
                <div>
                  <span>{isEn ? "AVG KNEE" : "GÓC GỐI TB"}</span>
                  <b>{summary?.avg_knee_depth_deg != null ? `${summary.avg_knee_depth_deg}°` : "—"}</b>
                </div>
                <div>
                  <span>{isEn ? "AVG TRUNK" : "NGẢ THÂN TB"}</span>
                  <b>{summary?.avg_trunk_lean_deg != null ? `${summary.avg_trunk_lean_deg}°` : "—"}</b>
                </div>
              </div>
            </section>

            <section className="v2-card">
              <div className="v2-card-title" style={{ marginBottom: 10 }}>
                <span>{isEn ? "PROGRESS TREND" : "XU HƯỚNG TIẾN BỘ"}</span>
                <small>{isEn ? "Click any point to inspect in Studio" : "Nhấn vào điểm bất kỳ để mở Studio"}</small>
              </div>
              <ProgressTrendChart
                points={summary?.recent_trend || []}
                lang={lang}
                onSelect={(id) => router.push(`/studio?id=${id}`)}
              />
            </section>
          </div>

          {/* Smart Day-by-Day Training History — Streamlined */}
          <section className="v2-card training-log-section">
            <div className="tlog-header">
              <div className="tlog-title-inline">
                <h2>{isEn ? "Workout History" : "Lịch sử luyện tập"}</h2>
                <span className="tlog-count-pill">
                  {dayGroups.length} {isEn ? "days" : "ngày"} · {items.length} {isEn ? "sessions" : "phiên"}
                </span>
              </div>

              <div className="tlog-controls">
                {dayGroups.length > 0 && logView === "daily" && (
                  <div className="tlog-date-picker" ref={dateMenuRef}>
                    <button
                      type="button"
                      className={`tlog-date-trigger ${selectedDayFilter ? "filtered" : ""}`}
                      onClick={() => setDateMenuOpen((v) => !v)}
                      aria-expanded={dateMenuOpen}
                      aria-haspopup="listbox"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <rect x="3" y="4" width="18" height="18" rx="2.5" />
                        <line x1="16" y1="2" x2="16" y2="6" />
                        <line x1="8" y1="2" x2="8" y2="6" />
                        <line x1="3" y1="10" x2="21" y2="10" />
                      </svg>
                      <span>
                        {selectedDayFilter
                          ? `${selectedDayFilter.slice(8, 10)}/${selectedDayFilter.slice(5, 7)}/${selectedDayFilter.slice(0, 4)}`
                          : isEn
                          ? "All dates"
                          : "Tất cả ngày"}
                      </span>
                      <i className={`tlog-caret ${dateMenuOpen ? "open" : ""}`} aria-hidden="true">▾</i>
                    </button>

                    {dateMenuOpen && (
                      <div className="tlog-date-popover panel-enter" role="listbox">
                        <div className="tlog-pop-search">
                          <input
                            type="text"
                            placeholder={isEn ? "Search date (e.g. 28/12)..." : "Tìm ngày (VD: 28/12, Thứ Hai)..."}
                            value={dateQuery}
                            onChange={(e) => setDateQuery(e.target.value)}
                            autoFocus
                          />
                          <input
                            type="date"
                            className="tlog-native-date"
                            value={selectedDayFilter || ""}
                            title={isEn ? "Jump to calendar date" : "Chọn nhanh từ lịch"}
                            onChange={(e) => {
                              if (e.target.value) pickDateFromMenu(e.target.value);
                            }}
                          />
                        </div>

                        <div className="tlog-pop-list">
                          <button
                            type="button"
                            className={`tlog-pop-item ${selectedDayFilter === null ? "active" : ""}`}
                            onClick={() => pickDateFromMenu(null)}
                          >
                            <strong>{isEn ? "All training days" : "Tất cả ngày tập"}</strong>
                            <small>
                              {dayGroups.length} {isEn ? "days" : "ngày"} · {items.length} {isEn ? "sessions" : "phiên"}
                            </small>
                          </button>

                          {filteredDateOptions.map((g) => {
                            const info = formatFullDayHeading(g.dateKey, isEn);
                            const ddmmyyyy = `${g.dateKey.slice(8, 10)}/${g.dateKey.slice(5, 7)}/${g.dateKey.slice(0, 4)}`;
                            return (
                              <button
                                key={g.dateKey}
                                type="button"
                                className={`tlog-pop-item ${selectedDayFilter === g.dateKey ? "active" : ""}`}
                                onClick={() => pickDateFromMenu(g.dateKey)}
                              >
                                <div className="tlog-pop-row-main">
                                  <strong>{ddmmyyyy}</strong>
                                  <span>{info.weekdayShort}{info.relativeTag ? ` · ${info.relativeTag}` : ""}</span>
                                </div>
                                <small>
                                  {g.sessions.length} {isEn ? "sess" : "phiên"} · {g.totalReps}r
                                  {g.avgScore != null ? ` · ${g.avgScore}` : ""}
                                </small>
                              </button>
                            );
                          })}

                          {filteredDateOptions.length === 0 && (
                            <div className="tlog-pop-empty">
                              {isEn ? "No workout recorded on this date." : "Không có buổi tập nào khớp ngày này."}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="trend-mode-pills" role="tablist" aria-label="Chế độ xem lịch sử">
                  <button
                    type="button"
                    className={logView === "daily" ? "active" : ""}
                    onClick={() => setLogView("daily")}
                  >
                    {isEn ? "By Day" : "Theo ngày"}
                  </button>
                  <button
                    type="button"
                    className={logView === "table" ? "active" : ""}
                    onClick={() => setLogView("table")}
                  >
                    {isEn ? "Table" : "Bảng"}
                  </button>
                </div>
              </div>
            </div>

            {items.length === 0 ? (
              <div className="bento-empty">
                <p>
                  {isEn
                    ? "Your training journal is empty. Upload a Squat video or start Live Mirror to record your first workout day."
                    : "Chưa có ngày tập nào được ghi nhận. Hãy tải video Squat hoặc tập với Gương Live để bắt đầu nhật ký."}
                </p>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
                  <Link href="/studio" className="app-btn-primary">
                    {isEn ? "+ Upload Squat Video" : "+ Tải video Squat"}
                  </Link>
                  <Link href="/live" className="app-btn-ghost">
                    {isEn ? "Open Live Mirror" : "Mở Gương tập Live"}
                  </Link>
                </div>
              </div>
            ) : (
              <>
                {logView === "daily" ? (
                  <div className="tlog-day-list">
                    {visibleDayGroups.map((group) => {
                      const heading = formatFullDayHeading(group.dateKey, isEn);
                      const isOpen = Boolean(expandedDays[group.dateKey]) || selectedDayFilter === group.dateKey;

                      return (
                        <article key={group.dateKey} className={`day-log-card ${isOpen ? "open" : ""}`}>
                          <button
                            type="button"
                            className="day-log-head"
                            onClick={() => toggleDay(group.dateKey)}
                            aria-expanded={isOpen}
                          >
                            <div className="day-cal-mini">
                              <strong>{heading.dayNum}</strong>
                              <span>{heading.monthLabel}</span>
                            </div>

                            <div className="day-head-main">
                              <div className="day-head-title-row">
                                <h3>{heading.full}</h3>
                                {heading.relativeTag && <em className="day-rel-tag">{heading.relativeTag}</em>}
                              </div>
                              <div className="day-head-meta">
                                <span className="day-ex-tag">Squat</span>
                                <span>
                                  {group.sessions.length} {isEn ? "sessions" : "phiên"} · <b>{group.totalReps}</b> rep
                                </span>
                                {group.bestKnee != null && (
                                  <>
                                    <i>·</i>
                                    <span>
                                      {isEn ? "Knee" : "Gối"} <b>{group.bestKnee}°</b>
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="day-head-right">
                              {group.avgScore != null && (
                                <span className={`v2-pill ${group.avgScore >= 80 ? "ok" : "warn"}`}>
                                  {group.avgScore}/100
                                </span>
                              )}
                              <span className={`day-chevron ${isOpen ? "open" : ""}`} aria-hidden="true">
                                ▾
                              </span>
                            </div>
                          </button>

                          {isOpen && (
                            <div className="day-log-body panel-enter">
                              <div className="day-sessions-stack">
                                {group.sessions.map((item) => {
                                  const isLive = item.source_type === "live";
                                  const timeStr = fmtTime(item.created_at);
                                  const camLabel =
                                    item.camera_view === "side_90deg"
                                      ? isEn
                                        ? "Side 90°"
                                        : "Góc ngang 90°"
                                      : item.camera_view === "front_0deg"
                                      ? isEn
                                        ? "Front 0°"
                                        : "Góc trước 0°"
                                      : isEn
                                      ? "Auto angle"
                                      : "Tự động";

                                  return (
                                    <div key={item.id} className="day-session-card">
                                      <div className="ds-info">
                                        <div className="ds-top-badges">
                                          {timeStr && (
                                            <span className="ds-time-pill" title={isEn ? "Recorded time" : "Thời điểm tập"}>
                                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                <circle cx="12" cy="12" r="9.5" />
                                                <polyline points="12 7 12 12 15.5 14" />
                                              </svg>
                                              <span>{timeStr}</span>
                                            </span>
                                          )}
                                          <span className={`ds-source-pill ${isLive ? "live" : "video"}`}>
                                            {isLive
                                              ? isEn
                                                ? "◉ Live Webcam"
                                                : "◉ Gương tập Live"
                                              : isEn
                                              ? "▶ Uploaded Video"
                                              : "▶ Video tải lên"}
                                          </span>
                                          <span className="ds-exercise-pill">
                                            {(item.exercise_id || "squat").toUpperCase()}
                                          </span>
                                        </div>

                                        <strong className="ds-filename">
                                          {item.original_filename || (isLive ? "Buổi tập Gương Live" : "video_squat.mp4")}
                                        </strong>

                                        <div className="ds-submeta">
                                          <span>{camLabel}</span>
                                          {fmtDuration(item.duration_s, isEn) && (
                                            <>
                                              <i>·</i>
                                              <span>{fmtDuration(item.duration_s, isEn)}</span>
                                            </>
                                          )}
                                          {item.smoothness_avg != null && (
                                            <>
                                              <i>·</i>
                                              <span>
                                                {isEn ? "Smoothness" : "Độ mượt"}: {item.smoothness_avg}/100
                                              </span>
                                            </>
                                          )}
                                          {item.findings_count != null && item.findings_count > 0 && (
                                            <>
                                              <i>·</i>
                                              <span className="ds-warn-txt">
                                                {item.findings_count} {isEn ? "cues" : "điểm cần chỉnh"}
                                              </span>
                                            </>
                                          )}
                                        </div>
                                      </div>

                                      <div className="ds-metrics">
                                        <div>
                                          <span>REP</span>
                                          <b>{item.status === "completed" ? item.detected_rep_count : "—"}</b>
                                        </div>
                                        <div>
                                          <span>{isEn ? "SCORE" : "ĐIỂM FORM"}</span>
                                          <b>{item.form_score != null ? `${item.form_score}/100` : "—"}</b>
                                        </div>
                                        <div>
                                          <span>{isEn ? "KNEE" : "GÓC GỐI"}</span>
                                          <b>{item.mean_knee_depth_deg != null ? `${item.mean_knee_depth_deg}°` : "—"}</b>
                                        </div>
                                        <div>
                                          <span>{isEn ? "TRUNK" : "NGẢ THÂN"}</span>
                                          <b>{item.mean_trunk_lean_deg != null ? `${item.mean_trunk_lean_deg}°` : "—"}</b>
                                        </div>
                                      </div>

                                      <div className="ds-actions">
                                        <span
                                          className={`v2-pill ${
                                            item.fatigue_indicator
                                              ? "warn"
                                              : item.status === "completed"
                                              ? "ok"
                                              : "muted"
                                          }`}
                                        >
                                          {item.fatigue_indicator
                                            ? isEn
                                              ? "Late fatigue"
                                              : "Mỏi cuối set"
                                            : statusLabel[item.status]}
                                        </span>

                                        <div className="v2-row-actions">
                                          <Link href={`/studio?id=${item.id}`} className="v2-act-open">
                                            {isEn ? "Inspect & AI →" : "Xem chi tiết & AI →"}
                                          </Link>
                                          {confirmDeleteId === item.id ? (
                                            <span className="confirm-del-group">
                                              <button
                                                type="button"
                                                className="v2-act-del"
                                                disabled={deletingId === item.id}
                                                onClick={() => handleDelete(item.id)}
                                              >
                                                {deletingId === item.id
                                                  ? isEn
                                                    ? "Deleting..."
                                                    : "Đang xóa..."
                                                  : isEn
                                                  ? "Confirm"
                                                  : "Xác nhận"}
                                              </button>
                                              <button
                                                type="button"
                                                className="v2-act-open"
                                                onClick={() => setConfirmDeleteId(null)}
                                              >
                                                {isEn ? "Cancel" : "Hủy"}
                                              </button>
                                            </span>
                                          ) : (
                                            <button
                                              type="button"
                                              className="v2-act-del"
                                              disabled={
                                                deletingId === item.id ||
                                                item.status === "queued" ||
                                                item.status === "processing"
                                              }
                                              onClick={() => setConfirmDeleteId(item.id)}
                                            >
                                              {isEn ? "Delete" : "Xóa"}
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <div className="v2-table-wrap">
                    <table className="v2-table">
                      <thead>
                        <tr>
                          <th>{isEn ? "Session" : "Buổi tập"}</th>
                          <th>{isEn ? "Type" : "Nguồn"}</th>
                          <th>{isEn ? "Reps" : "Rep"}</th>
                          <th>{isEn ? "Score" : "Điểm"}</th>
                          <th>{isEn ? "Knee / Trunk" : "Gối / Thân"}</th>
                          <th>{isEn ? "Status" : "Trạng thái"}</th>
                          <th style={{ textAlign: "right" }}>{isEn ? "Actions" : "Thao tác"}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((item) => (
                          <tr key={item.id}>
                            <td>
                              <strong>{item.original_filename || "video_squat.mp4"}</strong>
                              <small>
                                {fmtDate(item.created_at, isEn)} · {fmtTime(item.created_at)}
                              </small>
                            </td>
                            <td>
                              <span className={`ds-source-pill ${item.source_type === "live" ? "live" : "video"}`}>
                                {item.source_type === "live" ? "Live" : "Video"}
                              </span>
                            </td>
                            <td>
                              <b>{item.status === "completed" ? item.detected_rep_count : "—"}</b>
                            </td>
                            <td>
                              {item.form_score != null ? (
                                <span className={`v2-pill ${item.form_score >= 80 ? "ok" : "warn"}`}>
                                  {item.form_score}/100
                                </span>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td>
                              {item.mean_knee_depth_deg != null ? `${item.mean_knee_depth_deg}°` : "—"}
                              <span className="v2-slash">/</span>
                              {item.mean_trunk_lean_deg != null ? `${item.mean_trunk_lean_deg}°` : "—"}
                            </td>
                            <td>
                              <span
                                className={`v2-pill ${
                                  item.fatigue_indicator ? "warn" : item.status === "completed" ? "ok" : "muted"
                                }`}
                              >
                                {item.fatigue_indicator
                                  ? isEn
                                    ? "Late fatigue"
                                    : "Mỏi cuối set"
                                  : statusLabel[item.status]}
                              </span>
                            </td>
                            <td style={{ textAlign: "right" }}>
                              <div className="v2-row-actions">
                                <Link href={`/studio?id=${item.id}`} className="v2-act-open">
                                  {isEn ? "Open Studio" : "Mở Studio"}
                                </Link>
                                <button
                                  type="button"
                                  className="v2-act-del"
                                  disabled={
                                    deletingId === item.id || item.status === "queued" || item.status === "processing"
                                  }
                                  onClick={() => handleDelete(item.id)}
                                >
                                  {isEn ? "Delete" : "Xóa"}
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default function DashboardPage() {
  return (
    <AppShell breadcrumb="Tổng quan" breadcrumbEn="Overview" userOnly={true}>
      {({ user, setUser, lang, openProfileModal }) => (
        <DashboardContent user={user} setUser={setUser} lang={lang} openProfileModal={openProfileModal} />
      )}
    </AppShell>
  );
}
