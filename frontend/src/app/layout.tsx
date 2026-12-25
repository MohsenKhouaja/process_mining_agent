import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";

const sans = Geist({ variable: "--font-geist", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
/** Figures only. The same file the landing page uses. */
const pixel = localFont({ variable: "--font-geist-pixel", src: "../../public/landing/fonts/GeistPixel-Square.woff2", preload: false });

export const metadata: Metadata = {
  title: { default: "Process Miner: see how work really flows through a company", template: "%s | Process Miner" },
  description: "An AI analyst for business operations. It rebuilds how work really flows from a company's event log with process mining, then answers in plain English: where the money leaks, and what to automate first.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${pixel.variable} antialiased`}>
      <body>{children}</body>
    </html>
  );
}
