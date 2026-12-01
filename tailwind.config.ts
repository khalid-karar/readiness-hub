import type { Config } from 'tailwindcss';
export default {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: { extend: { colors: { navy: '#0B1F3A', gold: '#C9A227' } } },
  plugins: [],
} satisfies Config;
