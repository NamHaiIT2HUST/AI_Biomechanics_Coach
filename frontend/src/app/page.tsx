"use client";

import { useEffect, useRef, useState } from "react";

type Rule = { rule_id: string; name: string; status: "finding" | "within_threshold" | "insufficient_data"; measured_value: number | null; benchmark_value: number; operator: string; reason: string | null; evidence_frame: number };
type Rep = { rep_id: number; bottom_time_s: number; start_time_s: number; end_time_s: number; eccentric_duration_s?: number; concentric_duration_s?: number; pause_duration_s?: number; total_duration_s?: number; min_knee_angle: number | null; trunk_lean_at_bottom: number | null; quality_status?: string; source_side?: string; supplemented?: boolean; has_snapshot?: boolean; assessment: Rule[] };
type Result = { outcome: "reps_detected" | "no_reps_detected" | "insufficient_data"; detected_rep_count: number; reps: Rep[]; coverage: { status: "complete" | "partial"; missing_frames: number; low_visibility_frames?: number; out_of_frame_frames?: number; short_motion_candidates?: { bottom_frame: number; bottom_time_s: number; duration_s: number }[] }; config?: { count_mode?: string; bilateral_supplement?: boolean; parameters?: { min_duration_s?: number } }; pose: { detection_rate: number; supplemented_rep_count?: number }; video: { duration_s: number; fps: number; camera_view: string }; warnings: (string | null)[] };
type Job = { id: string; status: "queued" | "processing" | "completed" | "failed"; result: Result | null; error: string | null };

const API = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const LIMIT = 100 * 1024 * 1024;
const cues: Record<string, string> = {
  insufficient_depth: "Xem lại độ sâu tại điểm đáy và đối chiếu với mục tiêu tập cùng biên độ phù hợp của bạn.",
  excessive_trunk_lean: "Xem lại độ ngả thân tại điểm đáy; tư thế có thể khác nhau theo kiểu squat và tải.",
};
const ruleNames: Record<string, string> = { insufficient_depth: "Góc gối tại đáy", excessive_trunk_lean: "Độ ngả thân tại đáy" };
const statusText = { queued: "Đang chờ xử lý", processing: "Đang phân tích video", completed: "Phân tích hoàn tất", failed: "Phân tích chưa thành công" };
const fmt = (n: number | null | undefined, suffix = "") => typeof n === "number" && Number.isFinite(n) ? `${n.toFixed(1)}${suffix}` : "—";
const time = (n: number) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, "0")}`;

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
  const [elapsedSec, setElapsedSec] = useState(0);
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
    if (!inFlight) {
      setElapsedSec(0);
      return;
    }
    const started = Date.now();
    const interval = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - started) / 1000));
    }, 1000);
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
    setUploading(true); setError(""); setConnectionError(false);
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
      setSelected(null);
      setJob(created);
    } catch (e) { setError(e instanceof TypeError ? "Mất kết nối khi gửi video. Tác vụ có thể đã được tạo; hãy kiểm tra backend trước khi gửi lại." : e instanceof Error ? e.message : "Có lỗi khi gửi video."); }
    finally { requestRef.current = false; setUploading(false); }
  }

  function selectRep(rep: Rep) {
    setSelected(rep.rep_id);
    if (videoRef.current) { videoRef.current.currentTime = rep.bottom_time_s; videoRef.current.focus(); }
  }
  function forgetLastAnalysis() {
    try { localStorage.removeItem("biomechanics:last-analysis"); } catch { /* Storage is optional. */ }
    setJob(null); setSelected(null); setError(""); setConnectionError(false);
  }
  function exportResult() {
    if (!job || job.status !== "completed" || !job.result) return;
    const payload = { exported_at: new Date().toISOString(), analysis_id: job.id, result: job.result };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `squat-analysis-${job.id}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function deleteAnalysis() {
    if (!job || deleting || !window.confirm("Xóa vĩnh viễn video và kết quả phân tích này khỏi backend?")) return;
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
  const activeStage = uploading ? 0 : job?.status === "queued" ? 0 : elapsedSec < 6 ? 1 : elapsedSec < 12 ? 2 : 3;
  const stageLabels = [
    "1. Tải & kiểm tra video",
    "2. Trích xuất 33 khớp MediaPipe",
    "3. Lọc tín hiệu & tách rep",
    "4. Đánh giá & ảnh điểm đáy",
  ];

  return <div className="shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark">B<span>.</span></span><div><strong>BIOMECHANICS</strong><small>COACH / PROJECT 3</small></div></div>
      <div className="side-label">KHÔNG GIAN TẬP LUYỆN</div>
      <div className="nav-active"><span className="nav-icon">◫</span> Phân tích động tác <span className="nav-dot" /></div>
      <div className="side-bottom"><span className="side-badge">BẢN THỬ NGHIỆM</span><p>Công cụ hỗ trợ quan sát chuyển động khi tập luyện.</p><div className="side-line" />SOICT · HUST</div>
    </aside>
    <main>
      <header className="topbar"><span>WORKSPACE <b>/</b> PHÂN TÍCH</span><span className="top-right"><i /> MVP V1</span></header>
      <div className="content">
        <div className="heading"><div><div className="eyebrow"><span /> AI BIOMECHANICS COACH</div><h1>Hiểu chuyển động.<br/><em>Tập tốt hơn.</em></h1><p>Tải video squat lên để xem từng rep, số đo và những điểm cần chú ý.</p></div><div className="heading-tag"><div>SQUAT<br/><small>PHÂN TÍCH VIDEO</small></div></div></div>
        <div className="workspace">
          <section className="card upload-card"><div className="card-heading"><div><span className="overline">BẮT ĐẦU TẠI ĐÂY</span><h2>Video của bạn</h2></div><span className="pill">SQUAT</span></div>
            <p className="muted">Một góc quay rõ ràng giúp phân tích hữu ích hơn.</p>
            <input ref={inputRef} id="video-file" type="file" accept=".mp4,.mov,video/mp4,video/quicktime" onChange={e => { chooseFile(e.target.files?.[0] || null); e.target.value = ""; }} disabled={!!busy} className="file-input" />
            <label htmlFor="video-file" className={`dropzone ${busy ? "disabled" : ""}`} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (!busy) chooseFile(e.dataTransfer.files[0] || null); }}>
              <span className="upload-icon" aria-hidden="true">▣</span><strong>{file ? file.name : "Chọn video để phân tích"}</strong><span>{file ? `${(file.size / 1024 / 1024).toFixed(1)} MiB · Chọn lại video` : "hoặc kéo và thả vào đây"}</span><small>MP4 hoặc MOV · tối đa 100 MiB</small>
            </label>
            <label className="field-label" htmlFor="camera">Góc quay của video</label>
            <div className="select-wrap"><select id="camera" value={view} onChange={e => setView(e.target.value)} disabled={!!busy}><option value="side_90deg">Nhìn từ bên hông (khuyến nghị)</option><option value="front_0deg">Nhìn từ phía trước</option><option value="unknown">Không chắc chắn</option></select></div>
            <p className="field-hint">Các số đo hiện hỗ trợ góc quay bên hông; lựa chọn của bạn chưa được xác minh tự động.</p>
            <label className="field-label" htmlFor="count-mode">Tốc độ đếm rep</label>
            <div className="select-wrap"><select id="count-mode" value={countMode} onChange={e => setCountMode(e.target.value)} disabled={!!busy}><option value="standard">Mặc định · từ 1,0 giây</option><option value="fast">Nhanh hơn · từ 0,8 giây (thử nghiệm)</option></select></div>
            <p className="field-hint">Chế độ nhanh có thể phát hiện thêm rep nhưng cũng có thể đếm nhầm. Hãy đối chiếu với video.</p>
            <label className="field-label" htmlFor="bilateral-supplement">
              <input id="bilateral-supplement" type="checkbox" checked={bilateralSupplement} onChange={e => setBilateralSupplement(e.target.checked)} disabled={!!busy} style={{ marginRight: "8px" }} />
              Bổ sung rep hai bên (thử nghiệm)
            </label>
            <p className="field-hint">Chỉ bổ sung các rep rõ nét từ bên còn lại khi cả hai bên đủ dữ liệu; vẫn cần đối chiếu với video.</p>
            <button className="primary" type="button" onClick={submit} disabled={!file || !!busy}>{restoring ? "Đang khôi phục tác vụ..." : uploading ? "Đang tải video lên..." : busy ? "Đang xử lý..." : "Phân tích video"}</button>
            {error && <p className="message error" role="alert">{error}</p>}
            {job && <div className={`job-status ${job.status}`} role="status"><span className="status-dot"/><div><strong>{deleting ? "Đang xóa dữ liệu..." : statusText[job.status]}{(job.status === "queued" || job.status === "processing") ? ` (${elapsedSec}s)` : ""}</strong><p>{job.status === "queued" ? "Video đã được đưa vào hàng đợi." : job.status === "processing" ? "Đang trích xuất chuyển động và đánh giá từng rep." : job.status === "failed" ? job.error === "interrupted" ? "Tác vụ bị gián đoạn do backend khởi động lại. Hãy tải lại video." : "Hãy kiểm tra backend và model pose, rồi thử lại." : "Bạn có thể xem kết quả bên cạnh."}</p>{connectionError && <p>Đang mất kết nối; hệ thống sẽ tự thử lại.</p>}{!busy && <div className="job-actions"><button type="button" className="forget" onClick={forgetLastAnalysis}>Ẩn trên trình duyệt</button><button type="button" className="forget delete-action" onClick={deleteAnalysis}>Xóa video và kết quả</button></div>}</div></div>}
          </section>
          <section className="card results-card"><div className="card-heading"><div><span className="overline">KẾT QUẢ PHÂN TÍCH</span><h2>{result ? "Xem lại chuyển động" : inFlight ? "Đang xử lý video" : "Góc nhìn của bạn"}</h2></div>{result ? <button type="button" className="export-result" onClick={exportResult}>Tải báo cáo JSON</button> : <span className="result-index">{inFlight ? `${elapsedSec}s` : "SQUAT"}</span>}</div>
            {inFlight ? <div className="processing-panel" aria-live="polite">
              <div className="processing-hero"><div className="spinner-ring" aria-hidden="true" /><div><strong>{uploading ? "Đang tải video lên máy chủ..." : job?.status === "queued" ? "Video đã vào hàng đợi xử lý..." : "Đang chạy MediaPipe Pose & phân đoạn rep..."}</strong><p>Xử lý tuần tự trên CPU (~14 FPS). Video 6–20 giây thường mất 12–40 giây.</p></div><span className="elapsed-pill">Đã chạy {elapsedSec}s</span></div>
              <div className="stage-list">{stageLabels.map((label, idx) => <div key={label} className={`stage-item ${idx < activeStage ? "done" : idx === activeStage ? "active" : ""}`}><span className="stage-dot" /><span>{label}</span></div>)}</div>
              <div className="skeleton-shimmer skeleton-video" />
              <div className="skeleton-meta"><div className="skeleton-shimmer skeleton-stat" /><div className="skeleton-shimmer skeleton-stat" /><div className="skeleton-shimmer skeleton-stat" /></div>
              <div className="skeleton-shimmer skeleton-rep" />
            </div> : !result ? <div className="empty"><div className="empty-symbol" aria-hidden="true"><svg viewBox="0 0 150 150" fill="none"><circle cx="75" cy="75" r="63" stroke="currentColor" strokeDasharray="4 7"/><circle cx="75" cy="75" r="46" stroke="currentColor" opacity=".25"/><circle cx="72" cy="35" r="8" fill="currentColor"/><path d="M72 47 L64 70 L91 77 M64 70 L48 91 L31 99 M91 77 L96 101 L116 106 M66 57 L89 61 L105 52" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/><circle cx="64" cy="70" r="5" fill="#d8f370"/><circle cx="91" cy="77" r="5" fill="#d8f370"/></svg></div><h3>Mỗi rep đều có câu chuyện.</h3><p>Tải video lên để xem các rep được phát hiện, số đo và thời điểm cần xem lại.</p><div className="empty-tags"><span>VIDEO GỐC</span><span>PHÂN ĐOẠN REP</span><span>GÓC CHUYỂN ĐỘNG</span></div></div> : <div className="results">
              <div className="video-wrap"><video ref={videoRef} controls preload="metadata" src={`${API}/api/v1/analyses/${job?.id}/video`}>Trình duyệt không hỗ trợ phát video.</video></div>
              <div className="result-meta"><div><span>REP ĐƯỢC PHÁT HIỆN</span><strong>{result.detected_rep_count}</strong></div><div><span>THỜI LƯỢNG</span><strong>{fmt(result.video.duration_s, "s")}</strong></div><div><span>NHẬN DIỆN POSE</span><strong>{fmt(result.pose.detection_rate * 100, "%")}</strong></div></div>
              {result.config?.parameters?.min_duration_s !== undefined && <p className="field-hint result-mode">Ngưỡng thời lượng đã dùng: {fmt(result.config.parameters.min_duration_s, " giây")} {result.config.count_mode === "fast" ? "· chế độ nhanh thử nghiệm" : ""}{result.config.bilateral_supplement ? " · bật bổ sung hai bên (thử nghiệm)" : ""}</p>}
              {!!result.pose.supplemented_rep_count && <p className="message caution">Đã bổ sung {result.pose.supplemented_rep_count} rep từ bên còn lại (thử nghiệm). Hãy kiểm tra lại trên video gốc.</p>}
              {result.coverage.status === "partial" && <p className="message caution">Video chỉ được phân tích một phần ({result.coverage.missing_frames} frame thiếu hoặc không hợp lệ; một số đoạn ngắn cũng có thể bị bỏ qua). Kết quả có thể chưa đầy đủ.</p>}
              {!!result.coverage.low_visibility_frames && <p className="message caution">Có {result.coverage.low_visibility_frames} frame với điểm khớp quan sát kém; kết quả có thể không đáng tin cậy.</p>}
              {!!result.coverage.out_of_frame_frames && <p className="message caution">Có {result.coverage.out_of_frame_frames} frame với khớp cần thiết nằm ngoài ảnh; các rep chịu ảnh hưởng không được đánh giá.</p>}
              {result.video.camera_view !== "side_90deg" && <p className="message caution">Góc quay đã chọn chưa hỗ trợ đánh giá các số đo bên hông.</p>}
              {result.video.fps < 30 && <p className="message caution">Video có {fmt(result.video.fps)} FPS, thấp hơn mức khuyến nghị 30 FPS.</p>}
              {result.outcome === "no_reps_detected" && <p className="message caution">Không phát hiện rep trong dữ liệu phân tích. Điều này không khẳng định video không có rep.</p>}
              {result.outcome === "insufficient_data" && <p className="message caution">Không đủ dữ liệu để phân tích. Hãy thử video có đủ cơ thể và ánh sáng rõ hơn.</p>}
              {!!result.coverage.short_motion_candidates?.length && <div className="message caution"><strong>Có chuyển động ngắn cần xem lại</strong><p>Hệ thống đã loại các đoạn này vì thời lượng dưới ngưỡng. Chúng có thể là rep nhanh hoặc nhiễu và chưa được tính vào kết quả.</p><div className="candidate-links">{result.coverage.short_motion_candidates.map(candidate => <button type="button" key={candidate.bottom_frame} onClick={() => { if (videoRef.current) { videoRef.current.currentTime = candidate.bottom_time_s; videoRef.current.focus(); } }}>Xem tại {fmt(candidate.bottom_time_s, "s")} (dài {fmt(candidate.duration_s, "s")})</button>)}</div></div>}
              {result.reps.length > 0 && activeRep && <><div className="section-title"><div><span className="overline">CHI TIẾT</span><h3>Các rep phát hiện ({result.reps.length})</h3></div><span>Chọn rep để xem & tua đến đáy</span></div><div className="rep-tabs" role="tablist">{result.reps.map(rep => <button type="button" role="tab" aria-selected={activeRep.rep_id === rep.rep_id} className={`rep-tab ${activeRep.rep_id === rep.rep_id ? "active" : ""}`} key={rep.rep_id} onClick={() => selectRep(rep)}><span>Rep {String(rep.rep_id).padStart(2, "0")}</span><small>{time(rep.bottom_time_s)}</small></button>)}</div><div className="reps"><article className="rep selected" key={activeRep.rep_id}><button type="button" className="rep-header" onClick={() => selectRep(activeRep)}><span className="rep-number">{String(activeRep.rep_id).padStart(2, "0")}</span><span><strong>Rep {activeRep.rep_id}</strong><small>Điểm đáy · {time(activeRep.bottom_time_s)}{activeRep.supplemented ? ` · Bổ sung (${activeRep.source_side === "left" ? "trái" : "phải"})` : ""}{activeRep.quality_status && activeRep.quality_status !== "no_low_visibility_detected" ? " · Cần xem lại" : ""}</small></span><span className="seek">Tua đến đáy</span></button><div className="measurements"><span>Góc gối ở đáy <b>{fmt(activeRep.assessment.find(r => r.rule_id === "insufficient_depth")?.measured_value, "°")}</b></span><span>Độ ngả thân ở đáy <b>{fmt(activeRep.assessment.find(r => r.rule_id === "excessive_trunk_lean")?.measured_value, "°")}</b></span></div>{activeRep.has_snapshot && job?.id && <div style={{ marginTop: "10px" }}><img src={`${API}/api/v1/analyses/${job.id}/reps/${activeRep.rep_id}/snapshot`} alt={`Ảnh điểm đáy Rep ${activeRep.rep_id}`} onError={e => { e.currentTarget.style.display = "none"; }} style={{ width: "100%", maxHeight: "230px", objectFit: "contain", borderRadius: "10px", background: "#111618" }} /></div>}{typeof activeRep.eccentric_duration_s === "number" && typeof activeRep.concentric_duration_s === "number" && <div className="tempo"><strong>Thời gian từng pha</strong><div className="tempo-values"><span>Hạ xuống <b>{fmt(activeRep.eccentric_duration_s, "s")}</b></span><span>Đứng lên <b>{fmt(activeRep.concentric_duration_s, "s")}</b></span><span>Dừng gần đáy <b>{fmt(activeRep.pause_duration_s, "s")}</b></span></div><small>Thời gian gần đáy có thể trùng với pha hạ và đứng lên; không cộng thêm vào tổng.</small></div>}<div className="rules">{activeRep.assessment.map(rule => <div className="rule" key={rule.rule_id}><div className="rule-title"><strong>{ruleNames[rule.rule_id] || rule.name}</strong><span className={`rule-status ${rule.status}`}>{rule.status === "finding" ? "Vượt ngưỡng thử nghiệm" : rule.status === "within_threshold" ? "Trong ngưỡng thử nghiệm" : "Chưa đủ dữ liệu"}</span></div>{rule.measured_value !== null && <p>Số đo {fmt(rule.measured_value, "°")} · Ngưỡng so sánh {fmt(rule.benchmark_value, "°")}</p>}{rule.status === "finding" && cues[rule.rule_id] && <p className="cue">{cues[rule.rule_id]}</p>}{rule.status === "insufficient_data" && <p>Chưa thể đánh giá quy tắc này từ góc quay hoặc chất lượng pose hiện tại.</p>}</div>)}</div></article></div></>}
              <p className="disclaimer">Các ngưỡng đang trong giai đoạn thử nghiệm; kết quả chỉ hỗ trợ tham khảo, không phải chẩn đoán y khoa. Số rep có thể bị bỏ sót. Mốc thời gian được tính theo FPS danh nghĩa và có thể lệch trên một số video.</p>
            </div>}
          </section>
        </div>
        <section className="guide"><div><span className="overline">TRƯỚC KHI BẮT ĐẦU</span><h2>Quay đúng, nhìn rõ hơn.</h2><p>Chuẩn bị video đơn giản để hệ thống quan sát được chuyển động của bạn.</p></div><div className="guide-item"><span>◉</span><strong>Chọn góc bên hông</strong><p>Đặt camera ngang hông, cách khoảng 2–3 m.</p></div><div className="guide-item"><span>▣</span><strong>Giữ trọn cơ thể</strong><p>Đảm bảo đầu và bàn chân đều nằm trong khung hình.</p></div><div className="guide-item"><span>◷</span><strong>Giữ khung hình ổn định</strong><p>Đủ sáng, tránh che khuất; nên quay từ 30 FPS.</p></div></section>
        <footer><span>BIOMECHANICS COACH <b>·</b> PROJECT 3</span><span>Video lưu trên máy chạy backend, chưa tự động xóa. Trình duyệt lưu ID tác vụ gần nhất.</span></footer>
      </div>
    </main>
  </div>;
}
