/** Mark: a pixel pickaxe on an 8 × 8 grid. Original artwork, drawn in currentColor. */
export function LogoMark({ className = "size-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 8 8" className={className} aria-hidden fill="currentColor" shapeRendering="crispEdges">
      <path d="M1 0h4v1H1zM3 1h3v1H3zM4 2h3v1H4zM3 3h1v1H3zM5 3h2v1H5zM2 4h1v1H2zM6 4h1v1H6zM1 5h1v1H1zM6 5h1v1H6zM0 6h1v1H0z" />
    </svg>
  );
}

/** A plain link, not next/link: the landing page is static HTML outside the Next router. */
export function Wordmark({ href = "/", className = "", collapse = false }: { href?: string; className?: string; collapse?: boolean }) {
  return (
    <a href={href} className={`inline-flex items-center gap-2.5 rounded-md ${className}`} aria-label="Process Miner, home">
      <LogoMark />
      <span className={`text-[1.15rem] font-[650] leading-none tracking-[-0.02em] ${collapse ? "hidden min-[480px]:inline" : ""}`}>Process Miner</span>
    </a>
  );
}
