/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        indigoPrimary: {
          DEFAULT: '#4338CA',
          hover: '#3730A3',
          soft: '#EEF2FF',
        },
        kineticMint: {
          DEFAULT: '#10B981',
        },
        pureCloud: '#F8FAFC',
        obsidianSlate: '#0F172A',
      },
    },
  },
  plugins: [],
};
