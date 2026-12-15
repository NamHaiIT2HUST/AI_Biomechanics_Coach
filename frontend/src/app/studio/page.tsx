"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { AppShell } from "../../components/AppShell";
import { KinematicsChart, type KinematicsSeries } from "../../components/KinematicsChart";
import { API, authHeaders, mediaUrlWithToken } from "../../lib/auth";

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
type Job = {
  id: string;
  status: "queued" | "processing" | "completed" | "failed";
  original_filename?: string | null;
  result: Result | null;
  error: string | null;
};

const LIMIT = 100 * 1024 * 1024;
const SPEEDS = [0.25, 0.5, 0.75, 1];
const cues: Record<string, string> = {
  insufficient_depth: "Xem lại độ sâu tại điểm đáy và đối chiếu với mục tiêu tập cùng biên độ phù hợp của bạn.",
  excessive_trunk_lean: "Xem lại độ ngả thân tại điểm đáy; tư thế có thể khác nhau theo kiểu squat và tải.",
};
const ruleNames: Record<string, string> = {
  insufficient_depth: "Góc gối tại đáy",
  excessive_trunk_lean: "Độ ngả thân tại đáy",
};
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
const statusText = {
  queued: "Đang chờ xử lý",
  processing: "Đang phân tích video",
  completed: "Phân tích hoàn tất",
  failed: "Phân tích chưa thành công",
};
const ruleStatusText = {
  finding: "Cần xem lại",
  within_threshold: "Trong ngưỡng thử nghiệm",
  insufficient_data: "Chưa đủ dữ liệu",
};
const reasonText: Record<string, string> = {
  camera_view_not_side: "Chỉ áp dụng cho góc quay bên hông.",
  low_pose_confidence: "Độ rõ khung xương ở rep này chưa đủ cao để so sánh ngưỡng.",
  missing_measurement: "Không đo được góc ở rep này.",
  out_of_frame: "Khớp ở rep này nằm quá sát hoặc ngoài mép khung hình.",
};
const warningText: Record<string, string> = {
  camera_view_not_side: "Các ngưỡng thử nghiệm hiện chỉ áp dụng cho góc quay bên hông; góc quay bạn chọn chưa được xác minh tự động.",
  camera_view_unverified: "Góc quay bạn chọn chưa được xác minh tự động; hãy đối chiếu kết quả với video.",
  partial_coverage: "Một số khung hình bị thiếu pose, rõ thấp hoặc khớp sát mép khung; một số rep có thể bị bỏ sót hoặc chưa đánh giá được.",
  no_reps_detected: "Chưa phát hiện rep nào. Nếu bạn squat nhanh hơn, có thể thử chế độ nhanh và đối chiếu lại với video.",
  low_detection_rate: "Tỷ lệ nhận diện khung xương trong video này còn thấp.",
  fast_count_mode: "Chế độ đếm nhanh đang bật; có thể phát hiện thêm rep ngắn nhưng cũng dễ đếm nhầm hơn, hãy đối chiếu lại với video.",
  bilateral_supplement_enabled: "Đang bật chế độ thử nghiệm bổ sung rep hai bên; chỉ thêm rep rõ nét từ bên còn lại khi cả hai bên đều đủ dữ liệu.",
};
const processingStages = [
  "Đọc video & kiểm tra siêu dữ liệu",
  "Trích xuất 33 khớp MediaPipe Heavy",
  "Lọc nhiễu tín hiệu & tính góc động học",
  "Phân đoạn rep & tạo ảnh chụp đáy",
];
const mb = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
const deg = (v: number | null) => (v == null ? "Không đo được" : `${v.toFixed(1)}°`);
const sec = (v?: number) => (v == null ? "—" : `${v.toFixed(1)}s`);
const fmtClock = (s: number) => `${Math.floor(s / 60)}:${Math.floor(s % 60).toString().padStart(2, "0")}.${Math.floor((s % 1) * 10)}`;

function StudioInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryId = searchParams.get("id");

  const [file, setFile] = useState<File | null>(null);
  const [cameraView, setCameraView] = useState("side_90deg");
  const [countMode, setCountMode] = useState("standard");
  const [bilateralSupplement, setBilateralSupplement] = useState(false);
  const [job, setJob] = useState<Job | null>(null);
  const [selectedRep, setSelectedRep] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [viewMode, setViewMode] = useState<"upload" | "studio">(queryId ? "studio" : "upload");
  const [videoTime, setVideoTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [zoomSnapshot, setZoomSnapshot] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const busy = submitting || deleting || job?.status === "queued" || job?.status === "processing";

  // Load analysis when ?id=<uuid> is passed from Dashboard
  useEffect(() => {
    if (!queryId) return;
    let active = true;
    fetch(`${API}/api/v1/analyses/${queryId}`, { headers: authHeaders() })
      .then((res) => {
        if (res.status === 404 || res.status === 403 || res.status === 401) {
          throw new Error("Không tìm thấy phiên phân tích hoặc bạn không có quyền xem.");
        }
        if (!res.ok) throw new Error("Không thể tải phiên phân tích.");
        return res.json();
      })
      .then((data: Job) => {
        if (!active) return;
        setJob(data);
        setSelectedRep(data.result?.reps[0]?.rep_id ?? null);
        setViewMode(data.status === "completed" ? "studio" : "upload");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Không thể tải phiên phân tích.");
        setViewMode("upload");
      });
    return () => {
      active = false;
    };
  }, [queryId]);

  useEffect(() => {
    if (!job || (job.status !== "queued" && job.status !== "processing")) {
      setElapsedSec(0);
      return;
    }
    const start = Date.now();
    const timer = setInterval(() => setElapsedSec(Math.floor((Date.now() - start) / 1000)), 500);
    return () => clearInterval(timer);
  }, [job?.id, job?.status]);

  useEffect(() => {
    if (!job || (job.status !== "queued" && job.status !== "processing")) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`${API}/api/v1/analyses/${job.id}`, { headers: authHeaders() });
        if (res.status === 404) {
          setJob(null);
          setNotice("Tác vụ phân tích này không còn trên máy chủ.");
          return;
        }
        if (!res.ok) return;
        const next: Job = await res.json();
        setJob(next);
        if (next.status === "completed") {
          setSelectedRep((current) => current ?? next.result?.reps[0]?.rep_id ?? null);
          setViewMode("studio");
          router.replace(`/studio?id=${next.id}`);
        }
      } catch {
        setError("Tạm thời không kết nối được máy chủ phân tích.");
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [job?.id, job?.status, router]);

  function pickFile(candidate: File | null) {
    setError(null);
    setNotice(null);
    if (!candidate) return setFile(null);
    const lower = candidate.name.toLowerCase();
    if (!lower.endsWith(".mp4") && !lower.endsWith(".mov")) return setError("Chỉ hỗ trợ video định dạng MP4 hoặc MOV.");
    if (candidate.size === 0) return setError("Tệp video đang rỗng.");
    if (candidate.size > LIMIT) return setError("Video vượt quá giới hạn 100 MiB.");
    setFile(candidate);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!file || busy) return;
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("exercise_id", "squat");
      form.append("camera_view", cameraView);
      form.append("count_mode", countMode);
      form.append("bilateral_supplement", bilateralSupplement ? "true" : "false");
      const res = await fetch(`${API}/api/v1/analyses`, {
        method: "POST",
        headers: authHeaders(),
        body: form,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        const messages: Record<number, string> = {
          413: "Video vượt quá giới hạn tải lên.",
          415: "Chỉ hỗ trợ định dạng MP4 hoặc MOV.",
          422: "Không đọc được khung hình hợp lệ từ video này.",
          503: "Bộ xử lý phân tích đang tạm bận.",
        };
        return setError(messages[res.status] || (typeof body.detail === "string" ? body.detail : "Không thể tải video lên."));
      }
      setSelectedRep(null);
      setJob(body);
      setViewMode("upload");
    } catch {
      setError("Không thể kết nối tới máy chủ backend.");
    } finally {
      setSubmitting(false);
    }
  }

  function seekTo(timeS: number, repId?: number) {
    if (repId !== undefined) setSelectedRep(repId);
    const video = videoRef.current;
    if (!video) return;
    const target = Math.max(0, Math.min(timeS, video.duration || timeS));
    video.currentTime = target;
    setVideoTime(target);
  }

  function togglePlay() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  }

  function stepFrame(delta: number) {
    const video = videoRef.current;
    if (!video) return;
    video.pause();
    const fps = result?.video.fps && result.video.fps > 0 ? result.video.fps : 30;
    const target = Math.max(0, Math.min((video.currentTime || 0) + delta / fps, video.duration || 0));
    video.currentTime = target;
    setVideoTime(target);
  }

  function changeSpeed(rate: number) {
    setPlaybackRate(rate);
    if (videoRef.current) videoRef.current.playbackRate = rate;
  }

  function startNewAnalysis() {
    setJob(null);
    setSelectedRep(null);
    setFile(null);
    setError(null);
    setNotice(null);
    setViewMode("upload");
    router.replace("/studio");
  }

  function downloadResult() {
    if (!job?.result) return;
    const blob = new Blob([JSON.stringify(job.result, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `squat-analysis-${job.id.slice(0, 8)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function deleteJob() {
    if (!job || busy) return;
    setError(null);
    setNotice(null);
    setDeleting(true);
    try {
      const res = await fetch(`${API}/api/v1/analyses/${job.id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      if (res.status === 204 || res.status === 404) {
        setJob(null);
        setSelectedRep(null);
        setViewMode("upload");
        setNotice("Đã xóa video và kết quả phân tích khỏi hệ thống.");
        router.replace("/studio");
        return;
      }
      if (res.status === 409) return setError("Phân tích đang chạy nên chưa thể xóa.");
      setError("Chưa thể xóa video. Hãy thử lại sau vài giây.");
    } catch {
      setError("Không thể kết nối tới máy chủ để xóa phân tích.");
    } finally {
      setDeleting(false);
    }
  }

  const result = job?.result;
  const warnings = (result?.warnings || []).filter((w): w is string => Boolean(w));
  const candidates = result?.coverage.short_motion_candidates || [];
  const activeRep = result?.reps.find((r) => r.rep_id === selectedRep) || result?.reps[0] || null;
  const inStudio = Boolean(result && viewMode === "studio");
  const activeStage = job?.status === "queued" ? 0 : Math.min(processingStages.length - 1, 1 + Math.floor(elapsedSec / 4));
  const videoUrl = job ? mediaUrlWithToken(`${API}/api/v1/analyses/${job.id}/video`) : "";
  const repSnapshotUrl = (repId: number) =>
    job ? mediaUrlWithToken(`${API}/api/v1/analyses/${job.id}/reps/${repId}/snapshot`) : "";

  const topActions = inStudio ? (
    <>
      <button type="button" className="top-btn" onClick={startNewAnalysis}>
        + Phân tích video mới
      </button>
      <button type="button" className="top-btn" onClick={downloadResult}>
        Tải JSON
      </button>
      <button type="button" className="top-btn danger" disabled={deleting} onClick={deleteJob}>
        {deleting ? "Đang xóa..." : "Xóa phiên"}
      </button>
    </>
  ) : null;

  return (
    <AppShell
      breadcrumb={inStudio ? "BIOMECHANICS STUDIO" : "TẢI VIDEO PHÂN TÍCH"}
      topActions={topActions}
      contentClassName={inStudio ? "content-studio" : ""}
    >
      {() => (
        <>
          {!inStudio ? (
            <>
              <section className="hero-banner">
                <div>
                  <div className="eyebrow">
                    <span /> BIOMECHANICS ANALYSIS STUDIO
                  </div>
                  <h1>
                    Tải video Squat.
                    <br />
                    <em>Phân tích chuẩn khung hình.</em>
                  </h1>
                  <p>
                    Phiên phân tích sẽ tự động lưu vào lịch sử tài khoản của bạn để theo dõi tiến bộ trên Dashboard.
                  </p>
                </div>
                <div className="hero-visual" aria-hidden="true">
                  <div className="hero-visual-top">
                    <span>LUỒNG XỬ LÝ AI</span>
                    <b>33 LANDMARKS</b>
                  </div>
                  <div className="hero-stats" style={{ borderTop: 0, marginTop: 0, paddingTop: 0 }}>
                    <div>
                      <span>POSE</span>
                      <strong>Heavy 3D</strong>
                    </div>
                    <div>
                      <span>LỌC NHIỄU</span>
                      <strong>Sav-Gol</strong>
                    </div>
                    <div>
                      <span>LƯU TRỮ</span>
                      <strong>Cá nhân</strong>
                    </div>
                  </div>
                </div>
              </section>

              <section className="workspace">
                <form className="card upload-card" onSubmit={submit}>
                  <div className="card-heading">
                    <div>
                      <div className="overline">BẮT ĐẦU TẠI ĐÂY</div>
                      <h2>Video của bạn</h2>
                    </div>
                    <span className="pill">SQUAT</span>
                  </div>
                  <p className="muted">Một góc quay bên hông rõ toàn thân giúp số đo chính xác nhất.</p>

                  <input
                    ref={fileRef}
                    id="video-upload"
                    className="file-input"
                    type="file"
                    accept=".mp4,.mov,video/mp4,video/quicktime"
                    disabled={busy}
                    onChange={(e) => pickFile(e.target.files?.[0] || null)}
                  />
                  <label
                    htmlFor="video-upload"
                    className={`dropzone ${busy ? "disabled" : ""}`}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (!busy) pickFile(e.dataTransfer.files?.[0] || null);
                    }}
                  >
                    <span className="upload-icon">⬆</span>
                    <strong>{file ? file.name : "Chọn video để phân tích"}</strong>
                    <span>{file ? `${mb(file.size)} · Chọn lại video` : "hoặc kéo và thả vào đây"}</span>
                    <small>MP4 hoặc MOV · tối đa 100 MiB</small>
                  </label>

                  <label className="field-label" htmlFor="camera-view">
                    Góc quay của video
                  </label>
                  <div className="select-wrap">
                    <select id="camera-view" value={cameraView} disabled={busy} onChange={(e) => setCameraView(e.target.value)}>
                      <option value="side_90deg">Nhìn từ bên hông (khuyến nghị)</option>
                      <option value="front_0deg">Nhìn trực diện</option>
                      <option value="unknown">Chưa rõ góc quay</option>
                    </select>
                  </div>
                  <p className="field-hint">Các số đo ngưỡng hiện hỗ trợ góc quay bên hông.</p>

                  <label className="field-label" htmlFor="count-mode">
                    Tốc độ đếm rep
                  </label>
                  <div className="select-wrap">
                    <select id="count-mode" value={countMode} disabled={busy} onChange={(e) => setCountMode(e.target.value)}>
                      <option value="standard">Mặc định · từ 1,0 giây</option>
                      <option value="fast">Nhanh · từ 0,8 giây (khi squat nhanh)</option>
                    </select>
                  </div>

                  <label className="field-label" style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={bilateralSupplement}
                      disabled={busy}
                      onChange={(e) => setBilateralSupplement(e.target.checked)}
                    />
                    <span>Bổ sung rep hai bên (thử nghiệm)</span>
                  </label>
                  <p className="field-hint">Chỉ bổ sung các rep rõ nét từ bên còn lại khi cả hai bên đủ dữ liệu.</p>

                  <button className="primary" type="submit" disabled={!file || busy}>
                    {busy ? "Đang xử lý..." : "Bắt đầu phân tích"}
                  </button>

                  {error && (
                    <div className="message error" role="alert">
                      {error}
                    </div>
                  )}
                  {notice && (
                    <div className="message caution" role="status">
                      {notice}
                    </div>
                  )}
                </form>

                <section className="card results-card">
                  <div className="card-heading">
                    <div>
                      <div className="overline">TRẠNG THÁI XỬ LÝ</div>
                      <h2>Studio phân tích</h2>
                    </div>
                    <span className="result-index">SQUAT</span>
                  </div>

                  {(job?.status === "queued" || job?.status === "processing") ? (
                    <div className="processing-panel" aria-live="polite">
                      <div className="processing-hero">
                        <div className="spinner-ring" aria-hidden="true" />
                        <div>
                          <strong>{statusText[job.status]}</strong>
                          <p>Hệ thống đang chạy MediaPipe Heavy trên từng khung hình. Vui lòng đợi trong giây lát...</p>
                        </div>
                        <span className="elapsed-pill">{elapsedSec}s</span>
                      </div>
                      <div className="stage-list">
                        {processingStages.map((label, idx) => (
                          <div
                            key={label}
                            className={`stage-item ${idx < activeStage ? "done" : idx === activeStage ? "active" : ""}`}
                          >
                            <span className="stage-dot" />
                            <span>{label}</span>
                          </div>
                        ))}
                      </div>
                      <div className="skeleton-shimmer skeleton-video" />
                    </div>
                  ) : job?.status === "failed" ? (
                    <div className="message error" style={{ marginTop: 20 }}>
                      Phân tích thất bại ({job.error || "analysis_failed"}). Hãy thử lại với một video rõ toàn thân khác.
                    </div>
                  ) : (
                    <div className="showcase-empty">
                      <div className="showcase-stage">
                        <div className="empty-symbol" aria-hidden="true">
                          <svg viewBox="0 0 110 110" fill="none">
                            <circle cx="55" cy="55" r="46" stroke="#c7dec3" strokeWidth="1.5" strokeDasharray="3 4" />
                            <circle cx="55" cy="28" r="7" fill="#1e503a" />
                            <path
                              d="M55 37V58M55 44L38 51M55 44L72 51M55 58L41 75L44 92M55 58L69 75L66 92"
                              stroke="#2d694c"
                              strokeWidth="3.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                            <circle cx="41" cy="75" r="4.5" fill="#d8f370" stroke="#1e503a" strokeWidth="2" />
                            <circle cx="69" cy="75" r="4.5" fill="#d8f370" stroke="#1e503a" strokeWidth="2" />
                          </svg>
                        </div>
                        <div className="showcase-copy">
                          <h3>Sẵn sàng mở Biomechanics Studio</h3>
                          <p>
                            Sau khi phân tích hoàn tất, hệ thống sẽ tự chuyển sang Studio tương tác với đồ thị góc gối/thân,
                            tua ±1 khung hình, ảnh đáy rep và tự động lưu vào Dashboard theo dõi của bạn.
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </section>
              </section>
            </>
          ) : (
            <section className="studio-layout">
              <div className="studio-strip">
                <div className="studio-file">
                  <span className="pill">SQUAT STUDIO</span>
                  <strong>{job?.original_filename || result?.video.filename || "Video phân tích"}</strong>
                  <small>
                    {result?.video.duration_s.toFixed(1)}s · {result?.video.fps.toFixed(0)} FPS · Bên đo:{" "}
                    {result?.pose.dominant_side === "right" ? "Phải" : "Trái"}
                    {result?.video.estimated_camera_view &&
                      ` · Góc ước lượng: ${viewNames[result.video.estimated_camera_view.estimated_view] || "Chưa rõ"} (${Math.round(
                        result.video.estimated_camera_view.confidence * 100
                      )}%)`}
                  </small>
                </div>
                <div className="studio-kpis">
                  <div>
                    <span>TỔNG REP</span>
                    <b>{result?.detected_rep_count}</b>
                  </div>
                  <div>
                    <span>NHẬN DIỆN POSE</span>
                    <b>{Math.round((result?.pose.detection_rate || 0) * 100)}%</b>
                  </div>
                  <div>
                    <span>ĐỘ PHỦ</span>
                    <b className={result?.coverage.status === "complete" ? "kpi-ok" : "kpi-warn"}>
                      {result?.coverage.status === "complete" ? "Đầy đủ" : "Một phần"}
                    </b>
                  </div>
                </div>
              </div>

              {result?.session_summary?.available && (
                <div className="session-bar">
                  <div className="session-bar-head">
                    <b>TỔNG QUAN CẢ SET ({result.session_summary.rep_count} REP)</b>
                    {result.session_summary.fatigue_indicator ? (
                      <span className="session-badge warn">Dấu hiệu suy giảm cuối set</span>
                    ) : (
                      <span className="session-badge ok">Độ ổn định tốt</span>
                    )}
                  </div>
                  <div className="session-metrics">
                    <span>
                      Góc gối TB: <b>{deg(result.session_summary.mean_knee_depth_deg ?? null)}</b>
                    </span>
                    {result.session_summary.knee_depth_cv_pct != null && (
                      <span>
                        Biến thiên độ sâu (CV): <b>{result.session_summary.knee_depth_cv_pct.toFixed(1)}%</b>
                      </span>
                    )}
                    {result.session_summary.trunk_lean_std_deg != null && (
                      <span>
                        Độ lệch chuẩn ngả thân: <b>±{result.session_summary.trunk_lean_std_deg.toFixed(1)}°</b>
                      </span>
                    )}
                    {result.session_summary.concentric_vel_drop_pct != null && (
                      <span>
                        Giảm tốc đẩy lên: <b>{result.session_summary.concentric_vel_drop_pct.toFixed(1)}%</b>
                      </span>
                    )}
                  </div>
                </div>
              )}

              {warnings.length > 0 && (
                <div className="message caution" style={{ marginTop: 0 }}>
                  {warnings.map((w) => warningText[w] || w).join(" ")}
                </div>
              )}

              <div className="studio-grid">
                <div className="card studio-stage">
                  <div className="video-wrap studio-video">
                    <video
                      ref={videoRef}
                      controls
                      preload="metadata"
                      src={videoUrl}
                      onTimeUpdate={(e) => setVideoTime(e.currentTarget.currentTime)}
                      onPlay={() => setIsPlaying(true)}
                      onPause={() => setIsPlaying(false)}
                    />
                  </div>

                  <div className="playback-bar">
                    <div className="pb-group">
                      <button type="button" className="pb-btn primary-sm" onClick={togglePlay}>
                        {isPlaying ? "❚❚ Tạm dừng" : "▶ Phát"}
                      </button>
                      <button type="button" className="pb-btn" onClick={() => stepFrame(-1)}>
                        ◀ -1f
                      </button>
                      <button type="button" className="pb-btn" onClick={() => stepFrame(1)}>
                        +1f ▶
                      </button>
                      <span className="pb-clock">{fmtClock(videoTime)}</span>
                    </div>
                    <div className="pb-speeds">
                      <span>Tốc độ:</span>
                      {SPEEDS.map((r) => (
                        <button
                          key={r}
                          type="button"
                          className={`pb-chip ${playbackRate === r ? "active" : ""}`}
                          onClick={() => changeSpeed(r)}
                        >
                          {r}×
                        </button>
                      ))}
                    </div>
                  </div>

                  {result?.kinematics_series && (
                    <KinematicsChart
                      series={result.kinematics_series}
                      reps={result.reps}
                      duration={result.video.duration_s}
                      currentTime={videoTime}
                      activeRepId={activeRep?.rep_id ?? null}
                      onSeek={(t) => seekTo(t)}
                      onSelectRep={(id: number) => {
                        const target = result.reps.find((r) => r.rep_id === id);
                        if (target) seekTo(target.bottom_time_s, id);
                        else setSelectedRep(id);
                      }}
                    />
                  )}
                </div>

                <aside className="card studio-inspector">
                  <div className="inspector-head">
                    <div>
                      <div className="overline">CHI TIẾT THEO REP</div>
                      <h3>{result && result.reps.length > 0 ? "Chọn rep để đối chiếu" : "Chưa có rep được phát hiện"}</h3>
                    </div>
                    {activeRep && (
                      <button
                        type="button"
                        className="pb-btn primary-sm"
                        onClick={() => seekTo(activeRep.bottom_time_s, activeRep.rep_id)}
                      >
                        Tới đáy {activeRep.bottom_time_s.toFixed(1)}s
                      </button>
                    )}
                  </div>

                  {result && result.reps.length > 0 ? (
                    <>
                      <div className="rep-tabs" role="tablist">
                        {result.reps.map((rep) => {
                          const hasFinding = rep.assessment.some((r) => r.status === "finding");
                          return (
                            <button
                              key={rep.rep_id}
                              type="button"
                              role="tab"
                              aria-selected={activeRep?.rep_id === rep.rep_id}
                              className={`rep-tab ${activeRep?.rep_id === rep.rep_id ? "active" : ""} ${hasFinding ? "has-finding" : ""}`}
                              onClick={() => seekTo(rep.bottom_time_s, rep.rep_id)}
                            >
                              Rep {rep.rep_id}
                              <small>{rep.bottom_time_s.toFixed(1)}s</small>
                            </button>
                          );
                        })}
                      </div>

                      {activeRep && (
                        <div className="inspector-body">
                          {activeRep.has_snapshot && (
                            <div className="snapshot-box">
                              <img
                                src={repSnapshotUrl(activeRep.rep_id)}
                                alt={`Ảnh đáy Rep ${activeRep.rep_id}`}
                                onClick={() => setZoomSnapshot(repSnapshotUrl(activeRep.rep_id))}
                              />
                              <button
                                type="button"
                                className="snapshot-zoom"
                                onClick={() => setZoomSnapshot(repSnapshotUrl(activeRep.rep_id))}
                              >
                                Phóng to ảnh đáy
                              </button>
                            </div>
                          )}

                          <div className="inspector-metrics">
                            <div>
                              <span>GÓC GỐI ĐÁY</span>
                              <strong>{deg(activeRep.min_knee_angle)}</strong>
                            </div>
                            <div>
                              <span>NGẢ THÂN ĐÁY</span>
                              <strong>{deg(activeRep.trunk_lean_at_bottom)}</strong>
                            </div>
                            <div>
                              <span>HẠ / ĐẨY</span>
                              <strong>
                                {sec(activeRep.eccentric_duration_s)} / {sec(activeRep.concentric_duration_s)}
                              </strong>
                            </div>
                          </div>

                          {activeRep.advanced_metrics && (
                            <div className="adv-panel">
                              <div className="adv-panel-head">
                                <span>CHỈ SỐ SINH CƠ HỌC NÂNG CAO</span>
                                {activeRep.advanced_metrics.alignment_pattern && (
                                  <b>{alignText[activeRep.advanced_metrics.alignment_pattern] || "—"}</b>
                                )}
                              </div>
                              <div className="adv-grid">
                                <div>
                                  <span>Góc ống chân</span>
                                  <strong>{deg(activeRep.advanced_metrics.shin_angle_at_bottom_deg ?? null)}</strong>
                                </div>
                                <div>
                                  <span>Lệch thân–ống chân</span>
                                  <strong>{deg(activeRep.advanced_metrics.trunk_shin_diff_deg ?? null)}</strong>
                                </div>
                                <div>
                                  <span>Độ mượt</span>
                                  <strong>
                                    {activeRep.advanced_metrics.smoothness_score != null
                                      ? `${activeRep.advanced_metrics.smoothness_score.toFixed(0)}/100`
                                      : "—"}
                                  </strong>
                                </div>
                              </div>
                            </div>
                          )}

                          <div className="rules">
                            {activeRep.assessment.map((rule) => (
                              <div className="rule" key={rule.rule_id}>
                                <div className="rule-title">
                                  <strong>{ruleNames[rule.rule_id] || rule.name}</strong>
                                  <span className={`rule-status ${rule.status}`}>{ruleStatusText[rule.status]}</span>
                                </div>
                                <p>
                                  {rule.measured_value != null
                                    ? `Số đo ${rule.measured_value.toFixed(1)}° · Ngưỡng ${rule.benchmark_value.toFixed(1)}°`
                                    : reasonText[rule.reason || ""] || "Không có số đo đủ tin cậy."}
                                </p>
                                {rule.status === "finding" && <p className="cue">{cues[rule.rule_id] || ""}</p>}
                              </div>
                            ))}
                          </div>

                          {activeRep.coaching_insights && activeRep.coaching_insights.length > 0 && (
                            <div className="coach-box">
                              <div className="coach-box-title">Gợi ý chỉnh sửa &amp; bài tập tham khảo</div>
                              {activeRep.coaching_insights.map((item, idx) => (
                                <div className="coach-item" key={`${item.focus}-${idx}`}>
                                  <strong>{item.cue}</strong>
                                  <p>{item.drill}</p>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="message caution">
                      Không phát hiện rep đạt điều kiện trong video này.
                      {candidates.length > 0 && (
                        <div className="candidate-links">
                          {candidates.map((c, idx) => (
                            <button type="button" key={c.bottom_frame} onClick={() => seekTo(c.bottom_time_s)}>
                              Chuyển động #{idx + 1} · {c.bottom_time_s.toFixed(1)}s
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <p className="disclaimer">
                    Các ngưỡng đang ở mức thử nghiệm; kết quả chỉ hỗ trợ tham khảo kỹ thuật, không phải chẩn đoán y khoa.
                  </p>
                </aside>
              </div>
            </section>
          )}

          {zoomSnapshot && (
            <div className="lightbox" onClick={() => setZoomSnapshot(null)}>
              <img src={zoomSnapshot} alt="Ảnh bằng chứng điểm đáy rep" />
            </div>
          )}
        </>
      )}
    </AppShell>
  );
}

export default function StudioPage() {
  return (
    <Suspense fallback={<div className="auth-loading-screen"><div className="spinner-ring" /></div>}>
      <StudioInner />
    </Suspense>
  );
}
