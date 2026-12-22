import { memo, useEffect, useState } from "react";

function formatClock(date: Date): string {
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

// Strictly isolated so ticking every second NEVER re-renders App or the YouTube iframe
export const HudClock = memo(function HudClock() {
  const [clock, setClock] = useState(() => formatClock(new Date()));

  useEffect(() => {
    const id = window.setInterval(() => setClock(formatClock(new Date())), 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="hidden items-center gap-3 font-mono text-xs tabular-nums tracking-[0.14em] text-[var(--nova-muted)] md:flex">
      <span>{clock}</span>
      <span aria-hidden="true" className="opacity-40">
        |
      </span>
      <span className="text-[var(--nova-text)]/85">C.A. Akash Kumar</span>
    </div>
  );
});
