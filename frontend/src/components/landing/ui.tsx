import { ArrowRight } from "lucide-react";
import Link from "next/link";

export const WRAP = "mx-auto w-full max-w-6xl px-4 sm:px-8";

export function TryButton({ href = "/app", children = "Try it", className = "" }: { href?: string; children?: React.ReactNode; className?: string }) {
  return (
    <Link href={href} className={`group inline-flex h-12 items-center justify-center gap-2 rounded-md bg-primary px-6 text-[0.95rem] font-semibold text-primary-foreground shadow-sm transition-[opacity,transform] hover:opacity-90 active:translate-y-px ${className}`}>
      {children}
      <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}

export function SectionHead({ id, eyebrow, title, children }: { id: string; eyebrow: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="max-w-2xl">
      <p className="eyebrow text-signal-ink">{eyebrow}</p>
      <h2 id={id} className="mt-3 text-[1.875rem] font-semibold leading-[1.1] sm:text-[2.5rem]">
        {title}
      </h2>
      {children && <p className="mt-4 max-w-[60ch] text-[1.0625rem] leading-relaxed text-muted-foreground">{children}</p>}
    </div>
  );
}
