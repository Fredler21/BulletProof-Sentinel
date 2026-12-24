import type { Config } from "tailwindcss";

/**
 * Design tokens for the Sentinel console (Stitch design system
 * "Bulletproof Sentinel console"). The look follows the classic honeypot
 * console pattern: a deep green brand band across the top with the search box,
 * the section tabs and the page title, and white cards floating over its
 * bottom edge on a cool grey canvas.
 *
 * Two shifts share one set of class names: Day shift (light, default) and
 * Night shift (dark, toggled with the switch in the band). The values live as
 * CSS variables in globals.css; `.dark` on <html> swaps them. `sev` is the
 * severity scale; `neon` only drives the Live Console theatre view, which
 * stays dark in both shifts.
 */
const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        sentinel: {
          bg: "rgb(var(--s-bg) / <alpha-value>)",
          panel: "rgb(var(--s-panel) / <alpha-value>)",
          panelHover: "rgb(var(--s-panel-hover) / <alpha-value>)",
          border: "rgb(var(--s-border) / <alpha-value>)",
          borderStrong: "rgb(var(--s-border-strong) / <alpha-value>)",
          accent: "rgb(var(--s-accent) / <alpha-value>)",
          accentHover: "rgb(var(--s-accent-hover) / <alpha-value>)",
          accentMuted: "rgb(var(--s-accent-muted) / <alpha-value>)",
          onAccent: "rgb(var(--s-on-accent) / <alpha-value>)",
          band: "rgb(var(--s-band) / <alpha-value>)",
          bandDeep: "rgb(var(--s-band-deep) / <alpha-value>)",
          onBand: "rgb(var(--s-on-band) / <alpha-value>)",
          danger: "rgb(var(--sev-critical) / <alpha-value>)",
          warn: "rgb(var(--sev-medium) / <alpha-value>)",
          ok: "rgb(var(--sev-healthy) / <alpha-value>)",
          info: "rgb(var(--sev-low) / <alpha-value>)",
          fg: "rgb(var(--s-fg) / <alpha-value>)",
          body: "rgb(var(--s-body) / <alpha-value>)",
          muted: "rgb(var(--s-muted) / <alpha-value>)",
          faint: "rgb(var(--s-faint) / <alpha-value>)",
          dim: "rgb(var(--s-dim) / <alpha-value>)",
        },
        sev: {
          critical: "rgb(var(--sev-critical) / <alpha-value>)",
          high: "rgb(var(--sev-high) / <alpha-value>)",
          medium: "rgb(var(--sev-medium) / <alpha-value>)",
          low: "rgb(var(--sev-low) / <alpha-value>)",
          healthy: "rgb(var(--sev-healthy) / <alpha-value>)",
        },
        neon: {
          pink: "#ff2bd6",
          cyan: "#22d3ee",
          purple: "#a855f7",
          green: "#22ff88",
          red: "#ff5577",
          amber: "#ffb020",
        },
      },
      fontFamily: {
        sans: ["Inter Variable", "Inter", "system-ui", "sans-serif"],
        mono: [
          "JetBrains Mono Variable",
          "JetBrains Mono",
          "ui-monospace",
          "SFMono-Regular",
          "monospace",
        ],
      },
      fontSize: {
        "headline-lg": ["28px", { lineHeight: "36px", letterSpacing: "-0.02em", fontWeight: "600" }],
        "headline-md": ["22px", { lineHeight: "28px", letterSpacing: "-0.015em", fontWeight: "600" }],
        "headline-sm": ["18px", { lineHeight: "24px", letterSpacing: "-0.01em", fontWeight: "600" }],
        "title-md": ["15px", { lineHeight: "20px", fontWeight: "600" }],
        "body-md": ["14px", { lineHeight: "20px" }],
        "body-sm": ["12px", { lineHeight: "18px" }],
        "label-md": ["12px", { lineHeight: "16px", letterSpacing: "0.02em", fontWeight: "500" }],
        "label-sm": ["11px", { lineHeight: "14px", letterSpacing: "0.04em", fontWeight: "600" }],
      },
      maxWidth: {
        console: "1440px",
      },
      borderRadius: {
        DEFAULT: "6px",
        sm: "4px",
        md: "8px",
        lg: "10px",
        xl: "12px",
        "2xl": "16px",
      },
      boxShadow: {
        // Cards float: a soft two-layer shadow plus a 1px border.
        card: "0 1px 2px rgba(16, 24, 40, 0.05), 0 1px 3px rgba(16, 24, 40, 0.08)",
        "card-hover": "0 4px 14px rgba(16, 24, 40, 0.12), 0 1px 3px rgba(16, 24, 40, 0.08)",
        raised: "0 10px 30px rgba(16, 24, 40, 0.14), 0 2px 6px rgba(16, 24, 40, 0.08)",
        // Neon glows retained for the Live Console theatre view.
        "neon-cyan": "0 0 12px rgba(34,211,238,0.55), 0 0 32px rgba(34,211,238,0.18)",
        "neon-pink": "0 0 12px rgba(255,43,214,0.55), 0 0 32px rgba(255,43,214,0.18)",
        "neon-green": "0 0 12px rgba(34,255,136,0.55), 0 0 28px rgba(34,255,136,0.18)",
        "neon-red": "0 0 12px rgba(255,85,119,0.55), 0 0 28px rgba(255,85,119,0.18)",
      },
      keyframes: {
        "pulse-ring": {
          "0%": { transform: "scale(0.6)", opacity: "0.9" },
          "100%": { transform: "scale(2.4)", opacity: "0" },
        },
        scanline: {
          "0%": { transform: "translateY(-100%)" },
          "100%": { transform: "translateY(100%)" },
        },
        flicker: {
          "0%,100%": { opacity: "1" },
          "47%": { opacity: "1" },
          "48%": { opacity: "0.4" },
          "50%": { opacity: "1" },
        },
        ticker: {
          "0%": { opacity: "0", transform: "translateY(-6px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "pulse-ring": "pulse-ring 1.8s cubic-bezier(0.22,1,0.36,1) infinite",
        scanline: "scanline 6s linear infinite",
        flicker: "flicker 4s infinite",
        ticker: "ticker 240ms ease-out",
      },
    },
  },
  plugins: [],
};

export default config;
