"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AppShell, type AppLang } from "../../components/AppShell";
import { FormScoreRing } from "../../components/FormScoreRing";
import { OnboardingGuideModal } from "../../components/OnboardingGuideModal";
import {
  apiFetch,
  changePassword,
  fitnessLevelLabels,
  updateProfile,
  type FitnessLevel,
  type User,
} from "../../lib/auth";

type AnalysisItem = {
  id: string;
  status: "queued" | "processing" | "completed" | "failed";
  created_at: string;
  camera_view: string;
  original_filename: string | null;
  detected_rep_count: number;
  form_score?: number | null;
  mean_knee_depth_deg: number | null;
  mean_trunk_lean_deg: number | null;
  smoothness_avg: number | null;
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

const levelEn: Record<FitnessLevel, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};

function fmtDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "2-digit" });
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

function CleanTrendChart({ points, onSelect }: { points: TrendPoint[]; onSelect: (id: string) => void }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const valid = points.filter((p) => p.mean_knee_depth_deg != null || p.mean_trunk_lean_deg != null);
  if (valid.length === 0) {
    return (
      <div className="bento-empty">
        <p>Chưa có buổi tập hoàn tất để vẽ xu hướng.</p>
        <Link href="/studio" className="app-btn-primary">
          Phân tích video đầu tiên →
        </Link>
      </div>
    );
  }

  const W = 560;
  const H = 192;
  const pad = { l: 38, r: 18, t: 16, b: 30 };
  const plotW = W - pad.l - pad.r;
  const plotH = H - pad.t - pad.b;
  const baseY = pad.t + plotH;
  const yMin = 15;
  const yMax = 135;

  const xFor = (idx: number) => (valid.length === 1 ? pad.l + plotW / 2 : pad.l + (idx / (valid.length - 1)) * plotW);
  const yFor = (val: number) => {
    const clamped = Math.max(yMin, Math.min(yMax, val));
    return pad.t + plotH - ((clamped - yMin) / (yMax - yMin)) * plotH;
  };

  const kneeCoords = valid
    .map((p, idx) => (p.mean_knee_depth_deg != null ? { x: xFor(idx), y: yFor(p.mean_knee_depth_deg), idx, p } : null))
    .filter((v): v is { x: number; y: number; idx: number; p: TrendPoint } => v !== null);
  const trunkCoords = valid
    .map((p, idx) => (p.mean_trunk_lean_deg != null ? { x: xFor(idx), y: yFor(p.mean_trunk_lean_deg), idx, p } : null))
    .filter((v): v is { x: number; y: number; idx: number; p: TrendPoint } => v !== null);

  const kneePath = kneeCoords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const trunkPath = trunkCoords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const kneeArea =
    kneeCoords.length > 1
      ? `${kneePath} L${kneeCoords[kneeCoords.length - 1].x.toFixed(1)},${baseY.toFixed(1)} L${kneeCoords[0].x.toFixed(1)},${baseY.toFixed(1)} Z`
      : "";
  const trunkArea =
    trunkCoords.length > 1
      ? `${trunkPath} L${trunkCoords[trunkCoords.length - 1].x.toFixed(1)},${baseY.toFixed(1)} L${trunkCoords[0].x.toFixed(1)},${baseY.toFixed(1)} Z`
      : "";

  const hovered = hoverIdx != null ? valid[hoverIdx] : null;
  const hoverPct = hoverIdx != null ? Math.min(82, Math.max(14, (xFor(hoverIdx) / W) * 100)) : 50;

  return (
    <div className="trend-v2 evil-chart-host">
      <div className="trend-v2-legend">
        <span><i style={{ background: "var(--chart-knee, #d8f370)" }} /> Góc gối (°)</span>
        <span><i style={{ background: "var(--chart-trunk, #38bdf8)" }} /> Ngả thân (°)</span>
      </div>
      <div className="evil-svg-wrap">
        {hovered && (
          <div className="evil-tooltip" style={{ left: `${hoverPct}%` }} aria-hidden="true">
            <span className="evil-tt-time">
              {fmtShortDate(hovered.created_at)} · {hovered.rep_count} rep
              {hovered.form_score != null ? ` · ${hovered.form_score}/100` : ""}
            </span>
            <div>
              <i className="dot-knee" /> Gối: <b>{hovered.mean_knee_depth_deg != null ? `${hovered.mean_knee_depth_deg}°` : "—"}</b>
            </div>
            <div>
              <i className="dot-trunk" /> Thân: <b>{hovered.mean_trunk_lean_deg != null ? `${hovered.mean_trunk_lean_deg}°` : "—"}</b>
            </div>
          </div>
        )}
        <svg viewBox={`0 0 ${W} ${H}`} className="trend-v2-svg" role="img" aria-label="Xu hướng kỹ thuật">
          <defs>
            <linearGradient id="trendKneeGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-knee, #d8f370)" stopOpacity="0.28" />
              <stop offset="100%" stopColor="var(--chart-knee, #d8f370)" stopOpacity="0.01" />
            </linearGradient>
            <linearGradient id="trendTrunkGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-trunk, #38bdf8)" stopOpacity="0.22" />
              <stop offset="100%" stopColor="var(--chart-trunk, #38bdf8)" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {[30, 65, 100].map((tick) => (
            <g key={tick}>
              <line
                x1={pad.l}
                x2={W - pad.r}
                y1={yFor(tick)}
                y2={yFor(tick)}
                stroke={tick === 100 ? "rgba(216,243,112,0.35)" : "var(--chart-grid, rgba(148,179,165,0.16))"}
                strokeDasharray={tick === 100 ? "4 4" : undefined}
              />
              <text x={pad.l - 8} y={yFor(tick) + 4} textAnchor="end" fontSize="10.5" fill="var(--chart-axis, currentColor)" opacity="0.72">
                {tick}°
              </text>
            </g>
          ))}

          {kneeArea && <path d={kneeArea} fill="url(#trendKneeGrad)" />}
          {trunkArea && <path d={trunkArea} fill="url(#trendTrunkGrad)" />}
          {kneePath && <path d={kneePath} fill="none" stroke="var(--chart-knee, #d8f370)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}
          {trunkPath && <path d={trunkPath} fill="none" stroke="var(--chart-trunk, #38bdf8)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />}

          {hoverIdx != null && (
            <line
              x1={xFor(hoverIdx)}
              x2={xFor(hoverIdx)}
              y1={pad.t}
              y2={baseY}
              stroke="var(--app-ink, #edf7f1)"
              strokeOpacity="0.28"
              strokeDasharray="3 3"
              pointerEvents="none"
            />
          )}

          {kneeCoords.map((c) => {
            const active = hoverIdx === c.idx;
            return (
              <g
                key={`k-${c.p.id}`}
                style={{ cursor: "pointer" }}
                onMouseEnter={() => setHoverIdx(c.idx)}
                onMouseLeave={() => setHoverIdx(null)}
                onClick={() => onSelect(c.p.id)}
              >
                {active && <circle cx={c.x} cy={c.y} r="10" fill="var(--chart-knee, #d8f370)" opacity="0.22" />}
                <circle cx={c.x} cy={c.y} r={active ? "6.2" : "4.8"} fill="var(--chart-knee, #d8f370)" stroke="#081813" strokeWidth="2" />
              </g>
            );
          })}
          {trunkCoords.map((c) => {
            const active = hoverIdx === c.idx;
            return (
              <g
                key={`t-${c.p.id}`}
                style={{ cursor: "pointer" }}
                onMouseEnter={() => setHoverIdx(c.idx)}
                onMouseLeave={() => setHoverIdx(null)}
                onClick={() => onSelect(c.p.id)}
              >
                <circle cx={c.x} cy={c.y} r={active ? "5.4" : "4.2"} fill="var(--chart-trunk, #38bdf8)" stroke="#081813" strokeWidth="1.6" />
              </g>
            );
          })}

          {valid.map((p, idx) => (
            <text key={`x-${p.id}`} x={xFor(idx)} y={H - 8} textAnchor="middle" fontSize="10" fill="var(--chart-axis, currentColor)" opacity="0.72">
              {fmtShortDate(p.created_at) || `#${idx + 1}`}
            </text>
          ))}
        </svg>
      </div>
    </div>
  );
}

function DashboardContent({ user, setUser, lang }: { user: User; setUser: (u: User) => void; lang: AppLang }) {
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

  const [editingProfile, setEditingProfile] = useState(false);
  const [fullName, setFullName] = useState(user.full_name);
  const [heightCm, setHeightCm] = useState(user.height_cm != null ? String(user.height_cm) : "");
  const [fitnessLevel, setFitnessLevel] = useState<FitnessLevel>(user.fitness_level);
  const [savingProfile, setSavingProfile] = useState(false);
  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [pwNotice, setPwNotice] = useState<string | null>(null);
  const [savingPw, setSavingPw] = useState(false);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [sumRes, listRes] = await Promise.all([
        apiFetch("/api/v1/dashboard/summary"),
        apiFetch("/api/v1/analyses?limit=30"),
      ]);
      if (!sumRes.ok || !listRes.ok) throw new Error("Không thể tải dữ liệu từ máy chủ.");
      setSummary((await sumRes.json()) as DashboardSummary);
      const listData = (await listRes.json()) as { items: AnalysisItem[] };
      setItems(listData.items || []);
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
    const key = `bmc_onboarded_${user.id}`;
    if (!window.localStorage.getItem(key) && (summary?.total_sessions ?? 0) === 0) {
      setShowOnboarding(true);
    }
  }, [loading, summary?.total_sessions, user.id]);

  function closeOnboarding() {
    setShowOnboarding(false);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(`bmc_onboarded_${user.id}`, "1");
    }
  }

  async function handleDelete(id: string) {
    setConfirmDeleteId(null);
    setDeletingId(id);
    try {
      const res = await apiFetch(`/api/v1/analyses/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Không thể xóa phiên này.");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi xóa phiên.");
    } finally {
      setDeletingId(null);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwNotice(null);
    setSavingPw(true);
    try {
      await changePassword(curPw, newPw);
      setCurPw("");
      setNewPw("");
      setPwNotice("Đã đổi mật khẩu thành công.");
    } catch (err) {
      setPwNotice(err instanceof Error ? err.message : "Không thể đổi mật khẩu.");
    } finally {
      setSavingPw(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const parsedHeight = heightCm.trim() ? Number(heightCm) : null;
      const updated = await updateProfile({
        full_name: fullName,
        height_cm: parsedHeight && Number.isFinite(parsedHeight) ? parsedHeight : null,
        fitness_level: fitnessLevel,
      });
      setUser(updated);
      setEditingProfile(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể lưu hồ sơ.");
    } finally {
      setSavingProfile(false);
    }
  }

  return (
    <div className="v2-page-stack">
      {/* Compact 1-line Page Header */}
      <div className="v2-page-head">
        <div>
          <h1>{isEn ? `Welcome, ${user.full_name}` : `Xin chào, ${user.full_name}`}</h1>
          <p>
            {isEn ? levelEn[user.fitness_level] : fitnessLevelLabels[user.fitness_level]}
            {user.height_cm ? ` · ${user.height_cm} cm` : ""}
          </p>
        </div>
        <div className="v2-head-actions">
          <button type="button" className="app-btn-ghost" onClick={() => setShowOnboarding(true)}>
            {isEn ? "? Guide" : "? Hướng dẫn"}
          </button>
          <button type="button" className="app-btn-ghost" onClick={() => setEditingProfile((v) => !v)}>
            {editingProfile ? (isEn ? "Close Profile" : "Đóng hồ sơ") : isEn ? "Profile" : "Hồ sơ"}
          </button>
          <Link href="/studio" className="app-btn-primary">
            {isEn ? "+ Analyze Video" : "+ Phân tích video"}
          </Link>
        </div>
      </div>

      <OnboardingGuideModal userName={user.full_name} open={showOnboarding} onClose={closeOnboarding} />

      {/* Progressive Disclosure Profile & Password Drawer */}
      {editingProfile && (
        <div className="v2-card" style={{ display: "grid", gap: 16 }}>
          <form onSubmit={handleSaveProfile} className="v2-profile-bar">
            <div className="auth-v2-field">
              <label htmlFor="p-name">Họ và tên</label>
              <input id="p-name" type="text" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </div>
            <div className="auth-v2-field">
              <label htmlFor="p-height">Chiều cao (cm)</label>
              <input id="p-height" type="number" min={100} max={250} step="0.5" value={heightCm} onChange={(e) => setHeightCm(e.target.value)} />
            </div>
            <div className="auth-v2-field">
              <label htmlFor="p-level">Trình độ</label>
              <select id="p-level" value={fitnessLevel} onChange={(e) => setFitnessLevel(e.target.value as FitnessLevel)}>
                <option value="beginner">Người mới</option>
                <option value="intermediate">Trung cấp</option>
                <option value="advanced">Nâng cao</option>
              </select>
            </div>
            <button type="submit" className="app-btn-primary" disabled={savingProfile}>
              {savingProfile ? "Đang lưu..." : "Lưu hồ sơ"}
            </button>
          </form>

          <form onSubmit={handleChangePassword} className="v2-profile-bar" style={{ gridTemplateColumns: "1fr 1fr auto", paddingTop: 14, borderTop: "1px solid var(--app-border)" }}>
            <div className="auth-v2-field">
              <label htmlFor="p-curpw">Mật khẩu hiện tại</label>
              <input id="p-curpw" type="password" required value={curPw} onChange={(e) => setCurPw(e.target.value)} placeholder="••••••••" />
            </div>
            <div className="auth-v2-field">
              <label htmlFor="p-newpw">Mật khẩu mới (≥ 6 ký tự)</label>
              <input id="p-newpw" type="password" required minLength={6} value={newPw} onChange={(e) => setNewPw(e.target.value)} placeholder="••••••••" />
            </div>
            <button type="submit" className="app-btn-ghost" disabled={savingPw}>
              {savingPw ? "Đang đổi..." : "Đổi mật khẩu"}
            </button>
          </form>
          {pwNotice && <small style={{ color: "var(--app-accent)", fontWeight: 700 }}>{pwNotice}</small>}
        </div>
      )}

      {error && <div className="app-alert-error">{error}</div>}

      {loading ? (
        <div className="v2-bento-top">
          <div className="v2-card v2-skel" style={{ height: 240 }} />
          <div className="v2-card v2-skel" style={{ height: 240 }} />
        </div>
      ) : (
        <>
          {(summary?.total_sessions ?? 0) === 0 && (
            <section className="v2-card onb-strip">
              <div className="onb-strip-head">
                <div>
                  <span className="overline">BẮT ĐẦU NHANH CHO TÀI KHOẢN MỚI</span>
                  <h3>Chỉ 3 bước để có báo cáo Squat đầu tiên của bạn</h3>
                </div>
                <button type="button" className="app-btn-ghost" onClick={() => setShowOnboarding(true)}>
                  Xem hướng dẫn chi tiết
                </button>
              </div>
              <div className="onb-strip-steps">
                <div className="onb-step-pill">
                  <b>1</b>
                  <div>
                    <strong>Quay góc ngang hông 90°</strong>
                    <span>Cách máy 2–3 m, thấy trọn đầu tới bàn chân.</span>
                  </div>
                </div>
                <div className="onb-step-pill">
                  <b>2</b>
                  <div>
                    <strong>Tải video hoặc mở Gương Live</strong>
                    <span>AI tự đếm rep, vẽ 33 khớp và đo góc gối – lưng.</span>
                  </div>
                </div>
                <div className="onb-step-pill">
                  <b>3</b>
                  <div>
                    <strong>Nhận bài bổ trợ từ HLV AI</strong>
                    <span>Bấm chip Rep để tua video đúng điểm đáy cần sửa.</span>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Asymmetric Bento Top Row: Unified Score Card + Trend Chart */}
          <div className="v2-bento-top">
            <section className="v2-card v2-score-bento">
              <div className="v2-card-title">
                <span>{isEn ? "OVERVIEW METRICS" : "CHỈ SỐ TỔNG QUAN"}</span>
              </div>
              <FormScoreRing score={summary?.avg_form_score ?? null} size={104} label={isEn ? "AVG FORM SCORE" : "ĐIỂM FORM TB"} />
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
              <div className="v2-card-title">
                <span>{isEn ? "PROGRESS TREND" : "XU HƯỚNG TIẾN BỘ"}</span>
                <small>{isEn ? "Click a point to open Studio" : "Nhấn vào điểm để mở Studio"}</small>
              </div>
              <CleanTrendChart
                points={summary?.recent_trend || []}
                onSelect={(id) => router.push(`/studio?id=${id}`)}
              />
            </section>
          </div>

          {/* Clean 5-Column History Table */}
          <section className="v2-card">
            <div className="v2-card-title" style={{ marginBottom: 12 }}>
              <span>{isEn ? `RECENT SESSIONS (${items.length})` : `LỊCH SỬ GẦN ĐÂY (${items.length})`}</span>
              <Link href="/live" className="v2-inline-link">
                {isEn ? "Or train with Live Mirror →" : "Hoặc tập ngay với Gương Live →"}
              </Link>
            </div>

            {items.length === 0 ? (
              <div className="bento-empty">
                <p>{isEn ? "No sessions yet. Upload a Squat video in Studio to begin." : "Chưa có buổi tập nào. Tải video Squat lên Studio để bắt đầu."}</p>
                <Link href="/studio" className="app-btn-primary">
                  {isEn ? "Open Studio" : "Mở Studio"}
                </Link>
              </div>
            ) : (
              <div className="v2-table-wrap">
                <table className="v2-table">
                  <thead>
                    <tr>
                      <th>{isEn ? "Session" : "Buổi tập"}</th>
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
                          <small>{fmtDate(item.created_at)}</small>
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
                          <span className={`v2-pill ${item.fatigue_indicator ? "warn" : item.status === "completed" ? "ok" : "muted"}`}>
                            {item.fatigue_indicator ? (isEn ? "Late fatigue" : "Mỏi cuối set") : statusLabel[item.status]}
                          </span>
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <div className="v2-row-actions">
                            <Link href={`/studio?id=${item.id}`} className="v2-act-open">
                              {isEn ? "Open Studio" : "Mở Studio"}
                            </Link>
                            {confirmDeleteId === item.id ? (
                              <span className="confirm-del-group">
                                <button
                                  type="button"
                                  className="v2-act-del"
                                  disabled={deletingId === item.id}
                                  onClick={() => handleDelete(item.id)}
                                >
                                  {deletingId === item.id ? (isEn ? "Deleting..." : "Đang xóa...") : isEn ? "Confirm" : "Xác nhận"}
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
                                disabled={deletingId === item.id || item.status === "queued" || item.status === "processing"}
                                onClick={() => setConfirmDeleteId(item.id)}
                              >
                                {isEn ? "Delete" : "Xóa"}
                              </button>
                            )}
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
    <AppShell breadcrumb="Tổng quan" breadcrumbEn="Overview" userOnly={true}>
      {({ user, setUser, lang }) => <DashboardContent user={user} setUser={setUser} lang={lang} />}
    </AppShell>
  );
}
