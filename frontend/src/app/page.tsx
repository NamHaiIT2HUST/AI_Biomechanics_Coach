"use client";

import { useEffect, useRef, useState } from "react";
import { KinematicsChart, type KinematicsSeries } from "../components/KinematicsChart";

type Rule = {
  rule_id: string;
  name: string;
  status: "finding" | "within_threshold" | "insufficient_data";
  measured_value: number | null;
  benchmark_value: number;
  operator: string;
  reason: string | null;
  evidence_frame: number;
};
type AdvancedMetrics = {
  shin_angle_at_bottom_deg?: number | null;
  trunk_shin_diff_deg?: number | null;
  alignment_pattern?: "balanced" | "trunk_dominant" | "shin_dominant" | "insufficient_data";
  peak_eccentric_vel_deg_s?: number | null;
  peak_concentric_vel_deg_s?: number | null;
  smoothness_score?: number | null;
};
type CoachingInsight = { focus: string; cue: string; drill: string };
type SessionSummary = {
  rep_count: number;
  available: boolean;
  mean_knee_depth_deg?: number | null;
  knee_depth_cv_pct?: number | null;
  trunk_lean_std_deg?: number | null;
  tempo_cv_pct?: number | null;
  concentric_vel_drop_pct?: number | null;
  trunk_drift_first_to_last_deg?: number | null;
  fatigue_indicator?: boolean;
};
type EstimatedView = {
  estimated_view: "side_90deg" | "diagonal_45deg" | "front_0deg" | "unknown";
  confidence: number;
  advisory_only?: boolean;
};
type Rep = {
  rep_id: number;
  bottom_time_s: number;
  start_time_s: number;
  end_time_s: number;
  eccentric_duration_s?: number;
  concentric_duration_s?: number;
  pause_duration_s?: number;
  total_duration_s?: number;
  min_knee_angle: number | null;
  trunk_lean_at_bottom: number | null;
  quality_status?: string;
  source_side?: string;
  supplemented?: boolean;
  has_snapshot?: boolean;
  advanced_metrics?: AdvancedMetrics;
  coaching_insights?: CoachingInsight[];
  assessment: Rule[];
};
type Result = {
  outcome: "reps_detected" | "no_reps_detected" | "insufficient_data";
  detected_rep_count: number;
  reps: Rep[];
  session_summary?: SessionSummary;
  kinematics_series?: KinematicsSeries;
  coverage: {
    status: "complete" | "partial";
    missing_frames: number;
    low_visibility_frames?: number;
    out_of_frame_frames?: number;
    short_motion_candidates?: { bottom_frame: number; bottom_time_s: number; duration_s: number }[];
  };
  config?: { count_mode?: string; bilateral_supplement?: boolean; parameters?: { min_duration_s?: number } };
  pose: { detection_rate: number; dominant_side?: string; supplemented_rep_count?: number };
  video: { filename?: string; duration_s: number; fps: number; camera_view: string; estimated_camera_view?: EstimatedView };
  warnings: (string | null)[];
};
type Job = { id: string; status: "queued" | "processing" | "completed" | "failed"; result: Result | null; error: string | null };

const API = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const LIMIT = 100 * 1024 * 1024;
const SPEEDS = [0.25, 0.5, 0.75, 1];
const cues: Record<string, string> = {
  insufficient_depth: "Xem lại độ sâu tại điểm đáy và đối chiếu với mục tiêu tập cùng biên độ phù hợp của bạn.",
  excessive_trunk_lean: "Xem lại độ ngả thân tại điểm đáy; tư thế có thể khác nhau theo kiểu squat và tải.",
};
const ruleNames: Record<string, string> = { insufficient_depth: "Góc gối tại đáy", excessive_trunk_lean: "Độ ngả thân tại đáy" };
const alignText: Record<string, string> = {
  balanced: "Cân bằng thân–ống chân",
  trunk_dominant: "Thiên về gập thân",
  shin_dominant: "Thiên về đẩy gối",
  insufficient_data: "Chưa đủ dữ liệu",
};
const viewNames: Record<string, string> = {
  side_90deg: "Bên hông (90°)",
  diagonal_45deg: "Góc chéo (~45°)",
  front_0deg: "Chính diện (0°)",
  unknown: "Chưa rõ",
};
const statusText = { queued: "Đang chờ xử lý", processing: "Đang phân tích video", completed: "Phân tích hoàn tất", failed: "Phân tích chưa thành công" };
const fmt = (n: number | null | undefined, suffix = "") => (typeof n === "number" && Number.isFinite(n) ? `${n.toFixed(1)}${suffix}` : "—");
const timecode = (n: number) => {
  const mins = Math.floor(n / 60);
  const secs = (n % 60).toFixed(2).padStart(5, "0");
  return `${mins}:${secs}`;
};

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [view, setView] = useState("side_90deg");
  const [countMode, setCountMode] = useState("standard");
  const [bilateralSupplement, setBilateralSupplement] = useState(false);
  const [job, setJob] = useState<Job | null>(null);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [connectionError, setConnectionError] = useState(false);
  const [restoring, setRestoring] = useState(true);
  const [selected, setSelected] = useState<number | null>(null);
  const [showUpload, setShowUpload] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    let id: string | null = null;
    try { id = localStorage.getItem("biomechanics:last-analysis"); } catch { /* Storage is optional. */ }
    if (!id) { setRestoring(false); return () => controller.abort(); }
    const restore = async () => {
      try {
        const response = await fetch(`${API}/api/v1/analyses/${id}`, { signal: controller.signal, cache: "no-store" });
        if (response.status === 404 || response.status === 422) {
          if (response.status === 422) { try { localStorage.removeItem("biomechanics:last-analysis"); } catch { /* Storage is optional. */ } }
          if (!controller.signal.aborted) setError("Không tìm thấy lần phân tích trước trên backend hiện tại. Nếu đổi backend hoặc thư mục dữ liệu, hãy khôi phục cấu hình cũ và tải lại trang.");
        } else if (!response.ok) throw new Error("restore failed");
        else { const restored: Job = await response.json(); if (!controller.signal.aborted) setJob(restored); }
      } catch {
        if (!controller.signal.aborted) setError("Chưa thể khôi phục lần phân tích trước. Kiểm tra backend rồi tải lại trang.");
      } finally { if (!controller.signal.aborted) setRestoring(false); }
    };
    void restore();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!job || (job.status !== "queued" && job.status !== "processing")) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const response = await fetch(`${API}/api/v1/analyses/${job.id}`, { signal: controller.signal, cache: "no-store" });
        if (response.status === 404 || response.status === 422) {
          if (response.status === 422) { try { localStorage.removeItem("biomechanics:last-analysis"); } catch { /* Storage is optional. */ } }
          if (!controller.signal.aborted) { setJob(null); setError("Không tìm thấy tác vụ trên backend hiện tại. Kiểm tra thư mục dữ liệu hoặc gửi lại video."); }
          return;
        }
        if (!response.ok) throw new Error("poll failed");
        const next: Job = await response.json();
        if (controller.signal.aborted) return;
        setConnectionError(false);
        setJob(next);
        if (next.status === "completed") setShowUpload(false);
        if (next.status === "queued" || next.status === "processing") timer = setTimeout(poll, 2500);
      } catch {
        if (!controller.signal.aborted) { setConnectionError(true); timer = setTimeout(poll, 5000); }
      }
    };
    timer = setTimeout(poll, 1500);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [job?.id, job?.status]);

  const inFlight = uploading || job?.status === "queued" || job?.status === "processing";

  useEffect(() => {
    if (!inFlight) { setElapsedSec(0); return; }
    const started = Date.now();
    const interval = window.setInterval(() => setElapsedSec(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(interval);
  }, [inFlight, job?.id]);

  function chooseFile(next: File | null) {
    setError("");
    if (next && !/\.(mp4|mov)$/i.test(next.name)) { setError("Vui lòng chọn video MP4 hoặc MOV."); setFile(null); return; }
    if (next && (next.size === 0 || next.size > LIMIT)) { setError("Video phải có dữ liệu và không vượt quá 100 MiB."); setFile(null); return; }
    setFile(next);
  }

  async function submit() {
    if (!file || requestRef.current) return;
    requestRef.current = true;
    setUploading(true); setError(""); setConnectionError(false); setShowUpload(false);
    const form = new FormData();
    form.append("file", file); form.append("exercise_id", "squat"); form.append("camera_view", view); form.append("count_mode", countMode); form.append("bilateral_supplement", String(bilateralSupplement));
    try {
      const response = await fetch(`${API}/api/v1/analyses`, { method: "POST", body: form });
      if (!response.ok) {
        const message: Record<number, string> = { 413: "Video vượt quá giới hạn của máy chủ.", 415: "Định dạng video không được hỗ trợ.", 422: "Không đọc được video hoặc thông tin gửi lên không hợp lệ.", 503: "Bộ xử lý hiện chưa sẵn sàng." };
        throw new Error(message[response.status] || `Không thể gửi video (lỗi ${response.status}).`);
      }
      const created: Job = await response.json();
      try { localStorage.setItem("biomechanics:last-analysis", created.id); } catch { /* Storage is optional. */ }
      setSelected(null); setCurrentTime(0); setPlaybackRate(1);
      setJob(created);
    } catch (e) { setError(e instanceof TypeError ? "Mất kết nối khi gửi video. Tác vụ có thể đã được tạo; hãy kiểm tra backend trước khi gửi lại." : e instanceof Error ? e.message : "Có lỗi khi gửi video."); }
    finally { requestRef.current = false; setUploading(false); }
  }

  function seekTo(t: number) {
    const v = videoRef.current;
    if (!v) return;
    const clamped = Math.max(0, Math.min(t, v.duration || t));
    v.currentTime = clamped;
    setCurrentTime(clamped);
  }

  function stepFrame(delta: number) {
    const v = videoRef.current;
    const fps = result?.video.fps || 30;
    if (!v) return;
    v.pause();
    setIsPlaying(false);
    seekTo((v.currentTime || 0) + delta / fps);
  }

  function togglePlay() {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) { void v.play(); } else { v.pause(); }
  }

  function changeSpeed(rate: number) {
    setPlaybackRate(rate);
    if (videoRef.current) videoRef.current.playbackRate = rate;
  }

  function selectRep(rep: Rep) {
    setSelected(rep.rep_id);
    if (videoRef.current) {
      videoRef.current.pause();
      setIsPlaying(false);
    }
    seekTo(rep.bottom_time_s);
  }

  function forgetLastAnalysis() {
    try { localStorage.removeItem("biomechanics:last-analysis"); } catch { /* Storage is optional. */ }
    setJob(null); setSelected(null); setShowUpload(false); setError(""); setConnectionError(false); setLightboxUrl(null);
  }

  function exportResult() {
    if (!job || job.status !== "completed" || !job.result) return;
    const payload = { exported_at: new Date().toISOString(), analysis_id: job.id, result: job.result };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url; link.download = `squat-analysis-${job.id}.json`;
    document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function deleteAnalysis() {
    if (!job || deleting || !window.confirm("Xóa vĩnh viễn video, ảnh điểm đáy và kết quả phân tích này khỏi backend?")) return;
    setDeleting(true); setError("");
    if (videoRef.current) { videoRef.current.pause(); videoRef.current.removeAttribute("src"); videoRef.current.load(); }
    try {
      const response = await fetch(`${API}/api/v1/analyses/${job.id}`, { method: "DELETE" });
      if (response.status === 409) throw new Error("Tác vụ đang xử lý, chưa thể xóa.");
      if (response.status === 404) throw new Error("Không tìm thấy tác vụ trên backend.");
      if (!response.ok) throw new Error("Không thể xóa. Hãy đóng các cửa sổ đang phát video rồi thử lại.");
      forgetLastAnalysis();
    } catch (e) { setError(e instanceof TypeError ? "Không kết nối được backend; chưa xác nhận được việc xóa." : e instanceof Error ? e.message : "Không thể xóa kết quả."); }
    finally { setDeleting(false); }
  }

  const busy = restoring || uploading || deleting || job?.status === "queued" || job?.status === "processing";
  const result = job?.status === "completed" && !deleting ? job.result : null;
  const activeRep = result?.reps.find(r => r.rep_id === selected) || result?.reps[0] || null;
  const studioMode = Boolean(result && !showUpload && !inFlight);
  const currentFrame = Math.round(currentTime * (result?.video.fps || 30));

  const activeStage = uploading ? 0 : job?.status === "queued" ? 0 : elapsedSec < 6 ? 1 : elapsedSec < 12 ? 2 : 3;
  const stageLabels = [
    "1. Tải & kiểm tra video",
    "2. Trích xuất 33 khớp MediaPipe",
    "3. Lọc tín hiệu & tách rep",
    "4. Đánh giá & ảnh điểm đáy",
  ];

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark">B<span>.</span></span><div><strong>BIOMECHANICS</strong><small>COACH / PROJECT 3</small></div></div>
        <div className="side-label">KHÔNG GIAN TẬP LUYỆN</div>
        <button type="button" className={`nav-btn ${!showUpload ? "nav-active" : ""}`} onClick={() => setShowUpload(false)}><span className="nav-icon">◫</span> Studio phân tích <span className="nav-dot" /></button>
        {result && <button type="button" className={`nav-btn ${showUpload ? "nav-active" : ""}`} onClick={() => setShowUpload(true)}><span className="nav-icon">＋</span> Phân tích video mới</button>}
        <div className="side-bottom"><span className="side-badge">BẢN THỬ NGHIỆM</span><p>Công cụ hỗ trợ quan sát chuyển động khi tập luyện.</p><div className="side-line" />SOICT · HUST</div>
      </aside>

      <main>
        <header className="topbar">
          <span>WORKSPACE <b>/</b> {studioMode ? "ANALYSIS STUDIO" : "PHÂN TÍCH SQUAT"}</span>
          <div className="top-actions">
            {studioMode && (
              <>
                <button type="button" className="top-btn" onClick={() => setShowUpload(true)}>＋ Video mới</button>
                <button type="button" className="export-result" onClick={exportResult}>Tải JSON</button>
                <button type="button" className="top-btn danger" onClick={deleteAnalysis} disabled={deleting}>Xóa</button>
              </>
            )}
            <span className="top-right"><i /> MVP V1</span>
          </div>
        </header>

        <div className={`content ${studioMode ? "content-studio" : ""}`}>
          {!studioMode && (
            <section className="hero-banner">
              <div>
                <div className="eyebrow"><span /> AI BIOMECHANICS COACH · PROJECT 3</div>
                <h1>Hiểu chuyển động.<br /><em>Tập chuẩn &amp; an toàn hơn.</em></h1>
                <p>Phân tích video Squat cục bộ từ camera thường: trích xuất 33 khớp MediaPipe, lọc mượt Savitzky-Golay, tách từng rep theo FSM và đồng bộ đồ thị góc theo từng khung hình.</p>
                <div className="hero-pills">
                  <span>● 33 Khớp MediaPipe Heavy</span>
                  <span>● Đồ thị góc đồng bộ video</span>
                  <span>● Tua chính xác -1/+1 frame</span>
                  {result && <button type="button" className="export-result" onClick={() => setShowUpload(false)}>← Quay lại Studio hiện tại</button>}
                </div>
              </div>
              <div className="hero-visual" aria-hidden="true">
                <div className="hero-visual-top"><span>QUỸ ĐẠO GÓC GỐI (MINH HỌA)</span><b>SQUAT LAB</b></div>
                <svg className="hero-spark" viewBox="0 0 280 74" fill="none">
                  <line x1="0" y1="54" x2="280" y2="54" stroke="rgba(216,243,112,0.28)" strokeDasharray="4 4" />
                  <path d="M4 14 C 36 14, 48 62, 78 62 C 108 62, 122 14, 152 14 C 182 14, 198 58, 224 58 C 248 58, 260 16, 276 16" stroke="#d8f370" strokeWidth="2.8" strokeLinecap="round" />
                  <circle cx="78" cy="62" r="4.5" fill="#fff" stroke="#d8f370" strokeWidth="2" />
                  <circle cx="224" cy="58" r="4.5" fill="#fff" stroke="#d8f370" strokeWidth="2" />
                </svg>
                <div className="hero-stats">
                  <div><span>TỐC ĐỘ CPU</span><strong>~14 FPS</strong></div>
                  <div><span>BỘ LỌC</span><strong>Savgol</strong></div>
                  <div><span>RIÊNG TƯ</span><strong>100% Local</strong></div>
                </div>
              </div>
            </section>
          )}

          {studioMode && result ? (
            <div className="studio-layout">
              {/* Studio Summary Strip */}
              <div className="studio-strip">
                <div className="studio-file">
                  <span className="pill">SQUAT</span>
                  <strong>{result.video.filename || "Video phân tích"}</strong>
                  <small>{result.video.fps.toFixed(1)} FPS · {result.pose.dominant_side === "left" ? "Bên trái" : "Bên phải"}{result.config?.count_mode === "fast" ? " · Nhanh (0.8s)" : " · Chuẩn (1.0s)"}{result.config?.bilateral_supplement ? " · Bù 2 bên" : ""}</small>
                </div>
                <div className="studio-kpis">
                  <div><span>REP</span><b>{result.detected_rep_count}</b></div>
                  <div><span>THỜI LƯỢNG</span><b>{fmt(result.video.duration_s, "s")}</b></div>
                  <div><span>POSE</span><b>{fmt(result.pose.detection_rate * 100, "%")}</b></div>
                  {result.video.estimated_camera_view && result.video.estimated_camera_view.estimated_view !== "unknown" && (
                    <div><span>GÓC ƯỚC LƯỢNG</span><b>{viewNames[result.video.estimated_camera_view.estimated_view]}</b></div>
                  )}
                  <div><span>COVERAGE</span><b className={result.coverage.status === "complete" ? "kpi-ok" : "kpi-warn"}>{result.coverage.status === "complete" ? "Đầy đủ" : "Một phần"}</b></div>
                </div>
              </div>

              {result.session_summary?.available && (
                <div className="consistency-strip">
                  <div className="consistency-title">
                    <span className="overline">ĐỘ ỔN ĐỊNH &amp; XU HƯỚNG MỎI (SET)</span>
                    <span className={`mini-badge ${result.session_summary.fatigue_indicator ? "warn" : ""}`}>
                      {result.session_summary.fatigue_indicator ? "Có dấu hiệu mỏi cuối set" : "Nhịp độ & tư thế ổn định"}
                    </span>
                  </div>
                  <div className="consistency-kpis">
                    <span>Biến thiên độ sâu (CV) <b>{fmt(result.session_summary.knee_depth_cv_pct, "%")}</b></span>
                    <span>Giảm vận tốc đẩy <b>{fmt(result.session_summary.concentric_vel_drop_pct, "%")}</b></span>
                    <span>Độ trôi ngả thân <b>{typeof result.session_summary.trunk_drift_first_to_last_deg === "number" ? `${result.session_summary.trunk_drift_first_to_last_deg > 0 ? "+" : ""}${result.session_summary.trunk_drift_first_to_last_deg.toFixed(1)}°` : "—"}</b></span>
                    <span>Biến thiên Tempo (CV) <b>{fmt(result.session_summary.tempo_cv_pct, "%")}</b></span>
                  </div>
                </div>
              )}

              {/* Two-Pane Studio Workspace */}
              <div className="studio-grid">
                {/* LEFT STAGE: Video + Precision Controls + Synced Kinematics Graph */}
                <section className="card studio-stage">
                  <div className="video-wrap studio-video">
                    <video
                      ref={videoRef}
                      controls
                      preload="metadata"
                      src={`${API}/api/v1/analyses/${job?.id}/video`}
                      onTimeUpdate={e => setCurrentTime(e.currentTarget.currentTime)}
                      onPlay={() => setIsPlaying(true)}
                      onPause={() => setIsPlaying(false)}
                      onLoadedMetadata={e => { e.currentTarget.playbackRate = playbackRate; }}
                    >
                      Trình duyệt không hỗ trợ phát video.
                    </video>
                  </div>

                  {/* Precision Biomechanics Playback Toolbar */}
                  <div className="playback-bar">
                    <div className="pb-group">
                      <button type="button" className="pb-btn primary-sm" onClick={togglePlay}>{isPlaying ? "⏸ Tạm dừng" : "▶ Phát"}</button>
                      <button type="button" className="pb-btn" onClick={() => stepFrame(-1)} title="Lùi 1 khung hình">◀ -1f</button>
                      <button type="button" className="pb-btn" onClick={() => stepFrame(1)} title="Tiến 1 khung hình">+1f ▶</button>
                    </div>
                    <div className="pb-time">
                      <b>{timecode(currentTime)}</b> / {timecode(result.video.duration_s)} · Frame {currentFrame}
                    </div>
                    <div className="pb-speeds">
                      {SPEEDS.map(rate => (
                        <button key={rate} type="button" className={`speed-pill ${playbackRate === rate ? "active" : ""}`} onClick={() => changeSpeed(rate)}>
                          {rate}x
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Synced Interactive Angle Trajectory Chart */}
                  {result.kinematics_series && result.kinematics_series.time_s.length > 1 && (
                    <KinematicsChart
                      series={result.kinematics_series}
                      reps={result.reps}
                      duration={result.video.duration_s}
                      currentTime={currentTime}
                      activeRepId={activeRep?.rep_id ?? null}
                      onSeek={t => seekTo(t)}
                      onSelectRep={id => {
                        const found = result.reps.find(r => r.rep_id === id);
                        if (found) selectRep(found);
                      }}
                    />
                  )}
                </section>

                {/* RIGHT INSPECTOR PANEL */}
                <section className="card studio-inspector">
                  {result.reps.length > 0 && activeRep ? (
                    <>
                      <div className="inspector-head">
                        <div>
                          <span className="overline">CHỌN REP ĐỂ SOI</span>
                          <h3>{result.reps.length} Rep phát hiện</h3>
                        </div>
                        <button type="button" className="seek-pill" onClick={() => selectRep(activeRep)}>Tua đến đáy R{activeRep.rep_id}</button>
                      </div>

                      <div className="rep-tabs" role="tablist">
                        {result.reps.map(rep => (
                          <button
                            type="button"
                            role="tab"
                            aria-selected={activeRep.rep_id === rep.rep_id}
                            className={`rep-tab ${activeRep.rep_id === rep.rep_id ? "active" : ""}`}
                            key={rep.rep_id}
                            onClick={() => selectRep(rep)}
                          >
                            <span>Rep {String(rep.rep_id).padStart(2, "0")}</span>
                            <small>{rep.bottom_time_s.toFixed(1)}s</small>
                          </button>
                        ))}
                      </div>

                      <article className="rep selected" key={activeRep.rep_id}>
                        <div className="rep-meta-line">
                          <strong>Rep {String(activeRep.rep_id).padStart(2, "0")} · Đáy tại {timecode(activeRep.bottom_time_s)}</strong>
                          <div className="rep-badges">
                            {activeRep.supplemented && <span className="mini-badge warn">Bổ sung ({activeRep.source_side === "left" ? "trái" : "phải"})</span>}
                            {activeRep.quality_status && activeRep.quality_status !== "no_low_visibility_detected" && <span className="mini-badge warn">Cần xem lại</span>}
                          </div>
                        </div>

                        {activeRep.has_snapshot && job?.id && (
                          <button
                            type="button"
                            className="snapshot-btn"
                            onClick={() => setLightboxUrl(`${API}/api/v1/analyses/${job.id}/reps/${activeRep.rep_id}/snapshot`)}
                            title="Nhấn để phóng to ảnh khung xương điểm đáy"
                          >
                            <img
                              src={`${API}/api/v1/analyses/${job.id}/reps/${activeRep.rep_id}/snapshot`}
                              alt={`Ảnh điểm đáy Rep ${activeRep.rep_id}`}
                              onError={e => { (e.currentTarget.parentElement as HTMLElement).style.display = "none"; }}
                            />
                            <span className="zoom-hint">⤢ Phóng to ảnh điểm đáy</span>
                          </button>
                        )}

                        {typeof activeRep.eccentric_duration_s === "number" && typeof activeRep.concentric_duration_s === "number" && (
                          <div className="tempo">
                            <div className="tempo-values">
                              <span>Hạ xuống <b>{fmt(activeRep.eccentric_duration_s, "s")}</b></span>
                              <span>Đứng lên <b>{fmt(activeRep.concentric_duration_s, "s")}</b></span>
                              <span>Gần đáy <b>{fmt(activeRep.pause_duration_s, "s")}</b></span>
                            </div>
                            <div className="tempo-bar" aria-hidden="true">
                              <div className="tempo-ecc" style={{ flex: Math.max(activeRep.eccentric_duration_s, 0.1) }} />
                              <div className="tempo-con" style={{ flex: Math.max(activeRep.concentric_duration_s, 0.1) }} />
                            </div>
                            <small>Thời gian gần đáy có thể chồng lên hai pha còn lại, không cộng thêm vào tổng.</small>
                          </div>
                        )}

                        {activeRep.advanced_metrics && (
                          <div className="adv-grid">
                            <div>
                              <span>THÂN – ỐNG CHÂN</span>
                              <b>{activeRep.advanced_metrics.trunk_shin_diff_deg !== null && activeRep.advanced_metrics.trunk_shin_diff_deg !== undefined ? `${activeRep.advanced_metrics.trunk_shin_diff_deg > 0 ? "+" : ""}${activeRep.advanced_metrics.trunk_shin_diff_deg.toFixed(1)}°` : "—"}</b>
                              <small>{alignText[activeRep.advanced_metrics.alignment_pattern || "insufficient_data"]}</small>
                            </div>
                            <div>
                              <span>VẬN TỐC GÓC ĐỈNH</span>
                              <b>{fmt(activeRep.advanced_metrics.peak_eccentric_vel_deg_s, "")} / {fmt(activeRep.advanced_metrics.peak_concentric_vel_deg_s, "")}</b>
                              <small>Hạ / Đẩy (độ/giây)</small>
                            </div>
                            <div>
                              <span>ĐỘ MƯỢT</span>
                              <b>{fmt(activeRep.advanced_metrics.smoothness_score, "/100")}</b>
                              <small>Chỉ số quỹ đạo</small>
                            </div>
                          </div>
                        )}

                        <div className="rules">
                          {activeRep.assessment.map(rule => (
                            <div className="rule" key={rule.rule_id}>
                              <div className="rule-title">
                                <strong>{ruleNames[rule.rule_id] || rule.name}</strong>
                                <span className={`rule-status ${rule.status}`}>
                                  {rule.status === "finding" ? "Vượt ngưỡng thử nghiệm" : rule.status === "within_threshold" ? "Trong ngưỡng thử nghiệm" : "Chưa đủ dữ liệu"}
                                </span>
                              </div>
                              {rule.measured_value !== null && <p>Số đo <b>{fmt(rule.measured_value, "°")}</b> · Ngưỡng so sánh {fmt(rule.benchmark_value, "°")}</p>}
                              {rule.status === "finding" && cues[rule.rule_id] && <p className="cue">{cues[rule.rule_id]}</p>}
                              {rule.status === "insufficient_data" && <p>Chưa thể đánh giá từ góc quay hoặc chất lượng pose hiện tại.</p>}
                            </div>
                          ))}
                        </div>

                        {!!activeRep.coaching_insights?.length && (
                          <div className="coaching-box">
                            <span className="overline">GỢI Ý CHỈNH SỬA &amp; BÀI TẬP BỔ TRỢ</span>
                            {activeRep.coaching_insights.map(item => (
                              <div className="coaching-item" key={item.focus}>
                                <strong>{item.focus}</strong>
                                <p><b>Khẩu lệnh:</b> {item.cue}</p>
                                <p><b>Bài tập bổ trợ:</b> {item.drill}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </article>
                    </>
                  ) : (
                    <p className="message caution">
                      {result.outcome === "insufficient_data"
                        ? "Không đủ dữ liệu để phân tích. Hãy thử video có đủ cơ thể và ánh sáng rõ hơn."
                        : "Không phát hiện rep trong dữ liệu phân tích. Điều này không khẳng định video không có rep."}
                    </p>
                  )}

                  {/* Compact Cautions & Short-motion candidates */}
                  <div className="caution-stack">
                    {result.video.camera_view === "side_90deg" && result.video.estimated_camera_view && (result.video.estimated_camera_view.estimated_view === "front_0deg" || result.video.estimated_camera_view.estimated_view === "diagonal_45deg") && result.video.estimated_camera_view.confidence >= 0.6 && (
                      <p className="message caution">Cảnh báo góc quay: Hệ thống ước lượng video đang ở góc <b>{viewNames[result.video.estimated_camera_view.estimated_view]}</b> (không phải bên hông 90°), số đo góc 2D có thể bị lệch.</p>
                    )}
                    {!!result.pose.supplemented_rep_count && <p className="message caution">Đã bổ sung {result.pose.supplemented_rep_count} rep từ bên còn lại (thử nghiệm). Hãy kiểm tra trên video gốc.</p>}
                    {result.coverage.status === "partial" && <p className="message caution">Phân tích một phần ({result.coverage.missing_frames} frame thiếu/không hợp lệ).</p>}
                    {!!result.coverage.low_visibility_frames && <p className="message caution">Có {result.coverage.low_visibility_frames} frame khớp quan sát kém.</p>}
                    {!!result.coverage.out_of_frame_frames && <p className="message caution">Có {result.coverage.out_of_frame_frames} frame khớp nằm ngoài ảnh.</p>}
                    {result.video.camera_view !== "side_90deg" && <p className="message caution">Góc quay đã chọn chưa hỗ trợ đánh giá các số đo bên hông.</p>}
                    {result.video.fps < 30 && <p className="message caution">Video có {fmt(result.video.fps)} FPS (&lt; 30 FPS khuyến nghị).</p>}
                    {!!result.coverage.short_motion_candidates?.length && (
                      <div className="message caution">
                        <strong>Chuyển động ngắn ({result.coverage.short_motion_candidates.length})</strong>
                        <div className="candidate-links">
                          {result.coverage.short_motion_candidates.map(c => (
                            <button type="button" key={c.bottom_frame} onClick={() => seekTo(c.bottom_time_s)}>
                              {fmt(c.bottom_time_s, "s")} ({fmt(c.duration_s, "s")})
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <p className="disclaimer">Ngưỡng đang thử nghiệm; chỉ hỗ trợ tham khảo, không phải chẩn đoán y khoa. Mốc thời gian tính theo FPS danh nghĩa.</p>
                </section>
              </div>
            </div>
          ) : (
            <div className="workspace">
              <section className="card upload-card">
                <div className="card-heading"><div><span className="overline">BẮT ĐẦU TẠI ĐÂY</span><h2>Video của bạn</h2></div><span className="pill">SQUAT</span></div>
                <p className="muted">Một góc quay rõ ràng giúp phân tích hữu ích hơn.</p>
                <input ref={inputRef} id="video-file" type="file" accept=".mp4,.mov,video/mp4,video/quicktime" onChange={e => { chooseFile(e.target.files?.[0] || null); e.target.value = ""; }} disabled={!!busy} className="file-input" />
                <label htmlFor="video-file" className={`dropzone ${busy ? "disabled" : ""}`} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (!busy) chooseFile(e.dataTransfer.files[0] || null); }}>
                  <span className="upload-icon" aria-hidden="true">▣</span>
                  <strong>{file ? file.name : "Chọn video để phân tích"}</strong>
                  <span>{file ? `${(file.size / 1024 / 1024).toFixed(1)} MiB · Chọn lại video` : "hoặc kéo và thả vào đây"}</span>
                  <small>MP4 hoặc MOV · tối đa 100 MiB</small>
                </label>

                <label className="field-label" htmlFor="camera">Góc quay của video</label>
                <div className="select-wrap"><select id="camera" value={view} onChange={e => setView(e.target.value)} disabled={!!busy}><option value="side_90deg">Nhìn từ bên hông (khuyến nghị)</option><option value="front_0deg">Nhìn từ phía trước</option><option value="unknown">Không chắc chắn</option></select></div>
                <p className="field-hint">Các số đo hiện hỗ trợ góc quay bên hông; lựa chọn chưa được xác minh tự động.</p>

                <label className="field-label" htmlFor="count-mode">Tốc độ đếm rep</label>
                <div className="select-wrap"><select id="count-mode" value={countMode} onChange={e => setCountMode(e.target.value)} disabled={!!busy}><option value="standard">Mặc định · từ 1,0 giây</option><option value="fast">Nhanh hơn · từ 0,8 giây (thử nghiệm)</option></select></div>

                <label className="field-label" htmlFor="bilateral-supplement">
                  <input id="bilateral-supplement" type="checkbox" checked={bilateralSupplement} onChange={e => setBilateralSupplement(e.target.checked)} disabled={!!busy} style={{ marginRight: "8px" }} />
                  Bổ sung rep hai bên (thử nghiệm)
                </label>
                <p className="field-hint">Chỉ bổ sung các rep rõ nét từ bên còn lại khi cả hai bên đủ dữ liệu; vẫn cần đối chiếu với video.</p>

                <button className="primary" type="button" onClick={submit} disabled={!file || !!busy}>
                  {restoring ? "Đang khôi phục tác vụ..." : uploading ? "Đang tải video lên..." : busy ? "Đang xử lý..." : "Phân tích video"}
                </button>
                {error && <p className="message error" role="alert">{error}</p>}
                {job && (
                  <div className={`job-status ${job.status}`} role="status">
                    <span className="status-dot" />
                    <div>
                      <strong>{deleting ? "Đang xóa dữ liệu..." : statusText[job.status]}{(job.status === "queued" || job.status === "processing") ? ` (${elapsedSec}s)` : ""}</strong>
                      <p>{job.status === "queued" ? "Video đã vào hàng đợi." : job.status === "processing" ? "Đang trích xuất chuyển động và đánh giá từng rep." : job.status === "failed" ? job.error === "interrupted" ? "Tác vụ bị gián đoạn do backend khởi động lại." : "Kiểm tra backend và model pose, rồi thử lại." : "Đã xong. Nhấn Quay lại kết quả để xem."}</p>
                      {connectionError && <p>Đang mất kết nối; hệ thống sẽ tự thử lại.</p>}
                      {!busy && <div className="job-actions"><button type="button" className="forget" onClick={forgetLastAnalysis}>Ẩn trên trình duyệt</button><button type="button" className="forget delete-action" onClick={deleteAnalysis}>Xóa video và kết quả</button></div>}
                    </div>
                  </div>
                )}
              </section>

              <section className="card results-card">
                <div className="card-heading">
                  <div><span className="overline">KẾT QUẢ PHÂN TÍCH</span><h2>{inFlight ? "Đang xử lý video" : "Góc nhìn của bạn"}</h2></div>
                  <span className="result-index">{inFlight ? `${elapsedSec}s` : "SQUAT"}</span>
                </div>
                {inFlight ? (
                  <div className="processing-panel" aria-live="polite">
                    <div className="processing-hero"><div className="spinner-ring" aria-hidden="true" /><div><strong>{uploading ? "Đang tải video lên máy chủ..." : job?.status === "queued" ? "Video đã vào hàng đợi xử lý..." : "Đang chạy MediaPipe Pose & phân đoạn rep..."}</strong><p>Xử lý tuần tự trên CPU (~14 FPS). Video 6–20 giây thường mất 12–40 giây.</p></div><span className="elapsed-pill">Đã chạy {elapsedSec}s</span></div>
                    <div className="stage-list">{stageLabels.map((label, idx) => <div key={label} className={`stage-item ${idx < activeStage ? "done" : idx === activeStage ? "active" : ""}`}><span className="stage-dot" /><span>{label}</span></div>)}</div>
                    <div className="skeleton-shimmer skeleton-video" />
                    <div className="skeleton-meta"><div className="skeleton-shimmer skeleton-stat" /><div className="skeleton-shimmer skeleton-stat" /><div className="skeleton-shimmer skeleton-stat" /></div>
                    <div className="skeleton-shimmer skeleton-rep" />
                  </div>
                ) : (
                  <div className="showcase-empty">
                    <div className="showcase-stage">
                      <div className="empty-symbol" aria-hidden="true">
                        <svg viewBox="0 0 150 150" fill="none"><circle cx="75" cy="75" r="63" stroke="currentColor" strokeDasharray="4 7" /><circle cx="75" cy="75" r="46" stroke="currentColor" opacity=".25" /><circle cx="72" cy="35" r="8" fill="currentColor" /><path d="M72 47 L64 70 L91 77 M64 70 L48 91 L31 99 M91 77 L96 101 L116 106 M66 57 L89 61 L105 52" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" /><circle cx="64" cy="70" r="5" fill="#d8f370" /><circle cx="91" cy="77" r="5" fill="#d8f370" /></svg>
                      </div>
                      <div className="showcase-copy">
                        <h3>Mỗi rep đều có câu chuyện.</h3>
                        <p>Tải video Squat bên trái để mở <b>Analysis Studio</b>: xem video quay chậm, bấm trực tiếp lên đồ thị góc để tua và phóng to ảnh khung xương điểm đáy.</p>
                      </div>
                    </div>
                    <div className="feature-grid">
                      <div className="feature-tile"><i>01</i><strong>Đồ thị góc đồng bộ</strong><p>Theo dõi góc gối và độ ngả thân theo thời gian thực, nhấn vào bất kỳ điểm nào để tua video.</p></div>
                      <div className="feature-tile"><i>02</i><strong>Ảnh khung xương đáy</strong><p>Tự động chụp khung hình thấp nhất của từng rep kèm số đo góc và cảnh báo độ tin cậy.</p></div>
                      <div className="feature-tile"><i>03</i><strong>Kiểm soát minh bạch</strong><p>Từ chối kết luận khi sai góc quay hoặc thiếu khớp, hỗ trợ tải JSON và xóa sạch dữ liệu.</p></div>
                    </div>
                    <div className="showcase-note">
                      <span><b>Mẹo thử nhanh:</b> Dùng <code>test_squat.mp4</code> (~12s xử lý) hoặc <code>sample_squat.mp4</code> trong <code>data/raw/</code>.</span>
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}

          {!studioMode && (
            <section className="guide">
              <div><span className="overline">TRƯỚC KHI BẮT ĐẦU</span><h2>Quay đúng, nhìn rõ hơn.</h2><p>Chuẩn bị video đơn giản để hệ thống quan sát được chuyển động của bạn.</p></div>
              <div className="guide-item"><span>◉</span><strong>Chọn góc bên hông</strong><p>Đặt camera ngang hông, cách khoảng 2–3 m.</p></div>
              <div className="guide-item"><span>▣</span><strong>Giữ trọn cơ thể</strong><p>Đảm bảo đầu và bàn chân đều nằm trong khung hình.</p></div>
              <div className="guide-item"><span>◷</span><strong>Giữ khung hình ổn định</strong><p>Đủ sáng, tránh che khuất; nên quay từ 30 FPS.</p></div>
            </section>
          )}
          <footer><span>BIOMECHANICS COACH <b>·</b> PROJECT 3</span><span>Video lưu trên máy chạy backend, chưa tự động xóa. Trình duyệt lưu ID tác vụ gần nhất.</span></footer>
        </div>
      </main>

      {/* Fullscreen Lightbox for Bottom-Frame Evidence Snapshot */}
      {lightboxUrl && (
        <div className="lightbox" role="dialog" aria-modal="true" onClick={() => setLightboxUrl(null)}>
          <div className="lightbox-inner" onClick={e => e.stopPropagation()}>
            <button type="button" className="lightbox-close" onClick={() => setLightboxUrl(null)}>✕ Đóng</button>
            <img src={lightboxUrl} alt="Ảnh bằng chứng điểm đáy phóng to" />
          </div>
        </div>
      )}
    </div>
  );
}
