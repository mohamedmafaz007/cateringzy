import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: '#0E6245',
          dark: '#073D2B',
          light: '#E6F4EE',
          gold: '#F6B926',
          'gold-light': '#FEF5DC',
        },
        surface: {
          bg: '#F6F8F7',
          border: '#E2E8E4',
          muted: '#EFF3F1',
        },
        ink: {
          DEFAULT: '#141B18',
          muted: '#5D6B65',
          light: '#8C9B94',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;

