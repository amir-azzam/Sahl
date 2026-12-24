// Small line icons (24x24, stroke = currentColor), drawn to match the iPhone app's SF Symbols.
// Paths are trusted constants, so rendering them as raw SVG markup is safe.
const ICON_PATHS = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/><path d="M12 7v5l3 2"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  cashIn: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 15v5h14v-5"/>',
  cashOut: '<path d="M12 15V3"/><path d="m7 8 5-5 5 5"/><path d="M5 15v5h14v-5"/>',
  send: '<path d="M21 3 10 14"/><path d="M21 3 14 21l-4-7-7-4z"/>',
  bill: '<path d="M6 2h9l4 4v16H6z"/><path d="M14 2v5h5"/><path d="M9 12h7M9 16h7"/>',
  cap: '<path d="M2 9 12 4l10 5-10 5z"/><path d="M6 11v5c2 2 10 2 12 0v-5"/><path d="M22 9v6"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>',
  chevronRight: '<path d="m9 6 6 6-6 6"/>',
  chevronLeft: '<path d="m15 6-6 6 6 6"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.7 8.4 2 12 2 12s3.5 7 10 7c1.6 0 3-.4 4.3-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  warning: '<path d="M12 3 2 21h20z"/><path d="M12 10v5M12 18h.01"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  share: '<path d="M12 3v12"/><path d="m7 8 5-5 5 5"/><path d="M5 12v8h14v-8"/>',
  logout: '<path d="M15 4h4v16h-4"/><path d="M10 17l-5-5 5-5"/><path d="M5 12h11"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6"/><path d="M6 7l1 14h10l1-14M9 7V4h6v3"/>',
  drop: '<path d="M12 3s7 7.5 7 12a7 7 0 0 1-14 0c0-4.5 7-12 7-12z"/>',
  flame: '<path d="M12 22a7 7 0 0 0 7-7c0-5-5-7-5-12-3 2-4 5-4 7-1-1-2-2-2-4-2 2-3 5-3 9a7 7 0 0 0 7 7z"/>',
  wifi: '<path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><path d="M12 19.5h.01"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  receive: '<path d="M17 7 7 17"/><path d="M16 17H7V8"/>',
  swap: '<path d="M7 4 3 8l4 4"/><path d="M3 8h14"/><path d="m17 20 4-4-4-4"/><path d="M21 16H7"/>',
};

export function Icon({ name, className = "" }) {
  return (
    <svg className={`ic ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICON_PATHS[name] || "" }} />
  );
}

export function LogoMark({ size = 32 }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="18" fill="#F7C55A" />
      <path d="M20 20h24L20 44h24M25 32h14" fill="none" stroke="#0B1026" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Big gold coin with the Z, two crossing orbits, small gold dots and "EGP" (same as the iPhone app).
export function OrbitLogo() {
  return (
    <svg className="orbit" viewBox="0 0 280 222" aria-hidden="true">
      <ellipse cx="162" cy="83" rx="110" ry="60" transform="rotate(-20 162 83)" fill="none" className="orbit-line" />
      <ellipse cx="124" cy="113" rx="120" ry="46" transform="rotate(12 124 113)" fill="none" className="orbit-line" />
      <circle cx="140" cy="95" r="62" fill="#F7C55A" className="orbit-coin" />
      <circle cx="140" cy="95" r="52" fill="none" stroke="#9A6A12" strokeOpacity="0.55" strokeWidth="1.2" />
      <path d="M116 71h48l-48 48h48M125.6 95h28.8" fill="none" stroke="#1B2236" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="28" cy="113" r="4" className="orbit-dot" /><circle cx="242" cy="87" r="4.5" className="orbit-dot" />
      <circle cx="82" cy="19" r="2" className="orbit-dot" /><circle cx="220" cy="161" r="2.5" className="orbit-dot" />
      <text x="140" y="214" textAnchor="middle" className="orbit-egp">EGP</text>
    </svg>
  );
}
