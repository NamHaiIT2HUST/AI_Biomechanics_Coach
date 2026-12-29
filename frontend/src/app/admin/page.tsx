"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell, type AppLang } from "../../components/AppShell";
import { FormScoreRing } from "../../components/FormScoreRing";
import { apiFetch, fitnessLevelLabels, type FitnessLevel } from "../../lib/auth";

type AnonUserRow = {
  user_id: string;
  user_code: string;
  fitness_level: FitnessLevel;
  member_since: string;
  total_sessions: number;
  completed_sessions: number;
  total_reps: number;
  avg_form_score: number | null;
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
  form_score: number | null;
  mean_knee_depth_deg: number | null;
  mean_trunk_lean_deg: number | null;
  smoothness_avg: number | null;
  fatigue_indicator: boolean;
  findings_count: number;
};

type AdminUserDetail = AnonUserRow & {
  recent_sessions: AnonSession[];
};

type AdminConfig = {
  exercise_id: string;
  exercise_name: string;
  rep_counter: { min_duration_s?: number; min_visibility?: number; prominence?: number };
  rules: { id: string; name: string; benchmark?: number; threshold?: number; operator?: string }[];
  ai_coach: {
    provider_mode: string;
    gemini_configured: boolean;
    gemini_model: string;
    openai_configured: boolean;
    openai_model: string;
  };
};

const statusLabelVi: Record<AnonUserRow["progress_status"], string> = {
  on_track: "Ổn định",
  needs_attention: "Cần chú ý",
  no_activity: "Chưa tập",
};

const statusLabelEn: Record<AnonUserRow["progress_status"], string> = {
  on_track: "On track",
  needs_attention: "Needs attention",
  no_activity: "No activity",
};

const levelEn: Record<FitnessLevel, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "2-digit" });
  } catch {
    return iso;
  }
}

function AdminContent({ lang }: { lang: AppLang }) {
  const isEn = lang === "en";
  const statusLabel = isEn ? statusLabelEn : statusLabelVi;
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | "needs_attention" | "on_track">("all");
  const [searchCode, setSearchCode] = useState("");
  const [showConfig, setShowConfig] = useState(false);
  const [config, setConfig] = useState<AdminConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDetail = useCallback(async (userId: string) => {
    setSelectedId(userId);
    setLoadingDetail(true);
    try {
      const res = await apiFetch(`/api/v1/admin/users/${userId}/detail`);
      if (!res.ok) throw new Error("Không thể tải chi tiết học viên.");
      setDetail((await res.json()) as AdminUserDetail);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi tải chi tiết.");
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  const loadOverview = useCallback(async () => {
    setError(null);
    try {
      const qs = new URLSearchParams({ status: statusFilter });
      if (searchCode.trim()) qs.set("q", searchCode.trim());
      const res = await apiFetch(`/api/v1/admin/overview?${qs.toString()}`);
      if (!res.ok) throw new Error("Không thể tải dữ liệu quản trị.");
      const data = (await res.json()) as AdminOverview;
      setOverview(data);
      if (data.users.length > 0) {
        const stillExists = data.users.some((u) => u.user_id === selectedId);
        if (!stillExists) loadDetail(data.users[0].user_id);
      } else {
        setSelectedId(null);
        setDetail(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi kết nối.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, searchCode, selectedId, loadDetail]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadOverview();
    }, searchCode.trim() ? 220 : 0);
    return () => clearTimeout(timer);
  }, [statusFilter, searchCode]); // eslint-disable-line react-hooks/exhaustive-deps

  async function toggleConfig() {
    const next = !showConfig;
    setShowConfig(next);
    if (next && !config) {
      try {
        const res = await apiFetch("/api/v1/admin/config");
        if (res.ok) setConfig((await res.json()) as AdminConfig);
      } catch {}
    }
  }

  return (
    <div className="v2-page-stack">
      <div className="v2-page-head">
        <div>
          <h1>{isEn ? "Athlete Monitor" : "Quản trị học viên"}</h1>
          <p>{isEn ? "Track overall progress — all personal identifiers & raw videos are hidden." : "Theo dõi tiến độ tổng thể — ẩn toàn bộ thông tin cá nhân & video gốc."}</p>
        </div>
        <div className="v2-head-actions">
          <button type="button" className="app-btn-ghost" onClick={toggleConfig}>
            {showConfig ? (isEn ? "Close Config" : "Đóng cấu hình") : isEn ? "Threshold Config" : "Cấu hình ngưỡng"}
          </button>
          <span className="v2-privacy-chip" title={overview?.privacy_notice}>
            {isEn ? "● Anonymized Mode (Zero PII)" : "● Chế độ ẩn danh (Zero PII)"}
          </span>
        </div>
      </div>

      {showConfig && config && (
        <section className="v2-card panel-enter" style={{ display: "grid", gap: 12 }}>
          <div className="v2-card-title" style={{ marginBottom: 0 }}>
            <span>CẤU HÌNH BÀI TẬP &amp; AI COACH ({config.exercise_name})</span>
            <small>Chỉ đọc · Không hiển thị API key</small>
          </div>
          <div className="v2-mini-kpis" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))" }}>
            <div>
              <span>THỜI LƯỢNG REP TỐI THIỂU</span>
              <b>{config.rep_counter.min_duration_s ?? "—"}s</b>
            </div>
            <div>
              <span>ĐỘ RÕ KHỚP TỐI THIỂU</span>
              <b>{config.rep_counter.min_visibility ?? "—"}</b>
            </div>
            {config.rules.map((r) => (
              <div key={r.id}>
                <span>{r.id === "insufficient_depth" ? "NGƯỠNG GÓC GỐI" : r.id === "excessive_trunk_lean" ? "NGƯỠNG NGẢ THÂN" : r.name}</span>
                <b>
                  {r.operator || "≤"} {r.benchmark ?? r.threshold ?? "—"}°
                </b>
              </div>
            ))}
            <div>
              <span>AI COACH PROVIDER</span>
              <b>{config.ai_coach.provider_mode.toUpperCase()}</b>
            </div>
            <div>
              <span>TRẠNG THÁI KEY</span>
              <b>
                {config.ai_coach.openai_configured
                  ? `OpenAI (${config.ai_coach.openai_model})`
                  : config.ai_coach.gemini_configured
                  ? `Gemini (${config.ai_coach.gemini_model})`
                  : "Offline"}
              </b>
            </div>
          </div>
        </section>
      )}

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
              <span>{isEn ? "ATHLETES" : "HỌC VIÊN"}</span>
              <strong>{overview?.total_users ?? 0}</strong>
            </div>
            <div className="v2-kpi-box">
              <span>{isEn ? "COMPLETED" : "BUỔI HOÀN TẤT"}</span>
              <strong>{overview?.completed_sessions ?? 0}</strong>
            </div>
            <div className="v2-kpi-box">
              <span>{isEn ? "TOTAL REPS" : "TỔNG REP ĐÃ ĐO"}</span>
              <strong>{overview?.total_reps ?? 0}</strong>
            </div>
            <div className="v2-kpi-box">
              <span>{isEn ? "NEEDS ATTENTION" : "CẦN CHÚ Ý"}</span>
              <strong className={(overview?.users_needing_attention ?? 0) > 0 ? "v2-warn-num" : ""}>
                {overview?.users_needing_attention ?? 0}
              </strong>
            </div>
          </div>

          <div className="v2-admin-grid">
            {/* Left: Filterable Anonymized User List */}
            <section className="v2-card" style={{ display: "grid", gap: 12 }}>
              <div className="v2-card-title" style={{ marginBottom: 0 }}>
                <span>{isEn ? `ANONYMIZED LIST (${overview?.users.length ?? 0})` : `DANH SÁCH ẨN DANH (${overview?.users.length ?? 0})`}</span>
              </div>

              <input
                type="text"
                className="text-input"
                style={{ padding: "8px 11px", fontSize: 13 }}
                placeholder={isEn ? "Search athlete code (e.g. HV-)..." : "Tìm mã học viên (VD: HV-)..."}
                value={searchCode}
                onChange={(e) => setSearchCode(e.target.value)}
              />

              <div className="v2-tab-bar" style={{ gridTemplateColumns: "repeat(3,1fr)" }}>
                <button type="button" className={statusFilter === "all" ? "active" : ""} onClick={() => setStatusFilter("all")}>
                  {isEn ? "All" : "Tất cả"}
                </button>
                <button
                  type="button"
                  className={statusFilter === "needs_attention" ? "active" : ""}
                  onClick={() => setStatusFilter("needs_attention")}
                >
                  {isEn ? "Attention" : "Cần chú ý"}
                </button>
                <button
                  type="button"
                  className={statusFilter === "on_track" ? "active" : ""}
                  onClick={() => setStatusFilter("on_track")}
                >
                  {isEn ? "On track" : "Ổn định"}
                </button>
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
                      <span>{isEn ? levelEn[u.fitness_level] || u.fitness_level : fitnessLevelLabels[u.fitness_level] || u.fitness_level}</span>
                      <span>
                        {u.completed_sessions} {isEn ? "sessions" : "buổi"} · {u.total_reps} rep
                      </span>
                    </div>
                  </button>
                ))}
                {(overview?.users || []).length === 0 && (
                  <div className="bento-empty" style={{ padding: 14 }}>
                    {isEn ? "No athletes match the current filter." : "Không có học viên khớp bộ lọc."}
                  </div>
                )}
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
                        <span>{isEn ? "ANONYMIZED PROFILE" : "HỒ SƠ ẨN DANH"}</span>
                      </div>
                      <h2>{detail.user_code}</h2>
                      <p>
                        {isEn ? levelEn[detail.fitness_level] || detail.fitness_level : fitnessLevelLabels[detail.fitness_level] || detail.fitness_level} · {isEn ? "Since" : "Từ"} {detail.member_since} · {isEn ? "Identity:" : "Danh tính:"}{" "}
                        <i>{isEn ? "[Hidden]" : "[Đã ẩn]"}</i>
                      </p>
                    </div>
                    <FormScoreRing score={detail.avg_form_score} size={88} label={isEn ? "AVG FORM SCORE" : "ĐIỂM FORM TB"} />
                  </div>

                  <div className="v2-mini-kpis" style={{ gridTemplateColumns: "repeat(3,1fr)" }}>
                    <div>
                      <span>{isEn ? "AVG KNEE" : "GÓC GỐI TB"}</span>
                      <b>{detail.avg_knee_depth_deg != null ? `${detail.avg_knee_depth_deg}°` : "—"}</b>
                    </div>
                    <div>
                      <span>{isEn ? "AVG TRUNK" : "NGẢ THÂN TB"}</span>
                      <b>{detail.avg_trunk_lean_deg != null ? `${detail.avg_trunk_lean_deg}°` : "—"}</b>
                    </div>
                    <div>
                      <span>{isEn ? "FATIGUE SETS" : "BUỔI MỎI"}</span>
                      <b>{detail.fatigue_sessions}</b>
                    </div>
                  </div>

                  <div className="v2-table-wrap">
                    <table className="v2-table">
                      <thead>
                        <tr>
                          <th>{isEn ? "Session" : "Buổi tập"}</th>
                          <th>{isEn ? "Reps" : "Rep"}</th>
                          <th>{isEn ? "Knee / Trunk" : "Gối / Thân"}</th>
                          <th>{isEn ? "Score" : "Điểm"}</th>
                          <th>{isEn ? "Status" : "Trạng thái"}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detail.recent_sessions.map((s) => (
                          <tr key={`${s.session_label}-${s.created_at}`}>
                            <td>
                              <strong>{s.session_label}</strong>
                              <small>{fmtDate(s.created_at)}</small>
                            </td>
                            <td>
                              <b>{s.detected_rep_count}</b>
                            </td>
                            <td>
                              {s.mean_knee_depth_deg != null ? `${s.mean_knee_depth_deg}°` : "—"}
                              <span className="v2-slash">/</span>
                              {s.mean_trunk_lean_deg != null ? `${s.mean_trunk_lean_deg}°` : "—"}
                            </td>
                            <td>
                              <b>{s.form_score != null ? `${s.form_score}/100` : "—"}</b>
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
    <AppShell breadcrumb="Quản trị học viên" breadcrumbEn="Athlete Monitor" requireAdmin={true}>
      {({ lang }) => <AdminContent lang={lang} />}
    </AppShell>
  );
}
