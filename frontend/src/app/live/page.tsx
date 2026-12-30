"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppShell, type AppLang } from "../../components/AppShell";
import { apiFetch } from "../../lib/auth";

type LiveRepRecord = {
  rep: number;
  minKnee: number;
  maxTrunk: number;
  goodDepth: boolean;
};

const WASM_ROOT = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

function angle2D(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }): number {
  const ux = a.x - b.x;
  const uy = a.y - b.y;
  const vx = c.x - b.x;
  const vy = c.y - b.y;
  const mag = Math.hypot(ux, uy) * Math.hypot(vx, vy);
  if (mag < 1e-6) return 180;
  const cos = Math.max(-1, Math.min(1, (ux * vx + uy * vy) / mag));
  return (Math.acos(cos) * 180) / Math.PI;
}

function trunkLeanDeg(shoulder: { x: number; y: number }, hip: { x: number; y: number }): number {
  const dx = shoulder.x - hip.x;
  const dy = shoulder.y - hip.y;
  const mag = Math.hypot(dx, dy);
  if (mag < 1e-6) return 0;
  // Vertical upward vector is (0, -1)
  const cos = Math.max(-1, Math.min(1, -dy / mag));
  return (Math.acos(cos) * 180) / Math.PI;
}

function speakVi(text: string, enabled: boolean) {
  if (!enabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "vi-VN";
    utter.rate = 1.05;
    window.speechSynthesis.speak(utter);
  } catch {}
}

function LiveMirrorContent({ lang }: { lang: AppLang }) {
  const isEn = lang === "en";
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const landmarkerRef = useRef<any>(null);
  const rafRef = useRef<number>(0);
  const runningRef = useRef(false);
  const lastVideoTsRef = useRef(0);
  const lastUiSyncRef = useRef(0);

  // Realtime smoothed, standing-first FSM state kept in ref for 30+ FPS responsiveness
  const fsmRef = useRef({
    stage: "waiting" as "waiting" | "standing" | "down",
    standFrames: 0,
    downFrames: 0,
    upFrames: 0,
    downStartedAt: 0,
    lastRepAt: 0,
    smoothKnee: null as number | null,
    smoothTrunk: null as number | null,
    lastPoseAt: 0,
    minKnee: 180,
    trunkAtBottom: 0,
    repCount: 0,
  });

  const [status, setStatus] = useState<"idle" | "loading" | "running" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [voiceOn, setVoiceOn] = useState(true);
  const [recordVideo, setRecordVideo] = useState(true);
  const voiceRef = useRef(true);
  const recordVideoRef = useRef(true);
  const [liveKnee, setLiveKnee] = useState<number | null>(null);
  const [liveTrunk, setLiveTrunk] = useState<number | null>(null);
  const [liveCue, setLiveCue] = useState("Đứng ngang hông cách camera 2–3 mét rồi bấm Bắt đầu.");
  const [reps, setReps] = useState<LiveRepRecord[]>([]);
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const startedAtRef = useRef<number>(0);
  const repsRef = useRef<LiveRepRecord[]>([]);

  useEffect(() => {
    if (status !== "running") {
      setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => {
      if (startedAtRef.current) {
        setElapsedSec(Math.floor((Date.now() - startedAtRef.current) / 1000));
      }
    }, 500);
    return () => clearInterval(timer);
  }, [status]);

  function resetSession() {
    fsmRef.current = {
      stage: "waiting",
      standFrames: 0,
      downFrames: 0,
      upFrames: 0,
      downStartedAt: 0,
      lastRepAt: 0,
      smoothKnee: null,
      smoothTrunk: null,
      lastPoseAt: 0,
      minKnee: 180,
      trunkAtBottom: 0,
      repCount: 0,
    };
    setReps([]);
    setSavedId(null);
    if (status === "running") {
      startedAtRef.current = Date.now();
      setElapsedSec(0);
    }
  }

  function fmtClock(sec: number): string {
    const m = String(Math.floor(sec / 60)).padStart(2, "0");
    const s = String(sec % 60).padStart(2, "0");
    return `${m}:${s}`;
  }

  useEffect(() => {
    repsRef.current = reps;
  }, [reps]);

  useEffect(() => {
    voiceRef.current = voiceOn;
  }, [voiceOn]);

  useEffect(() => {
    recordVideoRef.current = recordVideo;
  }, [recordVideo]);

  const stopRecorderAndGetBlob = useCallback((): Promise<Blob | null> => {
    return new Promise((resolve) => {
      const rec = recorderRef.current;
      if (!rec || rec.state === "inactive") {
        recorderRef.current = null;
        if (chunksRef.current.length > 0) {
          const blob = new Blob(chunksRef.current, { type: chunksRef.current[0].type || "video/webm" });
          chunksRef.current = [];
          resolve(blob.size > 0 ? blob : null);
        } else {
          resolve(null);
        }
        return;
      }
      rec.onstop = () => {
        const mime = rec.mimeType || chunksRef.current[0]?.type || "video/webm";
        const blob = new Blob(chunksRef.current, { type: mime });
        chunksRef.current = [];
        recorderRef.current = null;
        resolve(blob.size > 0 ? blob : null);
      };
      try {
        rec.stop();
      } catch {
        recorderRef.current = null;
        resolve(null);
      }
    });
  }, []);

  const stopMirror = useCallback(
    async (saveToHistory = false) => {
      runningRef.current = false;
      cancelAnimationFrame(rafRef.current);
      const recordedBlob = await stopRecorderAndGetBlob();
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
      if (canvasRef.current) {
        const ctx = canvasRef.current.getContext("2d");
        ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      }
      setStatus("idle");
      setLiveKnee(null);
      setLiveTrunk(null);

      const recorded = [...repsRef.current].reverse(); // chronological order
      if (!saveToHistory) {
        setLiveCue("Đã kết thúc gương tập. Bạn có thể xem lại tổng kết buổi tập bên phải.");
        return;
      }

      // Full video analysis path (identical to Studio Video Analysis!)
      if (recordVideoRef.current && recordedBlob && recordedBlob.size > 4096) {
        setSaving(true);
        setErrorMsg(null);
        setLiveCue(
          isEn
            ? "Uploading recorded clip for full MediaPipe Heavy Studio analysis..."
            : "Đang gửi video gương tập lên bộ phân tích MediaPipe Heavy...",
        );
        try {
          const isMp4 = recordedBlob.type.includes("mp4");
          const ext = isMp4 ? "mp4" : "webm";
          const now = new Date();
          const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}_${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}`;
          const fileObj = new File([recordedBlob], `guong_live_${stamp}.${ext}`, {
            type: isMp4 ? "video/mp4" : "video/webm",
          });
          const form = new FormData();
          form.append("file", fileObj);
          form.append("exercise_id", "squat");
          form.append("camera_view", "side_90deg");
          form.append("count_mode", "standard");
          form.append("bilateral_supplement", "true");

          const res = await apiFetch("/api/v1/analyses", {
            method: "POST",
            body: form,
          });
          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(typeof errData.detail === "string" ? errData.detail : "Không thể gửi video Gương Live để phân tích.");
          }
          const created = await res.json();
          router.push(`/studio?id=${created.id}`);
          return;
        } catch (err) {
          // If full video upload failed but we have live reps, fall through to save angles-only session
          if (recorded.length === 0) {
            setErrorMsg(err instanceof Error ? err.message : "Lỗi gửi video phân tích.");
            setSaving(false);
            return;
          }
        }
      }

      // Angles-only privacy fallback when recording is turned off or unavailable
      if (recorded.length > 0) {
        setSaving(true);
        setLiveCue("Đang lưu kết quả buổi tập vào Nhật ký...");
        try {
          const dur = startedAtRef.current ? (Date.now() - startedAtRef.current) / 1000 : recorded.length * 3;
          const res = await apiFetch("/api/v1/analyses/live-session", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              duration_s: Math.round(dur * 10) / 10,
              reps: recorded.map((r) => ({
                min_knee_angle: r.minKnee,
                trunk_lean_at_bottom: r.maxTrunk,
              })),
            }),
          });
          if (!res.ok) throw new Error("Không thể lưu buổi tập Live.");
          const data = await res.json();
          setSavedId(data.id);
          setLiveCue(`Đã lưu ${recorded.length} rep vào Lịch sử luyện tập! Bạn có thể mở xem cùng HLV AI 3D.`);
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : "Không thể lưu buổi tập Live.");
          setLiveCue("Đã kết thúc buổi tập (chưa lưu được lên máy chủ).");
        } finally {
          setSaving(false);
        }
      } else {
        setLiveCue("Đã kết thúc gương tập. Bạn có thể xem lại tổng kết buổi tập bên phải.");
      }
    },
    [isEn, router, stopRecorderAndGetBlob],
  );

  useEffect(() => {
    return () => {
      runningRef.current = false;
      cancelAnimationFrame(rafRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  async function startMirror() {
    setErrorMsg(null);
    setSavedId(null);
    setStatus("loading");
    setLiveCue("Đang khởi tạo MediaPipe Pose WebAssembly và mở webcam...");
    fsmRef.current = {
      stage: "waiting",
      standFrames: 0,
      downFrames: 0,
      upFrames: 0,
      downStartedAt: 0,
      lastRepAt: 0,
      smoothKnee: null,
      smoothTrunk: null,
      lastPoseAt: 0,
      minKnee: 180,
      trunkAtBottom: 0,
      repCount: 0,
    };
    startedAtRef.current = Date.now();
    setReps([]);

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Trình duyệt không hỗ trợ truy cập Webcam.");
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 960 }, height: { ideal: 540 }, facingMode: "user" },
        audio: false,
      });
      streamRef.current = stream;

      const video = videoRef.current;
      if (!video) throw new Error("Không tìm thấy khung video.");
      video.srcObject = stream;
      await video.play();

      // Start local MediaRecorder (prefer VP8/WebM for reliable OpenCV decoding on backend)
      chunksRef.current = [];
      if (recordVideoRef.current && typeof MediaRecorder !== "undefined") {
        const candidates = ["video/webm;codecs=vp8", "video/webm;codecs=vp9", "video/webm", "video/mp4"];
        const chosen = candidates.find((m) => MediaRecorder.isTypeSupported(m));
        try {
          const rec = chosen ? new MediaRecorder(stream, { mimeType: chosen }) : new MediaRecorder(stream);
          rec.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
          };
          rec.start(500);
          recorderRef.current = rec;
        } catch {
          recorderRef.current = null;
        }
      }

      if (!landmarkerRef.current) {
        const vision = await import("@mediapipe/tasks-vision");
        const fileset = await vision.FilesetResolver.forVisionTasks(WASM_ROOT);
        try {
          landmarkerRef.current = await vision.PoseLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
            runningMode: "VIDEO",
            numPoses: 1,
            minPoseDetectionConfidence: 0.5,
            minPosePresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          });
        } catch {
          // Automatic CPU fallback for laptops with WebGL/GPU delegate issues
          landmarkerRef.current = await vision.PoseLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: MODEL_URL, delegate: "CPU" },
            runningMode: "VIDEO",
            numPoses: 1,
            minPoseDetectionConfidence: 0.5,
            minPosePresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          });
        }
      }

      runningRef.current = true;
      setStatus("running");
      setLiveCue("Đứng thẳng ngang hông (90°) trong khung hình để bắt đầu đếm rep.");
      speakVi("Sẵn sàng tập Squat", voiceRef.current);

      const drawBadge = (ctx: CanvasRenderingContext2D, x: number, y: number, text: string, accent: string) => {
        ctx.font = "700 13px Manrope, system-ui, sans-serif";
        const padX = 8;
        const w = ctx.measureText(text).width + padX * 2;
        const h = 24;
        const bx = Math.max(8, Math.min(ctx.canvas.width - w - 8, x));
        const by = Math.max(8, Math.min(ctx.canvas.height - h - 8, y));
        ctx.fillStyle = "rgba(6, 18, 14, 0.82)";
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(bx, by, w, h, 7);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#f2faf5";
        ctx.fillText(text, bx + padX, by + 16);
      };

      const loop = () => {
        if (!runningRef.current) return;
        const v = videoRef.current;
        const c = canvasRef.current;
        const lm = landmarkerRef.current;
        if (!v || !c || !lm || v.readyState < 2 || v.videoWidth === 0 || v.videoHeight === 0) {
          rafRef.current = requestAnimationFrame(loop);
          return;
        }
        if (c.width !== v.videoWidth || c.height !== v.videoHeight) {
          c.width = v.videoWidth;
          c.height = v.videoHeight;
        }
        const ctx = c.getContext("2d");
        if (!ctx) return;

        const nowMs = performance.now();
        const ts = Math.max(Math.round(nowMs), lastVideoTsRef.current + 1);
        lastVideoTsRef.current = ts;

        let res: any = null;
        try {
          res = lm.detectForVideo(v, ts);
        } catch {
          rafRef.current = requestAnimationFrame(loop);
          return;
        }

        ctx.clearRect(0, 0, c.width, c.height);

        const pose = res?.landmarks?.[0];
        if (pose && pose.length >= 29) {
          // Choose clearer side (left: 11,23,25,27 vs right: 12,24,26,28)
          const leftVis = (pose[11].visibility ?? 0) + (pose[23].visibility ?? 0) + (pose[25].visibility ?? 0) + (pose[27].visibility ?? 0);
          const rightVis = (pose[12].visibility ?? 0) + (pose[24].visibility ?? 0) + (pose[26].visibility ?? 0) + (pose[28].visibility ?? 0);
          const idx = rightVis > leftVis ? [12, 24, 26, 28] : [11, 23, 25, 27];
          const rawPts = idx.map((i) => pose[i]);
          const minVis = Math.min(...rawPts.map((p) => p.visibility ?? 0));
          const inFrame = rawPts.every((p) => p.x >= 0.01 && p.x <= 0.99 && p.y >= 0.01 && p.y <= 0.99);

          if (minVis >= 0.45 && inFrame) {
            // Convert normalized coords to mirrored pixel space so angles are aspect-ratio exact
            // AND canvas text labels remain readable (not mirrored backwards)!
            const pxPts = rawPts.map((p) => ({
              x: (1 - p.x) * c.width,
              y: p.y * c.height,
            }));

            const rawKnee = angle2D(pxPts[1], pxPts[2], pxPts[3]);
            const rawTrunk = trunkLeanDeg(pxPts[0], pxPts[1]);

            const fsm = fsmRef.current;
            const alpha = 0.35;
            if (fsm.smoothKnee === null || nowMs - fsm.lastPoseAt > 600) {
              fsm.smoothKnee = rawKnee;
              fsm.smoothTrunk = rawTrunk;
            } else {
              fsm.smoothKnee = alpha * rawKnee + (1 - alpha) * fsm.smoothKnee;
              fsm.smoothTrunk = alpha * rawTrunk + (1 - alpha) * (fsm.smoothTrunk ?? rawTrunk);
            }
            fsm.lastPoseAt = nowMs;

            const knee = fsm.smoothKnee;
            const trunk = fsm.smoothTrunk ?? rawTrunk;

            // Throttle React state updates to ~8 Hz to keep main thread buttery smooth
            if (nowMs - lastUiSyncRef.current >= 120) {
              lastUiSyncRef.current = nowMs;
              setLiveKnee(knee);
              setLiveTrunk(trunk);
            }

            // Draw pixel-perfect skeleton chain on mirrored pixel coordinates
            const trunkWarn = trunk > 45;
            const kneeDeep = knee <= 100;
            ctx.lineWidth = 5;
            ctx.lineCap = "round";

            ctx.strokeStyle = trunkWarn ? "#f59e0b" : "#84cc16";
            ctx.beginPath();
            ctx.moveTo(pxPts[0].x, pxPts[0].y);
            ctx.lineTo(pxPts[1].x, pxPts[1].y);
            ctx.stroke();

            ctx.strokeStyle = kneeDeep ? "#4ade80" : "#d8f370";
            ctx.beginPath();
            ctx.moveTo(pxPts[1].x, pxPts[1].y);
            ctx.lineTo(pxPts[2].x, pxPts[2].y);
            ctx.lineTo(pxPts[3].x, pxPts[3].y);
            ctx.stroke();

            for (const p of pxPts) {
              ctx.beginPath();
              ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
              ctx.fillStyle = "#ffffff";
              ctx.fill();
              ctx.lineWidth = 3;
              ctx.strokeStyle = "#132f25";
              ctx.stroke();
            }

            // Readable live angle pills right next to knee and hip
            drawBadge(ctx, pxPts[2].x + 14, pxPts[2].y - 12, `Gối ${Math.round(knee)}°`, kneeDeep ? "#4ade80" : "#d8f370");
            drawBadge(ctx, pxPts[1].x + 14, pxPts[1].y - 12, `Thân ${Math.round(trunk)}°`, trunkWarn ? "#f59e0b" : "#84cc16");

            // Standing-first, debounced Squat FSM (prevents MediaPipe Lite jitter false reps)
            if (fsm.stage === "waiting") {
              if (knee >= 155) {
                fsm.standFrames += 1;
                if (fsm.standFrames >= 3) {
                  fsm.stage = "standing";
                  fsm.standFrames = 0;
                  setLiveCue("Đã sẵn sàng! Hạ hông chậm xuống để bắt đầu Rep 1.");
                }
              } else {
                fsm.standFrames = 0;
              }
            } else if (fsm.stage === "standing") {
              if (knee < 130) {
                fsm.downFrames += 1;
                if (fsm.downFrames >= 3) {
                  fsm.stage = "down";
                  fsm.downFrames = 0;
                  fsm.upFrames = 0;
                  fsm.downStartedAt = nowMs;
                  fsm.minKnee = knee;
                  fsm.trunkAtBottom = trunk;
                  setLiveCue(trunkWarn ? "Giữ ngực mở, đừng đổ thân quá nhiều!" : "Tốt lắm, hạ hông chậm có kiểm soát...");
                }
              } else {
                fsm.downFrames = 0;
              }
            } else if (fsm.stage === "down") {
              if (knee < fsm.minKnee) {
                fsm.minKnee = knee;
                fsm.trunkAtBottom = trunk;
              }
              if (knee >= 155) {
                fsm.upFrames += 1;
                if (fsm.upFrames >= 2) {
                  const repDurMs = nowMs - fsm.downStartedAt;
                  const cooldownOk = nowMs - fsm.lastRepAt >= 500;
                  fsm.stage = "standing";
                  fsm.upFrames = 0;
                  if (repDurMs >= 750 && fsm.minKnee <= 140 && cooldownOk) {
                    fsm.lastRepAt = nowMs;
                    fsm.repCount += 1;
                    const goodDepth = fsm.minKnee <= 102;
                    const record: LiveRepRecord = {
                      rep: fsm.repCount,
                      minKnee: Math.round(fsm.minKnee * 10) / 10,
                      maxTrunk: Math.round(fsm.trunkAtBottom * 10) / 10,
                      goodDepth,
                    };
                    setReps((prev) => [record, ...prev]);
                    const msg = goodDepth
                      ? `Tốt lắm! Rep #${fsm.repCount} đạt độ sâu chuẩn (${record.minKnee}°).`
                      : `Rep #${fsm.repCount} hơi nông (${record.minKnee}°), lần sau xuống sâu thêm chút nhé.`;
                    setLiveCue(msg);
                    speakVi(goodDepth ? `Tốt lắm, rep số ${fsm.repCount}` : `Rep ${fsm.repCount}, xuống sâu hơn chút`, voiceRef.current);
                  }
                }
              } else {
                fsm.upFrames = 0;
              }
            }
          } else if (nowMs - lastUiSyncRef.current >= 300) {
            lastUiSyncRef.current = nowMs;
            setLiveCue("Hãy đứng lùi ra 2–3m để camera thấy rõ trọn vai, hông, gối và cổ chân.");
          }
        }
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch (err) {
      stopMirror();
      setStatus("error");
      setErrorMsg(err instanceof Error ? err.message : "Không thể mở webcam hoặc tải MediaPipe.");
    }
  }

  const goodReps = reps.filter((r) => r.goodDepth).length;
  const goodPct = reps.length > 0 ? Math.round((goodReps / reps.length) * 100) : 0;

  return (
    <div className="v2-page-stack v2-stack-tight">
      <div className="v2-page-head">
        <div>
          <h1>{isEn ? "Live Webcam Mirror" : "Gương tập trực tiếp"}</h1>
          <p>
            {isEn
              ? "Real-time 33-joint Squat counter running 100% locally in your browser."
              : "Đếm rep và đo góc khớp thời gian thực 100% cục bộ trên trình duyệt — không gửi hình ảnh ra ngoài."}
          </p>
        </div>
        <div className="v2-head-actions">
          <button
            type="button"
            className="app-btn-ghost live-voice-btn"
            disabled={status === "running"}
            onClick={() => setRecordVideo((v) => !v)}
            title={
              isEn
                ? "Record locally to run full MediaPipe Heavy Studio analysis when finished"
                : "Ghi hình cục bộ để phân tích đầy đủ 33 khớp, ảnh đáy & HLV AI sau khi tập"
            }
          >
            <span>
              {isEn
                ? `Full Video Analysis: ${recordVideo ? "ON" : "OFF"}`
                : `Ghi hình phân tích sâu: ${recordVideo ? "BẬT" : "TẮT"}`}
            </span>
          </button>

          <button type="button" className="app-btn-ghost live-voice-btn" onClick={() => setVoiceOn((v) => !v)}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              {voiceOn ? (
                <>
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                  <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                </>
              ) : (
                <line x1="23" y1="9" x2="17" y2="15" />
              )}
            </svg>
            <span>{isEn ? `Voice: ${voiceOn ? "ON" : "OFF"}` : `Giọng nhắc: ${voiceOn ? "BẬT" : "TẮT"}`}</span>
          </button>

          {reps.length > 0 && (
            <button type="button" className="app-btn-ghost" disabled={saving} onClick={resetSession}>
              {isEn ? "Reset" : "Đặt lại"}
            </button>
          )}

          {status === "running" ? (
            <button
              type="button"
              className="app-btn-primary"
              disabled={saving}
              onClick={() => stopMirror(recordVideo || reps.length > 0)}
            >
              {saving
                ? isEn
                  ? "Analyzing..."
                  : "Đang gửi phân tích..."
                : recordVideo
                ? isEn
                  ? `■ Finish & Analyze (${reps.length} reps)`
                  : `■ Kết thúc & Phân tích (${reps.length} rep)`
                : reps.length > 0
                ? isEn
                  ? `■ Finish & Save (${reps.length})`
                  : `■ Kết thúc & Lưu (${reps.length} rep)`
                : isEn
                ? "■ Stop Webcam"
                : "■ Dừng Webcam"}
            </button>
          ) : (
            <button type="button" className="app-btn-primary" disabled={status === "loading"} onClick={startMirror}>
              {status === "loading" ? (isEn ? "Loading AI..." : "Đang tải mô hình...") : isEn ? "▶ Start Webcam" : "▶ Bắt đầu Webcam"}
            </button>
          )}
        </div>
      </div>

      {savedId && (
        <div className="v2-card live-saved-banner panel-enter">
          <span>
            ✓{" "}
            {isEn
              ? "Live workout saved to your Workout History (angles & reps only, zero video stored)."
              : "Đã lưu buổi tập Gương Live vào Lịch sử luyện tập (chỉ lưu góc & rep, không lưu hình ảnh)."}
          </span>
          <Link href={`/studio?id=${savedId}`} className="app-btn-primary">
            {isEn ? "Inspect with 3D AI Coach →" : "Mở xem với HLV AI 3D →"}
          </Link>
        </div>
      )}

      {errorMsg && (
        <div className="app-alert-error" role="alert">
          {errorMsg}
        </div>
      )}

      <section className="studio-grid">
        {/* Left: Webcam Viewfinder Stage */}
        <div className="card studio-stage live-stage-card">
          <div className="live-stage-box live-stage-pro">
            <video ref={videoRef} playsInline muted className="live-video-mirror" />
            <canvas ref={canvasRef} className="live-canvas-mirror" />

            {/* Floating Top HUD when running */}
            {status === "running" && (
              <div className="live-hud-top">
                <span className="live-hud-pill">
                  <i />
                  {isEn ? "LIVE TRACKING" : "ĐANG ĐO"} · {fmtClock(elapsedSec)}
                </span>
                <span className="live-hud-reps">
                  <b>{reps.length}</b> rep
                </span>
              </div>
            )}

            {/* Clean Interactive Idle Overlay */}
            {status !== "running" && (
              <div className="live-guide-overlay live-idle-pro">
                <div className="live-silhouette-box" aria-hidden="true">
                  <svg width="54" height="72" viewBox="0 0 64 86" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="34" cy="14" r="7" />
                    <path d="M32 22 25 46l18 7-5 24" />
                    <path d="M28 31 46 33" />
                    <path d="M32 77h12" />
                  </svg>
                </div>

                <h3>
                  {status === "loading"
                    ? isEn
                      ? "Initializing MediaPipe WebAssembly..."
                      : "Đang khởi động MediaPipe trên trình duyệt..."
                    : isEn
                    ? "Ready for Live Squat Coaching"
                    : "Sẵn sàng tập Squat trực tiếp"}
                </h3>

                <div className="live-setup-chips">
                  <span>1. {isEn ? "Stand 90° side-on" : "Đứng ngang hông 90°"}</span>
                  <span>2. {isEn ? "2–3m full body" : "Cách máy 2–3m trọn thân"}</span>
                  <span>3. {isEn ? "Good lighting" : "Đủ sáng, không khuất khớp"}</span>
                </div>

                <button
                  type="button"
                  className="app-btn-primary live-center-cta"
                  disabled={status === "loading"}
                  onClick={startMirror}
                >
                  {status === "loading"
                    ? isEn
                      ? "Loading model..."
                      : "Đang tải mô hình..."
                    : isEn
                    ? "▶ Turn On Webcam"
                    : "▶ Bật Webcam & Bắt đầu"}
                </button>
              </div>
            )}
          </div>

          {/* Live Feedback Bar (only shows dynamic cue while running or after saving) */}
          {status === "running" && (
            <div className="live-cue-banner live-cue-active">
              <span className="live-cue-dot" aria-hidden="true" />
              <span>{liveCue}</span>
            </div>
          )}
        </div>

        {/* Right: Real-Time Telemetry & Rep Feed */}
        <aside className="card studio-inspector live-tracker-card">
          <div className="live-tracker-head">
            <div>
              <div className="overline">{isEn ? "REAL-TIME TELEMETRY" : "THÔNG SỐ THỜI GIAN THỰC"}</div>
              <h3>{isEn ? "Session Tracker" : "Theo dõi buổi tập"}</h3>
            </div>
            <span className={`live-state-chip ${status === "running" ? "on" : ""}`}>
              {status === "running" ? (isEn ? "Active" : "Đang đo") : isEn ? "Standby" : "Chờ bật"}
            </span>
          </div>

          <div className="inspector-metrics">
            <div className="live-kpi-accent">
              <span>{isEn ? "TOTAL REPS" : "TỔNG REP"}</span>
              <strong>{reps.length}</strong>
            </div>
            <div>
              <span>{isEn ? "KNEE ANGLE" : "GÓC GỐI"}</span>
              <strong className={liveKnee != null && liveKnee <= 102 ? "kpi-ok" : ""}>
                {liveKnee != null ? `${liveKnee.toFixed(0)}°` : "—"}
              </strong>
            </div>
            <div>
              <span>{isEn ? "TRUNK LEAN" : "NGẢ THÂN"}</span>
              <strong className={liveTrunk != null && liveTrunk > 45 ? "kpi-warn" : ""}>
                {liveTrunk != null ? `${liveTrunk.toFixed(0)}°` : "—"}
              </strong>
            </div>
          </div>

          {/* Depth Target Progress Bar */}
          <div className="live-depth-meter">
            <div className="live-depth-top">
              <span>{isEn ? "Target depth met (≤ 102°)" : "Đạt độ sâu chuẩn (≤ 102°)"}</span>
              <b>
                {goodReps}/{reps.length} rep {reps.length > 0 ? `(${goodPct}%)` : ""}
              </b>
            </div>
            <div className="live-depth-track">
              <div className="live-depth-fill" style={{ width: `${goodPct}%` }} />
            </div>
          </div>

          {/* Rep List */}
          <div className="live-rep-section">
            <span className="live-rep-title">{isEn ? "RECORDED REPS" : "NHỊP ĐÃ GHI NHẬN"}</span>
            <div className="live-rep-list">
              {reps.length === 0 ? (
                <div className="live-empty-box">
                  <p>
                    {isEn
                      ? "Each completed squat will appear here with knee depth and trunk lean."
                      : "Mỗi rep Squat hoàn chỉnh sẽ tự động hiện tại đây kèm góc gối và độ ngả thân."}
                  </p>
                </div>
              ) : (
                reps.map((r) => (
                  <div key={r.rep} className="live-rep-row">
                    <strong>Rep #{r.rep}</strong>
                    <span>
                      {isEn ? "Knee" : "Gối"} <b>{r.minKnee}°</b> · {isEn ? "Trunk" : "Thân"} <b>{r.maxTrunk}°</b>
                    </span>
                    <span className={`v2-pill ${r.goodDepth ? "ok" : "warn"}`}>
                      {r.goodDepth ? (isEn ? "Good depth" : "Đủ sâu") : isEn ? "Shallow" : "Hơi nông"}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <p className="live-foot-note">
            {isEn
              ? "MediaPipe Lite · 100% local in browser · Click Finish & Save to log into your Workout History."
              : "MediaPipe Lite · 100% cục bộ · Bấm Kết thúc & Lưu để ghi vào Nhật ký luyện tập."}
          </p>
        </aside>
      </section>
    </div>
  );
}

export default function LivePage() {
  return (
    <AppShell breadcrumb="Gương tập Live" breadcrumbEn="Live Mirror" userOnly={true}>
      {({ lang }) => <LiveMirrorContent lang={lang} />}
    </AppShell>
  );
}
