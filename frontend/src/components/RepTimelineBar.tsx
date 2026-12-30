"use client";

import { useRef } from "react";

export type TimelineRep = {
  rep_id: number;
  start_time_s: number;
  bottom_time_s: number;
  end_time_s: number;
  min_knee_angle: number | null;
  assessment: { status: "finding" | "within_threshold" | "insufficient_data" }[];
};

type Props = {
  reps: TimelineRep[];
  duration: number;
  currentTime: number;
  activeRepId: number | null;
  onSeek: (timeS: number) => void;
  onSelectRep: (repId: number, bottomTimeS: number) => void;
};

export function RepTimelineBar({ reps, duration, currentTime, activeRepId, onSeek, onSelectRep }: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const safeDur = duration > 0 ? duration : 1;
  const playPct = Math.max(0, Math.min(100, (currentTime / safeDur) * 100));

  function handleTrackClick(e: React.MouseEvent<HTMLDivElement>) {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(ratio * safeDur);
  }

  return (
    <div className="rep-timeline-wrap">
      <div className="rep-timeline-head">
        <span>DÒNG THỜI GIAN REP (NHẤN VÀO REP ĐỂ NHẢY TỚI ĐIỂM ĐÁY)</span>
        <div className="rep-timeline-legend">
          <span><i className="dot-ok" /> Đạt ngưỡng</span>
          <span><i className="dot-warn" /> Cần xem lại</span>
        </div>
      </div>

      <div ref={trackRef} className="rep-timeline-track" onClick={handleTrackClick}>
        {reps.map((rep) => {
          const left = Math.max(0, Math.min(100, (rep.start_time_s / safeDur) * 100));
          const width = Math.max(3, Math.min(100 - left, ((rep.end_time_s - rep.start_time_s) / safeDur) * 100));
          const bottomPct = Math.max(0, Math.min(100, (rep.bottom_time_s / safeDur) * 100));
          const hasFinding = rep.assessment.some((a) => a.status === "finding");
          const allMissing = rep.assessment.length > 0 && rep.assessment.every((a) => a.status === "insufficient_data");
          const cls = allMissing ? "unscored" : hasFinding ? "warn" : "ok";
          const active = activeRepId === rep.rep_id;

          return (
            <div key={rep.rep_id}>
              <button
                type="button"
                className={`rep-seg ${cls} ${active ? "active" : ""}`}
                style={{ left: `${left}%`, width: `${width}%` }}
                title={`Rep ${rep.rep_id} (${rep.start_time_s.toFixed(1)}s–${rep.end_time_s.toFixed(1)}s) · Đáy ${rep.bottom_time_s.toFixed(1)}s`}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectRep(rep.rep_id, rep.bottom_time_s);
                }}
              >
                <span>R{rep.rep_id}</span>
              </button>
              <div
                className={`rep-bottom-diamond ${cls}`}
                style={{ left: `${bottomPct}%` }}
                title={`Điểm đáy Rep ${rep.rep_id}: ${rep.bottom_time_s.toFixed(1)}s`}
              />
            </div>
          );
        })}

        <div className="rep-timeline-playhead" style={{ left: `${playPct}%` }} />
      </div>
    </div>
  );
}
