import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";

interface BootSequenceProps {
  onComplete: () => void;
}

const BOOT_PHASES = [
  "Calibrating neural core",
  "Synchronizing voice interface",
  "Linking live web intelligence",
  "Interface ready",
];

export function BootSequence({ onComplete }: BootSequenceProps) {
  const [phaseIndex, setPhaseIndex] = useState(0);

  useEffect(() => {
    const timers = [
      window.setTimeout(() => setPhaseIndex(1), 520),
      window.setTimeout(() => setPhaseIndex(2), 1060),
      window.setTimeout(() => setPhaseIndex(3), 1620),
      window.setTimeout(() => onComplete(), 2250),
    ];
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [onComplete]);

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-hidden nova-grid-bg px-6">
      {/* Horizontal sweep line */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f0ff] to-transparent shadow-[0_0_24px_rgba(0,240,255,0.85)] animate-nova-scan"
        aria-hidden="true"
      />

      <div className="relative flex flex-col items-center text-center animate-nova-fade-up">
        {/* Expanding arc reactor verification rings */}
        <div className="relative mb-9 flex h-44 w-44 items-center justify-center">
          <svg
            className="absolute inset-0 h-full w-full text-[#00f0ff] animate-nova-spin-fast"
            viewBox="0 0 200 200"
            fill="none"
          >
            <circle
              cx="100"
              cy="100"
              r="90"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeDasharray="65 30 18 30"
              strokeOpacity="0.85"
            />
            <circle
              cx="100"
              cy="100"
              r="76"
              stroke="currentColor"
              strokeWidth="0.9"
              strokeDasharray="6 10"
              strokeOpacity="0.45"
            />
          </svg>
          <svg
            className="absolute inset-4 h-[calc(100%-2rem)] w-[calc(100%-2rem)] text-[#00f0ff] animate-nova-spin-reverse-fast"
            viewBox="0 0 160 160"
            fill="none"
          >
            <circle
              cx="80"
              cy="80"
              r="62"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeDasharray="28 18"
              strokeOpacity="0.7"
            />
          </svg>

          <div className="relative flex h-20 w-20 items-center justify-center rounded-full border border-[#00f0ff]/75 bg-[#00f0ff]/12 shadow-[0_0_45px_rgba(0,240,255,0.45)]">
            <ShieldCheck className="h-9 w-9 text-[#00f0ff]" strokeWidth={1.7} />
          </div>
        </div>

        <p
          className="max-w-xl font-mono text-sm tracking-[0.2em] text-[#00f0ff] sm:text-base"
          style={{ textWrap: "balance" }}
        >
          IDENTITY VERIFIED. WELCOME BACK, C.A. AKASH KUMAR.
        </p>

        <div className="mt-7 w-72 overflow-hidden rounded-full bg-[#00f0ff]/12 p-[1px]">
          <div className="h-1.5 w-full rounded-full bg-gradient-to-r from-[#0088cc] via-[#00f0ff] to-[#9cf8ff] shadow-[0_0_16px_rgba(0,240,255,0.7)] animate-nova-boot-bar" />
        </div>

        <p className="mt-4 font-mono text-xs tracking-[0.14em] text-[#7da6bd]">
          {BOOT_PHASES[phaseIndex]}
        </p>
      </div>
    </div>
  );
}
