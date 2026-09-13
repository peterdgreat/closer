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
        cream: {
          50: "#FFFbf5",
          100: "#F7F1E8",
          200: "#EDE4D6",
          300: "#DBCFBC",
        },
        ink: {
          500: "#6B5D50",
          700: "#3D342C",
          900: "#1C1712",
        },
        forest: {
          50: "#E9F2ED",
          100: "#D2E5DB",
          600: "#2F6B4F",
          700: "#245540",
          800: "#1B4030",
          900: "#122B20",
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
