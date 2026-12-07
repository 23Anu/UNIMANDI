/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // UniMandi Brand Design System (Navy #1B2A47, Orange #FF8A2A, Off-white #FDFDFB)
        brand: {
          navy: '#1B2A47',
          'navy-dark': '#111C30',
          orange: '#FF8A2A',
          'orange-hover': '#E57416',
          canvas: '#FDFDFB',
        },
        charcoal: {
          950: '#111C30',
          900: '#1B2A47',
          800: '#243658',
          700: '#31476E',
          600: '#475E85',
          500: '#64748B',
        },
        orange: {
          50: '#FFF7ED',
          100: '#FFEDD5',
          200: '#FED7AA',
          400: '#FFA152',
          500: '#FF8A2A',
          600: '#E57416',
          700: '#C25A0A',
        },
        surface: {
          50: '#FFFFFF',
          100: '#FDFDFB',
          200: '#F5F4F0',
          300: '#EAE8E1',
          400: '#DCD9CF',
          500: '#C8C4B8',
        },
        cream: {
          50: '#FFFFFF',
          100: '#FDFDFB',
          200: '#F5F4F0',
          300: '#EAE8E1',
          400: '#DCD9CF',
          500: '#C8C4B8',
        },
        navy: {
          900: '#111C30',
          800: '#1B2A47',
          700: '#243658',
          600: '#31476E',
          500: '#475E85',
        },
        marigold: {
          400: '#FFA152',
          500: '#FF8A2A',
          600: '#E57416',
          700: '#C25A0A',
        },
        moss: {
          50: '#ECFDF5',
          100: '#D1FAE5',
          500: '#10B981',
          600: '#059669',
          700: '#047857',
        },
        rust: {
          50: '#FEF2F2',
          100: '#FEE2E2',
          500: '#EF4444',
          600: '#DC2626',
          700: '#B91C1C',
        },
        slate: {
          100: '#F1F5F9',
          200: '#E2E8F0',
          300: '#CBD5E1',
          400: '#94A3B8',
          500: '#64748B',
          600: '#475569',
          700: '#334155',
          800: '#1E293B',
        }
      },
      fontFamily: {
        serif: ['Poppins', 'Plus Jakarta Sans', 'sans-serif'],
        display: ['Poppins', 'Plus Jakarta Sans', 'sans-serif'],
        heading: ['Poppins', 'Plus Jakarta Sans', 'sans-serif'],
        sans: ['Inter', 'Plus Jakarta Sans', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        card: '16px',
        control: '12px',
      },
      boxShadow: {
        'card': '0 2px 8px rgba(27, 42, 71, 0.06), 0 1px 2px rgba(27, 42, 71, 0.04)',
        'card-hover': '0 12px 28px -6px rgba(27, 42, 71, 0.14), 0 4px 12px -4px rgba(27, 42, 71, 0.06)',
        'modal': '0 25px 50px -12px rgba(27, 42, 71, 0.28)',
      },
      animation: {
        'reveal-up': 'revealUp 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        'fade-in': 'fadeIn 0.2s ease-out forwards',
        'scale-in': 'scaleIn 0.25s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        'bubble-in': 'bubbleIn 0.22s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        'pulse-subtle': 'pulseSubtle 3s infinite ease-in-out',
        'bounce-subtle': 'bounceSubtle 2s infinite ease-in-out',
        'shimmer': 'shimmer 2.5s infinite linear',
        'float': 'floatParticle 3.5s infinite ease-in-out',
        'float-delayed': 'floatParticle 4s infinite ease-in-out 1.5s',
        'confetti': 'confettiBurst 1.2s ease-out forwards',
        'marquee': 'marquee 28s linear infinite',
        'shine-sweep': 'shineSweep 2s infinite',
      },
      keyframes: {
        revealUp: {
          '0%': { opacity: '0', transform: 'translateY(12px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        scaleIn: {
          '0%': { opacity: '0', transform: 'scale(0.95)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        bubbleIn: {
          '0%': { opacity: '0', transform: 'translateY(8px) scale(0.97)' },
          '100%': { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        pulseSubtle: {
          '0%, 100%': { transform: 'scale(1)', opacity: '0.8' },
          '50%': { transform: 'scale(1.12)', opacity: '1' },
        },
        bounceSubtle: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-6px)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        floatParticle: {
          '0%, 100%': { transform: 'translateY(0) rotate(0deg)' },
          '50%': { transform: 'translateY(-10px) rotate(3deg)' },
        },
        confettiBurst: {
          '0%': { transform: 'scale(0.5) translateY(0)', opacity: '1' },
          '50%': { transform: 'scale(1.2) translateY(-20px)', opacity: '0.9' },
          '100%': { transform: 'scale(1) translateY(-40px)', opacity: '0' },
        },
        marquee: {
          '0%': { transform: 'translateX(0%)' },
          '100%': { transform: 'translateX(-50%)' },
        },
        shineSweep: {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(200%)' },
        }
      }
    },
  },
  plugins: [],
}
