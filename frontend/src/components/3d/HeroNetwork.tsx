/** Landing-page hero art: lightweight inline SVG (also the no-WebGL / no-JS fallback). */
export function HeroNetwork() {
  const nodes: [number, number, string][] = [[90, 110, "#2563EB"], [440, 120, "#2563EB"], [450, 300, "#8B5CF6"], [110, 330, "#F59E0B"], [260, 50, "#2563EB"]];
  return (
    <svg viewBox="0 0 520 440" role="img" aria-label="Network of agents connected to a central blockchain core" className="h-auto w-full max-w-[560px]">
      <defs><radialGradient id="core" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#22D3EE" stopOpacity=".5" /><stop offset="1" stopColor="#2563EB" stopOpacity="0" /></radialGradient></defs>
      <circle cx="260" cy="220" r="190" fill="url(#core)" />
      <ellipse cx="260" cy="220" rx="200" ry="70" fill="none" stroke="#263449" strokeWidth="1.5" />
      {nodes.map(([x, y, c], i) => <line key={i} x1="260" y1="220" x2={x} y2={y} stroke={i === 2 ? "#8B5CF6" : "#22D3EE"} strokeWidth={i === 2 ? 2.5 : 1.5} opacity=".7" />)}
      {nodes.map(([x, y, c], i) => <circle key={`n${i}`} cx={x} cy={y} r="22" fill="#151F35" stroke={c} strokeWidth="2" />)}
      <circle cx="355" cy="260" r="5" fill="#22D3EE"><animate attributeName="cx" values="260;450;260" dur="4s" repeatCount="indefinite" /><animate attributeName="cy" values="220;300;220" dur="4s" repeatCount="indefinite" /></circle>
      <path d="M260 185 292 203v34L260 255 228 237v-34z" fill="#151F35" stroke="#22D3EE" strokeWidth="2" />
      <path d="M246 214l10 14 18-22" fill="none" stroke="#10B981" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
