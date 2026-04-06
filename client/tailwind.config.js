/**
 * ============================================================
 * DESIGN TOKEN REFERENCE — Madison 88 HRIS & ATS
 * ============================================================
 *
 * BRAND COLORS
 *   brand-primary    #1a3a5c   dark navy — sidebar bg, headings
 *   brand-accent     #185FA5   medium blue — active states, CTAs, focus rings
 *   brand-highlight  #2596BE   sky blue — applicant portal accents
 *
 * SEMANTIC COLORS (each has bg / text / border / solid variants)
 *   success-bg       #f0fdf4   success-text  #15803d
 *   success-border   #bbf7d0   success-solid #16a34a
 *   warning-bg       #fffbeb   warning-text  #b45309
 *   warning-border   #fde68a   warning-solid #d97706
 *   danger-bg        #fef2f2   danger-text   #b91c1c
 *   danger-border    #fecaca   danger-solid  #dc2626
 *   info-bg          #eff6ff   info-text     #1d4ed8
 *   info-border      #bfdbfe   info-solid    #2563eb
 *
 * NEUTRAL PALETTE (Tailwind default gray scale)
 *   gray-50 #f9fafb  gray-100 #f3f4f6  gray-200 #e5e7eb
 *   gray-300 #d1d5db  gray-400 #9ca3af  gray-500 #6b7280
 *   gray-600 #4b5563  gray-700 #374151  gray-800 #1f2937
 *   gray-900 #111827
 *
 * FONT SIZES (with line-heights)
 *   text-xs   11px / 16px    text-sm   13px / 20px
 *   text-base 14px / 22px    text-md   15px / 24px
 *   text-lg   16px / 24px    text-xl   18px / 28px
 *   text-2xl  20px / 28px    text-3xl  24px / 32px
 *
 * FONT FAMILY
 *   font-sans  Inter, system-ui, sans-serif
 *   font-serif Cormorant Garamond, Georgia, serif
 *
 * BORDER RADIUS
 *   rounded-sm   4px    rounded-md   6px
 *   rounded-lg   8px    rounded-xl   12px
 *   rounded-full 9999px
 *
 * BOX SHADOWS
 *   shadow-sm       0 1px 2px 0 rgb(0 0 0 / 0.05)
 *   shadow-md       0 4px 6px -1px rgb(0 0 0 / 0.07), 0 2px 4px -2px rgb(0 0 0 / 0.05)
 *   shadow-lg       0 10px 15px -3px rgb(0 0 0 / 0.08), 0 4px 6px -4px rgb(0 0 0 / 0.05)
 *   shadow-card     0 1px 3px 0 rgb(0 0 0 / 0.06), 0 1px 2px -1px rgb(0 0 0 / 0.04)
 *   shadow-modal    0 20px 25px -5px rgb(0 0 0 / 0.12), 0 8px 10px -6px rgb(0 0 0 / 0.08)
 *   shadow-dropdown 0 4px 12px 0 rgb(0 0 0 / 0.10)
 *
 * BREAKPOINTS (Tailwind defaults — no override needed)
 *   sm: 640px   md: 768px   lg: 1024px   xl: 1280px
 *
 * ============================================================
 */

export default {
  content: [
    "./index.html",
    "./src/**/*.{js,jsx,ts,tsx}",
  ],
  theme: {
    extend: {
      // 1.1 Brand color tokens + 1.2 Neutral palette + 1.3 Semantic color tokens
      colors: {
        // Brand
        'brand-primary':   '#1a3a5c',
        'brand-accent':    '#185FA5',
        'brand-highlight': '#2596BE',

        // Neutral palette (gray-50 through gray-900 — Tailwind defaults, explicit for reference)
        gray: {
          50:  '#f9fafb',
          100: '#f3f4f6',
          200: '#e5e7eb',
          300: '#d1d5db',
          400: '#9ca3af',
          500: '#6b7280',
          600: '#4b5563',
          700: '#374151',
          800: '#1f2937',
          900: '#111827',
        },

        // Semantic tokens
        success: {
          bg:     '#f0fdf4',
          text:   '#15803d',
          border: '#bbf7d0',
          solid:  '#16a34a',
        },
        warning: {
          bg:     '#fffbeb',
          text:   '#b45309',
          border: '#fde68a',
          solid:  '#d97706',
        },
        danger: {
          bg:     '#fef2f2',
          text:   '#b91c1c',
          border: '#fecaca',
          solid:  '#dc2626',
        },
        info: {
          bg:     '#eff6ff',
          text:   '#1d4ed8',
          border: '#bfdbfe',
          solid:  '#2563eb',
        },
      },

      // 1.4 Font-size scale tokens
      fontSize: {
        'xs':   ['11px', { lineHeight: '16px' }],
        'sm':   ['13px', { lineHeight: '20px' }],
        'base': ['14px', { lineHeight: '22px' }],
        'md':   ['15px', { lineHeight: '24px' }],
        'lg':   ['16px', { lineHeight: '24px' }],
        'xl':   ['18px', { lineHeight: '28px' }],
        '2xl':  ['20px', { lineHeight: '28px' }],
        '3xl':  ['24px', { lineHeight: '32px' }],
      },

      // 1.5 Border-radius tokens
      borderRadius: {
        'sm':   '4px',
        'md':   '6px',
        'lg':   '8px',
        'xl':   '12px',
        'full': '9999px',
      },

      // 1.6 Box-shadow tokens
      boxShadow: {
        'sm':       '0 1px 2px 0 rgb(0 0 0 / 0.05)',
        'md':       '0 4px 6px -1px rgb(0 0 0 / 0.07), 0 2px 4px -2px rgb(0 0 0 / 0.05)',
        'lg':       '0 10px 15px -3px rgb(0 0 0 / 0.08), 0 4px 6px -4px rgb(0 0 0 / 0.05)',
        'card':     '0 1px 3px 0 rgb(0 0 0 / 0.06), 0 1px 2px -1px rgb(0 0 0 / 0.04)',
        'modal':    '0 20px 25px -5px rgb(0 0 0 / 0.12), 0 8px 10px -6px rgb(0 0 0 / 0.08)',
        'dropdown': '0 4px 12px 0 rgb(0 0 0 / 0.10)',
      },

      // 1.7 Font family
      fontFamily: {
        sans:  ['Inter', 'system-ui', 'sans-serif'],
        serif: ['Cormorant Garamond', 'Georgia', 'serif'],
      },

      // 1.9 Breakpoints — Tailwind defaults already cover sm:640px, md:768px, lg:1024px, xl:1280px
      // No override needed. Confirmed defaults are sufficient for all responsive requirements.
    },
  },
  plugins: [],
};
