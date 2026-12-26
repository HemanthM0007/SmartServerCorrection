/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      colors: {
        void: "#080B14",
        surface: "#0D1220",
        sidebar: "#0A0F1C",
        accent: "#6366F1",
        "accent-secondary": "#8B5CF6",
      },
    },
  },
  plugins: [],
};
