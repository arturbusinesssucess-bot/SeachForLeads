export default function Loader15() {
  return (
    <span className="auth-orbit-loader" aria-hidden="true">
      <svg className="auth-orbit-loader-filter" aria-hidden="true">
        <defs>
          <filter id="auth-loader-gegga">
            <feGaussianBlur in="SourceGraphic" stdDeviation="7" result="blur" />
            <feColorMatrix in="blur" mode="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 20 -10" result="inreGegga" />
            <feComposite in="SourceGraphic" in2="inreGegga" operator="atop" />
          </filter>
          <linearGradient id="auth-loader-gradient" x1="40" y1="40" x2="160" y2="160" gradientUnits="userSpaceOnUse">
            <stop className="auth-loader-stop-start" offset="0" />
            <stop className="auth-loader-stop-end" offset="1" />
          </linearGradient>
        </defs>
      </svg>
      <svg className="auth-orbit-loader-main" viewBox="0 0 200 200" focusable="false">
        <path className="auth-orbit-loader-long" d="m164 100c0-35.346-28.654-64-64-64s-64 28.654-64 64 28.654 64 64 64 64-26.215 64-64-26.921-64-64-64-65.267 26.923-64 64 26.703 65.053 64 64 64-64 64-64" />
        <circle className="auth-orbit-loader-short" cx="100" cy="100" r="64" />
      </svg>
      <svg className="auth-orbit-loader-shadow" viewBox="0 0 200 200" focusable="false">
        <path className="auth-orbit-loader-long" d="m164 100c0-35.346-28.654-64-64-64s-64 28.654-64 64 28.654 64 64 64 64-26.215 64-64-26.921-64-64-64-65.267 26.923-64 64 26.703 65.053 64 64 64-64 64-64" />
        <circle className="auth-orbit-loader-short" cx="100" cy="100" r="64" />
      </svg>
    </span>
  );
}

