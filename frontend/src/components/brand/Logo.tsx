import Link from "next/link";

/** Mark: three event-log rows of different lengths and the case they lead to. Original artwork, drawn in currentColor. */
export function LogoMark({ className = "size-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <path d="M3 7h6M3 12h13M3 17h9" />
      <circle cx="19.5" cy="12" r="2" />
    </svg>
  );
}

export function Wordmark({ href = "/", className = "", collapse = false }: { href?: string; className?: string; collapse?: boolean }) {
  return (
    <Link href={href} className={`inline-flex items-center gap-2.5 rounded-md ${className}`} aria-label="Observe, home">
      <LogoMark />
      <span className={`text-[1.15rem] font-[650] leading-none tracking-[-0.02em] ${collapse ? "hidden min-[480px]:inline" : ""}`}>Observe</span>
    </Link>
  );
}
