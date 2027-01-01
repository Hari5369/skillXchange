/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        charcoal: 'var(--plum)',
        offwhite: 'var(--page)',
        accent: 'var(--accent)',
        plum: 'var(--plum)',
        plumdeep: 'var(--plum-deep)',
        cream: 'var(--cream)',
        ink: 'var(--ink)',
        muted: 'var(--muted)',
        card: 'var(--card)',
        line: 'rgba(59,27,54,.12)',
      },
      borderRadius: {
        control: 'var(--radius-control)',
        card: 'var(--radius-card)',
      },
      fontFamily: {
        display: ['"Source Serif 4"', 'Georgia', 'serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};
