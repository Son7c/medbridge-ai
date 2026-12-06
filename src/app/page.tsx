import { Activity, HeartPulse, PhoneCall } from "lucide-react";
import { TriageWorkspace } from "@/components/TriageWorkspace";

export default function HomePage() {
  return (
    <div className="relative flex min-h-screen flex-col">
      {/* Tactile fractalNoise clinical paper grain overlay */}
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-50 h-full w-full opacity-[0.14] mix-blend-multiply print:hidden"
      >
        <filter id="medbridge-paper-grain">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.75"
            numOctaves="4"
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

      <header className="relative z-10 border-b border-[#D6D1C7] bg-[#FDFCF9]/90 print:bg-white">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#D6D1C7] bg-[#F6F4EF] text-[#047857]">
                <HeartPulse className="h-4 w-4" aria-hidden="true" />
              </span>
              <h1 className="font-display text-2xl font-medium tracking-[-0.025em] text-[#18181B] sm:text-[1.75rem]">
                MedBridge AI
              </h1>
            </div>
            <span className="border-l border-[#D6D1C7] pl-3.5 text-xs font-medium text-[#52525B]">
              Healthcare &amp; Emergency Response
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 print:hidden">
            <div className="inline-flex items-center gap-2 rounded-md border border-[#D6D1C7] bg-[#F6F4EF] px-3 py-1.5 text-xs font-medium text-[#18181B]">
              <span
                className="h-1.5 w-1.5 rounded-full bg-[#047857]"
                aria-hidden="true"
              />
              <Activity
                className="h-3.5 w-3.5 text-[#047857]"
                aria-hidden="true"
              />
              <span>
                Gemini Multimodal + Deterministic Verification Engine
              </span>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-[#B91C1C]/35 bg-[#FEF2F2] px-3 py-1.5 font-mono text-xs font-medium text-[#991B1B]">
              <PhoneCall
                className="h-3.5 w-3.5 text-[#B91C1C]"
                aria-hidden="true"
              />
              Emergency: 108 / 112
            </span>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="relative z-10 mx-auto w-full max-w-7xl flex-1 px-5 py-7 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#047857] sm:px-8 lg:py-10"
      >
        <TriageWorkspace />
      </main>

      <footer className="relative z-10 border-t border-[#D6D1C7] bg-[#FDFCF9]/85 py-4 text-xs text-[#52525B] print:bg-white">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-2 px-5 sm:px-8">
          <p>
            Non-diagnostic clinical structuring and decision support. Always
            verify critical findings with licensed emergency clinicians.
          </p>
          <p className="font-mono text-[11px] font-medium text-[#18181B]">
            Emergency Medical Services: 108 / 112
          </p>
        </div>
      </footer>
    </div>
  );
}
