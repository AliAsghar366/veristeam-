import Link from "next/link";

export function Logo() {
  return (
    <Link href="/" className="font-display flex items-center gap-2.5 text-lg font-bold tracking-wide">
      <svg width="30" height="30" viewBox="0 0 28 28" aria-hidden="true">
        <defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#22D3EE" /><stop offset="1" stopColor="#8B5CF6" /></linearGradient></defs>
        <path d="M14 1.8 25.2 8v12L14 26.2 2.8 20V8z" fill="rgba(99,102,241,.18)" stroke="url(#lg)" strokeWidth="1.8" />
        <path d="M9 11l5 8 5-8" fill="none" stroke="url(#lg)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      VeriStream
    </Link>
  );
}
