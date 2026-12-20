"use client";

import { useRef, useState, type MouseEvent, type ReactNode } from "react";

type Props = {
  children: ReactNode;
  className?: string;
  maxTilt?: number;
};

export function TiltCard3D({ children, className = "", maxTilt = 7 }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState({
    transform: "perspective(1000px) rotateX(0deg) rotateY(0deg) scale3d(1,1,1)",
    glareX: 50,
    glareY: 50,
    hovering: false,
  });

  function onMove(e: MouseEvent<HTMLDivElement>) {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const rotY = (px - 0.5) * 2 * maxTilt;
    const rotX = (0.5 - py) * 2 * maxTilt;
    setStyle({
      transform: `perspective(1000px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) scale3d(1.015,1.015,1.015)`,
      glareX: Math.round(px * 100),
      glareY: Math.round(py * 100),
      hovering: true,
    });
  }

  function onLeave() {
    setStyle({
      transform: "perspective(1000px) rotateX(0deg) rotateY(0deg) scale3d(1,1,1)",
      glareX: 50,
      glareY: 50,
      hovering: false,
    });
  }

  return (
    <div
      ref={ref}
      className={`tilt-card-3d ${className}`}
      style={{ transform: style.transform }}
      onMouseMove={onMove}
      onMouseLeave={onLeave}
    >
      <div
        className="tilt-glare"
        style={{
          opacity: style.hovering ? 1 : 0,
          background: `radial-gradient(circle at ${style.glareX}% ${style.glareY}%, rgba(216,243,112,0.16), transparent 60%)`,
        }}
        aria-hidden="true"
      />
      {children}
    </div>
  );
}
