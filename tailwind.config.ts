import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        panel: "#111827",
        ink: "#e5e7eb"
      }
    }
  },
  plugins: []
};

export default config;
