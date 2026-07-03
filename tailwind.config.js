/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{js,ts,tsx}', './components/**/*.{js,ts,tsx}'],

  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Satoshi-Regular', 'sans-serif'],
        satoshi: ['Satoshi-Regular', 'sans-serif'],
        satoshiMedium: ['Satoshi-Medium', 'sans-serif'],
        satoshiSemiBold: ['Satoshi-Bold', 'sans-serif'],
        satoshiBold: ['Satoshi-Black', 'sans-serif'],
      },
      colors: {
        // Brand theme: linear-gradient(#12192b 17%, #2f578c). `primary` is the
        // flat fallback (gradient's bottom blue) used for small accents; large
        // surfaces use the <BrandGradient /> component directly.
        primary: '#2f578c',
        brandDark: '#12192b',
        light: '#FFFFFF1F',
        success: '#4CAF50',
        error: '#F44336',
      },
    },
  },
  plugins: [],
};
