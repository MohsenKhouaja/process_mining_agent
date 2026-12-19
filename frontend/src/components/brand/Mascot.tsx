/**
 * The agent's mascot, "the ledger": the logo's ink tile and its three event-log rows (the middle one in signal
 * orange, the wait), wearing reading glasses. Original artwork.
 *
 * Idle: blinks now and then. Thinking: eyes scan side to side and the orange row stretches, as if reading the log.
 * Colours are fixed (not theme tokens) so it looks the same on light and dark pages; motion is in globals.css
 * and is switched off by the global prefers-reduced-motion rule.
 */
export type MascotState = "idle" | "thinking";

const INK = "oklch(0.27 0.055 262)";
const PAPER = "#efe9dd";

export function Mascot({ state = "idle", className = "size-7", label }: { state?: MascotState; className?: string; label?: string }) {
  return (
    <svg viewBox="0 0 56 56" className={`mascot ${className}`} data-state={state} fill="none" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <rect width="56" height="56" rx="12" fill={INK} />
      <line x1="26" y1="21" x2="30" y2="21" stroke={PAPER} strokeWidth="1.6" />
      <g className="m-eyes">
        <circle cx="20.5" cy="21" r="5.5" fill="#fff" stroke={PAPER} strokeWidth="1.6" />
        <circle cx="35.5" cy="21" r="5.5" fill="#fff" stroke={PAPER} strokeWidth="1.6" />
        <g className="m-pupils">
          <circle cx="20.5" cy="21" r="2.2" fill={INK} />
          <circle cx="35.5" cy="21" r="2.2" fill={INK} />
        </g>
      </g>
      <rect x="15" y="32" width="9" height="2.8" rx="1.4" fill={PAPER} />
      <rect className="m-signal" x="15" y="37" width="22" height="2.8" rx="1.4" fill="var(--signal)" />
      <rect x="15" y="42" width="14" height="2.8" rx="1.4" fill={PAPER} />
    </svg>
  );
}
