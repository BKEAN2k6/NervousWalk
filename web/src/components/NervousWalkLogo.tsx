interface NervousWalkLogoProps {
  className?: string;
}

export function NervousWalkLogo({ className = 'h-9 w-9' }: NervousWalkLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-label="NervousWalk Logo"
    >
      <defs>
        <linearGradient id="nwBgInline" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0f172a" />
          <stop offset="100%" stopColor="#020617" />
        </linearGradient>
        <linearGradient id="nwAccentInline" x1="10" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#34d399" />
        </linearGradient>
      </defs>
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="16"
        fill="url(#nwBgInline)"
        stroke="url(#nwAccentInline)"
        strokeWidth="2.5"
      />
      <path
        d="M22 14 C16 14 14 19 16 24 L27 50"
        stroke="url(#nwAccentInline)"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M31 33 H37 L40 24 L44 40 L47 33 H52"
        stroke="#38bdf8"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="21" cy="27" r="3.5" fill="#34d399" stroke="#020617" strokeWidth="1.5" />
    </svg>
  );
}
