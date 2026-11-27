import Link from "next/link";

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5 text-lg font-extrabold tracking-wider">
      <svg width="26" height="26" viewBox="0 0 28 28" aria-hidden="true"><path d="M14 2 25 8v12L14 26 3 20V8z" fill="none" stroke="#22D3EE" strokeWidth="2" /><path d="M9 11l5 8 5-8" fill="none" stroke="#2563EB" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
      VERISTREAM
    </Link>
  );
}
