import Link from "next/link";

/** Mark: three event-log rows, the middle one stretched and in signal orange (the wait). Original artwork. */
export function LogoMark({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" className={className} aria-hidden fill="none">
      <rect width="28" height="28" rx="6" className="fill-primary" />
      <rect x="6" y="7.5" width="9" height="3" rx="1.5" className="fill-primary-foreground" />
      <rect x="6" y="12.5" width="16" height="3" rx="1.5" fill="var(--signal)" />
      <rect x="6" y="17.5" width="11" height="3" rx="1.5" className="fill-primary-foreground" />
    </svg>
  );
}

export function Wordmark({ href = "/", className = "", collapse = false }: { href?: string; className?: string; collapse?: boolean }) {
  return (
    <Link href={href} className={`inline-flex items-center gap-2.5 rounded-md ${className}`} aria-label="Observe, home">
      <LogoMark />
      <span className={`font-heading text-[1.2rem] font-semibold leading-none tracking-tight ${collapse ? "hidden min-[480px]:inline" : ""}`}>Observe</span>
    </Link>
  );
}
