import { memo, useEffect, useRef, useState } from "react";
import { Cpu, Settings, Zap, Brain, Languages, Sparkles } from "lucide-react";
import type {
  ActiveBrainTelemetry,
  AutoProfile,
  RoutingMode,
} from "../services/aiRouter";

interface ActiveBrainBadgeProps {
  telemetry: ActiveBrainTelemetry | null;
  routingMode: RoutingMode;
  autoProfile: AutoProfile;
  onSelectProfile: (profile: AutoProfile) => void;
  onOpenBrainHub: () => void;
}

const PROFILE_OPTIONS: Array<{
  value: AutoProfile;
  label: string;
  desc: string;
  Icon: typeof Sparkles;
}> = [
  { value: "auto", label: "Auto", desc: "Smart intent routing", Icon: Sparkles },
  { value: "fast", label: "Fast", desc: "Groq → Gemini → OpenRouter", Icon: Zap },
  { value: "deep", label: "Deep", desc: "OpenRouter → NVIDIA → Cohere", Icon: Brain },
  { value: "malayalam", label: "Malayalam", desc: "Gemini → OpenRouter → CF-AI", Icon: Languages },
];

export const ActiveBrainBadge = memo(function ActiveBrainBadge({
  telemetry,
  routingMode,
  autoProfile,
  onSelectProfile,
  onOpenBrainHub,
}: ActiveBrainBadgeProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const badgeText = telemetry
    ? `${telemetry.isFallback ? "FALLBACK" : "BRAIN"}: ${telemetry.label} · ${telemetry.latencyMs}ms`
    : routingMode === "pin"
      ? "BRAIN: PINNED"
      : `BRAIN: ${autoProfile.toUpperCase()}`;

  return (
    <div ref={rootRef} className="relative hidden sm:block">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        title="Active AI Brain — click to switch routing profile or open AI Brain Hub"
        aria-expanded={open}
        className={`flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 font-mono text-[10px] font-medium tracking-[0.08em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nova-accent)] ${
          telemetry?.isFallback
            ? "border-[rgba(255,176,32,0.55)] bg-[rgba(255,176,32,0.1)] text-[var(--nova-amber)] hover:border-[var(--nova-amber)]"
            : "border-[rgba(var(--nova-accent-rgb),0.34)] bg-[rgba(var(--nova-accent-rgb),0.08)] text-[var(--nova-accent)] hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.16)]"
        }`}
      >
        <Cpu className="h-3.5 w-3.5 shrink-0" />
        <span>{badgeText}</span>
      </button>

      {open && (
        <div
          role="menu"
          className="nova-glass absolute right-0 top-11 z-50 w-60 rounded-xl p-2"
        >
          <div className="mb-1.5 border-b border-[rgba(var(--nova-accent-rgb),0.15)] px-2 pb-1.5">
            <p className="font-mono text-[10px] tracking-[0.14em] text-[var(--nova-accent)]">
              ROUTING PROFILE
            </p>
            {telemetry && (
              <p className="mt-0.5 truncate font-mono text-[9px] text-[var(--nova-muted)]">
                Last: {telemetry.model}
              </p>
            )}
          </div>

          <div className="space-y-1">
            {PROFILE_OPTIONS.map(({ value, label, desc, Icon }) => {
              const active = routingMode === "auto" && autoProfile === value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    onSelectProfile(value);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                    active
                      ? "border-[rgba(var(--nova-accent-rgb),0.55)] bg-[rgba(var(--nova-accent-rgb),0.18)] text-[var(--nova-text)]"
                      : "border-transparent text-[var(--nova-muted)] hover:bg-[rgba(var(--nova-accent-rgb),0.08)] hover:text-[var(--nova-text)]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--nova-accent)]" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium">{label}</p>
                    <p className="truncate text-[10px] opacity-75">{desc}</p>
                  </div>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onOpenBrainHub();
            }}
            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[rgba(var(--nova-accent-rgb),0.36)] bg-[rgba(var(--nova-accent-rgb),0.1)] px-2.5 py-1.5 text-xs font-medium text-[var(--nova-text)] transition-colors hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.2)]"
          >
            <Settings className="h-3.5 w-3.5 text-[var(--nova-accent)]" />
            <span>Open AI Brain Hub</span>
          </button>
        </div>
      )}
    </div>
  );
});
