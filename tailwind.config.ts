import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        carbon: {
          950: '#060709',
          900: '#0B0D11',
          850: '#0F1218',
          800: '#151922',
          700: '#1D212A',
          600: '#2B3240',
        },
        mint: {
          400: '#00D182',
          500: '#00B36E',
        },
        crimson: {
          400: '#FF4757',
          500: '#E03546',
        },
        gold: {
          400: '#F0B429',
          500: '#D99E17',
        },
        cobalt: {
          400: '#4C8DFF',
          500: '#3574E2',
        },
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-jetbrains-mono)', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};

export default config;
