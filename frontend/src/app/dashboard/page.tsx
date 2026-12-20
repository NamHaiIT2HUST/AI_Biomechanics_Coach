"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "../../components/AppShell";
import { FormScoreRing } from "../../components/FormScoreRing";
import {
  API,
  authHeaders,
  fitnessLevelLabels,
  updateProfile,
  type FitnessLevel,
  type User,
} from "../../lib/auth";

type AnalysisItem = {
  id: string;
  status: "queued" | "processing" | "completed" | "failed";
  created_at: string;
  updated_at: string;
  camera_view: string;
  original_filename: string | null;
  outcome: string | null;
  detected_rep_count: number;
  duration_s: number | null;
  mean_knee_depth_deg: number | null;
  mean_trunk_lean_deg: number | null;
  knee_depth_cv_pct: number | null;
  smoothness_avg: number | null;
  fatigue_indicator: boolean;
  findings_count: number;
  error: string | null;
};

type TrendPoint = {
  id: string;
  created_at: string;
  label: string;
  rep_count: number;
  mean_knee_depth_deg: number | null;
  mean_trunk_lean_deg: number | null;
  smoothness_avg: number | null;
  fatigue_indicator: boolean;
};

type DashboardSummary = {
  total_sessions: number;
  completed_sessions: number;
  total_reps: number;
  avg_knee_depth_deg: number | null;
  avg_trunk_lean_deg: number | null;
  avg_smoothness_score: number | null;
  fatigue_sessions: number;
  recent_trend: TrendPoint[];
};

const statusBadge: Record<AnalysisItem["status"], string> = {
  queued: "Đang chờ",
  processing: "Đang xử lý",
  completed: "Hoàn tất",
  failed: "Lỗi",
};

const cameraLabel: Record<string, string> = {
  side_90deg: "Bên hông",
  front_0deg: "Chính diện",
  unknown: "Chưa rõ",
};

function fmtDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function fmtShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" });
  } catch {
    return "";
  }
}

function ProgressChart({
  points,
  onSelect,
}: {
  points: TrendPoint[];
  onSelect: (id: string) => void;
}) {
  const valid = points.filter((p) => p.mean_knee_depth_deg != null || p.mean_trunk_lean_deg != null);
  if (valid.length === 0) {
    return (
      <div className="dash-chart-empty">
        <p>Chưa có đủ dữ liệu buổi tập hoàn tất để vẽ biểu đồ xu hướng.</p>
        <Link href="/studio" className="btn-solid">
          Phân tích video đầu tiên →
        </Link>
      </div>
    );
  }

  const W = 680;
  const H = 220;
  const pad = { l: 42, r: 22, t: 18, b: 36 };
  const plotW = W - pad.l - pad.r;
  const plotH = H - pad.t - pad.b;

  const yMin = 10;
  const yMax = 140;
  const xFor = (idx: number) =>
    valid.length === 1 ? pad.l + plotW / 2 : pad.l + (idx / (valid.length - 1)) * plotW;
  const yFor = (val: number) => {
    const clamped = Math.max(yMin, Math.min(yMax, val));
    return pad.t + plotH - ((clamped - yMin) / (yMax - yMin)) * plotH;
  };

  const kneeCoords = valid
    .map((p, idx) => (p.mean_knee_depth_deg != null ? { idx, x: xFor(idx), y: yFor(p.mean_knee_depth_deg), p } : null))
    .filter((item): item is { idx: number; x: number; y: number; p: TrendPoint } => item !== null);

  const trunkCoords = valid
    .map((p, idx) => (p.mean_trunk_lean_deg != null ? { idx, x: xFor(idx), y: yFor(p.mean_trunk_lean_deg), p } : null))
    .filter((item): item is { idx: number; x: number; y: number; p: TrendPoint } => item !== null);

  const kneePath = kneeCoords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const trunkPath = trunkCoords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");

  return (
    <div className="dash-chart-wrap">
      <div className="dash-chart-legend">
        <span>
          <i style={{ background: "#1e503a" }} /> Góc gối đáy TB (°) — thấp hơn = sâu hơn
        </span>
        <span>
          <i style={{ background: "#d97706" }} /> Độ ngả thân TB (°)
        </span>
        <span>
          <i style={{ background: "#7ca56a", borderStyle: "dashed" }} /> Ngưỡng tham chiếu 100°
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="dash-svg" role="img" aria-label="Biểu đồ tiến bộ theo buổi tập">
        {[20, 60, 100, 130].map((tick) => (
          <g key={tick}>
            <line
              x1={pad.l}
              x2={W - pad.r}
              y1={yFor(tick)}
              y2={yFor(tick)}
              stroke={tick === 100 ? "#9ec293" : "#e5eee3"}
              strokeDasharray={tick === 100 ? "4 4" : undefined}
              strokeWidth={tick === 100 ? 1.3 : 1}
            />
            <text x={pad.l - 8} y={yFor(tick) + 4} textAnchor="end" fontSize="11" fill="#708577">
              {tick}°
            </text>
          </g>
        ))}

        {kneePath && <path d={kneePath} fill="none" stroke="#1e503a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}
        {trunkPath && <path d={trunkPath} fill="none" stroke="#d97706" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />}

        {kneeCoords.map((c) => (
          <g key={`k-${c.p.id}`} style={{ cursor: "pointer" }} onClick={() => onSelect(c.p.id)}>
            <circle cx={c.x} cy={c.y} r="5.5" fill="#1e503a" stroke="#fff" strokeWidth="2" />
            <title>
              {c.p.label}: Góc gối TB {c.p.mean_knee_depth_deg}° ({c.p.rep_count} rep) — nhấn để mở Studio
            </title>
          </g>
        ))}

        {trunkCoords.map((c) => (
          <g key={`t-${c.p.id}`} style={{ cursor: "pointer" }} onClick={() => onSelect(c.p.id)}>
            <circle cx={c.x} cy={c.y} r="4.5" fill="#d97706" stroke="#fff" strokeWidth="1.8" />
            <title>
              {c.p.label}: Độ ngả thân TB {c.p.mean_trunk_lean_deg}° — nhấn để mở Studio
            </title>
          </g>
        ))}

        {valid.map((p, idx) => (
          <text key={`x-${p.id}`} x={xFor(idx)} y={H - 12} textAnchor="middle" fontSize="10.5" fill="#6b8072">
            {fmtShortDate(p.created_at) || `#${idx + 1}`}
          </text>
        ))}
      </svg>
    </div>
  );
}

function computeOverallScore(summary: DashboardSummary | null): number | null {
  if (!summary || summary.completed_sessions === 0 || summary.avg_knee_depth_deg == null) return null;
  // Map average knee depth (<=100 ideal), trunk lean (<=45 ideal), and smoothness into 0-100 experimental score
  const kneePenalty = Math.max(0, summary.avg_knee_depth_deg - 100) * 1.4;
  const trunkPenalty = summary.avg_trunk_lean_deg != null ? Math.max(0, summary.avg_trunk_lean_deg - 45) * 1.6 : 0;
  const smoothBonus = summary.avg_smoothness_score != null ? (summary.avg_smoothness_score - 75) * 0.25 : 0;
  return Math.max(35, Math.min(100, Math.round(92 - kneePenalty - trunkPenalty + smoothBonus)));
}

function DashboardContent({ user, setUser }: { user: User; setUser: (u: User) => void }) {
  const router = useRouter();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [items, setItems] = useState<AnalysisItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Profile editor state
  const [editingProfile, setEditingProfile] = useState(false);
  const [fullName, setFullName] = useState(user.full_name);
  const [heightCm, setHeightCm] = useState(user.height_cm != null ? String(user.height_cm) : "");
  const [fitnessLevel, setFitnessLevel] = useState<FitnessLevel>(user.fitness_level);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [sumRes, listRes] = await Promise.all([
        fetch(`${API}/api/v1/dashboard/summary`, { headers: authHeaders() }),
        fetch(`${API}/api/v1/analyses?limit=50`, { headers: authHeaders() }),
      ]);
      if (!sumRes.ok || !listRes.ok) {
        throw new Error("Không thể tải dữ liệu theo dõi từ máy chủ.");
      }
      setSummary((await sumRes.json()) as DashboardSummary);
      const listData = (await listRes.json()) as { items: AnalysisItem[] };
      setItems(listData.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đã có lỗi xảy ra khi tải dữ liệu.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleDelete(id: string) {
    setDeletingId(id);
    setError(null);
    try {
      const res = await fetch(`${API}/api/v1/analyses/${id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      if (!res.ok) throw new Error("Không thể xóa phiên phân tích này (có thể đang xử lý).");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể xóa phiên phân tích.");
    } finally {
      setDeletingId(null);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    setProfileNotice(null);
    try {
      const parsedHeight = heightCm.trim() ? Number(heightCm) : null;
      const updated = await updateProfile({
        full_name: fullName,
        height_cm: parsedHeight && Number.isFinite(parsedHeight) ? parsedHeight : null,
        fitness_level: fitnessLevel,
      });
      setUser(updated);
      setProfileNotice("Đã lưu thông tin hồ sơ.");
      setEditingProfile(false);
    } catch (err) {
      setProfileNotice(err instanceof Error ? err.message : "Không thể lưu hồ sơ.");
    } finally {
      setSavingProfile(false);
    }
  }

  return (
    <div className="dash-stack">
      <section className="dash-header-card">
        <div>
          <div className="eyebrow" style={{ color: "#d8f370" }}>
            <span style={{ background: "#d8f370" }} /> TỔNG QUAN CÁ NHÂN
          </div>
          <h1>Xin chào, {user.full_name}</h1>
          <p>
            Trình độ: <b>{fitnessLevelLabels[user.fitness_level]}</b>
            {user.height_cm ? ` • Chiều cao: ${user.height_cm} cm` : ""} • Email: {user.email}
          </p>
        </div>
        <div className="dash-header-actions">
          <button type="button" className="btn-ghost-dark" onClick={() => setEditingProfile((v) => !v)}>
            {editingProfile ? "Đóng hồ sơ" : "Hồ sơ thể trạng"}
          </button>
          <Link href="/studio" className="btn-lime">
            + Phân tích video mới
          </Link>
        </div>
      </section>

      {editingProfile && (
        <section className="card">
          <div className="card-heading">
            <div>
              <div className="overline">CẬP NHẬT HỒ SƠ</div>
              <h2>Thông tin người tập</h2>
            </div>
          </div>
          <form onSubmit={handleSaveProfile} className="profile-form-grid">
            <div>
              <label className="field-label" htmlFor="prof-name">
                Họ và tên
              </label>
              <input
                id="prof-name"
                className="text-input"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="prof-height">
                Chiều cao (cm)
              </label>
              <input
                id="prof-height"
                className="text-input"
                type="number"
                min={100}
                max={250}
                step="0.5"
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="prof-level">
                Trình độ
              </label>
              <div className="select-wrap">
                <select
                  id="prof-level"
                  value={fitnessLevel}
                  onChange={(e) => setFitnessLevel(e.target.value as FitnessLevel)}
                >
                  <option value="beginner">Người mới</option>
                  <option value="intermediate">Trung cấp</option>
                  <option value="advanced">Nâng cao</option>
                </select>
              </div>
            </div>
            <div className="profile-form-submit">
              <button type="submit" className="primary" disabled={savingProfile}>
                {savingProfile ? "Đang lưu..." : "Lưu thay đổi"}
              </button>
            </div>
          </form>
        </section>
      )}

      {profileNotice && <div className="message caution">{profileNotice}</div>}
      {error && (
        <div className="message error" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="dash-kpi-grid">
          <div className="skeleton-shimmer" style={{ height: 112 }} />
          <div className="skeleton-shimmer" style={{ height: 112 }} />
          <div className="skeleton-shimmer" style={{ height: 112 }} />
          <div className="skeleton-shimmer" style={{ height: 112 }} />
        </div>
      ) : (
        <>
          <section className="dash-overview-row">
            <div className="dash-ring-card">
              <FormScoreRing
                score={computeOverallScore(summary)}
                size={112}
                label="ĐIỂM FORM TRUNG BÌNH"
              />
              <small className="dash-ring-note">
                Chỉ số tham khảo tổng hợp từ độ sâu gối, độ ngả thân và độ mượt (mức thử nghiệm).
              </small>
            </div>
            <div className="dash-kpi-grid">
              <div className="dash-kpi">
                <span>TỔNG BUỔI TẬP</span>
                <strong>{summary?.total_sessions ?? 0}</strong>
                <small>{summary?.completed_sessions ?? 0} buổi phân tích hoàn tất</small>
              </div>
              <div className="dash-kpi">
                <span>TỔNG SỐ REP</span>
                <strong>{summary?.total_reps ?? 0}</strong>
                <small>Cộng dồn tất cả các buổi squat</small>
              </div>
              <div className="dash-kpi">
                <span>GÓC GỐI ĐÁY TRUNG BÌNH</span>
                <strong>{summary?.avg_knee_depth_deg != null ? `${summary.avg_knee_depth_deg}°` : "—"}</strong>
                <small>Tham chiếu thử nghiệm ≤ 100°</small>
              </div>
              <div className="dash-kpi">
                <span>ĐỘ NGẢ THÂN / ĐỘ MƯỢT TB</span>
                <strong>
                  {summary?.avg_trunk_lean_deg != null ? `${summary.avg_trunk_lean_deg}°` : "—"}
                  {summary?.avg_smoothness_score != null ? ` • ${summary.avg_smoothness_score}/100` : ""}
                </strong>
                <small>
                  {summary && summary.fatigue_sessions > 0
                    ? `${summary.fatigue_sessions} buổi có dấu hiệu mỏi cuối set`
                    : "Chưa ghi nhận suy giảm cuối set"}
                </small>
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-heading">
              <div>
                <div className="overline">THEO DÕI XU HƯỚNG</div>
                <h2>Tiến bộ kỹ thuật qua các buổi tập gần đây</h2>
              </div>
              <span className="pill">NHẤN VÀO ĐIỂM ĐỂ MỞ STUDIO</span>
            </div>
            <ProgressChart
              points={summary?.recent_trend || []}
              onSelect={(id) => router.push(`/studio?id=${id}`)}
            />
          </section>

          <section className="card">
            <div className="card-heading" style={{ marginBottom: 18 }}>
              <div>
                <div className="overline">LỊCH SỬ PHÂN TÍCH</div>
                <h2>Các buổi tập Squat đã lưu ({items.length})</h2>
              </div>
              <Link href="/studio" className="export-result">
                + Tải video mới
              </Link>
            </div>

            {items.length === 0 ? (
              <div className="dash-empty-list">
                <p>Bạn chưa có buổi phân tích nào. Hãy tải một video Squat lên Studio để bắt đầu theo dõi.</p>
                <Link href="/studio" className="btn-solid">
                  Mở Studio phân tích
                </Link>
              </div>
            ) : (
              <div className="history-table-wrap">
                <table className="history-table">
                  <thead>
                    <tr>
                      <th>Video / Thời gian</th>
                      <th>Trạng thái</th>
                      <th>Số Rep</th>
                      <th>Góc gối TB</th>
                      <th>Ngả thân TB</th>
                      <th>Độ mượt</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <strong className="history-filename">{item.original_filename || "video_squat.mp4"}</strong>
                          <small className="history-sub">
                            {fmtDate(item.created_at)} • {cameraLabel[item.camera_view] || item.camera_view}
                            {item.duration_s != null ? ` • ${item.duration_s.toFixed(1)}s` : ""}
                          </small>
                        </td>
                        <td>
                          <span className={`status-chip ${item.status}`}>{statusBadge[item.status]}</span>
                          {item.fatigue_indicator && <span className="status-chip warn">Mỏi cuối set</span>}
                        </td>
                        <td>
                          <b>{item.status === "completed" ? item.detected_rep_count : "—"}</b>
                        </td>
                        <td>{item.mean_knee_depth_deg != null ? `${item.mean_knee_depth_deg}°` : "—"}</td>
                        <td>{item.mean_trunk_lean_deg != null ? `${item.mean_trunk_lean_deg}°` : "—"}</td>
                        <td>{item.smoothness_avg != null ? `${item.smoothness_avg}/100` : "—"}</td>
                        <td>
                          <div className="history-actions">
                            <Link href={`/studio?id=${item.id}`} className="pb-btn primary-sm">
                              Mở Studio
                            </Link>
                            <button
                              type="button"
                              className="pb-btn danger-sm"
                              disabled={deletingId === item.id || item.status === "queued" || item.status === "processing"}
                              onClick={() => handleDelete(item.id)}
                            >
                              {deletingId === item.id ? "Đang xóa..." : "Xóa"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default function DashboardPage() {
  return (
    <AppShell breadcrumb="TỔNG QUAN & THEO DÕI">
      {({ user, setUser }) => <DashboardContent user={user} setUser={setUser} />}
    </AppShell>
  );
}
