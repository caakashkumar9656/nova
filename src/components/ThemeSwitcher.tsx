import { memo } from "react";

export type HudTheme = "cyan" | "gold" | "crimson";

export const HUD_THEME_OPTIONS: Array<{
  id: HudTheme;
  label: string;
  color: string;
  rgb: [number, number, number];
}> = [
  { id: "cyan", label: "N.O.V.A. Cyan", color: "#00f0ff", rgb: [0, 240, 255] },
  { id: "gold", label: "Mark-85 Gold", color: "#ffb703", rgb: [255, 183, 3] },
  { id: "crimson", label: "Stealth Crimson", color: "#ff2a5f", rgb: [255, 42, 95] },
];

export function getThemeRgb(theme: HudTheme): [number, number, number] {
  const match = HUD_THEME_OPTIONS.find((t) => t.id === theme);
  return match ? match.rgb : [0, 240, 255];
}

interface ThemeSwitcherProps {
  theme: HudTheme;
  onChange: (theme: HudTheme) => void;
}

export const ThemeSwitcher = memo(function ThemeSwitcher({
  theme,
  onChange,
}: ThemeSwitcherProps) {
  return (
    <div
      role="group"
      aria-label="HUD color theme"
      className="flex items-center gap-1.5 rounded-lg border border-[rgba(var(--nova-accent-rgb),0.26)] bg-[#040e1a]/75 px-2 py-1.5"
    >
      {HUD_THEME_OPTIONS.map((opt) => {
        const active = theme === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            title={opt.label}
            aria-label={`Switch theme to ${opt.label}`}
            aria-pressed={active}
            className={`relative flex h-4 w-4 items-center justify-center rounded-full transition-transform duration-150 hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
              active ? "scale-110 ring-2 ring-white/75" : "opacity-65 hover:opacity-100"
            }`}
            style={{
              backgroundColor: opt.color,
              boxShadow: active ? `0 0 10px ${opt.color}` : "none",
            }}
          />
        );
      })}
    </div>
  );
});
