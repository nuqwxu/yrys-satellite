/**
 * Логотип YRYS: знак (аэростат на стропе + CubeSat) и надпись.
 * Знак намеренно простой — читается в 16 px (фавиконка) и в шапке.
 */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg className="logo-mark" viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
      <circle cx="16" cy="10.5" r="7.75" fill="none" stroke="currentColor" strokeWidth="2.5" />
      <path d="M16 18.25v4.25" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <rect className="logo-cube" x="11.5" y="22.5" width="9" height="7" rx="1.75" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="logo">
      <LogoMark />
      <span className="logo-word">
        <b>YRYS</b>
        <span>Mission Control</span>
      </span>
    </span>
  );
}
