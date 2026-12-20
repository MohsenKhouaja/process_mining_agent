import Link from "next/link";
import { LogoMark } from "@/components/brand/Logo";
import { CompanyGrid } from "@/components/landing/CompanyGrid";
import { ScrollStory } from "@/components/landing/ScrollStory";
import "@/components/landing/landing.css";
import { COMPANIES, CREDITS } from "@/lib/companies";

const REPO = "https://github.com/MohsenKhouaja/process_mining_agent";

export default function Landing() {
  return (
    <div className="bloom">
      <a href="#main" className="skip">
        Skip to content
      </a>
      <header className="hero">
        <div className="grain" />
        <nav className="top" aria-label="Main">
          <Link className="logo" href="/" aria-label="Observe, home">
            <LogoMark className="" />
            Observe
          </Link>
          <div className="links">
            <a href="#scene">How it works</a>
            <a href="#cases">Companies</a>
          </div>
          <Link className="nav-btn" href="/app">
            Try it
          </Link>
        </nav>
        <div className="center">
          <h1 className="disp">See how work really flows through a company</h1>
          <p>Every order, invoice and delivery leaves a timestamp in systems like SAP or a CRM. Observe rebuilds the trail with process mining, then answers in plain English: where the money leaks, and what to automate first.</p>
          <div className="cta">
            <Link className="btn hp" href="/app">
              Ask the analyst
            </Link>
            <a className="btn hg" href="#scene">
              See how it works ↓
            </a>
          </div>
        </div>
        <div className="scroll-hint" aria-hidden="true">
          Scroll
          <i />
        </div>
      </header>

      <main id="main">
        <ScrollStory />
        <section className="after" id="cases" aria-labelledby="cases-h">
          <h2 id="cases-h" className="disp">
            Pick a company. Ask the analyst anything.
          </h2>
          <p className="i">Six companies, six different processes. Two are real and anonymised, four are simulated. Each one briefs you on its business before you ask your first question.</p>
          <CompanyGrid />
        </section>
      </main>

      <footer>
        <div className="grain" />
        <div className="foot-row">
          <span className="made">
            Made by <b>Mohsen Khouaja</b>
          </span>
          <a className="gh" href={REPO} target="_blank" rel="noopener noreferrer">
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.92c.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.69 1.25 3.35.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.69 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
            </svg>
            GitHub
          </a>
        </div>
        <p className="foot-note">The animation above is illustrative. Example data: simulated companies from RWTH Aachen and anonymised BPI Challenge logs, all licensed CC BY 4.0. No company is named, and none is a customer of this project.</p>
        <details className="credits">
          <summary>Data credits</summary>
          <ul>
            {CREDITS.map((c) => (
              <li key={c.id}>
                {COMPANIES.find((x) => x.id === c.id)?.short}: {c.text}{" "}
                <a href={c.href} rel="noreferrer">
                  {c.label}
                </a>
              </li>
            ))}
          </ul>
        </details>
      </footer>
    </div>
  );
}
