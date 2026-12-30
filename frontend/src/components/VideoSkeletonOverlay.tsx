"use client";

import { useEffect, useRef } from "react";
import type { KinematicsSeries } from "./KinematicsChart";

type Props = {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  series?: KinematicsSeries;
  enabled: boolean;
  currentTime: number;
};

function findNearestIndex(times: number[], target: number): number {
  let lo = 0;
  let hi = times.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(times[lo - 1] - target) < Math.abs(times[lo] - target)) {
    return lo - 1;
  }
  return lo;
}

export function VideoSkeletonOverlay({ videoRef, series, enabled, currentTime }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;

    const drawFrame = () => {
      const rect = video.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const dpr = window.devicePixelRatio || 1;
      const w = Math.round(rect.width * dpr);
      const h = Math.round(rect.height * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);

      if (!enabled || !series?.joints || series.time_s.length === 0) return;

      // Compute letterboxed video render box inside <video> element
      const vw = video.videoWidth || rect.width;
      const vh = video.videoHeight || rect.height;
      const scale = Math.min(rect.width / vw, rect.height / vh);
      const drawW = vw * scale;
      const drawH = vh * scale;
      const offsetX = (rect.width - drawW) / 2;
      const offsetY = (rect.height - drawH) / 2;

      const t = video.currentTime || currentTime || 0;
      const idx = findNearestIndex(series.time_s, t);
      const joints = series.joints[idx];
      if (!joints || joints.length < 8) return;

      const kneeDeg = series.knee_deg[idx];
      const trunkDeg = series.trunk_deg[idx];

      const [sx, sy, hx, hy, kx, ky, ax, ay] = joints;
      const inBounds = [sx, sy, hx, hy, kx, ky, ax, ay].every((v) => Number.isFinite(v) && v >= -0.02 && v <= 1.02);
      if (!inBounds) return;

      const pts = [
        { x: offsetX + sx * drawW, y: offsetY + sy * drawH, label: "Vai" },
        { x: offsetX + hx * drawW, y: offsetY + hy * drawH, label: "Hông" },
        { x: offsetX + kx * drawW, y: offsetY + ky * drawH, label: "Gối" },
        { x: offsetX + ax * drawW, y: offsetY + ay * drawH, label: "Cổ chân" },
      ];

      const trunkWarn = trunkDeg != null && trunkDeg > 45;
      const kneeDeep = kneeDeg != null && kneeDeg <= 100;

      // Subtle vertical plumb line through ankle (mid-foot reference)
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
      ctx.beginPath();
      ctx.moveTo(pts[3].x, Math.max(offsetY + 8, pts[0].y - 36));
      ctx.lineTo(pts[3].x, Math.min(offsetY + drawH - 6, pts[3].y + 18));
      ctx.stroke();
      ctx.restore();

      // Trunk segment (shoulder -> hip)
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.strokeStyle = trunkWarn ? "#f59e0b" : "#84cc16";
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[1].x, pts[1].y);
      ctx.stroke();

      // Leg segments (hip -> knee -> ankle)
      ctx.strokeStyle = kneeDeep ? "#4ade80" : "#d8f370";
      ctx.beginPath();
      ctx.moveTo(pts[1].x, pts[1].y);
      ctx.lineTo(pts[2].x, pts[2].y);
      ctx.lineTo(pts[3].x, pts[3].y);
      ctx.stroke();

      // Draw joints
      for (const p of pts) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = "#143528";
        ctx.stroke();
      }

      // Angle callouts (with vertical anti-collision offset)
      ctx.font = "700 12px 'DM Sans', sans-serif";
      const calcBy = (y: number) => Math.max(18, Math.min(rect.height - 10, y - 8));
      let trunkBy = calcBy(pts[1].y);
      let kneeBy = calcBy(pts[2].y);
      if (Math.abs(kneeBy - trunkBy) < 22) {
        trunkBy = Math.max(18, Math.min(trunkBy, kneeBy) - 12);
        kneeBy = Math.min(rect.height - 10, trunkBy + 24);
      }
      const drawBadgeAt = (x: number, by: number, text: string, bg: string) => {
        const padX = 7;
        const tw = ctx.measureText(text).width;
        const bx = Math.max(6, Math.min(rect.width - tw - padX * 2 - 6, x + 10));
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.roundRect(bx, by - 14, tw + padX * 2, 20, 6);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.fillText(text, bx + padX, by);
      };

      if (trunkDeg != null) {
        drawBadgeAt(pts[1].x, trunkBy, `Thân ${trunkDeg.toFixed(0)}°`, trunkWarn ? "rgba(180, 83, 9, 0.9)" : "rgba(20, 44, 35, 0.85)");
      }
      if (kneeDeg != null) {
        drawBadgeAt(pts[2].x, kneeBy, `Gối ${kneeDeg.toFixed(0)}°`, kneeDeep ? "rgba(22, 101, 52, 0.88)" : "rgba(20, 44, 35, 0.85)");
      }
    };

    const loop = () => {
      drawFrame();
      if (!video.paused && !video.ended) {
        rafId = requestAnimationFrame(loop);
      }
    };

    drawFrame();
    video.addEventListener("play", loop);
    video.addEventListener("seeked", drawFrame);
    video.addEventListener("timeupdate", drawFrame);
    window.addEventListener("resize", drawFrame);

    return () => {
      cancelAnimationFrame(rafId);
      video.removeEventListener("play", loop);
      video.removeEventListener("seeked", drawFrame);
      video.removeEventListener("timeupdate", drawFrame);
      window.removeEventListener("resize", drawFrame);
    };
  }, [videoRef, series, enabled, currentTime]);

  if (!enabled) return null;
  return <canvas ref={canvasRef} className="video-skeleton-canvas" aria-hidden="true" />;
}
