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

type NormPoint = {
  x: number;
  y: number;
  visibility?: number;
  presence?: number;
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
  const cos = Math.max(-1, Math.min(1, -dy / mag));
  return (Math.acos(cos) * 180) / Math.PI;
}

/**
 * Strict 4-layer anatomical full-body gate (deep-squat safe):
 * Blocks sitting-at-desk / head-and-shoulders-only webcam poses where MediaPipe
 * extrapolates off-screen hips, knees, and ankles, while staying 100% active even
 * at the bottom of a deep ass-to-grass squat (uses fold-invariant limb-chain length).
 */
function isFullBodyInFrame(pts: NormPoint[]): boolean {
  if (pts.length !== 4) return false;
  const [shoulder, hip, knee, ankle] = pts;

  // 1. Confidence & presence gate on every required joint
  for (const p of pts) {
    if ((p.visibility ?? 0) < 0.6) return false;
    if (p.presence !== undefined && p.presence < 0.55) return false;
  }

  // 2. Strict safe inside-frame margin (rejects bottom-edge clamped off-screen legs)
  for (const p of pts) {
    if (p.x < 0.03 || p.x > 0.97 || p.y < 0.02 || p.y > 0.96) return false;
  }

  // 3. Anatomical vertical ordering (holds even at deep squat bottom where hip drops near knee)
  if (hip.y - shoulder.y < 0.05) return false;
  if (ankle.y - knee.y < 0.04) return false;
  if (ankle.y - hip.y < 0.06) return false;

  // 4. Fold-invariant limb-chain proportions (constant whether standing or deep squatting)
  const torsoLen = Math.hypot(hip.x - shoulder.x, hip.y - shoulder.y);
  const thighLen = Math.hypot(knee.x - hip.x, knee.y - hip.y);
  const shinLen = Math.hypot(ankle.x - knee.x, ankle.y - knee.y);
  if (torsoLen < 0.07 || thighLen < 0.06 || shinLen < 0.06) return false;
  if (torsoLen + thighLen + shinLen < 0.28) return false;

  return true;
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

  const fsmRef = useRef({
    stage: "waiting" as "waiting" | "standing" | "down",
    standFrames: 0,
    downFrames: 0,
    upFrames: 0,
    downStartedAt: 0,
    standingKneeRef: 170,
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
  const [fullBodyOk, setFullBodyOk] = useState(false);
  const voiceRef = useRef(true);
  const recordVideoRef = useRef(true);
  const [liveKnee, setLiveKnee] = useState<number | null>(null);
  const [liveTrunk, setLiveTrunk] = useState<number | null>(null);
  const [liveCue, setLiveCue] = useState("Lùi xa camera 2–3m thấy trọn toàn thân rồi bấm Bắt đầu.");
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

  function resetFsm() {
    fsmRef.current = {
      stage: "waiting",
      standFrames: 0,
      downFrames: 0,
      upFrames: 0,
      downStartedAt: 0,
      standingKneeRef: 170,
      lastRepAt: 0,
      smoothKnee: null,
      smoothTrunk: null,
      lastPoseAt: 0,
      minKnee: 180,
      trunkAtBottom: 0,
      repCount: 0,
    };
  }

  function resetSession() {
    resetFsm();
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
      setFullBodyOk(false);
      setLiveKnee(null);
      setLiveTrunk(null);

      const recorded = [...repsRef.current].reverse();

      // Never upload or create an empty 0-rep analysis session!
      if (!saveToHistory || recorded.length === 0) {
        setLiveCue(
          isEn
            ? "Webcam stopped. Step back 2–3m showing full body when you are ready to squat."
            : "Đã tắt webcam. Khi tập, hãy đứng cách máy 2–3m thấy trọn toàn thân.",
        );
        return;
      }

      // Full video analysis path (only runs when >= 1 verified full-body rep was completed)
      if (recordVideoRef.current && recordedBlob && recordedBlob.size > 4096) {
        setSaving(true);
        setErrorMsg(null);
        setLiveCue(
          isEn
            ? "Uploading recorded session to MediaPipe Heavy Studio..."
            : "Đang gửi buổi tập lên bộ phân tích MediaPipe Heavy...",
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
            throw new Error(typeof errData.detail === "string" ? errData.detail : "Không thể gửi video Gương Live.");
          }
          const created = await res.json();
          router.push(`/studio?id=${created.id}`);
          return;
        } catch {
          // Gracefully fall back to saving the verified live rep angles below
        }
      }

      // Angles-only privacy save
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
        setLiveCue(`Đã lưu ${recorded.length} rep vào Nhật ký! Bạn có thể mở xem cùng HLV AI 3D.`);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Không thể lưu buổi tập Live.");
      } finally {
        setSaving(false);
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
    setFullBodyOk(false);
    setStatus("loading");
    setLiveCue("Đang mở webcam & tải MediaPipe Pose...");
    resetFsm();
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
            minPoseDetectionConfidence: 0.6,
            minPosePresenceConfidence: 0.6,
            minTrackingConfidence: 0.6,
          });
        } catch {
          landmarkerRef.current = await vision.PoseLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: MODEL_URL, delegate: "CPU" },
            runningMode: "VIDEO",
            numPoses: 1,
            minPoseDetectionConfidence: 0.6,
            minPosePresenceConfidence: 0.6,
            minTrackingConfidence: 0.6,
          });
        }
      }

      runningRef.current = true;
      setStatus("running");
      setLiveCue("Lùi xa 2–3m, đứng ngang hông (90°) thấy trọn từ vai tới cổ chân để bắt đầu.");

      const drawBadge = (ctx: CanvasRenderingContext2D, x: number, y: number, text: string, accent: string) => {
        ctx.font = "700 13px Manrope, system-ui, sans-serif";
        const padX = 8;
        const w = ctx.measureText(text).width + padX * 2;
        const h = 24;
        const bx = Math.max(8, Math.min(ctx.canvas.width - w - 8, x));
        const by = Math.max(8, Math.min(ctx.canvas.height - h - 8, y));
        ctx.fillStyle = "rgba(6, 18, 14, 0.84)";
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
        let validFullBody = false;

        if (pose && pose.length >= 29) {
          const leftVis =
            (pose[11].visibility ?? 0) + (pose[23].visibility ?? 0) + (pose[25].visibility ?? 0) + (pose[27].visibility ?? 0);
          const rightVis =
            (pose[12].visibility ?? 0) + (pose[24].visibility ?? 0) + (pose[26].visibility ?? 0) + (pose[28].visibility ?? 0);
          const idx = rightVis > leftVis ? [12, 24, 26, 28] : [11, 23, 25, 27];
          const rawPts: NormPoint[] = idx.map((i) => pose[i]);

          if (isFullBodyInFrame(rawPts)) {
            validFullBody = true;
            const pxPts = rawPts.map((p) => ({
              x: (1 - p.x) * c.width,
              y: p.y * c.height,
            }));

            const rawKnee = angle2D(pxPts[1], pxPts[2], pxPts[3]);
            const rawTrunk = trunkLeanDeg(pxPts[0], pxPts[1]);

            const fsm = fsmRef.current;
            const alpha = 0.35;
            if (fsm.smoothKnee === null || nowMs - fsm.lastPoseAt > 500) {
              fsm.smoothKnee = rawKnee;
              fsm.smoothTrunk = rawTrunk;
            } else {
              fsm.smoothKnee = alpha * rawKnee + (1 - alpha) * fsm.smoothKnee;
              fsm.smoothTrunk = alpha * rawTrunk + (1 - alpha) * (fsm.smoothTrunk ?? rawTrunk);
            }
            fsm.lastPoseAt = nowMs;

            const knee = fsm.smoothKnee;
            const trunk = fsm.smoothTrunk ?? rawTrunk;

            if (nowMs - lastUiSyncRef.current >= 120) {
              lastUiSyncRef.current = nowMs;
              setFullBodyOk(true);
              setLiveKnee(knee);
              setLiveTrunk(trunk);
            }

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
              ctx.arc(p.x, p.y, 6.5, 0, Math.PI * 2);
              ctx.fillStyle = "#ffffff";
              ctx.fill();
              ctx.lineWidth = 2.5;
              ctx.strokeStyle = "#132f25";
              ctx.stroke();
            }

            const hipLabelY = Math.abs(pxPts[2].y - pxPts[1].y) < 30 ? pxPts[1].y - 26 : pxPts[1].y - 12;
            drawBadge(ctx, pxPts[1].x + 14, hipLabelY, `Thân ${Math.round(trunk)}°`, trunkWarn ? "#f59e0b" : "#84cc16");
            drawBadge(ctx, pxPts[2].x + 14, pxPts[2].y - 12, `Gối ${Math.round(knee)}°`, kneeDeep ? "#4ade80" : "#d8f370");

            // Strict standing-first Squat FSM with prominence & duration gate
            if (fsm.stage === "waiting") {
              if (knee >= 158) {
                fsm.standFrames += 1;
                if (fsm.standFrames >= 4) {
                  fsm.stage = "standing";
                  fsm.standFrames = 0;
                  fsm.standingKneeRef = knee;
                  setLiveCue(isEn ? "Full body locked! Squat down slowly." : "Đã nhận diện toàn thân! Bắt đầu hạ hông Squat.");
                  if (fsm.repCount === 0) speakVi("Đã thấy toàn thân, sẵn sàng tập", voiceRef.current);
                }
              } else {
                fsm.standFrames = 0;
              }
            } else if (fsm.stage === "standing") {
              if (knee >= 158) {
                fsm.standingKneeRef = Math.max(fsm.standingKneeRef, knee);
              }
              if (knee < 128) {
                fsm.downFrames += 1;
                if (fsm.downFrames >= 3) {
                  fsm.stage = "down";
                  fsm.downFrames = 0;
                  fsm.upFrames = 0;
                  fsm.downStartedAt = nowMs;
                  fsm.minKnee = knee;
                  fsm.trunkAtBottom = trunk;
                  setLiveCue(trunkWarn ? "Giữ ngực mở, hạn chế đổ thân về trước!" : "Hạ hông có kiểm soát...");
                }
              } else {
                fsm.downFrames = 0;
              }
            } else if (fsm.stage === "down") {
              if (knee < fsm.minKnee) {
                fsm.minKnee = knee;
                fsm.trunkAtBottom = trunk;
              }
              if (knee >= 156) {
                fsm.upFrames += 1;
                if (fsm.upFrames >= 3) {
                  const repDurMs = nowMs - fsm.downStartedAt;
                  const prominence = fsm.standingKneeRef - fsm.minKnee;
                  const cooldownOk = nowMs - fsm.lastRepAt >= 600;
                  fsm.stage = "standing";
                  fsm.standingKneeRef = knee;
                  fsm.upFrames = 0;

                  if (repDurMs >= 850 && fsm.minKnee <= 132 && prominence >= 26 && cooldownOk) {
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
                      ? `Rep #${fsm.repCount} đạt chuẩn (Gối ${record.minKnee}°).`
                      : `Rep #${fsm.repCount} hơi nông (Gối ${record.minKnee}°) — xuống sâu hơn chút nhé.`;
                    setLiveCue(msg);
                    speakVi(goodDepth ? `Tốt lắm, rep số ${fsm.repCount}` : `Rep ${fsm.repCount}, xuống sâu hơn chút`, voiceRef.current);
                  }
                }
              } else {
                fsm.upFrames = 0;
              }
            }
          }
        }

        // Whenever full body is NOT visible (e.g. sitting close to laptop), lock FSM & clear live numbers!
        if (!validFullBody) {
          const fsm = fsmRef.current;
          fsm.standFrames = 0;
          fsm.downFrames = 0;
          fsm.upFrames = 0;
          fsm.smoothKnee = null;
          fsm.smoothTrunk = null;
          if (fsm.stage === "down") {
            fsm.stage = "waiting";
          }
          if (nowMs - lastUiSyncRef.current >= 220) {
            lastUiSyncRef.current = nowMs;
            setFullBodyOk(false);
            setLiveKnee(null);
            setLiveTrunk(null);
            setLiveCue(
              isEn
                ? "Lower body not in frame — step back 2–3m showing shoulder to ankle (counting paused)."
                : "Chưa thấy đủ thân dưới (vai → cổ chân) — hãy lùi xa 2–3m (đang khóa đếm rep ảo).",
            );
          }
        }

        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch (err) {
      stopMirror(false);
      setStatus("error");
      setErrorMsg(err instanceof Error ? err.message : "Không thể mở webcam hoặc tải MediaPipe.");
    }
  }

  const goodReps = reps.filter((r) => r.goodDepth).length;
  const goodPct = reps.length > 0 ? Math.round((goodReps / reps.length) * 100) : 0;

  return (
    <div className="v2-page-stack v2-stack-tight">
      {/* Compact, Decluttered Header */}
      <div className="v2-page-head live-compact-head">
        <div>
          <h1>{isEn ? "Live Squat Mirror" : "Gương tập Live"}</h1>
          <p>
            {isEn
              ? "Local WebAssembly full-body tracker — only counts when shoulder to ankle are in frame."
              : " Xử lý 100% trên trình duyệt — tự động khóa đếm khi chưa thấy đủ toàn thân (vai → cổ chân)."}
          </p>
        </div>

        <div className="live-controls-bar">
          <button
            type="button"
            className={`live-pill-toggle ${recordVideo ? "on" : ""}`}
            disabled={status === "running"}
            onClick={() => setRecordVideo((v) => !v)}
            title={
              isEn
                ? "When ON, finishing >=1 rep sends clip to MediaPipe Heavy Studio"
                : "Khi BẬT và có ít nhất 1 rep hợp lệ, bấm Hoàn tất sẽ phân tích sâu trên Studio"
            }
          >
            <i />
            <span>{isEn ? "Studio Analysis" : "Phân tích sâu"}</span>
          </button>

          <button
            type="button"
            className={`live-pill-toggle ${voiceOn ? "on" : ""}`}
            onClick={() => setVoiceOn((v) => !v)}
            title={isEn ? "Toggle voice feedback" : "Bật/tắt giọng nhắc"}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              {voiceOn ? <path d="M15.54 8.46a5 5 0 0 1 0 7.07" /> : <line x1="23" y1="9" x2="17" y2="15" />}
            </svg>
            <span>{isEn ? "Voice" : "Giọng nhắc"}</span>
          </button>

          {reps.length > 0 && status === "running" && (
            <button type="button" className="live-pill-toggle" disabled={saving} onClick={resetSession}>
              {isEn ? "Reset" : "Đặt lại"}
            </button>
          )}

          {status === "running" ? (
            reps.length > 0 ? (
              <button
                type="button"
                className="app-btn-primary"
                disabled={saving}
                onClick={() => stopMirror(true)}
              >
                {saving
                  ? isEn
                    ? "Analyzing..."
                    : "Đang xử lý..."
                  : recordVideo
                  ? isEn
                    ? `■ Finish & Analyze (${reps.length})`
                    : `■ Hoàn tất & Phân tích (${reps.length} rep)`
                  : isEn
                  ? `■ Save ${reps.length} reps`
                  : `■ Lưu ${reps.length} rep`}
              </button>
            ) : (
              <button
                type="button"
                className="app-btn-ghost live-stop-btn"
                disabled={saving}
                onClick={() => stopMirror(false)}
              >
                {isEn ? "■ Stop Webcam" : "■ Dừng Webcam"}
              </button>
            )
          ) : (
            <button type="button" className="app-btn-primary" disabled={status === "loading"} onClick={startMirror}>
              {status === "loading" ? (isEn ? "Loading..." : "Đang tải...") : isEn ? "▶ Start Webcam" : "▶ Bật Webcam"}
            </button>
          )}
        </div>
      </div>

      {savedId && (
        <div className="v2-card live-saved-banner panel-enter">
          <span>
            ✓ {isEn ? "Workout saved to History." : "Đã lưu buổi tập vào Lịch sử luyện tập."}
          </span>
          <Link href={`/studio?id=${savedId}`} className="app-btn-primary">
            {isEn ? "Open in Studio →" : "Xem với HLV AI →"}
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

            {status === "running" && (
              <div className="live-hud-top">
                <span className="live-hud-pill">
                  <i />
                  {fmtClock(elapsedSec)}
                </span>

                <span className={`live-body-gate-pill ${fullBodyOk ? "ok" : "warn"}`}>
                  {fullBodyOk
                    ? isEn
                      ? "✓ Full body ready"
                      : "✓ Đã thấy toàn thân"
                    : isEn
                    ? "⚠ Step back 2–3m (full body required)"
                    : "⚠ Chưa thấy thân dưới · Lùi xa 2–3m"}
                </span>

                <span className="live-hud-reps">
                  <b>{reps.length}</b> rep
                </span>
              </div>
            )}

            {status !== "running" && (
              <div className="live-guide-overlay live-idle-pro">
                <div className="live-silhouette-box" aria-hidden="true">
                  <svg width="48" height="64" viewBox="0 0 64 86" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="34" cy="14" r="7" />
                    <path d="M32 22 25 46l18 7-5 24" />
                    <path d="M28 31 46 33" />
                    <path d="M32 77h12" />
                  </svg>
                </div>

                <h3>
                  {status === "loading"
                    ? isEn
                      ? "Starting Webcam & MediaPipe..."
                      : "Đang khởi động Webcam & MediaPipe..."
                    : isEn
                    ? "Stand 2–3m away, side-on (90°)"
                    : "Đặt máy cách 2–3m, đứng ngang hông (90°)"}
                </h3>

                <div className="live-setup-chips">
                  <span>{isEn ? "Full body (head → ankle)" : "Thấy trọn vai → cổ chân"}</span>
                  <span>{isEn ? "Auto-blocks desk/close-up noise" : "Tự khóa đếm nếu ngồi gần"}</span>
                </div>

                <button
                  type="button"
                  className="app-btn-primary live-center-cta"
                  disabled={status === "loading"}
                  onClick={startMirror}
                >
                  {status === "loading"
                    ? isEn
                      ? "Loading..."
                      : "Đang tải..."
                    : isEn
                    ? "▶ Start Webcam"
                    : "▶ Bật Webcam"}
                </button>
              </div>
            )}
          </div>

          {status === "running" && (
            <div className={`live-cue-banner live-cue-active ${fullBodyOk ? "" : "paused"}`}>
              <span className="live-cue-dot" aria-hidden="true" />
              <span>{liveCue}</span>
            </div>
          )}
        </div>

        {/* Right: Clean, Compact Real-Time Telemetry */}
        <aside className="card studio-inspector live-tracker-card">
          <div className="live-tracker-head">
            <h3>{isEn ? "Live Metrics" : "Chỉ số trực tiếp"}</h3>
            <span className={`live-state-chip ${status === "running" && fullBodyOk ? "on" : ""}`}>
              {status !== "running"
                ? isEn
                  ? "Standby"
                  : "Chờ bật"
                : fullBodyOk
                ? isEn
                  ? "Tracking"
                  : "Đang đo"
                : isEn
                ? "Waiting full body"
                : "Chờ thấy toàn thân"}
            </span>
          </div>

          <div className="inspector-metrics">
            <div className="live-kpi-accent">
              <span>{isEn ? "REPS" : "TỔNG REP"}</span>
              <strong>{reps.length}</strong>
            </div>
            <div>
              <span>{isEn ? "KNEE" : "GÓC GỐI"}</span>
              <strong className={liveKnee != null && liveKnee <= 102 ? "kpi-ok" : ""}>
                {liveKnee != null ? `${liveKnee.toFixed(0)}°` : "—"}
              </strong>
            </div>
            <div>
              <span>{isEn ? "TRUNK" : "NGẢ THÂN"}</span>
              <strong className={liveTrunk != null && liveTrunk > 45 ? "kpi-warn" : ""}>
                {liveTrunk != null ? `${liveTrunk.toFixed(0)}°` : "—"}
              </strong>
            </div>
          </div>

          {reps.length > 0 && (
            <div className="live-depth-meter">
              <div className="live-depth-top">
                <span>{isEn ? "Depth target (≤ 102°)" : "Đạt độ sâu (≤ 102°)"}</span>
                <b>
                  {goodReps}/{reps.length} ({goodPct}%)
                </b>
              </div>
              <div className="live-depth-track">
                <div className="live-depth-fill" style={{ width: `${goodPct}%` }} />
              </div>
            </div>
          )}

          <div className="live-rep-section">
            <span className="live-rep-title">{isEn ? "COMPLETED REPS" : "DANH SÁCH REP"}</span>
            <div className="live-rep-list">
              {reps.length === 0 ? (
                <div className="live-empty-box">
                  <p>
                    {isEn
                      ? "Stand 2–3m back so your shoulders, hips, knees, and ankles are visible to begin counting."
                      : "Đứng cách camera 2–3m để thấy rõ vai, hông, gối, cổ chân — mỗi rep hợp lệ sẽ hiện tại đây."}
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
                      {r.goodDepth ? (isEn ? "Good" : "Đủ sâu") : isEn ? "Shallow" : "Hơi nông"}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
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
