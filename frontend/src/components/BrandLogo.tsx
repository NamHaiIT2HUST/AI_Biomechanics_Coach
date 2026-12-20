"use client";

type Props = {
  size?: number;
};

/**
 * Handcrafted geometric Biomechanics Coach emblem:
 * Precision hexagonal/squircle frame + dynamic kinematic joint chain + angle arc.
 */
export function BrandLogo({ size = 40 }: Props) {
  return (
    <div className="brand-logo-wrap" style={{ width: size, height: size }} aria-hidden="true">
      <svg width={size} height={size} viewBox="0 0 44 44" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="bmcBg" x1="2" y1="2" x2="42" y2="42" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1b4d39" />
            <stop offset="55%" stopColor="#0f3124" />
            <stop offset="100%" stopColor="#081c14" />
          </linearGradient>
          <linearGradient id="bmcStroke" x1="4" y1="4" x2="40" y2="40" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#d8f370" />
            <stop offset="55%" stopColor="#34d399" />
            <stop offset="100%" stopColor="#38bdf8" />
          </linearGradient>
          <linearGradient id="bmcLimb" x1="12" y1="10" x2="32" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#e5fb89" />
            <stop offset="100%" stopColor="#34d399" />
          </linearGradient>
        </defs>

        {/* Squircle container */}
        <rect x="1.5" y="1.5" width="41" height="41" rx="12" fill="url(#bmcBg)" stroke="url(#bmcStroke)" strokeWidth="1.7" />

        {/* Subtle kinematic protractor arc */}
        <path
          d="M15.5 23.5 A8.5 8.5 0 0 1 25.5 16.5"
          stroke="rgba(216,243,112,0.45)"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeDasharray="2.5 2.5"
        />

        {/* Dynamic biomechanical skeleton chain (Head -> Shoulder/Torso -> Hip -> Knee -> Foot) */}
        <path
          d="M27.5 13.5 L17.5 21.5 L26.5 27 L20.5 34.5"
          stroke="url(#bmcLimb)"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Secondary motion vector accent */}
        <path
          d="M13 15.5 L17.5 21.5"
          stroke="#38bdf8"
          strokeWidth="2.4"
          strokeLinecap="round"
        />

        {/* Glowing Keypoint Nodes */}
        <circle cx="29.2" cy="11.2" r="2.8" fill="#d8f370" />
        <circle cx="17.5" cy="21.5" r="2.7" fill="#ffffff" stroke="#0d2b20" strokeWidth="1.2" />
        <circle cx="26.5" cy="27" r="2.9" fill="#d8f370" stroke="#0d2b20" strokeWidth="1.2" />
        <circle cx="20.5" cy="34.5" r="2.2" fill="#34d399" />
      </svg>
    </div>
  );
}
