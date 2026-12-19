import Link from "next/link";
import { Wordmark } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/brand/ThemeToggle";
import { WRAP } from "./ui";

const LINKS = [
  ["How it works", "#how"],
  ["Examples", "#examples"],
  ["Companies", "#companies"],
] as const;

export function Nav() {
  return (
    <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur">
      <div className={`${WRAP} flex h-16 items-center gap-6`}>
        <Wordmark />
        <nav aria-label="Sections" className="ml-6 hidden items-center gap-1 md:flex">
          {LINKS.map(([l, h]) => (
            <a key={h} href={h} className="rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
              {l}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          <Link href="/app" className="inline-flex h-10 items-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90">
            Try it
          </Link>
        </div>
      </div>
    </header>
  );
}
