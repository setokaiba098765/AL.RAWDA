import type { Config } from "tailwindcss";

export default {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#1e293b",
        brand: { 50: "#eff6ff", 100: "#dbeafe", 600: "#2563eb", 700: "#1d4ed8" },
        positive: "#16865b",
        negative: "#c2413b",
        surface: "#f5f7fa"
      },
      boxShadow: { card: "0 2px 10px rgba(15, 23, 42, .05)" }
    }
  },
  plugins: []
} satisfies Config;
