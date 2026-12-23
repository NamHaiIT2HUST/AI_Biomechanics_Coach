"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "../../components/AppShell";
import { FormScoreRing } from "../../components/FormScoreRing";
import { API, authHeaders, fitnessLevelLabels, type FitnessLevel } from "../../lib/auth";

type AnonUserRow = {
  user_id: string;
  user_code: string;
  fitness_level: FitnessLevel;
  member_since: string;
  total_sessions: number;
  completed_sessions: number;
  total_reps: number;
  avg_knee_depth_deg: number | null;
  avg_trunk_lean_deg: number | null;
  avg_smoothness_score: number | null;
  fatigue_sessions: number;
  progress_status: "on_track" | "needs_attention" | "no_activity";
  last_active_at: string | null;
};

type AdminOverview = {
  privacy_notice: string;
  total_users: number;
  total_sessions: number;
  completed_sessions: number;
  total_reps: number;
  users_needing_attention: number;
  users: AnonUserRow[];
};

type AnonSession = {
  session_label: string;
  created_at: string;
  detected_rep_count: number;
  mean_knee_depth_deg: number | null;
  mean_trunk_lean_deg: number | null;
  smoothness_avg: number | null;
  fatigue_indicator: boolean;
  findings_count: number;
};

type AdminUserDetail = AnonUserRow & {
  recent_sessions: AnonSession[];
};

const statusLabel: Record<AnonUserRow["progress_status"], string> = {
  on_track: "Ổn định",
  needs_attention: "Cần chú ý",
  no_activity: "Chưa tập",
};

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "2-digit" });
  } catch {
    return iso;
  }
}

function scoreForUser(u: AnonUserRow | null): number | null {
  if (!u || u.completed_sessions === 0 || u.avg_knee_depth_deg == null) return null;
  const kneePen = Math.max(0, u.avg_knee_depth_deg - 100) * 1.4;
  const trunkPen = u.avg_trunk_lean_deg != null ? Math.max(0, u.avg_trunk_lean_deg - 45) * 1.6 : 0;
  const smoothBonus = u.avg_smoothness_score != null ? (u.avg_smoothness_score - 75) * 0.25 : 0;
  return Math.max(35, Math.min(100, Math.round(92 - kneePen - trunkPen + smoothBonus)));
}

function AdminContent() {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDetail = useCallback(async (userId: string) => {
    setSelectedId(userId);
    setLoadingDetail(true);
    try {
      const res = await fetch(`${API}/api/v1/admin/users/${userId}/detail`, { headers: authHeaders() });
      if (!res.ok) throw new Error("Không thể tải chi tiết học viên.");
      setDetail((await res.json()) as AdminUserDetail);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi tải chi tiết.");
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch(`${API}/api/v1/admin/overview`, { headers: authHeaders() })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("Không thể tải dữ liệu quản trị."))))
      .then((data: AdminOverview) => {
        if (!active) return;
        setOverview(data);
        if (data.users.length > 0) loadDetail(data.users[0].user_id);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Lỗi kết nối.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadDetail]);

  return (
    <div className="v2-page-stack">
      <div className="v2-page-head">
        <div>
          <h1>Quản trị học viên</h1>
          <p>Theo dõi tiến độ tổng thể — ẩn toàn bộ thông tin cá nhân &amp; video gốc.</p>
        </div>
        <span className="v2-privacy-chip" title={overview?.privacy_notice}>
          ● Chế độ ẩn danh (Zero PII)
        </span>
      </div>

      {error && <div className="app-alert-error">{error}</div>}

      {loading ? (
        <div className="v2-kpi-strip">
          <div className="v2-card v2-skel" style={{ height: 84 }} />
          <div className="v2-card v2-skel" style={{ height: 84 }} />
          <div className="v2-card v2-skel" style={{ height: 84 }} />
          <div className="v2-card v2-skel" style={{ height: 84 }} />
        </div>
      ) : (
        <>
          <div className="v2-kpi-strip">
            <div className="v2-kpi-box">
              <span>HỌC VIÊN</span>
              <strong>{overview?.total_users ?? 0}</strong>
            </div>
            <div className="v2-kpi-box">
              <span>BUỔI HOÀN TẤT</span>
              <strong>{overview?.completed_sessions ?? 0}</strong>
            </div>
            <div className="v2-kpi-box">
              <span>TỔNG REP ĐÃ ĐO</span>
              <strong>{overview?.total_reps ?? 0}</strong>
            </div>
            <div className="v2-kpi-box">
              <span>CẦN CHÚ Ý</span>
              <strong className={(overview?.users_needing_attention ?? 0) > 0 ? "v2-warn-num" : ""}>
                {overview?.users_needing_attention ?? 0}
              </strong>
            </div>
          </div>

          <div className="v2-admin-grid">
            {/* Left: Compact User List */}
            <section className="v2-card">
              <div className="v2-card-title" style={{ marginBottom: 12 }}>
                <span>DANH SÁCH ẨN DANH ({overview?.users.length ?? 0})</span>
              </div>
              <div className="v2-admin-list">
                {(overview?.users || []).map((u) => (
                  <button
                    key={u.user_id}
                    type="button"
                    className={`v2-admin-item ${selectedId === u.user_id ? "selected" : ""}`}
                    onClick={() => loadDetail(u.user_id)}
                  >
                    <div className="v2-admin-item-top">
                      <strong>{u.user_code}</strong>
                      <span
                        className={`v2-pill ${
                          u.progress_status === "on_track"
                            ? "ok"
                            : u.progress_status === "needs_attention"
                            ? "warn"
                            : "muted"
                        }`}
                      >
                        {statusLabel[u.progress_status]}
                      </span>
                    </div>
                    <div className="v2-admin-item-sub">
                      <span>{fitnessLevelLabels[u.fitness_level] || u.fitness_level}</span>
                      <span>{u.completed_sessions} buổi · {u.total_reps} rep</span>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* Right: Focused User Detail */}
            <section className="v2-card">
              {loadingDetail ? (
                <div className="v2-skel" style={{ height: 260, borderRadius: 12 }} />
              ) : detail ? (
                <div className="v2-admin-detail">
                  <div className="v2-admin-detail-head">
                    <div>
                      <div className="v2-card-title">
                        <span>HỒ SƠ ẨN DANH</span>
                      </div>
                      <h2>{detail.user_code}</h2>
                      <p>
                        {fitnessLevelLabels[detail.fitness_level] || detail.fitness_level} · Từ {detail.member_since} · Danh tính: <i>[Đã ẩn]</i>
                      </p>
                    </div>
                    <FormScoreRing score={scoreForUser(detail)} size={88} label="ĐIỂM FORM TB" />
                  </div>

                  <div className="v2-mini-kpis" style={{ gridTemplateColumns: "repeat(3,1fr)" }}>
                    <div>
                      <span>GÓC GỐI TB</span>
                      <b>{detail.avg_knee_depth_deg != null ? `${detail.avg_knee_depth_deg}°` : "—"}</b>
                    </div>
                    <div>
                      <span>NGẢ THÂN TB</span>
                      <b>{detail.avg_trunk_lean_deg != null ? `${detail.avg_trunk_lean_deg}°` : "—"}</b>
                    </div>
                    <div>
                      <span>BUỔI MỎI</span>
                      <b>{detail.fatigue_sessions}</b>
                    </div>
                  </div>

                  <div className="v2-table-wrap">
                    <table className="v2-table">
                      <thead>
                        <tr>
                          <th>Buổi tập</th>
                          <th>Rep</th>
                          <th>Gối / Thân</th>
                          <th>Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detail.recent_sessions.map((s) => (
                          <tr key={`${s.session_label}-${s.created_at}`}>
                            <td>
                              <strong>{s.session_label}</strong>
                              <small>{fmtDate(s.created_at)}</small>
                            </td>
                            <td><b>{s.detected_rep_count}</b></td>
                            <td>
                              {s.mean_knee_depth_deg != null ? `${s.mean_knee_depth_deg}°` : "—"}
                              <span className="v2-slash">/</span>
                              {s.mean_trunk_lean_deg != null ? `${s.mean_trunk_lean_deg}°` : "—"}
                            </td>
                            <td>
                              <span className={`v2-pill ${s.fatigue_indicator || s.findings_count > 0 ? "warn" : "ok"}`}>
                                {s.fatigue_indicator ? "Mỏi cuối set" : s.findings_count > 0 ? `${s.findings_count} điểm chỉnh` : "Ổn định"}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="bento-empty">Chọn một học viên bên trái để xem chi tiết.</div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

export default function AdminPage() {
  return (
    <AppShell breadcrumb="Quản trị học viên" requireAdmin={true}>
      {() => <AdminContent />}
    </AppShell>
  );
}
