"use client";

import { useEffect, useRef } from "react";

export function SpatialConstellationCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let animId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const onResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener("resize", onResize);

    const mouse = { x: width / 2, y: height / 2, radius: 190, active: false };
    const pulses: { x: number; y: number; r: number; maxR: number; alpha: number }[] = [];

    const onMove = (e: MouseEvent) => {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      mouse.active = true;
    };
    const onLeave = () => {
      mouse.active = false;
    };
    const onClick = (e: MouseEvent) => {
      if (prefersReduced) return;
      pulses.push({ x: e.clientX, y: e.clientY, r: 8, maxR: 210, alpha: 0.55 });
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseleave", onLeave);
    window.addEventListener("click", onClick);

    const count = Math.min(Math.floor((width * height) / 34000), 38);
    const nodes = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.38,
      vy: (Math.random() - 0.5) * 0.38,
      r: i % 5 === 0 ? 3.4 : 2.0 + Math.random() * 1.2,
      hub: i % 5 === 0,
      color: i % 3 === 0 ? "#d8f370" : i % 3 === 1 ? "#34d399" : "#38bdf8",
    }));

    const render = () => {
      ctx.clearRect(0, 0, width, height);

      // Click aura ripples
      for (let i = pulses.length - 1; i >= 0; i--) {
        const p = pulses[i];
        p.r += 3.2;
        p.alpha -= 0.011;
        if (p.alpha <= 0 || p.r >= p.maxR) {
          pulses.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(216, 243, 112, ${p.alpha * 0.45})`;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (!prefersReduced) {
          n.x += n.vx;
          n.y += n.vy;
          if (n.x < 0 || n.x > width) n.vx *= -1;
          if (n.y < 0 || n.y > height) n.vy *= -1;
        }

        if (mouse.active && !prefersReduced) {
          const dx = mouse.x - n.x;
          const dy = mouse.y - n.y;
          const dist = Math.hypot(dx, dy);
          if (dist < mouse.radius && dist > 1) {
            const force = (mouse.radius - dist) / mouse.radius;
            n.x -= (dx / dist) * force * 0.85;
            n.y -= (dy / dist) * force * 0.85;

            ctx.beginPath();
            ctx.moveTo(n.x, n.y);
            ctx.lineTo(mouse.x, mouse.y);
            ctx.strokeStyle = `rgba(216, 243, 112, ${(1 - dist / mouse.radius) * 0.34})`;
            ctx.lineWidth = 1.2;
            ctx.stroke();
          }
        }

        for (let j = i + 1; j < nodes.length; j++) {
          const n2 = nodes[j];
          const dist = Math.hypot(n.x - n2.x, n.y - n2.y);
          if (dist < 175) {
            const alpha = (1 - dist / 175) * 0.24;
            ctx.beginPath();
            ctx.moveTo(n.x, n.y);
            ctx.lineTo(n2.x, n2.y);
            ctx.strokeStyle = `rgba(52, 211, 153, ${alpha})`;
            ctx.lineWidth = n.hub && n2.hub ? 1.6 : 0.9;
            ctx.stroke();
          }
        }

        // Soft halo
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.hub ? n.r * 3.1 : n.r * 2.1, 0, Math.PI * 2);
        ctx.fillStyle = n.hub ? "rgba(216, 243, 112, 0.11)" : "rgba(52, 211, 153, 0.08)";
        ctx.fill();

        // Core dot
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fillStyle = n.color;
        ctx.fill();
      }

      animId = requestAnimationFrame(render);
    };

    render();
    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseleave", onLeave);
      window.removeEventListener("click", onClick);
    };
  }, []);

  return <canvas ref={canvasRef} className="lp-constellation-canvas" aria-hidden="true" />;
}
