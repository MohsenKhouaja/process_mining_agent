"use client";

import { useEffect, useRef } from "react";
import { drawHelmet } from "./draw";
import { drawCompany } from "./scenes";

/** Fills its positioned parent with the company's own scene; the title (h1) stays clear. */
export function CompanyScene({ id }: { id: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => (ref.current ? drawCompany(ref.current, id) : undefined), [id]);
  return <canvas ref={ref} aria-hidden className="pixelated pointer-events-none absolute inset-0 -z-10 size-full" />;
}

export function PixelHelmet({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => (ref.current ? drawHelmet(ref.current) : undefined), []);
  return <canvas ref={ref} aria-hidden className={`pixelated pointer-events-none ${className}`} />;
}
