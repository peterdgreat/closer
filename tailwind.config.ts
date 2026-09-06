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
        },
        ink: {
          700: "#3D342C",
          900: "#1C1712",
        },
        forest: {
          600: "#2F6B4F",
          700: "#245540",
          800: "#1B4030",
        },
        clay: {
          500: "#C45C26",
          600: "#A44A1C",
        },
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
