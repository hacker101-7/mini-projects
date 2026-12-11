import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/app/**/*.{ts,tsx}',
    './src/components/**/*.{ts,tsx}',
    './src/lib/**/*.{ts,tsx}',
    './src/types/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        // Deep architectural navy
        navy: {
          DEFAULT: '#0A192F',
          900: '#0A192F',
          800: '#0F294A',
          700: '#14375F',
          600: '#1B4A7A',
        },
        // Crisp architectural whites / ice
        ice: {
          DEFAULT: '#F8FAFC',
          blue: '#F1F5F9',
          slate: '#E2E8F0',
        },
        // Blueprint graph-paper
        blueprint: {
          grid: '#CBD5E1',
          paper: '#F1F5F9',
        },
        line: '#0F294A',
      },
      fontFamily: {
        mono: [
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Monaco',
          'Consolas',
          'Liberation Mono',
          'Courier New',
          'monospace',
        ],
      },
      backgroundImage: {
        'graph-paper':
          'linear-gradient(to right, #CBD5E1 1px, transparent 1px), linear-gradient(to bottom, #CBD5E1 1px, transparent 1px)',
        'graph-paper-faint':
          'linear-gradient(to right, rgba(203,213,225,0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(203,213,225,0.45) 1px, transparent 1px)',
      },
      backgroundSize: {
        'graph-24': '24px 24px',
        'graph-32': '32px 32px',
      },
      boxShadow: {
        // Sharp, blueprint-style shadow (no soft neon glow).
        blueprint: '4px 4px 0 0 #0F294A',
        'blueprint-sm': '2px 2px 0 0 #0F294A',
      },
    },
  },
  plugins: [],
};

export default config;
