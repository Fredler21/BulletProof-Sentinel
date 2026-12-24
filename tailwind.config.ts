import type { Config } from "tailwindcss";

/**
 * Design tokens from the Stitch design system "Bulletproof Sentinel AI"
 * (dark, Inter + JetBrains Mono, flat 8px cards, cyan primary, severity
 * scale red/orange/amber/sky/green). The `sentinel` keys are kept so every
 * existing screen picks the new palette up without edits; `sev` is the
 * severity scale; `neon` only drives the Live Console theatre view.
 */
const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        sentinel: {
          bg: "#0a0e16",
          panel: "#0f1623",
          panelHover: "#161f30",
          border: "#1e293b",
          borderStrong: "#334155",
          accent: "#22d3ee",
          accentHover: "#06b6d4",
          accentMuted: "#0e7490",
          onAccent: "#0a0e16",
          danger: "#ef4444",
          warn: "#f59e0b",
          ok: "#10b981",
          info: "#38bdf8",
          fg: "#f8fafc",
          muted: "#94a3b8",
          faint: "#64748b",
          dim: "#475569",
        },
        sev: {
          critical: "#ef4444",
          high: "#f97316",
          medium: "#f59e0b",
          low: "#38bdf8",
          healthy: "#10b981",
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
      borderRadius: {
        DEFAULT: "4px",
        sm: "4px",
        md: "6px",
        lg: "8px",
        xl: "8px",
        "2xl": "12px",
      },
      boxShadow: {
        // Flat surfaces: cards carry a 1px border, not a shadow.
        card: "none",
        "card-hover": "none",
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
