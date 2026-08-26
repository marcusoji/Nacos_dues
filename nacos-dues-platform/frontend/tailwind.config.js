/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Institutional green — the NACOS brand anchor across the app.
        ink: {
          50: "#F0FAF4",
          100: "#DDF4E7",
          200: "#BBE6CE",
          300: "#89CEA8",
          400: "#4FA774",
          500: "#2E8A4C",
          600: "#207A3F",
          700: "#1A6434",
          800: "#134D27",
          900: "#0C3A1B",
          950: "#062311",
        },
        // Action green — every "pay", "confirm", link affordance.
        accent: {
          50: "#EEF9F2",
          100: "#D9F2E3",
          200: "#B4E5C7",
          300: "#84CFA2",
          400: "#4DB57B",
          500: "#1F9E5F",
          600: "#178A50",
          700: "#137342",
          800: "#105E36",
          900: "#0C4A2B",
        },
        // Verification gold — reserved for receipts, seals, "verified"
        // moments. Used sparingly so it keeps its meaning.
        seal: {
          50: "#FBF6E9",
          100: "#F5E9C4",
          200: "#EBD088",
          300: "#DDB556",
          400: "#CA9A2E",
          500: "#B07F1D",
          600: "#8C6316",
          700: "#684A11",
        },
        success: {
          50: "#EDFBF3",
          100: "#D2F5E1",
          500: "#1E8E5A",
          600: "#166F46",
          700: "#125839",
        },
        danger: {
          50: "#FDF0EF",
          100: "#FBDCDA",
          500: "#C23B3B",
          600: "#A32E2E",
          700: "#802626",
        },
        warn: {
          50: "#FEF8ED",
          100: "#FCEBC7",
          500: "#B5790F",
          600: "#93600B",
        },
        surface: {
          DEFAULT: "#FBFBFD",
          raised: "#FFFFFF",
          sunken: "#F2F3F8",
        },
      },
      fontFamily: {
        display: ["'Space Grotesk'", "system-ui", "sans-serif"],
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
        mono: ["'JetBrains Mono'", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(14, 21, 48, 0.04), 0 1px 12px rgba(14, 21, 48, 0.05)",
        raised: "0 4px 24px rgba(14, 21, 48, 0.10)",
      },
      borderRadius: {
        xl: "0.875rem",
        "2xl": "1.25rem",
      },
      backgroundImage: {
        "dot-grid": "radial-gradient(circle, rgba(255,255,255,0.14) 1px, transparent 1px)",
      },
      backgroundSize: {
        "dot-grid": "20px 20px",
      },
      keyframes: {
        "check-pop": {
          "0%": { transform: "scale(0.6)", opacity: "0" },
          "60%": { transform: "scale(1.08)", opacity: "1" },
          "100%": { transform: "scale(1)", opacity: "1" },
        },
        "fade-up": {
          "0%": { transform: "translateY(6px)", opacity: "0" },
          "100%": { transform: "translateY(0)", opacity: "1" },
        },
      },
      animation: {
        "check-pop": "check-pop 0.45s cubic-bezier(0.16, 1, 0.3, 1)",
        "fade-up": "fade-up 0.3s ease-out",
      },
    },
  },
  plugins: [],
};
