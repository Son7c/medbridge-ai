import { HeartPulse, PhoneCall, ShieldCheck } from "lucide-react";
import { TriageWorkspace } from "@/components/TriageWorkspace";

export default function HomePage() {
  return (
    <div className="relative flex min-h-screen flex-col">
      {/* Subtle SVG noise grain overlay for calm clinical-editorial surface depth */}
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 h-full w-full opacity-[0.035] print:hidden"
      >
        <filter id="medbridge-surface-grain">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.8"
            numOctaves="3"
            stitchTiles="stitch"
          />
        </filter>
        <rect
          width="100%"
          height="100%"
          filter="url(#medbridge-surface-grain)"
        />
      </svg>

      <header className="relative z-10 border-b border-slate-200/90 bg-white/95 print:border-slate-300 print:bg-white">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-teal-800/20 bg-teal-800 text-white shadow-xs">
              <HeartPulse className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                MedBridge AI
              </h1>
              <p className="text-xs text-slate-600">
                Clinical Triage Structuring &amp; Deterministic Safety
                Verification
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 print:hidden">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-800">
              <ShieldCheck
                className="h-3.5 w-3.5 text-teal-800"
                aria-hidden="true"
              />
              Non-Diagnostic Decision Support
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-300 bg-rose-50 px-3 py-1 font-mono text-xs font-semibold text-rose-900">
              <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
              Emergency: 108 / 112
            </span>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="relative z-10 mx-auto w-full max-w-7xl flex-1 px-4 py-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/40 sm:px-6 lg:px-8 lg:py-8"
      >
        <TriageWorkspace />
      </main>

      <footer className="relative z-10 border-t border-slate-200/90 bg-white/80 py-4 text-xs text-slate-600 print:border-slate-300 print:bg-white">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
          <p>
            MedBridge AI structures multimodal intake for clinician and
            dispatcher handoff. Always verify critical findings clinically.
          </p>
          <p className="font-mono text-[11px] text-slate-700">
            Emergency Medical Services: 108 / 112
          </p>
        </div>
      </footer>
    </div>
  );
}
