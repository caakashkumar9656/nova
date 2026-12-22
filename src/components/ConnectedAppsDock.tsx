import { memo } from "react";
import {
  Camera,
  Code2,
  ExternalLink,
  Mail,
  MapPin,
  MessageCircle,
  Music2,
  PlaySquare,
} from "lucide-react";
import { CONNECTED_APPS } from "../utils/commandRouter";
import type { ConnectedApp } from "../utils/commandRouter";

interface ConnectedAppsDockProps {
  hidden?: boolean;
  onLaunch?: (app: ConnectedApp) => void;
}

function getAppIcon(id: string) {
  switch (id) {
    case "youtube":
      return PlaySquare;
    case "instagram":
      return Camera;
    case "spotify":
      return Music2;
    case "whatsapp":
      return MessageCircle;
    case "gmail":
      return Mail;
    case "github":
      return Code2;
    case "maps":
      return MapPin;
    default:
      return ExternalLink;
  }
}

export const ConnectedAppsDock = memo(function ConnectedAppsDock({
  hidden = false,
  onLaunch,
}: ConnectedAppsDockProps) {
  if (hidden) return null;

  return (
    <nav
      aria-label="Connected Apps Dock"
      className="nova-glass fixed left-4 top-20 z-20 hidden flex-col gap-1.5 rounded-xl p-1.5 lg:flex xl:left-6"
    >
      <span className="px-1 pt-0.5 text-center font-mono text-[9px] tracking-[0.14em] text-[var(--nova-muted)]">
        APPS
      </span>
      {CONNECTED_APPS.map((app) => {
        const Icon = getAppIcon(app.id);
        return (
          <a
            key={app.id}
            href={app.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => onLaunch?.(app)}
            title={`Open ${app.name}`}
            aria-label={`Open ${app.name}`}
            className="group flex h-9 w-9 items-center justify-center rounded-lg border border-transparent text-[var(--nova-muted)] transition-colors hover:border-[rgba(var(--nova-accent-rgb),0.45)] hover:bg-[rgba(var(--nova-accent-rgb),0.12)] hover:text-[var(--nova-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nova-accent)]"
          >
            <Icon className="h-4 w-4" />
          </a>
        );
      })}
    </nav>
  );
});
