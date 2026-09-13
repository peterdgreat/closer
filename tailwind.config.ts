import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        terracotta: "#B5502E",
        "terracotta-dark": "#8C3B22",
        burgundy: "#5C2A2A",
        taupe: "#8C6A4E",
        espresso: "#241A15",
        sand: "#EADBC8",
        cream: {
          DEFAULT: "#F6EEE3",
          50: "#FFFbf5",
          100: "#F7F1E8",
          200: "#EDE4D6",
          300: "#DBCFBC",
        },
        ink: {
          DEFAULT: "#2A211B",
          500: "#6B5D50",
          700: "#3D342C",
          900: "#1C1712",
        },
        forest: {
          50: "#FDF0EA",
          100: "#F5D8CC",
          600: "#B5502E",
          700: "#B5502E",
          800: "#8C3B22",
          900: "#5C2A2A",
        },
        clay: {
          50: "#FDF4F0",
          100: "#FBE9E1",
          500: "#C45C26",
          600: "#A44A1C",
        },
      },
      boxShadow: {
        'premium': '0 4px 20px -4px rgba(28, 23, 18, 0.08), 0 2px 8px -2px rgba(28, 23, 18, 0.04)',
        'premium-hover': '0 12px 24px -6px rgba(28, 23, 18, 0.12), 0 4px 12px -2px rgba(28, 23, 18, 0.06)',
      },
      borderRadius: {
        '4xl': '2rem',
        '5xl': '2.5rem',
      },
      fontFamily: {
        sans: ["var(--font-nunito)", "ui-sans-serif", "system-ui", "sans-serif"],
        serif: ["var(--font-fraunces)", "Georgia", "serif"],
      },
      minHeight: {
        tap: "48px",
      },
      minWidth: {
        tap: "48px",
      },
    },
  },
  plugins: [],
};

export default config;
