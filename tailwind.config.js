/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        canvas: "#0A0F0D",
        "canvas-elevated": "#0D1511",
        surface: {
          DEFAULT: "rgba(255,255,255,0.04)",
          hover: "rgba(255,255,255,0.065)",
          active: "rgba(255,255,255,0.085)",
          solid: "#111A15",
          raised: "#152019",
        },
        border: {
          subtle: "rgba(255,255,255,0.06)",
          DEFAULT: "rgba(255,255,255,0.08)",
          strong: "rgba(255,255,255,0.14)",
          focus: "#34D399",
        },
        primary: {
          50: "#ECFDF5",
          100: "#D1FAE5",
          300: "#6EE7B7",
          400: "#34D399",
          500: "#10B981",
          600: "#059669",
          700: "#047857",
          soft: "rgba(16,185,129,0.12)",
          glow: "rgba(16,185,129,0.18)",
        },
        text: {
          primary: "#F3F7F4",
          secondary: "#B2BDB6",
          muted: "#7F8D84",
          disabled: "#56635B",
          onprimary: "#04110B",
        },
        income: "#34D399",
        expense: "#FB7185",
        transfer: "#60A5FA",
        investment: "#A78BFA",
        warning: "#FBBF24",
        danger: "#F87171",
        info: "#7DD3FC",
        neutral: "#94A3B8",
      },
      fontFamily: {
        ui: ['"Plus Jakarta Sans"', "Inter", "system-ui", "sans-serif"],
        data: ['"Geist Mono"', '"SFMono-Regular"', "Consolas", "monospace"],
      },
      borderRadius: {
        xs: "6px",
        sm: "10px",
        md: "14px",
        lg: "18px",
        xl: "22px",
        "2xl": "28px",
      },
      boxShadow: {
        card: "0 1px 2px rgba(0,0,0,0.25), 0 8px 24px rgba(0,0,0,0.20)",
        dialog: "0 12px 40px rgba(0,0,0,0.45)",
      },
      backdropBlur: {
        glass: "14px",
      },
      transitionTimingFunction: {
        standard: "cubic-bezier(0.2, 0, 0, 1)",
        emphasized: "cubic-bezier(0.2, 0.8, 0.2, 1)",
      },
      keyframes: {
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        "scale-in": {
          from: { opacity: "0", transform: "scale(0.97)" },
          to: { opacity: "1", transform: "scale(1)" },
        },
        shimmer: {
          "100%": { transform: "translateX(100%)" },
        },
      },
      animation: {
        "fade-in": "fade-in 180ms cubic-bezier(0.2,0,0,1)",
        "scale-in": "scale-in 180ms cubic-bezier(0.2,0,0,1)",
      },
    },
  },
  plugins: [],
};
