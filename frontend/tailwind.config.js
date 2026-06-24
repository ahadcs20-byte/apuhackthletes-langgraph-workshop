/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Syne', 'system-ui', 'sans-serif'],
        serif: ['Cormorant Garamond', 'Georgia', 'serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      colors: {
        // ── Amber accent ─────────────────────────────────────
        amber: {
          50:  '#FEFCE8',
          100: '#FEF9C3',
          200: '#FEF08A',
          300: '#FDE047',
          400: '#FACC15',
          500: '#C9A84C',
          600: '#B08C30',
          700: '#92700A',
          800: '#713F12',
          900: '#451A03',
        },
        navy: {
          950: '#070C18',
          900: '#0B1120',
          800: '#111827',
          700: '#1A2640',
          600: '#243352',
        },
        // ── Accent ───────────────────────────────────────
        blue: {
          50:  '#EFF4FF',
          100: '#DBE9FE',
          200: '#BFDBFE',
          300: '#93C5FD',
          400: '#60A5FA',
          500: '#3B82F6',
          600: '#0052CC',
          700: '#004099',
          800: '#003380',
          900: '#00266B',
        },
        // ── Neutrals ─────────────────────────────────────
        ink: {
          950: '#0D1117',
          900: '#1A2332',
          800: '#243048',
          700: '#364257',
          600: '#4C5C74',
          500: '#5B6B82',
          400: '#7B8FA7',
          300: '#9BAEC4',
          200: '#C5D0DE',
          100: '#DDE1E9',
          50:  '#EEF1F6',
        },
        // ── Surfaces ─────────────────────────────────────
        canvas: '#F5F7FA',
        surface: '#FFFFFF',
        // ── Status ───────────────────────────────────────
        status: {
          success: '#0CA678',
          warning: '#F59F00',
          error:   '#E03131',
          info:    '#1C7ED6',
        },
      },
      fontSize: {
        '2xs': ['0.65rem', { lineHeight: '1rem' }],
      },
      boxShadow: {
        'card':    '0 1px 3px rgba(13,17,23,0.08), 0 1px 2px rgba(13,17,23,0.06)',
        'card-md': '0 4px 12px rgba(13,17,23,0.10), 0 2px 4px rgba(13,17,23,0.06)',
        'card-lg': '0 8px 24px rgba(13,17,23,0.12)',
        'focus':   '0 0 0 3px rgba(0,82,204,0.20)',
        'inner':   'inset 0 1px 2px rgba(13,17,23,0.08)',
      },
      borderRadius: {
        'xl': '10px',
        '2xl': '14px',
        '3xl': '18px',
      },
      animation: {
        'fade-in':     'fadeIn 0.2s ease-out',
        'slide-in':    'slideIn 0.2s ease-out',
        'pulse-dot':   'pulseDot 2s ease-in-out infinite',
        'blink':       'blink 1s step-end infinite',
      },
      keyframes: {
        fadeIn:   { from: { opacity: '0' }, to: { opacity: '1' } },
        slideIn:  { from: { opacity: '0', transform: 'translateY(6px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        pulseDot: { '0%,100%': { opacity: '1' }, '50%': { opacity: '0.4' } },
        blink:    { '0%,100%': { opacity: '1' }, '50%': { opacity: '0' } },
      },
    },
  },
  plugins: [],
}
