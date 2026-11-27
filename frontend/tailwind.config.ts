import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: "#0B1020", surface: "#151F35", border: "#263449", primary: "#2563EB", cyan: "#22D3EE", violet: "#8B5CF6",
        success: "#10B981", warning: "#F59E0B", danger: "#EF4444", fg: "#F8FAFC", muted: "#94A3B8",
      },
      fontFamily: { sans: ["var(--font-inter)", "system-ui", "sans-serif"], display: ["var(--font-sora)", "system-ui", "sans-serif"], mono: ["var(--font-mono)", "ui-monospace", "monospace"] },
      boxShadow: { glow: "0 0 0 1px rgba(34,211,238,.25), 0 8px 32px rgba(37,99,235,.18)" },
    },
  },
  plugins: [],
} satisfies Config;
