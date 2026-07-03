import React from 'react';
import { LinearGradient, LinearGradientProps } from 'expo-linear-gradient';

// App brand theme: linear-gradient(#12192b 17%, #2f578c) — dark navy at the top
// 17% fading to a mid blue at the bottom. `BRAND_BLUE` is the flat fallback used
// for small accents (tab tint, QR, badges) where a gradient doesn't make sense.
export const BRAND_GRADIENT_COLORS = ['#12192b', '#2f578c'] as const;
export const BRAND_GRADIENT_LOCATIONS = [0.17, 1] as const;
export const BRAND_BLUE = '#2f578c';
export const BRAND_DARK = '#12192b';

type BrandGradientProps = Omit<LinearGradientProps, 'colors' | 'locations'> & {
  colors?: LinearGradientProps['colors'];
  locations?: LinearGradientProps['locations'];
};

/**
 * Brand background gradient. NativeWind (jsxImportSource) forwards `className` to
 * `style` here, so callers can pass Tailwind layout classes (rounded, padding,
 * alignment) exactly as they did with the old `bg-primary` surfaces.
 */
const BrandGradient = ({
  colors = BRAND_GRADIENT_COLORS as unknown as LinearGradientProps['colors'],
  locations = BRAND_GRADIENT_LOCATIONS as unknown as LinearGradientProps['locations'],
  start = { x: 0, y: 0 },
  end = { x: 0, y: 1 },
  children,
  ...props
}: BrandGradientProps) => {
  return (
    <LinearGradient colors={colors} locations={locations} start={start} end={end} {...props}>
      {children}
    </LinearGradient>
  );
};

export default BrandGradient;
