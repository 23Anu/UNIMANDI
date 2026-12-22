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
        // Neutral grays use Tailwind's built-in `slate` palette.
        brand: {
          navy: '#1B2A47',
          'navy-dark': '#111C30',
          orange: '#FF8A2A',
          'orange-hover': '#E57416',
          canvas: '#FDFDFB',
        },
        // Semantic status colors
        success: {
          light: '#ECFDF5',
          DEFAULT: '#059669',
          dark: '#047857',
          border: '#A7F3D0',
        },
        warning: {
          light: '#FFFBEB',
          DEFAULT: '#D97706',
          dark: '#B45309',
          border: '#FDE68A',
        },
        danger: {
          light: '#FFF1F2',
          DEFAULT: '#E11D48',
          dark: '#BE123C',
          border: '#FECDD3',
        },
        info: {
          light: '#EFF6FF',
          DEFAULT: '#2563EB',
          dark: '#1D4ED8',
          border: '#BFDBFE',
        },
      },
      fontFamily: {
        serif: ['Poppins', 'sans-serif'],
        display: ['Poppins', 'sans-serif'],
        heading: ['Poppins', 'sans-serif'],
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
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
        'shine': 'shineSweep 1.8s ease-in-out infinite',
        'shine-sweep': 'shineSweep 2s infinite',
        'pulse-glow': 'pulseGlow 2.5s ease-in-out infinite',
        'heart-pop': 'heartPop 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards',
        'scan-laser': 'scanLaser 2s linear infinite',
        'scanner-laser': 'scannerLaser 2.2s ease-in-out infinite',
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
          '0%': { transform: 'translateX(-120%) skewX(-20deg)' },
          '100%': { transform: 'translateX(220%) skewX(-20deg)' },
        },
        pulseGlow: {
          '0%, 100%': { transform: 'scale(1)', opacity: '0.8' },
          '50%': {
            transform: 'scale(1.08)',
            opacity: '1',
            filter: 'drop-shadow(0 0 12px rgba(255, 138, 42, 0.45))',
          },
        },
        heartPop: {
          '0%': { transform: 'scale(1)' },
          '40%': { transform: 'scale(1.35) rotate(-12deg)' },
          '70%': { transform: 'scale(0.9) rotate(8deg)' },
          '100%': { transform: 'scale(1) rotate(0deg)' },
        },
        scanLaser: {
          '0%': { transform: 'translateY(-100%)' },
          '50%': {
            transform: 'translateY(300%)',
            boxShadow: '0 0 15px 3px rgba(16, 185, 129, 0.6)',
            opacity: '1',
          },
          '100%': { transform: 'translateY(-100%)', opacity: '0' },
        },
        scannerLaser: {
          '0%, 100%': { top: '0%', opacity: '0.8' },
          '50%': { top: '92%', opacity: '1' },
        },
      },
    },
  },
  plugins: [],
};
