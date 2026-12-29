"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppShell, type AppLang } from "../../components/AppShell";
import { apiFetch } from "../../lib/auth";

type LiveRepRecord = {
  rep: number;
  minKnee: number;
  maxTrunk: number;
  goodDepth: boolean;
};

const WASM_ROOT = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm";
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
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<any>(null);
  const rafRef = useRef<number>(0);

  // Realtime FSM state kept in ref for 30+ FPS responsiveness
  const fsmRef = useRef({
    stage: "up" as "up" | "down",
    minKnee: 180,
    maxTrunk: 0,
    repCount: 0,
  });

  const [status, setStatus] = useState<"idle" | "loading" | "running" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [voiceOn, setVoiceOn] = useState(true);
  const voiceRef = useRef(true);
  const [liveKnee, setLiveKnee] = useState<number | null>(null);
  const [liveTrunk, setLiveTrunk] = useState<number | null>(null);
  const [liveCue, setLiveCue] = useState("Đứng ngang hông cách camera 2–3 mét rồi bấm Bắt đầu.");
  const [reps, setReps] = useState<LiveRepRecord[]>([]);
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const startedAtRef = useRef<number>(0);
  const repsRef = useRef<LiveRepRecord[]>([]);

  useEffect(() => {
    repsRef.current = reps;
  }, [reps]);

  useEffect(() => {
    voiceRef.current = voiceOn;
  }, [voiceOn]);

  const stopMirror = useCallback(async (saveToHistory = false) => {
    cancelAnimationFrame(rafRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setStatus("idle");
    setLiveKnee(null);
    setLiveTrunk(null);

    const recorded = [...repsRef.current].reverse(); // chronological order
    if (saveToHistory && recorded.length > 0) {
      setSaving(true);
      setLiveCue("Đang lưu kết quả buổi tập vào Dashboard...");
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
        setLiveCue(`Đã lưu ${recorded.length} rep vào lịch sử Dashboard! Bạn có thể mở xem cùng HLV AI 3D.`);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Không thể lưu buổi tập Live.");
        setLiveCue("Đã kết thúc buổi tập (chưa lưu được lên máy chủ).");
      } finally {
        setSaving(false);
      }
    } else {
      setLiveCue("Đã kết thúc gương tập. Bạn có thể xem lại tổng kết buổi tập bên phải.");
    }
  }, []);

  useEffect(() => {
    return () => {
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
    fsmRef.current = { stage: "up", minKnee: 180, maxTrunk: 0, repCount: 0 };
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

      if (!landmarkerRef.current) {
        const vision = await import("@mediapipe/tasks-vision");
        const fileset = await vision.FilesetResolver.forVisionTasks(WASM_ROOT);
        landmarkerRef.current = await vision.PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
          runningMode: "VIDEO",
          numPoses: 1,
        });
      }

      setStatus("running");
      setLiveCue("Sẵn sàng! Bắt đầu hạ người Squat chậm và giữ ngực mở.");
      speakVi("Sẵn sàng tập Squat", voiceRef.current);

      let lastTs = -1;
      const loop = () => {
        const v = videoRef.current;
        const c = canvasRef.current;
        const lm = landmarkerRef.current;
        if (!v || !c || !lm || v.readyState < 2) {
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
        if (nowMs > lastTs) {
          lastTs = nowMs;
          const res = lm.detectForVideo(v, nowMs);
          ctx.clearRect(0, 0, c.width, c.height);

          const pose = res.landmarks?.[0];
          if (pose && pose.length >= 29) {
            // Choose clearer side (left: 11,23,25,27 vs right: 12,24,26,28)
            const leftVis = (pose[23].visibility ?? 0) + (pose[25].visibility ?? 0) + (pose[27].visibility ?? 0);
            const rightVis = (pose[24].visibility ?? 0) + (pose[26].visibility ?? 0) + (pose[28].visibility ?? 0);
            const idx = rightVis > leftVis ? [12, 24, 26, 28] : [11, 23, 25, 27];
            const pts = idx.map((i) => pose[i]);
            const minVis = Math.min(...pts.map((p) => p.visibility ?? 0));

            if (minVis >= 0.45) {
              const knee = angle2D(pts[1], pts[2], pts[3]);
              const trunk = trunkLeanDeg(pts[0], pts[1]);
              setLiveKnee(knee);
              setLiveTrunk(trunk);

              // Draw mirrored skeleton chain
              const trunkWarn = trunk > 45;
              const kneeDeep = knee <= 100;
              ctx.lineWidth = 5;
              ctx.lineCap = "round";

              ctx.strokeStyle = trunkWarn ? "#f59e0b" : "#84cc16";
              ctx.beginPath();
              ctx.moveTo(pts[0].x * c.width, pts[0].y * c.height);
              ctx.lineTo(pts[1].x * c.width, pts[1].y * c.height);
              ctx.stroke();

              ctx.strokeStyle = kneeDeep ? "#4ade80" : "#d8f370";
              ctx.beginPath();
              ctx.moveTo(pts[1].x * c.width, pts[1].y * c.height);
              ctx.lineTo(pts[2].x * c.width, pts[2].y * c.height);
              ctx.lineTo(pts[3].x * c.width, pts[3].y * c.height);
              ctx.stroke();

              for (const p of pts) {
                ctx.beginPath();
                ctx.arc(p.x * c.width, p.y * c.height, 7, 0, Math.PI * 2);
                ctx.fillStyle = "#ffffff";
                ctx.fill();
                ctx.lineWidth = 3;
                ctx.strokeStyle = "#132f25";
                ctx.stroke();
              }

              // Simple responsive FSM
              const fsm = fsmRef.current;
              if (fsm.stage === "up" && knee < 125) {
                fsm.stage = "down";
                fsm.minKnee = knee;
                fsm.maxTrunk = trunk;
                setLiveCue(trunkWarn ? "Giữ ngực mở, đừng đổ người quá nhiều!" : "Tốt lắm, hạ hông xuống chậm...");
              } else if (fsm.stage === "down") {
                if (knee < fsm.minKnee) fsm.minKnee = knee;
                if (trunk > fsm.maxTrunk) fsm.maxTrunk = trunk;
                if (knee > 152) {
                  fsm.stage = "up";
                  fsm.repCount += 1;
                  const goodDepth = fsm.minKnee <= 102;
                  const record: LiveRepRecord = {
                    rep: fsm.repCount,
                    minKnee: Math.round(fsm.minKnee * 10) / 10,
                    maxTrunk: Math.round(fsm.maxTrunk * 10) / 10,
                    goodDepth,
                  };
                  setReps((prev) => [record, ...prev]);
                  const msg = goodDepth
                    ? `Tốt lắm! Rep số ${fsm.repCount} đạt độ sâu chuẩn.`
                    : `Rep số ${fsm.repCount} hơi nông, lần sau xuống sâu thêm chút nhé.`;
                  setLiveCue(msg);
                  speakVi(goodDepth ? `Tốt lắm, rep số ${fsm.repCount}` : `Rep ${fsm.repCount}, xuống sâu hơn chút`, voiceRef.current);
                }
              }
            } else {
              setLiveCue("Hãy đứng lùi ra một chút để camera thấy rõ vai, hông, gối và cổ chân.");
            }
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

  return (
    <div className="v2-page-stack">
      <div className="v2-page-head">
        <div>
          <h1>{isEn ? "Live Webcam Mirror" : "Gương tập trực tiếp"}</h1>
          <p>{isEn ? "100% on-device MediaPipe WebAssembly — no webcam frames ever leave your browser." : "Xử lý 100% MediaPipe WebAssembly trên trình duyệt — không gửi hình ảnh ra ngoài."}</p>
        </div>
        <div className="v2-head-actions">
          <button type="button" className="app-btn-ghost" onClick={() => setVoiceOn((v) => !v)}>
            {isEn ? `Voice Cue: ${voiceOn ? "ON" : "OFF"}` : `Giọng nhắc: ${voiceOn ? "BẬT" : "TẮT"}`}
          </button>
          {status === "running" ? (
            <button type="button" className="app-btn-primary" disabled={saving} onClick={() => stopMirror(reps.length > 0)}>
              {saving
                ? isEn
                  ? "Saving..."
                  : "Đang lưu..."
                : reps.length > 0
                ? isEn
                  ? `■ Finish & Save (${reps.length} reps)`
                  : `■ Kết thúc & Lưu (${reps.length} rep)`
                : isEn
                ? "■ Stop Webcam"
                : "■ Dừng Webcam"}
            </button>
          ) : (
            <button type="button" className="app-btn-primary" disabled={status === "loading"} onClick={startMirror}>
              {status === "loading" ? (isEn ? "Loading..." : "Đang tải...") : isEn ? "▶ Start Webcam" : "▶ Bắt đầu Webcam"}
            </button>
          )}
        </div>
      </div>

      {savedId && (
        <div className="v2-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", padding: "12px 16px" }}>
          <span style={{ fontSize: 13.5, fontWeight: 700, color: "var(--app-accent)" }}>
            ✓ Đã lưu buổi tập Gương Live vào lịch sử Dashboard (không lưu hình ảnh webcam).
          </span>
          <Link href={`/studio?id=${savedId}`} className="app-btn-primary">
            Mở xem với HLV AI 3D →
          </Link>
        </div>
      )}

      {errorMsg && (
        <div className="message error" role="alert">
          {errorMsg}
        </div>
      )}

      <section className="studio-grid">
        <div className="card studio-stage">
          <div className="live-stage-box">
            <video ref={videoRef} playsInline muted className="live-video-mirror" />
            <canvas ref={canvasRef} className="live-canvas-mirror" />
            {status !== "running" && (
              <div className="live-guide-overlay">
                <div className="live-guide-frame" />
                <p>Đứng ngang hông (90°) trong khung nét đứt, cách webcam 2–3 mét</p>
              </div>
            )}
          </div>
          <div className="live-cue-banner">{liveCue}</div>
        </div>

        <aside className="card studio-inspector">
          <div className="overline">{isEn ? "REAL-TIME METRICS" : "THÔNG SỐ THỜI GIAN THỰC"}</div>
          <h3 style={{ marginTop: 6 }}>{isEn ? "Live Session Tracker" : "Theo dõi buổi tập"}</h3>

          <div className="inspector-metrics" style={{ marginTop: 14 }}>
            <div>
              <span>{isEn ? "TOTAL REPS" : "TỔNG REP"}</span>
              <strong>{reps.length}</strong>
            </div>
            <div>
              <span>{isEn ? "LIVE KNEE" : "GÓC GỐI SỐNG"}</span>
              <strong>{liveKnee != null ? `${liveKnee.toFixed(0)}°` : "—"}</strong>
            </div>
            <div>
              <span>{isEn ? "LIVE TRUNK" : "NGẢ THÂN SỐNG"}</span>
              <strong>{liveTrunk != null ? `${liveTrunk.toFixed(0)}°` : "—"}</strong>
            </div>
          </div>

          <div className="live-summary-pill">
            {isEn ? "Target depth met (≤ 102°):" : "Đạt độ sâu tham chiếu (≤ 102°):"} <b>{goodReps}/{reps.length}</b> rep
          </div>

          <div className="live-rep-list">
            {reps.length === 0 ? (
              <p className="muted" style={{ margin: "12px 0 0" }}>
                Chưa có rep nào được ghi nhận. Khi bạn hạ xuống và đứng lên, từng rep sẽ xuất hiện tại đây.
              </p>
            ) : (
              reps.map((r) => (
                <div key={r.rep} className="live-rep-row">
                  <strong>Rep #{r.rep}</strong>
                  <span>Gối đáy: {r.minKnee}° · Ngả thân: {r.maxTrunk}°</span>
                  <span className={`status-chip ${r.goodDepth ? "completed" : "warn"}`}>
                    {r.goodDepth ? "Đủ sâu" : "Hơi nông"}
                  </span>
                </div>
              ))
            )}
          </div>

          <p className="disclaimer">
            Gương tập trực tiếp dùng mô hình MediaPipe Lite trên trình duyệt để ưu tiên tốc độ. Để phân tích chuyên sâu &amp; lưu lịch sử dài hạn, hãy dùng Studio phân tích video.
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
