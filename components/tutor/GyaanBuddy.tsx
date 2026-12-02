type GyaanBuddyProps = {
  className?: string;
};

export function GyaanBuddy({ className = "" }: GyaanBuddyProps) {
  return (
    <svg
      aria-label="Gyaan Buddy"
      className={`gyaan-buddy-idle ${className}`}
      fill="none"
      role="img"
      viewBox="0 0 64 64"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient
          id="gyaan-buddy-body"
          gradientUnits="userSpaceOnUse"
          x1="16"
          x2="48"
          y1="8"
          y2="54"
        >
          <stop stopColor="#7e62ec" />
          <stop offset="1" stopColor="#3b259a" />
        </linearGradient>
      </defs>
      <path
        d="M13 30c0-10.5 8.5-19 19-19s19 8.5 19 19v12a7 7 0 0 1-7 7h-3l-5.8 5a5 5 0 0 1-6.4 0L23 49h-3a7 7 0 0 1-7-7V30Z"
        fill="url(#gyaan-buddy-body)"
      />
      <path
        d="M18 28c0-7.7 6.3-14 14-14 4.6 0 8.6 2.2 11.2 5.6C40.6 17.8 36.6 17 32 17c-7.7 0-14 5.6-14 11Z"
        fill="white"
        fillOpacity=".16"
      />
      <rect
        x="17"
        y="25"
        width="30"
        height="17"
        rx="8.5"
        fill="#20175a"
        fillOpacity=".55"
      />
      <ellipse cx="25.5" cy="33" fill="var(--gg-moon)" rx="3.6" ry="4.6" />
      <ellipse cx="38.5" cy="33" fill="var(--gg-moon)" rx="3.6" ry="4.6" />
      <circle cx="26.4" cy="34" fill="var(--gg-night)" r="1.8" />
      <circle cx="37.6" cy="34" fill="var(--gg-night)" r="1.8" />
      <circle cx="27" cy="33.2" fill="white" r=".6" />
      <circle cx="38.2" cy="33.2" fill="white" r=".6" />
      <path
        d="M28 45c1.1 1.2 2.5 1.8 4 1.8s2.9-.6 4-1.8"
        stroke="var(--gg-moon)"
        strokeLinecap="round"
        strokeWidth="1.8"
      />
      <path
        d="m51 8 1.8 4 4 1.8-4 1.8L51 19.6l-1.8-4-4-1.8 4-1.8L51 8Z"
        fill="var(--gg-marigold)"
      />
      <path
        d="M12.5 14.5a4.5 4.5 0 1 0 3.9 6.5 3.6 3.6 0 0 1-3.9-6.5Z"
        fill="var(--gg-moon)"
      />
    </svg>
  );
}
