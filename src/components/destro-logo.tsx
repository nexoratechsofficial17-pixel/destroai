import { useId } from "react";

/**
 * Destro AI mark — a metallic "D" with a mountain summit, a bright star at the
 * peak and an electric orbital ring sweeping around it. Inspired by the
 * Destro AI emblem, rebuilt as crisp vector art for any size.
 */
export function DestroMark({ className = "h-8 w-8" }: { className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const id = (name: string) => `${name}-${uid}`;
  const url = (name: string) => `url(#${id(name)})`;

  return (
    <svg viewBox="0 0 64 64" className={className} role="img" aria-label="Destro AI" fill="none">
      <defs>
        <linearGradient
          id={id("tile")}
          x1="6"
          y1="2"
          x2="58"
          y2="62"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#122748" />
          <stop offset="0.55" stopColor="#0A1428" />
          <stop offset="1" stopColor="#04070F" />
        </linearGradient>
        <radialGradient
          id={id("tileGlow")}
          cx="0"
          cy="0"
          r="1"
          gradientUnits="userSpaceOnUse"
          gradientTransform="translate(18 12) rotate(52) scale(46)"
        >
          <stop offset="0" stopColor="#1677FF" stopOpacity="0.42" />
          <stop offset="0.6" stopColor="#1677FF" stopOpacity="0.08" />
          <stop offset="1" stopColor="#1677FF" stopOpacity="0" />
        </radialGradient>
        <linearGradient
          id={id("edge")}
          x1="4"
          y1="4"
          x2="60"
          y2="60"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#45B6FF" stopOpacity="0.75" />
          <stop offset="0.45" stopColor="#1E3354" stopOpacity="0.9" />
          <stop offset="1" stopColor="#1677FF" stopOpacity="0.45" />
        </linearGradient>
        <linearGradient
          id={id("shell")}
          x1="14"
          y1="10"
          x2="54"
          y2="54"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="0.24" stopColor="#D9EEFF" />
          <stop offset="0.48" stopColor="#8FCBFF" />
          <stop offset="0.72" stopColor="#2E8FFF" />
          <stop offset="1" stopColor="#1057D6" />
        </linearGradient>
        <linearGradient
          id={id("counter")}
          x1="32"
          y1="20"
          x2="32"
          y2="45"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#071528" />
          <stop offset="0.6" stopColor="#081A33" />
          <stop offset="1" stopColor="#0C2F5C" />
        </linearGradient>
        <linearGradient
          id={id("peakLight")}
          x1="32"
          y1="24"
          x2="22"
          y2="46"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="0.42" stopColor="#BFE6FF" />
          <stop offset="1" stopColor="#2F8BF0" />
        </linearGradient>
        <linearGradient
          id={id("peakMid")}
          x1="37"
          y1="26"
          x2="39"
          y2="46"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#7CC8FF" />
          <stop offset="0.55" stopColor="#1E6FE0" />
          <stop offset="1" stopColor="#0B2A5A" />
        </linearGradient>
        <linearGradient
          id={id("peakBack")}
          x1="24"
          y1="34"
          x2="24"
          y2="46"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#2C6FCC" />
          <stop offset="1" stopColor="#0A2347" />
        </linearGradient>
        <linearGradient
          id={id("ring")}
          x1="8"
          y1="46"
          x2="56"
          y2="20"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#45B6FF" stopOpacity="0.15" />
          <stop offset="0.35" stopColor="#45B6FF" />
          <stop offset="0.72" stopColor="#1677FF" />
          <stop offset="1" stopColor="#7C5CFF" />
        </linearGradient>
        <radialGradient id={id("starGlow")} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#E6F6FF" stopOpacity="0.9" />
          <stop offset="0.45" stopColor="#45B6FF" stopOpacity="0.35" />
          <stop offset="1" stopColor="#45B6FF" stopOpacity="0" />
        </radialGradient>
        <clipPath id={id("counterClip")}>
          <path d="M22 20H33C40 20 45.2 25 45.2 32C45.2 39 40 44 33 44H15Z" />
        </clipPath>
      </defs>

      {/* App tile */}
      <rect x="1" y="1" width="62" height="62" rx="16" fill={url("tile")} />
      <rect x="1" y="1" width="62" height="62" rx="16" fill={url("tileGlow")} />
      <rect x="1.5" y="1.5" width="61" height="61" rx="15.5" stroke={url("edge")} strokeWidth="1" />

      {/* Orbital ring — back half */}
      <ellipse
        cx="32"
        cy="33"
        rx="27"
        ry="8.5"
        transform="rotate(-25 32 33)"
        stroke={url("ring")}
        strokeWidth="1.6"
        strokeOpacity="0.32"
      />

      {/* Outer D shell with slanted lightning stem */}
      <path
        d="M19 11H33C45 11 54 20 54 32C54 44 45 53 33 53H7Z"
        fill={url("shell")}
        stroke="#C9E8FF"
        strokeOpacity="0.55"
        strokeWidth="0.6"
        strokeLinejoin="round"
      />
      {/* Counter (cut-out) */}
      <path d="M22 20H33C40 20 45.2 25 45.2 32C45.2 39 40 44 33 44H15Z" fill={url("counter")} />
      {/* Subtle inner rim highlight */}
      <path
        d="M22 20H33C40 20 45.2 25 45.2 32C45.2 39 40 44 33 44H15Z"
        stroke="#7FCBFF"
        strokeOpacity="0.35"
        strokeWidth="0.6"
      />

      {/* Mountains inside the counter */}
      <g clipPath={url("counterClip")}>
        <path d="M16 46L23.5 35.5L27.5 39.5L31 34L36 42L38.5 38.5L44 46Z" fill={url("peakBack")} />
        <path d="M20 46L32.5 24.5L37.8 33.4L40.4 30.8L47 46Z" fill={url("peakMid")} />
        <path d="M32.5 24.5L20 46H26.2L29.4 39.6L31.4 37.2Z" fill={url("peakLight")} />
        <path
          d="M32.5 24.5L37.8 33.4L34.6 33.1L32.2 30.6L30.6 31.5Z"
          fill="#FFFFFF"
          fillOpacity="0.75"
        />
        {/* Shimmering snow line */}
        <path
          d="M22.5 42L26.2 38.2L28 40.2L30.2 36.8"
          stroke="#BDE7FF"
          strokeOpacity="0.55"
          strokeWidth="0.7"
          strokeLinecap="round"
        />
        {/* Soft horizon glow at the base */}
        <rect x="14" y="41" width="32" height="5" fill="#1677FF" fillOpacity="0.22" />
      </g>

      {/* Star at the summit */}
      <circle cx="32.4" cy="23.6" r="7.4" fill={url("starGlow")} />
      <path
        d="M32.4 16.2L33.65 22.35L39.8 23.6L33.65 24.85L32.4 31L31.15 24.85L25 23.6L31.15 22.35Z"
        fill="#F2FAFF"
      />

      {/* Orbital ring — front half sweeping across */}
      <path
        d="M55.6 25.4A27 8.5 -25 0 1 8.6 45.2"
        stroke={url("ring")}
        strokeWidth="2.3"
        strokeLinecap="round"
      />
      <circle cx="55.4" cy="25.7" r="1.45" fill="#EAF7FF" />
      {/* Thin outer echo of the ring */}
      <path
        d="M52.8 29.6A24 7 -25 0 1 12.2 45.6"
        stroke="#45B6FF"
        strokeOpacity="0.22"
        strokeWidth="0.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function DestroWordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`flex items-center gap-2.5 ${className}`}>
      <DestroMark className="h-8 w-8 shrink-0 drop-shadow-[0_0_10px_rgba(22,119,255,0.35)]" />
      <span className="font-display text-[1.15rem] font-semibold leading-none tracking-tight text-foreground">
        Destro<span className="text-gradient-accent ml-1">AI</span>
      </span>
    </span>
  );
}
