"use client";

export type CompareRep = {
  rep_id: number;
  bottom_time_s: number;
  min_knee_angle: number | null;
  trunk_lean_at_bottom: number | null;
  has_snapshot?: boolean;
  assessment: { status: "finding" | "within_threshold" | "insufficient_data" }[];
};

type Props = {
  reps: CompareRep[];
  activeRep: CompareRep;
  snapshotUrlFor: (repId: number) => string;
  onSelectRep: (repId: number, timeS: number) => void;
  onZoomSnapshot?: (url: string) => void;
};

export function findBestRep(reps: CompareRep[]): CompareRep | null {
  if (reps.length < 2) return null;
  const scored = reps
    .filter((r) => r.min_knee_angle != null)
    .map((r) => {
      const findings = r.assessment.filter((a) => a.status === "finding").length;
      return { rep: r, findings, knee: r.min_knee_angle ?? 180 };
    })
    .sort((a, b) => (a.findings !== b.findings ? a.findings - b.findings : a.knee - b.knee));
  return scored[0]?.rep ?? null;
}

export function RepCompareCard({ reps, activeRep, snapshotUrlFor, onSelectRep, onZoomSnapshot }: Props) {
  const bestRep = findBestRep(reps);
  if (!bestRep || bestRep.rep_id === activeRep.rep_id) return null;

  const kneeDelta =
    activeRep.min_knee_angle != null && bestRep.min_knee_angle != null
      ? activeRep.min_knee_angle - bestRep.min_knee_angle
      : null;
  const trunkDelta =
    activeRep.trunk_lean_at_bottom != null && bestRep.trunk_lean_at_bottom != null
      ? activeRep.trunk_lean_at_bottom - bestRep.trunk_lean_at_bottom
      : null;

  return (
    <div className="compare-card">
      <div className="compare-head">
        <div>
          <div className="overline">SO SÁNH NHANH TRONG SET</div>
          <strong>
            Rep {activeRep.rep_id} so với Rep tốt nhất (Rep {bestRep.rep_id})
          </strong>
        </div>
        <button
          type="button"
          className="pb-btn"
          onClick={() => onSelectRep(bestRep.rep_id, bestRep.bottom_time_s)}
        >
          Xem Rep {bestRep.rep_id}
        </button>
      </div>

      <div className="compare-deltas">
        <div className="delta-pill">
          <span>ĐỘ SÂU GỐI</span>
          <b>
            {activeRep.min_knee_angle?.toFixed(1) ?? "—"}° vs {bestRep.min_knee_angle?.toFixed(1) ?? "—"}°
          </b>
          {kneeDelta != null && (
            <small className={kneeDelta > 4 ? "delta-warn" : "delta-ok"}>
              {kneeDelta > 0.5
                ? `+${kneeDelta.toFixed(1)}° (nông hơn)`
                : kneeDelta < -0.5
                ? `${kneeDelta.toFixed(1)}° (sâu hơn)`
                : "Tương đương"}
            </small>
          )}
        </div>
        <div className="delta-pill">
          <span>ĐỘ NGẢ THÂN</span>
          <b>
            {activeRep.trunk_lean_at_bottom?.toFixed(1) ?? "—"}° vs {bestRep.trunk_lean_at_bottom?.toFixed(1) ?? "—"}°
          </b>
          {trunkDelta != null && (
            <small className={trunkDelta > 4 ? "delta-warn" : "delta-ok"}>
              {trunkDelta > 0.5
                ? `+${trunkDelta.toFixed(1)}° (ngả hơn)`
                : trunkDelta < -0.5
                ? `${trunkDelta.toFixed(1)}° (thẳng hơn)`
                : "Tương đương"}
            </small>
          )}
        </div>
      </div>

      {activeRep.has_snapshot && bestRep.has_snapshot && (
        <div className="compare-snaps">
          <figure>
            <img
              src={snapshotUrlFor(bestRep.rep_id)}
              alt={`Đáy Rep ${bestRep.rep_id}`}
              onClick={() => onZoomSnapshot?.(snapshotUrlFor(bestRep.rep_id))}
              title="Nhấn để phóng to ảnh đáy"
            />
            <figcaption>Rep {bestRep.rep_id} (Tốt nhất)</figcaption>
          </figure>
          <figure>
            <img
              src={snapshotUrlFor(activeRep.rep_id)}
              alt={`Đáy Rep ${activeRep.rep_id}`}
              onClick={() => onZoomSnapshot?.(snapshotUrlFor(activeRep.rep_id))}
              title="Nhấn để phóng to ảnh đáy"
            />
            <figcaption>Rep {activeRep.rep_id} (Đang xem)</figcaption>
          </figure>
        </div>
      )}
    </div>
  );
}
