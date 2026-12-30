"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { AppShell } from "../../components/AppShell";
import { CoachChatPanel } from "../../components/CoachChatPanel";
import { FormScoreRing } from "../../components/FormScoreRing";
import { KinematicsChart, type KinematicsSeries } from "../../components/KinematicsChart";
import { OnboardingGuideModal } from "../../components/OnboardingGuideModal";
import { RepCompareCard } from "../../components/RepCompareCard";
import { RepTimelineBar } from "../../components/RepTimelineBar";
import { VideoSkeletonOverlay } from "../../components/VideoSkeletonOverlay";
import { API, apiFetch, mediaUrlWithToken } from "../../lib/auth";

type Rule = {
  rule_id: string;
  name: string;
  status: "finding" | "within_threshold" | "insufficient_data";
  measured_value: number | null;
  benchmark_value: number;
  unit?: string;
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
    analyzed_frames?: number;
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
  has_video?: boolean;
  form_score?: number | null;
  media_token?: string | null;
  result: Result | null;
  error: string | null;
};

const LIMIT = 100 * 1024 * 1024;
const SPEEDS = [0.25, 0.5, 0.75, 1];
const cues: Record<string, string> = {
  insufficient_depth: "Hạ hông sâu thêm một chút trong biên độ khớp cho phép để đạt độ sâu tham chiếu.",
  excessive_trunk_lean: "Giữ ngực mở và gồng chặt cơ bụng (bracing) để hạn chế đổ thân về trước.",
  excessive_shin_angle: "Mở và lùi nhẹ hông ra sau (hip hinge) khi bắt đầu hạ để giảm lực trượt gối về trước.",
  uncontrolled_descent: "Hãm tốc độ pha hạ chậm lại trong 2–3 giây thay vì thả rơi tự do xuống đáy.",
};
const ruleNames: Record<string, string> = {
  insufficient_depth: "Góc gối tại đáy",
  excessive_trunk_lean: "Độ ngả thân tại đáy",
  excessive_shin_angle: "Góc đẩy gối / Ống chân",
  uncontrolled_descent: "Tốc độ hạ hông kiểm soát",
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
  within_threshold: "Đạt ngưỡng tham khảo",
  insufficient_data: "Chưa đủ dữ liệu",
};
const reasonText: Record<string, string> = {
  camera_view_not_side: "Chỉ áp dụng cho góc quay bên hông.",
  unsupported_camera_view: "Chỉ áp dụng cho góc quay bên hông (90°).",
  low_pose_confidence: "Độ rõ khung xương ở rep này chưa đủ cao để so sánh ngưỡng.",
  pose_quality_not_sufficient: "Độ rõ khung xương ở rep này chưa đủ cao hoặc sát điểm khuyết pose.",
  missing_measurement: "Không đo được góc ở rep này.",
  measurement_missing_or_invalid: "Không đo được góc hợp lệ ở rep này.",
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

function formatWarningVi(raw: string): string {
  const clean = raw.trim();
  if (warningText[clean]) return warningText[clean];
  if (
    clean.startsWith("Detection and quality remain unvalidated") ||
    clean.startsWith("Thresholds are experimental")
  ) {
    return "Lưu ý: Ngưỡng đánh giá ở mức thử nghiệm tham khảo kỹ thuật (không phải chẩn đoán y khoa); hãy đối chiếu thêm với video.";
  }
  if (clean.startsWith("Partial: reps crossing missing pose frames")) {
    return "Độ phủ một phần: một số khung hình thiếu khung xương nên rep đi qua đoạn bị che khuất có thể không được đếm.";
  }
  if (clean.startsWith("Advisory: estimated camera view")) {
    return "Góc quay ước lượng có thể chưa hoàn toàn vuông góc bên hông (90°); số đo góc 2D có thể có sai số nhẹ.";
  }
  if (clean.startsWith("Side-view metrics are unavailable")) {
    return "Các ngưỡng góc hiện chỉ áp dụng cho góc quay bên hông (90°).";
  }
  if (clean.startsWith("Experimental bilateral supplement")) {
    return "Đã bật bổ sung rep hai bên (thử nghiệm); hãy đối chiếu lại các rep bổ sung trên video.";
  }
  if (clean.startsWith("Lower-body landmarks were outside")) {
    return "Phần thân dưới (hông – gối – cổ chân) nằm ngoài khung hình ở đa số thời lượng video; hãy đặt máy xa 2–3m để thấy trọn toàn thân.";
  }
  if (clean.startsWith("Video FPS is below")) {
    return "FPS của video thấp hơn mức khuyến nghị (30 FPS); nên quay ở 30–60 FPS để bắt điểm đáy chính xác hơn.";
  }
  return clean;
}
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

function buildBeginnerSummary(result: Result) {
  const reps = result.reps || [];
  if (reps.length === 0) {
    return {
      good: "Video đã được tải lên và kiểm tra khung xương thành công.",
      priority: "Chưa phát hiện đủ 1 rep Squat hoàn chỉnh. Hãy kiểm tra góc quay ngang hông 90° hoặc thử chế độ đếm nhanh.",
      drill: "Đặt điện thoại cách 2–3 m ngang hông, quay đủ từ đầu đến bàn chân và thử lại 3–5 rep chậm.",
      tone: "warn" as const,
    };
  }
  const depthBad = reps.filter((r) => r.assessment.some((a) => a.rule_id === "insufficient_depth" && a.status === "finding"));
  const trunkBad = reps.filter((r) => r.assessment.some((a) => a.rule_id === "excessive_trunk_lean" && a.status === "finding"));
  const goodDepthCount = reps.length - depthBad.length;
  const goodTrunkCount = reps.length - trunkBad.length;

  const goodParts: string[] = [`Hoàn thành ${reps.length} rep rõ ràng`];
  if (goodDepthCount > 0) goodParts.push(`${goodDepthCount}/${reps.length} rep đạt độ sâu gối tốt`);
  if (goodTrunkCount === reps.length) goodParts.push("giữ thân người ổn định suốt buổi");

  if (depthBad.length > 0) {
    const list = depthBad.map((r) => `Rep ${r.rep_id}`).join(", ");
    return {
      good: goodParts.join(" · ") + ".",
      priority: `Độ sâu hơi nông ở ${list} (góc gối > 100°). Chỉ cần tập trung hạ hông thêm một chút trong biên độ thoải mái.`,
      drill: "Bài bổ trợ: Goblet Squat ôm tạ nhẹ trước ngực, dừng 2 giây ở điểm đáy để quen cảm giác độ sâu.",
      tone: "warn" as const,
    };
  }
  if (trunkBad.length > 0) {
    const list = trunkBad.map((r) => `Rep ${r.rep_id}`).join(", ");
    return {
      good: goodParts.join(" · ") + ".",
      priority: `Thân người hơi đổ về trước ở ${list} (> 45°). Hãy hít sâu gồng chặt bụng và mở ngực trước khi hạ xuống.`,
      drill: "Bài bổ trợ: Giãn cổ chân (Ankle Dorsiflexion) 5 phút và Squat chậm nhịp 3-1-1.",
      tone: "warn" as const,
    };
  }
  if (result.session_summary?.fatigue_indicator) {
    return {
      good: goodParts.join(" · ") + ".",
      priority: "Các rep cuối hơi giảm tốc độ đẩy lên do mỏi cuối set. Hãy nghỉ đủ 90–120 giây giữa các hiệp.",
      drill: "Giữ nhịp hạ xuống kiểm soát (2–3 giây) và đẩy lên dứt khoát.",
      tone: "warn" as const,
    };
  }
  return {
    good: goodParts.join(" · ") + " — kỹ thuật rất đều và ổn định!",
    priority: "Chưa có lỗi lớn nào so với ngưỡng thử nghiệm. Bạn có thể duy trì nhịp hiện tại và tăng dần độ ổn định.",
    drill: "Tiếp tục khởi động khớp hông – cổ chân 5 phút trước mỗi buổi tập.",
    tone: "ok" as const,
  };
}

function AngleGauge({
  label,
  value,
  threshold,
  maxScale,
  goodText,
  warnText,
}: {
  label: string;
  value: number | null;
  threshold: number;
  maxScale: number;
  goodText: string;
  warnText: string;
}) {
  if (value == null) {
    return (
      <div className="gauge-card">
        <div className="gauge-top">
          <span>{label}</span>
          <b className="gauge-muted">Chưa đo được</b>
        </div>
        <div className="gauge-track" />
      </div>
    );
  }
  const isGood = value <= threshold;
  const pct = Math.max(4, Math.min(98, (value / maxScale) * 100));
  const markPct = Math.max(5, Math.min(95, (threshold / maxScale) * 100));

  return (
    <div className="gauge-card">
      <div className="gauge-top">
        <span>{label}</span>
        <b className={isGood ? "gauge-ok" : "gauge-warn"}>
          {value.toFixed(1)}° · {isGood ? goodText : warnText}
        </b>
      </div>
      <div className="gauge-track">
        <div className={`gauge-fill ${isGood ? "ok" : "warn"}`} style={{ width: `${pct}%` }} />
        <div className="gauge-mark" style={{ left: `${markPct}%` }} title={`Ngưỡng tham chiếu ${threshold}°`} />
      </div>
      <div className="gauge-foot">
        <span>0°</span>
        <span>Ngưỡng tham chiếu ≤ {threshold}°</span>
        <span>{maxScale}°</span>
      </div>
    </div>
  );
}

function StudioInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryId = searchParams.get("id");

  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [cameraView, setCameraView] = useState("side_90deg");
  const [countMode, setCountMode] = useState("standard");
  const [bilateralSupplement, setBilateralSupplement] = useState(true);
  const [job, setJob] = useState<Job | null>(null);
  const [selectedRep, setSelectedRep] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [viewMode, setViewMode] = useState<"upload" | "studio">(queryId ? "studio" : "upload");
  const [uiMode, setUiMode] = useState<"beginner" | "expert">("beginner");
  const [rightTab, setRightTab] = useState<"coach" | "details">("coach");
  const [showOverlay, setShowOverlay] = useState(true);
  const [showWarnings, setShowWarnings] = useState(false);
  const [videoTime, setVideoTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [zoomSnapshot, setZoomSnapshot] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const busy = submitting || deleting || job?.status === "queued" || job?.status === "processing";

  useEffect(() => {
    if (!queryId) return;
    let active = true;
    apiFetch(`/api/v1/analyses/${queryId}`)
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
        const res = await apiFetch(`/api/v1/analyses/${job.id}`);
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

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  function clearFile() {
    setFile(null);
    setError(null);
    setNotice(null);
    if (fileRef.current) fileRef.current.value = "";
  }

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
      const res = await apiFetch("/api/v1/analyses", {
        method: "POST",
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
    if (video.paused) video.play().catch(() => {});
    else video.pause();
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
    setConfirmDelete(false);
    setDeleting(true);
    try {
      const res = await apiFetch(`/api/v1/analyses/${job.id}`, {
        method: "DELETE",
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
  const warnings = Array.from(
    new Set((result?.warnings || []).filter((w): w is string => Boolean(w)).map((w) => formatWarningVi(w))),
  );
  const candidates = result?.coverage.short_motion_candidates || [];
  const activeRep = result?.reps.find((r) => r.rep_id === selectedRep) || result?.reps[0] || null;
  const inStudio = Boolean(result && viewMode === "studio");
  const activeStage = job?.status === "queued" ? 0 : Math.min(processingStages.length - 1, 1 + Math.floor(elapsedSec / 4));
  const estimatedPct =
    job?.status === "queued"
      ? 12
      : job?.status === "processing"
      ? Math.min(95, Math.round(18 + 77 * (1 - Math.exp(-elapsedSec / 9.5))))
      : 100;
  const videoUrl = job ? mediaUrlWithToken(`${API}/api/v1/analyses/${job.id}/video`, job.media_token) : "";
  const repSnapshotUrl = (repId: number) =>
    job ? mediaUrlWithToken(`${API}/api/v1/analyses/${job.id}/reps/${repId}/snapshot`, job.media_token) : "";
  const hasOverlayJoints = Boolean(result?.kinematics_series?.joints?.some((j) => j != null));
  const beginnerSummary = result ? buildBeginnerSummary(result) : null;
  const sessionScore = job?.form_score ?? null;

  const topActions = (lang: "vi" | "en") =>
    inStudio ? (
      <>
        <div className="mode-toggle" role="group" aria-label={lang === "en" ? "Display mode" : "Chế độ hiển thị"}>
          <button
            type="button"
            className={uiMode === "beginner" ? "active" : ""}
            onClick={() => setUiMode("beginner")}
          >
            {lang === "en" ? "Simple" : "Dễ hiểu"}
          </button>
          <button
            type="button"
            className={uiMode === "expert" ? "active" : ""}
            onClick={() => setUiMode("expert")}
          >
            {lang === "en" ? "Expert" : "Chuyên sâu"}
          </button>
        </div>
        <button type="button" className="top-btn" onClick={startNewAnalysis}>
          {lang === "en" ? "+ New Video" : "+ Video mới"}
        </button>
        <button type="button" className="top-btn" onClick={downloadResult}>
          {lang === "en" ? "Export JSON" : "Tải JSON"}
        </button>
        {confirmDelete ? (
          <span className="confirm-del-group">
            <button type="button" className="top-btn danger" disabled={deleting} onClick={deleteJob}>
              {deleting ? (lang === "en" ? "Deleting..." : "Đang xóa...") : lang === "en" ? "Confirm delete?" : "Xác nhận xóa?"}
            </button>
            <button type="button" className="top-btn" disabled={deleting} onClick={() => setConfirmDelete(false)}>
              {lang === "en" ? "Cancel" : "Hủy"}
            </button>
          </span>
        ) : (
          <button type="button" className="top-btn danger" disabled={deleting} onClick={() => setConfirmDelete(true)}>
            {lang === "en" ? "Delete" : "Xóa"}
          </button>
        )}
      </>
    ) : null;

  return (
    <AppShell
      breadcrumb={inStudio ? "PHÂN TÍCH VIDEO" : "TẢI VIDEO PHÂN TÍCH"}
      breadcrumbEn={inStudio ? "VIDEO STUDIO" : "UPLOAD VIDEO"}
      topActions={topActions}
      contentClassName={inStudio ? "content-studio" : ""}
    >
      {({ user, lang }) => (
        <>
          <OnboardingGuideModal userName={user.full_name} open={showGuide} lang={lang} onClose={() => setShowGuide(false)} />

          {!inStudio ? (
            <div className="studio-upload-stage">
              <div className="v2-page-head">
                <div>
                  <h1>{lang === "en" ? "Squat Video Analysis" : "Phân tích video Squat"}</h1>
                  <p>
                    {lang === "en"
                      ? "Upload a side-view clip for 33-joint kinematics, skeleton replay, and 3D AI Coach feedback."
                      : "Tải video quay ngang hông để đo góc khớp, vẽ khung xương trực tiếp và hỏi đáp HLV AI."}
                  </p>
                </div>
                <div className="v2-head-actions">
                  <button type="button" className="app-btn-ghost guide-trigger-btn" onClick={() => setShowGuide(true)}>
                    <span className="guide-ico-wrap" aria-hidden="true">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="9.5" />
                        <path d="M9.4 9.5a2.7 2.7 0 0 1 5.1.9c0 1.7-2.5 2.2-2.5 3.6" />
                        <circle cx="12" cy="17.2" r="0.8" fill="currentColor" stroke="none" />
                      </svg>
                    </span>
                    <span>{lang === "en" ? "Filming Guide" : "Hướng dẫn quay"}</span>
                  </button>
                  <Link href="/live" className="app-btn-ghost">
                    {lang === "en" ? "Live Mirror →" : "Gương Live →"}
                  </Link>
                </div>
              </div>

              {job?.status === "queued" || job?.status === "processing" ? (
                <section className="v2-card studio-proc-card panel-enter" aria-live="polite">
                  {/* Top Header: Status + Filename + Live Percentage */}
                  <div className="proc-v2-head">
                    <div className="proc-v2-title-group">
                      <div className="spinner-ring" aria-hidden="true" />
                      <div className="proc-v2-copy">
                        <strong>{statusText[job.status]}</strong>
                        <span>
                          {job.original_filename || file?.name || "video_squat.mp4"} · {elapsedSec}s
                        </span>
                      </div>
                    </div>
                    <div className="proc-v2-pct-box">
                      <strong>{estimatedPct}%</strong>
                      <small>{lang === "en" ? "Estimated" : "Ước lượng"}</small>
                    </div>
                  </div>

                  {/* Full-width Luminous Progress Bar */}
                  <div className="proc-v2-bar" role="progressbar" aria-valuenow={estimatedPct} aria-valuemin={0} aria-valuemax={100}>
                    <div className="proc-v2-bar-fill" style={{ width: `${estimatedPct}%` }} />
                  </div>

                  {/* 4-Stage Pipeline Grid */}
                  <div className="stage-list">
                    {processingStages.map((label, idx) => (
                      <div
                        key={label}
                        className={`stage-item ${idx < activeStage ? "done" : idx === activeStage ? "active" : ""}`}
                      >
                        <span className="stage-step-ico" aria-hidden="true">
                          {idx < activeStage ? "✓" : idx + 1}
                        </span>
                        <span>{label}</span>
                      </div>
                    ))}
                  </div>

                  {/* Live CV Scanning Preview + Telemetry Panel (replaces blank box) */}
                  <div className="proc-v2-stage">
                    <div className="proc-v2-scanbox">
                      {previewUrl ? (
                        <video src={previewUrl} muted playsInline preload="metadata" />
                      ) : (
                        <div className="proc-v2-scan-fallback">
                          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                            <circle cx="12" cy="5" r="2.2" />
                            <path d="M12 8v5m0 0-3.5 6m3.5-6 3.5 6M7 10.5l5 1 5-1" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </div>
                      )}
                      <div className="proc-v2-scanline" aria-hidden="true" />
                      <span className="proc-v2-corner tl" aria-hidden="true" />
                      <span className="proc-v2-corner tr" aria-hidden="true" />
                      <span className="proc-v2-corner bl" aria-hidden="true" />
                      <span className="proc-v2-corner br" aria-hidden="true" />
                      <span className="proc-v2-scan-tag">POSE SCANNING</span>
                    </div>

                    <div className="proc-v2-telemetry">
                      <div className="proc-tel-row">
                        <span>{lang === "en" ? "Current stage" : "Bước đang chạy"}</span>
                        <strong>{processingStages[activeStage]}</strong>
                      </div>
                      <div className="proc-tel-row">
                        <span>{lang === "en" ? "Pose engine" : "Mô hình nhận diện"}</span>
                        <strong>MediaPipe Heavy · 33 {lang === "en" ? "joints" : "khớp"}</strong>
                      </div>
                      <div className="proc-tel-row">
                        <span>{lang === "en" ? "Camera profile" : "Góc quay"}</span>
                        <strong>
                          {cameraView === "side_90deg"
                            ? lang === "en"
                              ? "Side 90°"
                              : "Bên hông 90°"
                            : cameraView === "front_0deg"
                            ? lang === "en"
                              ? "Front 0°"
                              : "Trực diện 0°"
                            : lang === "en"
                            ? "Auto"
                            : "Tự động"}
                        </strong>
                      </div>
                      <div className="proc-tel-row">
                        <span>{lang === "en" ? "Processing mode" : "Chế độ xử lý"}</span>
                        <strong>{lang === "en" ? "100% Local · CPU" : "100% Cục bộ · Riêng tư"}</strong>
                      </div>
                    </div>
                  </div>
                </section>
              ) : (
                <form className="v2-card studio-upload-card" onSubmit={submit}>
                  {/* STEP 1: Select Video */}
                  <div className="studio-step-head">
                    <span className={`studio-step-num ${file ? "done" : "active"}`}>{file ? "✓" : "1"}</span>
                    <div>
                      <strong>{lang === "en" ? "Select your Squat video" : "Bước 1 · Chọn video Squat"}</strong>
                      <small>
                        {lang === "en"
                          ? "Side-on 90° angle · 2–3m full body · MP4/MOV up to 100 MiB"
                          : "Quay ngang hông 90° · Cách 2–3m thấy trọn thân · MP4/MOV tối đa 100 MiB"}
                      </small>
                    </div>
                  </div>

                  <input
                    ref={fileRef}
                    id="video-upload"
                    className="file-input"
                    type="file"
                    accept=".mp4,.mov,video/mp4,video/quicktime"
                    disabled={busy}
                    onChange={(e) => pickFile(e.target.files?.[0] || null)}
                  />

                  {!file ? (
                    <label
                      htmlFor="video-upload"
                      className={`dropzone studio-hero-drop ${isDragging ? "dragging" : ""} ${busy ? "disabled" : ""}`}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (!busy) setIsDragging(true);
                      }}
                      onDragLeave={() => setIsDragging(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDragging(false);
                        if (!busy) pickFile(e.dataTransfer.files?.[0] || null);
                      }}
                    >
                      <span className="studio-drop-ico" aria-hidden="true">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                          <polyline points="17 8 12 3 7 8" />
                          <line x1="12" y1="3" x2="12" y2="15" />
                        </svg>
                      </span>
                      <strong>
                        {lang === "en"
                          ? "Drag & drop your Squat video here"
                          : "Kéo thả video Squat vào đây"}
                      </strong>
                      <span className="studio-drop-cta-pill">
                        {lang === "en" ? "Browse file from device" : "Chọn tệp từ máy tính"}
                      </span>
                      <small className="studio-drop-sub">
                        {lang === "en"
                          ? "MP4 or MOV · ≤ 100 MiB · 100% local processing"
                          : "Định dạng MP4 hoặc MOV · Tối đa 100 MiB · Xử lý 100% cục bộ"}
                      </small>
                    </label>
                  ) : (
                    <div className="studio-selected-card panel-enter">
                      <div className="studio-sel-thumb">
                        {previewUrl ? (
                          <video src={previewUrl} muted playsInline preload="metadata" />
                        ) : (
                          <span className="studio-sel-fallback">▶</span>
                        )}
                        <span className="studio-sel-ext">
                          {file.name.toLowerCase().endsWith(".mov") ? "MOV" : "MP4"}
                        </span>
                      </div>

                      <div className="studio-sel-body">
                        <div className="studio-sel-top">
                          <span className={`studio-sel-status ${submitting ? "uploading" : "ready"}`}>
                            <i />
                            {submitting
                              ? lang === "en"
                                ? "Uploading..."
                                : "Đang tải lên..."
                              : lang === "en"
                              ? "Ready"
                              : "Sẵn sàng"}
                          </span>

                          <div className="studio-sel-actions">
                            <button
                              type="button"
                              className="studio-sel-btn"
                              disabled={busy}
                              onClick={() => fileRef.current?.click()}
                            >
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <polyline points="17 1 21 5 17 9" />
                                <path d="M3 11V9a4 4 0 0 1 4-4h14" />
                                <polyline points="7 23 3 19 7 15" />
                                <path d="M21 13v2a4 4 0 0 1-4 4H3" />
                              </svg>
                              <span>{lang === "en" ? "Change" : "Đổi video"}</span>
                            </button>
                            <button
                              type="button"
                              className="studio-sel-btn danger"
                              disabled={busy}
                              onClick={clearFile}
                              title={lang === "en" ? "Remove video" : "Xóa video này"}
                            >
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <polyline points="3 6 5 6 21 6" />
                                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                                <path d="M10 11v6M14 11v6" />
                              </svg>
                              <span>{lang === "en" ? "Remove" : "Xóa"}</span>
                            </button>
                          </div>
                        </div>

                        <strong className="studio-sel-name" title={file.name}>
                          {file.name}
                        </strong>

                        <div className="studio-sel-meta">
                          <span>{mb(file.size)}</span>
                          <i>·</i>
                          <span>{file.name.toLowerCase().endsWith(".mov") ? "Video MOV" : "Video MP4"}</span>
                          <b className="studio-sel-pct">{submitting ? "..." : "100%"}</b>
                        </div>

                        <div className="studio-file-progress" aria-label={lang === "en" ? "Upload status" : "Tiến độ tệp"}>
                          <div className={`studio-file-progress-fill ${submitting ? "indeterminate" : ""}`} />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* STEP 2: High-Contrast Analysis Parameters */}
                  <div className="studio-step-panel">
                    <div className="studio-step-head">
                      <span className={`studio-step-num ${file ? "active" : ""}`}>2</span>
                      <div>
                        <strong>{lang === "en" ? "Analysis settings" : "Bước 2 · Cấu hình đo góc & đếm rep"}</strong>
                        <small>
                          {lang === "en"
                            ? "Recommended defaults are pre-selected — adjust only if your clip differs."
                            : "Đã chọn sẵn thông số chuẩn khuyến nghị — chỉ cần đổi nếu góc quay hoặc nhịp tập khác."}
                        </small>
                      </div>
                    </div>

                    <div className="studio-params-grid">
                      {/* Camera View */}
                      <div className="studio-param-box">
                        <label htmlFor="camera-view" className="studio-param-label">
                          {lang === "en" ? "Camera angle" : "Góc quay video"}
                        </label>
                        <select
                          id="camera-view"
                          className="studio-param-select"
                          value={cameraView}
                          disabled={busy}
                          onChange={(e) => setCameraView(e.target.value)}
                        >
                          <option value="side_90deg">{lang === "en" ? "Side 90° (recommended)" : "Bên hông 90° (khuyến nghị)"}</option>
                          <option value="front_0deg">{lang === "en" ? "Front 0°" : "Trực diện 0°"}</option>
                          <option value="unknown">{lang === "en" ? "Auto / Unknown" : "Tự động / Chưa rõ"}</option>
                        </select>
                        <small className="studio-param-hint">
                          {lang === "en"
                            ? "Side 90° gives the most accurate knee & trunk angles."
                            : "Góc ngang 90° đo độ sâu gối và độ ngả thân chuẩn nhất."}
                        </small>
                      </div>

                      {/* Rep Cadence Segmented Control */}
                      <div className="studio-param-box">
                        <span className="studio-param-label">{lang === "en" ? "Rep speed" : "Tốc độ đếm rep"}</span>
                        <div className="studio-seg-group" role="group" aria-label={lang === "en" ? "Rep speed" : "Tốc độ đếm rep"}>
                          <button
                            type="button"
                            className={countMode === "standard" ? "active" : ""}
                            disabled={busy}
                            onClick={() => setCountMode("standard")}
                          >
                            {lang === "en" ? "Standard (≥1.0s)" : "Chuẩn (≥1,0s)"}
                          </button>
                          <button
                            type="button"
                            className={countMode === "fast" ? "active" : ""}
                            disabled={busy}
                            onClick={() => setCountMode("fast")}
                          >
                            {lang === "en" ? "Fast (≥0.8s)" : "Nhanh (≥0,8s)"}
                          </button>
                        </div>
                        <small className="studio-param-hint">
                          {lang === "en"
                            ? "Use Fast for rapid tempo squats or short clips."
                            : "Chọn Nhanh nếu nhịp Squat nhanh hoặc clip ngắn."}
                        </small>
                      </div>

                      {/* Bilateral Supplement Toggle Switch */}
                      <div className="studio-param-box">
                        <div className="studio-switch-top">
                          <span className="studio-param-label">
                            {lang === "en" ? "Bilateral recovery" : "Bổ sung rep 2 bên"}
                          </span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={bilateralSupplement}
                            disabled={busy}
                            className={`studio-switch ${bilateralSupplement ? "on" : ""}`}
                            onClick={() => setBilateralSupplement((v) => !v)}
                          >
                            <span />
                          </button>
                        </div>
                        <small className="studio-param-hint">
                          {lang === "en"
                            ? "Recommended ON (0 FP on REHAB24-6 test) — recovers missed reps when one leg is foreshortened."
                            : "Khuyên bật (0 đếm nhầm trên REHAB24-6) — tự động cứu rep khi một bên chân bị khuất góc."}
                        </small>
                      </div>
                    </div>
                  </div>

                  {error && (
                    <div className="app-alert-error" role="alert">
                      {error}
                    </div>
                  )}
                  {job?.status === "failed" && !error && (
                    <div className="app-alert-error" role="alert">
                      {lang === "en"
                        ? `Analysis failed (${job.error || "analysis_failed"}). Please try another clear full-body clip.`
                        : `Phân tích thất bại (${job.error || "analysis_failed"}). Hãy thử lại với video rõ toàn thân khác.`}
                    </div>
                  )}
                  {notice && (
                    <div className="message caution" role="status">
                      {notice}
                    </div>
                  )}

                  {/* Bottom Action Footer */}
                  <div className={`studio-submit-footer ${file ? "ready" : ""}`}>
                    {!file && (
                      <span className="studio-ready-hint">
                        {lang === "en"
                          ? "Select a video in Step 1 to begin."
                          : "Chọn video ở Bước 1 để bắt đầu."}
                      </span>
                    )}

                    <button className="app-btn-primary studio-submit-btn" type="submit" disabled={!file || busy}>
                      {busy
                        ? lang === "en"
                          ? "Analyzing..."
                          : "Đang xử lý..."
                        : lang === "en"
                        ? "▶ Start Analysis"
                        : "▶ Bắt đầu phân tích"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : (
            <section className="studio-layout studio-layout-compact">
              {/* Unified Compact Header: Score Ring + Video Meta + KPIs + Inline Disclaimer */}
              <div className="studio-strip-v2">
                <div className="studio-head-left">
                  <div className="studio-mini-score">
                    <FormScoreRing score={sessionScore} size={58} />
                  </div>
                  <div className="studio-file">
                    <div className="studio-file-top">
                      <strong>{job?.original_filename || result?.video.filename || "Video phân tích"}</strong>
                      {warnings.length > 0 && (
                        <button
                          type="button"
                          className={`studio-warn-chip ${showWarnings ? "open" : ""}`}
                          onClick={() => setShowWarnings((v) => !v)}
                          title={warnings.join(" ")}
                        >
                          ⓘ {lang === "en" ? "Reference note" : "Lưu ý kỹ thuật"}
                        </button>
                      )}
                    </div>
                    <small>
                      {result?.video.duration_s.toFixed(1)}s · {result?.video.fps.toFixed(0)} FPS
                      {result?.video.estimated_camera_view &&
                        ` · ${viewNames[result.video.estimated_camera_view.estimated_view] || "Chưa rõ"}`}
                      {uiMode === "expert" && result?.session_summary?.available && (
                        <>
                          {` · ${lang === "en" ? "Avg knee" : "Gối TB"} ${deg(result.session_summary.mean_knee_depth_deg ?? null)}`}
                          {result.session_summary.knee_depth_cv_pct != null &&
                            ` · CV ${result.session_summary.knee_depth_cv_pct.toFixed(1)}%`}
                        </>
                      )}
                    </small>
                  </div>
                </div>

                <div className="studio-kpis">
                  <div>
                    <span>{lang === "en" ? "REPS" : "TỔNG REP"}</span>
                    <b>{result?.detected_rep_count}</b>
                  </div>
                  <div>
                    <span>POSE</span>
                    <b>{Math.round((result?.pose.detection_rate || 0) * 100)}%</b>
                  </div>
                  <div>
                    <span>{lang === "en" ? "COVERAGE" : "ĐỘ PHỦ"}</span>
                    {(() => {
                      const oofHigh =
                        (result?.coverage.analyzed_frames ?? 0) > 0 &&
                        (result?.coverage.out_of_frame_frames ?? 0) / (result?.coverage.analyzed_frames ?? 1) >= 0.5;
                      if (oofHigh) {
                        return <b className="kpi-warn">{lang === "en" ? "Off-frame" : "Khuất thân"}</b>;
                      }
                      return (
                        <b className={result?.coverage.status === "complete" ? "kpi-ok" : "kpi-warn"}>
                          {result?.coverage.status === "complete"
                            ? lang === "en"
                              ? "Full"
                              : "Đầy đủ"
                            : lang === "en"
                            ? "Partial"
                            : "Một phần"}
                        </b>
                      );
                    })()}
                  </div>
                </div>
              </div>

              {showWarnings && warnings.length > 0 && (
                <div className="message caution panel-enter" style={{ marginTop: 0 }}>
                  {warnings.join(" ")}
                </div>
              )}

              <div className="studio-grid">
                <div className="card studio-stage">
                  {job?.has_video === false ? (
                    <div className="demo-video-placeholder">
                      <strong>Dữ liệu buổi tập mẫu (không kèm tệp video gốc)</strong>
                      <p>
                        Bạn vẫn có thể xem đầy đủ Vòng điểm Form, dòng thời gian từng rep, đồ thị góc động học (Chế độ Chuyên
                        sâu) và trò chuyện 1-1 với HLV AI ngay bên cạnh.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="video-wrap studio-video video-overlay-host">
                        <video
                          ref={videoRef}
                          controls
                          preload="metadata"
                          src={videoUrl}
                          onTimeUpdate={(e) => setVideoTime(e.currentTarget.currentTime)}
                          onPlay={() => setIsPlaying(true)}
                          onPause={() => setIsPlaying(false)}
                        />
                        <VideoSkeletonOverlay
                          videoRef={videoRef}
                          series={result?.kinematics_series}
                          enabled={showOverlay && hasOverlayJoints}
                          currentTime={videoTime}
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
                          {hasOverlayJoints && (
                            <button
                              type="button"
                              className={`pb-btn ${showOverlay ? "primary-sm" : ""}`}
                              onClick={() => setShowOverlay((v) => !v)}
                            >
                              Khung xương: {showOverlay ? "BẬT" : "TẮT"}
                            </button>
                          )}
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
                    </>
                  )}

                  {result && result.reps.length > 0 && (
                    <RepTimelineBar
                      reps={result.reps}
                      duration={result.video.duration_s}
                      currentTime={videoTime}
                      activeRepId={activeRep?.rep_id ?? null}
                      onSeek={(t) => seekTo(t)}
                      onSelectRep={(id, t) => seekTo(t, id)}
                    />
                  )}

                  {result &&
                    (() => {
                      const nearReps = (result.coverage.short_motion_candidates ?? []).filter(
                        (c) => c.duration_s >= 0.7,
                      );
                      if (nearReps.length === 0) return null;
                      return (
                        <div className="short-motion-hint">
                          <div className="short-motion-text">
                            <strong>
                              {lang === "en"
                                ? `Detected ${nearReps.length} rapid movement${nearReps.length > 1 ? "s" : ""} filtered by Standard mode (≥1.0s):`
                                : `Phát hiện thêm ${nearReps.length} chuyển động nhanh bị lọc bởi chế độ Chuẩn (≥1,0s):`}
                            </strong>
                            <span>
                              {lang === "en"
                                ? "Click a timestamp to inspect, or re-upload with Fast mode (≥0.8s) if it was a real rep."
                                : "Bấm mốc thời gian để kiểm tra, hoặc chọn chế độ Nhanh (≥0,8s) nếu đó là rep thật."}
                            </span>
                          </div>
                          <div className="short-motion-chips">
                            {nearReps.map((c, idx) => (
                              <button
                                key={`${c.bottom_frame}-${idx}`}
                                type="button"
                                className="short-motion-chip"
                                onClick={() => seekTo(c.bottom_time_s)}
                              >
                                ▶ {c.bottom_time_s.toFixed(1)}s ({c.duration_s.toFixed(2)}s)
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })()}

                  {result && result.reps.length === 0 && (
                    <div className="studio-zero-reps-box">
                      <strong>
                        {(result.coverage.analyzed_frames ?? 0) > 0 &&
                        (result.coverage.out_of_frame_frames ?? 0) / (result.coverage.analyzed_frames ?? 1) >= 0.5
                          ? lang === "en"
                            ? "Full body not visible in camera frame (0 valid Squat reps)"
                            : "Chưa thấy đủ toàn thân trong khung hình (0 rep Squat hợp lệ)"
                          : lang === "en"
                          ? "No complete Squat repetitions detected"
                          : "Chưa phát hiện rep Squat hoàn chỉnh nào"}
                      </strong>
                      <p>
                        {(result.coverage.analyzed_frames ?? 0) > 0 &&
                        (result.coverage.out_of_frame_frames ?? 0) / (result.coverage.analyzed_frames ?? 1) >= 0.5
                          ? lang === "en"
                            ? "Hips, knees, or ankles were outside the video frame, so the system blocked phantom rep counting. Step back 2–3m showing head to ankle side-on (90°)."
                            : "Khớp hông, gối hoặc cổ chân bị khuất ngoài khung hình nên hệ thống tự động chặn đếm rep ảo. Hãy đặt camera cách 2–3m, quay ngang hông 90° thấy trọn từ đầu tới bàn chân."
                          : lang === "en"
                          ? "Make sure your full body (shoulder to ankle) is clearly visible and complete a full standing → squat → standing cycle."
                          : "Hãy đảm bảo khung hình thấy rõ toàn thân (vai tới cổ chân) và thực hiện trọn chu kỳ đứng thẳng → hạ hông → đứng lên."}
                      </p>
                      <button
                        type="button"
                        className="app-btn-primary"
                        style={{ width: "fit-content", padding: "8px 16px", fontSize: "13px" }}
                        onClick={() => {
                          setViewMode("upload");
                          router.push("/studio");
                        }}
                      >
                        {lang === "en" ? "+ Analyze another video" : "+ Chọn video khác"}
                      </button>
                    </div>
                  )}

                  {uiMode === "beginner" && activeRep && (
                    <div className="beginner-gauges">
                      {activeRep.assessment.length > 0 &&
                      activeRep.assessment.every((a) => a.status === "insufficient_data") ? (
                        <div className="studio-unverified-rep-note">
                          <strong>
                            {lang === "en"
                              ? `Rep ${activeRep.rep_id}: Pose partially occluded — threshold scoring skipped`
                              : `Rep ${activeRep.rep_id}: Khớp bị khuất hoặc sát mép khung hình — không chấm ngưỡng`}
                          </strong>
                          <span>
                            {lang === "en"
                              ? "Lower-body landmarks had low visibility in this rep, so angles are not compared against side-view thresholds."
                              : "Độ rõ khớp thân dưới ở rep này chưa đủ chuẩn nên hệ thống không kết luận Đạt/Lỗi để tránh đánh giá sai."}
                          </span>
                        </div>
                      ) : (
                        <>
                          <AngleGauge
                            label={`Độ sâu gối (Rep ${activeRep.rep_id})`}
                            value={activeRep.min_knee_angle}
                            threshold={100}
                            maxScale={150}
                            goodText="Đủ sâu"
                            warnText="Hơi nông"
                          />
                          <AngleGauge
                            label={`Độ ngả thân (Rep ${activeRep.rep_id})`}
                            value={activeRep.trunk_lean_at_bottom}
                            threshold={45}
                            maxScale={80}
                            goodText="Thân ổn định"
                            warnText="Hơi đổ người"
                          />
                          {activeRep.advanced_metrics?.shin_angle_at_bottom_deg != null && (
                            <AngleGauge
                              label={`Độ đẩy gối / Ống chân (Rep ${activeRep.rep_id})`}
                              value={activeRep.advanced_metrics.shin_angle_at_bottom_deg}
                              threshold={35.5}
                              maxScale={60}
                              goodText="Trục gối ổn định"
                              warnText="Đẩy gối mạnh"
                            />
                          )}
                        </>
                      )}
                      {result && result.reps.length > 1 && (
                        <RepCompareCard
                          reps={result.reps}
                          activeRep={activeRep}
                          snapshotUrlFor={repSnapshotUrl}
                          onSelectRep={(id, t) => seekTo(t, id)}
                          onZoomSnapshot={(url) => setZoomSnapshot(url)}
                        />
                      )}
                    </div>
                  )}

                  {uiMode === "expert" && result?.kinematics_series && (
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

                <aside className="studio-right-stack">
                  <div className="v2-tab-bar" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={rightTab === "coach"}
                      className={rightTab === "coach" ? "active" : ""}
                      onClick={() => setRightTab("coach")}
                    >
                      Trợ lý HLV AI
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={rightTab === "details"}
                      className={rightTab === "details" ? "active" : ""}
                      onClick={() => setRightTab("details")}
                    >
                      Chi tiết Rep ({result?.reps.length || 0})
                    </button>
                  </div>

                  <div key={rightTab} className="panel-enter">
                    {rightTab === "coach" && job && (
                      <CoachChatPanel analysisId={job.id} onSeekRep={(repId, timeS) => seekTo(timeS, repId)} />
                    )}

                    {rightTab === "details" && (
                    <div className="card studio-inspector">
                      <div className="inspector-head">
                        <div>
                          <div className="overline">CHI TIẾT KỸ THUẬT THEO REP</div>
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
                            <div key={activeRep.rep_id} className="inspector-body panel-enter">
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
                                {activeRep.assessment.map((rule) => {
                                  const unitSuffix = rule.unit === "deg_per_s" ? "°/s" : "°";
                                  return (
                                    <div className={`rule ${rule.status}`} key={rule.rule_id}>
                                      <div className="rule-title">
                                        <strong>{ruleNames[rule.rule_id] || rule.name}</strong>
                                        <span className={`rule-status ${rule.status}`}>{ruleStatusText[rule.status]}</span>
                                      </div>
                                      <p>
                                        {rule.measured_value != null
                                          ? `Số đo ${rule.measured_value.toFixed(1)}${unitSuffix} · Ngưỡng ≤ ${rule.benchmark_value.toFixed(1)}${unitSuffix}`
                                          : reasonText[rule.reason || ""] || "Không có số đo đủ tin cậy."}
                                      </p>
                                      {rule.status === "finding" && <p className="cue">{cues[rule.rule_id] || ""}</p>}
                                    </div>
                                  );
                                })}
                              </div>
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
                    </div>
                  )}
                  </div>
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
