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
  camera_view: string;
  status: string;
  detected_rep_count: number;
  mean_knee_depth_deg: number | null;
  mean_trunk_lean_deg: number | null;
  smoothness_avg: number | null;
  fatigue_indicator: boolean;
  findings_count: number;
};

type AdminUserDetail = AnonUserRow & {
  privacy_notice: string;
  recent_sessions: AnonSession[];
};

const statusLabel: Record<AnonUserRow["progress_status"], string> = {
  on_track: "Tiến độ tốt",
  needs_attention: "Cần chú ý",
  no_activity: "Chưa có buổi tập",
};

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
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
      setError(err instanceof Error ? err.message : "Lỗi tải chi tiết học viên.");
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch(`${API}/api/v1/admin/overview`, { headers: authHeaders() })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("Không thể tải bảng điều khiển quản trị."))))
      .then((data: AdminOverview) => {
        if (!active) return;
        setOverview(data);
        if (data.users.length > 0) {
          loadDetail(data.users[0].user_id);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Lỗi kết nối máy chủ.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadDetail]);

  return (
    <div className="dash-stack">
      <section className="dash-header-card">
        <div>
          <div className="eyebrow" style={{ color: "#d8f370" }}>
            <span style={{ background: "#d8f370" }} /> BẢNG ĐIỀU KHIỂN QUẢN TRỊ VIÊN (ADMIN)
          </div>
          <h1>Giám sát tiến độ học viên (Chế độ ẩn danh)</h1>
          <p>Theo dõi chất lượng tập luyện toàn hệ thống mà vẫn bảo vệ tuyệt đối thông tin cá nhân người dùng.</p>
        </div>
      </section>

      {overview?.privacy_notice && (
        <div className="admin-privacy-banner">
          <b>BẢO VỆ QUYỀN RIÊNG TƯ:</b> {overview.privacy_notice}
        </div>
      )}

      {error && (
        <div className="message error" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="dash-kpi-grid">
          <div className="skeleton-shimmer" style={{ height: 108 }} />
          <div className="skeleton-shimmer" style={{ height: 108 }} />
          <div className="skeleton-shimmer" style={{ height: 108 }} />
          <div className="skeleton-shimmer" style={{ height: 108 }} />
        </div>
      ) : (
        <>
          <section className="dash-kpi-grid">
            <div className="dash-kpi">
              <span>TỔNG HỌC VIÊN</span>
              <strong>{overview?.total_users ?? 0}</strong>
              <small>Tài khoản người tập đang hoạt động</small>
            </div>
            <div className="dash-kpi">
              <span>TỔNG BUỔI PHÂN TÍCH</span>
              <strong>{overview?.total_sessions ?? 0}</strong>
              <small>{overview?.completed_sessions ?? 0} buổi hoàn tất</small>
            </div>
            <div className="dash-kpi">
              <span>TỔNG SỐ REP ĐÃ ĐO</span>
              <strong>{overview?.total_reps ?? 0}</strong>
              <small>Cộng dồn toàn hệ thống</small>
            </div>
            <div className="dash-kpi">
              <span>HỌC VIÊN CẦN CHÚ Ý</span>
              <strong style={{ color: (overview?.users_needing_attention ?? 0) > 0 ? "#b45309" : "#153629" }}>
                {overview?.users_needing_attention ?? 0}
              </strong>
              <small>Góc gối/thân lệch ngưỡng hoặc mỏi cuối set</small>
            </div>
          </section>

          <section className="admin-master-detail">
            {/* Left: Anonymized User List */}
            <div className="card">
              <div className="card-heading" style={{ marginBottom: 14 }}>
                <div>
                  <div className="overline">DANH SÁCH HỌC VIÊN (ẨN DANH)</div>
                  <h2>Nhấn vào từng mã để xem tiến độ</h2>
                </div>
              </div>

              <div className="admin-user-list">
                {(overview?.users || []).map((u) => (
                  <button
                    key={u.user_id}
                    type="button"
                    className={`admin-user-row ${selectedId === u.user_id ? "selected" : ""}`}
                    onClick={() => loadDetail(u.user_id)}
                  >
                    <div className="admin-user-row-top">
                      <strong>{u.user_code}</strong>
                      <span
                        className={`status-chip ${
                          u.progress_status === "on_track"
                            ? "completed"
                            : u.progress_status === "needs_attention"
                            ? "warn"
                            : "queued"
                        }`}
                      >
                        {statusLabel[u.progress_status]}
                      </span>
                    </div>
                    <div className="admin-user-row-meta">
                      <span>Trình độ: {fitnessLevelLabels[u.fitness_level] || u.fitness_level}</span>
                      <span>
                        {u.completed_sessions} buổi · {u.total_reps} rep
                      </span>
                      <span>Gần nhất: {fmtDate(u.last_active_at)}</span>
                    </div>
                  </button>
                ))}
                {(overview?.users || []).length === 0 && (
                  <p className="muted">Chưa có tài khoản học viên nào trong hệ thống.</p>
                )}
              </div>
            </div>

            {/* Right: Selected User Anonymized Progress Detail */}
            <div className="card">
              {loadingDetail ? (
                <div className="skeleton-shimmer" style={{ height: 320 }} />
              ) : detail ? (
                <div className="admin-detail-stack">
                  <div className="admin-detail-head">
                    <div>
                      <div className="overline">HỒ SƠ TIẾN ĐỘ ẨN DANH</div>
                      <h2>Học viên {detail.user_code}</h2>
                      <p className="muted" style={{ margin: "6px 0 0" }}>
                        Trình độ: <b>{fitnessLevelLabels[detail.fitness_level] || detail.fitness_level}</b> · Tham gia từ{" "}
                        <b>{detail.member_since}</b> · Họ tên &amp; Email: <i>[Đã ẩn]</i>
                      </p>
                    </div>
                    <FormScoreRing score={scoreForUser(detail)} size={96} label="ĐIỂM FORM TB" />
                  </div>

                  <div className="inspector-metrics">
                    <div>
                      <span>GÓC GỐI TB</span>
                      <strong>{detail.avg_knee_depth_deg != null ? `${detail.avg_knee_depth_deg}°` : "—"}</strong>
                    </div>
                    <div>
                      <span>NGẢ THÂN TB</span>
                      <strong>{detail.avg_trunk_lean_deg != null ? `${detail.avg_trunk_lean_deg}°` : "—"}</strong>
                    </div>
                    <div>
                      <span>ĐỘ MƯỢT / MỎI</span>
                      <strong>
                        {detail.avg_smoothness_score != null ? `${detail.avg_smoothness_score}/100` : "—"} ·{" "}
                        {detail.fatigue_sessions} buổi mỏi
                      </strong>
                    </div>
                  </div>

                  <div>
                    <div className="overline" style={{ marginBottom: 10 }}>
                      CÁC BUỔI TẬP GẦN ĐÂY (KHÔNG HIỂN THỊ VIDEO GỐC)
                    </div>
                    {detail.recent_sessions.length === 0 ? (
                      <p className="muted">Học viên này chưa có buổi phân tích nào.</p>
                    ) : (
                      <div className="history-table-wrap">
                        <table className="history-table">
                          <thead>
                            <tr>
                              <th>Buổi tập</th>
                              <th>Ngày</th>
                              <th>Số Rep</th>
                              <th>Góc gối</th>
                              <th>Ngả thân</th>
                              <th>Độ mượt</th>
                              <th>Cảnh báo</th>
                            </tr>
                          </thead>
                          <tbody>
                            {detail.recent_sessions.map((s) => (
                              <tr key={`${s.session_label}-${s.created_at}`}>
                                <td>
                                  <strong>{s.session_label}</strong>
                                </td>
                                <td>{fmtDate(s.created_at)}</td>
                                <td>
                                  <b>{s.detected_rep_count}</b>
                                </td>
                                <td>{s.mean_knee_depth_deg != null ? `${s.mean_knee_depth_deg}°` : "—"}</td>
                                <td>{s.mean_trunk_lean_deg != null ? `${s.mean_trunk_lean_deg}°` : "—"}</td>
                                <td>{s.smoothness_avg != null ? `${s.smoothness_avg}/100` : "—"}</td>
                                <td>
                                  {s.fatigue_indicator ? (
                                    <span className="status-chip warn">Mỏi cuối set</span>
                                  ) : s.findings_count > 0 ? (
                                    <span className="status-chip warn">{s.findings_count} điểm chỉnh</span>
                                  ) : (
                                    <span className="status-chip completed">Ổn định</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <p className="muted">Chọn một học viên bên trái để xem tiến độ chi tiết.</p>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

export default function AdminPage() {
  return (
    <AppShell breadcrumb="QUẢN TRỊ HỌC VIÊN (ADMIN)" requireAdmin={true}>
      {() => <AdminContent />}
    </AppShell>
  );
}
