import type { Config } from "tailwindcss";

/**
 * Design tokens for the Sentinel console. Two shifts share one set of class
 * names: Night shift (dark, default) and Day shift (light). The values live
 * as CSS variables in globals.css; `.dark` on <html> swaps them. `sev` is
 * the severity scale. The Live console keeps the night palette in both
 * shifts and uses the same tokens.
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
      },
      fontFamily: {
        sans: ["var(--font-inter)", "Inter", "system-ui", "sans-serif"],
        display: ["var(--font-sora)", "Sora", "system-ui", "sans-serif"],
        mono: ["var(--font-jetbrains)", "JetBrains Mono", "ui-monospace", "monospace"],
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
      screens: {
        // Short windows: the icon rail tightens its rhythm so a super admin's
        // seventeen items fit a 900px tall window without scrolling.
        short: { raw: "(max-height: 920px)" },
      },
      maxWidth: {
        console: "1440px",
      },
      borderRadius: {
        DEFAULT: "10px",
        sm: "6px",
        md: "10px",
        lg: "12px",
        xl: "12px",
        "2xl": "16px",
      },
      boxShadow: {
        // Cards are flat: a 1px border carries the edge. Only sheets and menus lift.
        card: "none",
        "card-hover": "none",
        raised: "0 10px 30px rgba(16, 24, 40, 0.14), 0 2px 6px rgba(16, 24, 40, 0.08)",
      },
      keyframes: {
        "pulse-ring": {
          "0%": { transform: "scale(0.6)", opacity: "0.9" },
          "100%": { transform: "scale(2.4)", opacity: "0" },
        },
      },
      animation: {
        "pulse-ring": "pulse-ring 1.8s cubic-bezier(0.22,1,0.36,1) infinite",
      },
    },
  },
  plugins: [],
};

export default config;
