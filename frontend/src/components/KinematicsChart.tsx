"use client";

import { useMemo, useRef, useState } from "react";

export type KinematicsSeries = {
  dominant_side?: string;
  time_s: number[];
  knee_deg: (number | null)[];
  trunk_deg: (number | null)[];
  joints?: (number[] | null)[];
};

type RepMarker = {
  rep_id: number;
  start_time_s: number;
  bottom_time_s: number;
  end_time_s: number;
  min_knee_angle: number | null;
};

type Props = {
  series: KinematicsSeries;
  reps: RepMarker[];
  duration: number;
  currentTime: number;
  activeRepId: number | null;
  onSeek: (timeSec: number) => void;
  onSelectRep: (repId: number) => void;
};

const W = 760;
const H = 212;
const PAD = { left: 42, right: 16, top: 16, bottom: 26 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;

function buildPathsAndAreas(
  times: number[],
  values: (number | null)[],
  maxTime: number,
  yMin: number,
  yMax: number,
): { lines: string[]; areas: string[] } {
  const lines: string[] = [];
  const areas: string[] = [];
  let current: { x: number; y: number }[] = [];
  const baseY = PAD.top + PLOT_H;

  const flush = () => {
    if (current.length > 1) {
      const lineStr = current.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" L ");
      lines.push(`M ${lineStr}`);
      const firstX = current[0].x.toFixed(1);
      const lastX = current[current.length - 1].x.toFixed(1);
      areas.push(`M ${firstX} ${baseY.toFixed(1)} L ${lineStr} L ${lastX} ${baseY.toFixed(1)} Z`);
    }
    current = [];
  };

  for (let i = 0; i < times.length; i++) {
    const val = values[i];
    if (typeof val !== "number" || !Number.isFinite(val)) {
      flush();
      continue;
    }
    const x = PAD.left + (Math.min(Math.max(times[i], 0), maxTime) / maxTime) * PLOT_W;
    const yNorm = (Math.min(Math.max(val, yMin), yMax) - yMin) / (yMax - yMin);
    const y = PAD.top + (1 - yNorm) * PLOT_H;
    current.push({ x, y });
  }
  flush();
  return { lines, areas };
}

function nearestIndex(times: number[], target: number): number {
  let lo = 0;
  let hi = times.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 && Math.abs(times[lo - 1] - target) < Math.abs(times[lo] - target) ? lo - 1 : lo;
}

export function KinematicsChart({
  series,
  reps,
  duration,
  currentTime,
  activeRepId,
  onSeek,
  onSelectRep,
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const maxTime = Math.max(duration || 0, series.time_s[series.time_s.length - 1] || 1, 0.1);
  const yMin = 0;
  const yMax = 185;

  const xOf = (t: number) => PAD.left + (Math.min(Math.max(t, 0), maxTime) / maxTime) * PLOT_W;
  const yOf = (deg: number) => PAD.top + (1 - (Math.min(Math.max(deg, yMin), yMax) - yMin) / (yMax - yMin)) * PLOT_H;

  const kneeGeo = useMemo(
    () => buildPathsAndAreas(series.time_s, series.knee_deg, maxTime, yMin, yMax),
    [series.time_s, series.knee_deg, maxTime],
  );
  const trunkGeo = useMemo(
    () => buildPathsAndAreas(series.time_s, series.trunk_deg, maxTime, yMin, yMax),
    [series.time_s, series.trunk_deg, maxTime],
  );

  const inspectTime = hoverTime ?? currentTime;
  const inspectedSample = useMemo(() => {
    const times = series.time_s;
    if (!times.length) return { t: 0, knee: null as number | null, trunk: null as number | null };
    const idx = nearestIndex(times, inspectTime);
    return {
      t: times[idx] ?? inspectTime,
      knee: series.knee_deg[idx] ?? null,
      trunk: series.trunk_deg[idx] ?? null,
    };
  }, [series, inspectTime]);

  function timeFromClientX(clientX: number): number | null {
    const el = svgRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const relX = ((clientX - rect.left) / rect.width) * W;
    const frac = Math.min(Math.max((relX - PAD.left) / PLOT_W, 0), 1);
    return frac * maxTime;
  }

  const playX = xOf(currentTime);
  const hoverX = hoverTime != null ? xOf(hoverTime) : null;
  const activeRep = reps.find((r) => r.rep_id === activeRepId) || null;
  const yTicks = [0, 45, 90, 135, 180];

  const tooltipLeftPct = hoverX != null ? Math.min(82, Math.max(12, (hoverX / W) * 100)) : 50;

  return (
    <div className="chart-card evil-chart-host">
      <div className="chart-header">
        <div>
          <span className="overline">ĐỒ THỊ ĐỘNG HỌC ĐỒNG BỘ</span>
          <div className="chart-legend">
            <span>
              <i className="dot-knee" /> Góc gối{" "}
              {inspectedSample.knee !== null ? <b>{inspectedSample.knee.toFixed(1)}°</b> : "—"}
            </span>
            <span>
              <i className="dot-trunk" /> Độ ngả thân{" "}
              {inspectedSample.trunk !== null ? <b>{inspectedSample.trunk.toFixed(1)}°</b> : "—"}
            </span>
          </div>
        </div>
        <span className="chart-hint">Rê chuột để soi góc · Nhấn để tua video</span>
      </div>

      <div className="evil-svg-wrap">
        {hoverTime != null && (
          <div className="evil-tooltip" style={{ left: `${tooltipLeftPct}%` }} aria-hidden="true">
            <span className="evil-tt-time">{inspectedSample.t.toFixed(2)}s</span>
            <div>
              <i className="dot-knee" /> Gối: <b>{inspectedSample.knee != null ? `${inspectedSample.knee.toFixed(1)}°` : "—"}</b>
            </div>
            <div>
              <i className="dot-trunk" /> Thân: <b>{inspectedSample.trunk != null ? `${inspectedSample.trunk.toFixed(1)}°` : "—"}</b>
            </div>
          </div>
        )}

        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="kinematics-svg"
          role="img"
          aria-label="Biểu đồ góc gối và độ ngả thân theo thời gian"
          onMouseMove={(e) => {
            const t = timeFromClientX(e.clientX);
            if (t != null) setHoverTime(t);
          }}
          onMouseLeave={() => setHoverTime(null)}
          onClick={(e) => {
            const t = timeFromClientX(e.clientX);
            if (t != null) onSeek(t);
          }}
        >
          <defs>
            <linearGradient id="evilKneeGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-knee, #d8f370)" stopOpacity="0.28" />
              <stop offset="100%" stopColor="var(--chart-knee, #d8f370)" stopOpacity="0.01" />
            </linearGradient>
            <linearGradient id="evilTrunkGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-trunk, #38bdf8)" stopOpacity="0.22" />
              <stop offset="100%" stopColor="var(--chart-trunk, #38bdf8)" stopOpacity="0.01" />
            </linearGradient>
            <filter id="evilGlow" x="-15%" y="-15%" width="130%" height="130%">
              <feGaussianBlur stdDeviation="2.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Horizontal grid & Y axis labels */}
          {yTicks.map((tick) => (
            <g key={tick}>
              <line
                x1={PAD.left}
                y1={yOf(tick)}
                x2={W - PAD.right}
                y2={yOf(tick)}
                stroke="var(--chart-grid, #e4ece2)"
                strokeDasharray={tick === 0 ? undefined : "3 4"}
              />
              <text x={PAD.left - 8} y={yOf(tick) + 4} textAnchor="end" fontSize="10" fill="var(--chart-axis, #73877a)">
                {tick}°
              </text>
            </g>
          ))}

          {/* Reference thresholds: 100° knee, 45° trunk */}
          <line x1={PAD.left} y1={yOf(100)} x2={W - PAD.right} y2={yOf(100)} stroke="var(--chart-knee, #2d694c)" strokeOpacity="0.4" strokeDasharray="5 4" />
          <line x1={PAD.left} y1={yOf(45)} x2={W - PAD.right} y2={yOf(45)} stroke="var(--chart-trunk, #d97706)" strokeOpacity="0.45" strokeDasharray="5 4" />

          {/* Active rep highlight band */}
          {activeRep && (
            <rect
              x={xOf(activeRep.start_time_s)}
              y={PAD.top}
              width={Math.max(4, xOf(activeRep.end_time_s) - xOf(activeRep.start_time_s))}
              height={PLOT_H}
              fill="#d8f370"
              fillOpacity="0.16"
              rx="4"
            />
          )}

          {/* EvilCharts Luminous Area Fills */}
          {kneeGeo.areas.map((d, i) => (
            <path key={`ka-${i}`} d={d} fill="url(#evilKneeGrad)" />
          ))}
          {trunkGeo.areas.map((d, i) => (
            <path key={`ta-${i}`} d={d} fill="url(#evilTrunkGrad)" />
          ))}

          {/* Smoothed angle curves with soft glow */}
          {kneeGeo.lines.map((d, i) => (
            <path
              key={`k-${i}`}
              d={d}
              fill="none"
              stroke="var(--chart-knee, #1e503a)"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              filter="url(#evilGlow)"
            />
          ))}
          {trunkGeo.lines.map((d, i) => (
            <path
              key={`t-${i}`}
              d={d}
              fill="none"
              stroke="var(--chart-trunk, #d97706)"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}

          {/* Hover crosshair & glowing tracking dots */}
          {hoverX != null && (
            <g pointerEvents="none">
              <line x1={hoverX} y1={PAD.top} x2={hoverX} y2={H - PAD.bottom} stroke="var(--app-ink, #edf7f1)" strokeOpacity="0.35" strokeDasharray="3 3" />
              {inspectedSample.knee != null && (
                <circle cx={hoverX} cy={yOf(inspectedSample.knee)} r="4.5" fill="var(--chart-knee, #d8f370)" stroke="#081813" strokeWidth="1.8" />
              )}
              {inspectedSample.trunk != null && (
                <circle cx={hoverX} cy={yOf(inspectedSample.trunk)} r="4.2" fill="var(--chart-trunk, #38bdf8)" stroke="#081813" strokeWidth="1.6" />
              )}
            </g>
          )}

          {/* Clickable rep bottom pins */}
          {reps.map((rep) => {
            const rx = xOf(rep.bottom_time_s);
            const ry = rep.min_knee_angle !== null ? yOf(rep.min_knee_angle) : yOf(90);
            const isAct = rep.rep_id === activeRepId;
            return (
              <g
                key={rep.rep_id}
                className="chart-pin"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectRep(rep.rep_id);
                }}
              >
                <circle
                  cx={rx}
                  cy={ry}
                  r={isAct ? 6.5 : 5}
                  fill={isAct ? "var(--chart-playhead, #ef4444)" : "var(--chart-pin-bg, #fff)"}
                  stroke="var(--chart-playhead, #ef4444)"
                  strokeWidth="2"
                />
                <text x={rx} y={Math.max(PAD.top + 10, ry - 10)} textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--chart-pin-text, #991b1b)">
                  R{rep.rep_id}
                </text>
              </g>
            );
          })}

          {/* Synced playhead */}
          <line x1={playX} y1={PAD.top} x2={playX} y2={H - PAD.bottom} stroke="var(--chart-playhead, #ef4444)" strokeWidth="1.6" />
          <polygon points={`${playX - 4},${PAD.top} ${playX + 4},${PAD.top} ${playX},${PAD.top + 6}`} fill="var(--chart-playhead, #ef4444)" />

          {/* X axis ticks */}
          {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
            const t = frac * maxTime;
            return (
              <text key={frac} x={xOf(t)} y={H - 6} textAnchor="middle" fontSize="10" fill="var(--chart-axis, #73877a)">
                {t.toFixed(1)}s
              </text>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
