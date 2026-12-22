import { memo, useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Terminal } from "lucide-react";

export interface ActivityEvent {
  id: string;
  time: string;
  tag: string;
  message: string;
}

interface ActivityTerminalProps {
  events: ActivityEvent[];
  hidden?: boolean;
}

export const ActivityTerminal = memo(function ActivityTerminal({
  events,
  hidden = false,
}: ActivityTerminalProps) {
  const [collapsed, setCollapsed] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current && !collapsed) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [events, collapsed]);

  if (hidden) return null;

  return (
    <div
      aria-label="System Activity Terminal"
      className="nova-glass fixed bottom-24 left-4 z-20 hidden w-[290px] flex-col overflow-hidden rounded-lg transition-opacity duration-200 lg:flex xl:left-6 xl:w-[310px]"
    >
      <button
        type="button"
        onClick={() => setCollapsed((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 border-b border-[rgba(var(--nova-accent-rgb),0.18)] px-3 py-1.5 text-left transition-colors hover:bg-[rgba(var(--nova-accent-rgb),0.06)]"
      >
        <div className="flex items-center gap-1.5 font-mono text-[10px] font-medium tracking-[0.16em] text-[var(--nova-accent)]">
          <Terminal className="h-3 w-3 shrink-0" />
          <span>ACTIVITY LOG</span>
        </div>
        {collapsed ? (
          <ChevronUp className="h-3.5 w-3.5 text-[var(--nova-muted)]" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 text-[var(--nova-muted)]" />
        )}
      </button>

      {!collapsed && (
        <div
          ref={scrollRef}
          className="nova-scroll max-h-[120px] space-y-1 overflow-y-auto px-3 py-2 font-mono text-[10px] leading-relaxed"
        >
          {events.slice(-14).map((ev) => (
            <div key={ev.id} className="flex gap-1.5 text-[var(--nova-text)]/80">
              <span className="shrink-0 tabular-nums text-[var(--nova-muted)]">
                {ev.time}
              </span>
              <span className="shrink-0 text-[var(--nova-accent)]">[{ev.tag}]</span>
              <span className="truncate">{ev.message}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
});
