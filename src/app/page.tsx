import { HeartPulse, PhoneCall, ShieldCheck } from "lucide-react";
import { TriageWorkspace } from "@/components/TriageWorkspace";

export default function HomePage() {
  return (
    <div className="clinical-canvas-gradient relative flex min-h-screen flex-col print:bg-none">
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-40 h-full w-full opacity-[0.07] mix-blend-multiply print:hidden"
      >
        <filter id="medbridge-paper-grain">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.75"
            numOctaves="3"
            stitchTiles="stitch"
          />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect
          width="100%"
          height="100%"
          filter="url(#medbridge-paper-grain)"
        />
      </svg>

      <header className="relative z-10 border-b border-[#D6D1C7] bg-[#FDFCF9] print:bg-white">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#0F766E]/25 bg-[#F0FDFA] text-[#0F766E]">
              <HeartPulse className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div>
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <h1 className="font-display text-xl font-medium tracking-[-0.025em] text-[#18181B] sm:text-2xl">
                  MedBridge AI
                </h1>
                <span className="text-xs font-medium text-[#52525B]">
                  Clinical Triage &amp; Emergency Intake
                </span>
              </div>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-[#52525B]">
                <ShieldCheck
                  className="h-3.5 w-3.5 shrink-0 text-[#0F766E]"
                  aria-hidden="true"
                />
                <span>Non-diagnostic clinical decision support</span>
              </p>
            </div>
          </div>

          <nav
            aria-label="Emergency services"
            className="flex items-center gap-2 print:hidden"
          >
            <span className="hidden text-xs font-medium text-[#52525B] sm:inline">
              India EMS:
            </span>
            <a
              href="tel:108"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[#991B1B]/30 bg-[#FEF2F2] px-3 py-1.5 font-mono text-xs font-semibold text-[#991B1B] transition-colors hover:border-[#991B1B]/60 hover:bg-[#FEE2E2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FDFCF9]"
            >
              <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
              Call 108
            </a>
            <a
              href="tel:112"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[#991B1B]/30 bg-[#FEF2F2] px-3 py-1.5 font-mono text-xs font-semibold text-[#991B1B] transition-colors hover:border-[#991B1B]/60 hover:bg-[#FEE2E2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FDFCF9]"
            >
              Call 112
            </a>
          </nav>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="relative z-10 mx-auto w-full max-w-7xl flex-1 px-4 py-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] sm:px-6 lg:px-8 lg:py-8"
      >
        <TriageWorkspace />
      </main>

      <footer className="relative z-10 border-t border-[#D6D1C7] bg-[#FDFCF9] py-4 text-xs text-[#52525B] print:bg-white">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
          <p>
            Non-diagnostic clinical structuring and decision support. Verify
            findings with licensed clinicians.
          </p>
          <p className="font-mono text-xs text-[#52525B]">
            Gemini Multimodal · Deterministic Verification
          </p>
        </div>
      </footer>
    </div>
  );
}
