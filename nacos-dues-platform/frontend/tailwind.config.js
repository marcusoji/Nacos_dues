/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Institutional navy — the "trust" anchor. Used for headers, primary
        // text, and the admin shell. Deliberately not pure black: it reads
        // as "academic/financial institution" rather than "generic dark UI".
        ink: {
          50: "#F1F3F9",
          100: "#E1E5F0",
          200: "#C3CAE0",
          300: "#9AA5C7",
          400: "#6B76A3",
          500: "#4A5480",
          600: "#333C61",
          700: "#252C4A",
          800: "#181D35",
          900: "#0E1530",
          950: "#080B1C",
        },
        // Action blue — every "pay", "confirm", link affordance.
        accent: {
          50: "#EEF3FF",
          100: "#DCE7FF",
          200: "#B9CFFF",
          300: "#8FB0FF",
          400: "#5C86FA",
          500: "#2F6FED",
          600: "#1E56D1",
          700: "#1943A8",
          800: "#173880",
          900: "#152F63",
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
