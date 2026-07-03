import React from 'react';
import { Text, TouchableOpacity, ActivityIndicator, TouchableOpacityProps } from 'react-native';
import { cn } from 'utils';

interface PrimaryButtonProps extends TouchableOpacityProps {
  label: string;
  loading?: boolean;
  loadingLabel?: string;
}

/**
 * The single primary-button shape for the whole app: a solid brand-blue fill
 * (never a gradient), fading to a lighter tint when disabled/loading so every
 * button reads the same across every screen and bottom sheet. Extra props
 * (onPress, accessibility, etc.) are forwarded, so it also works as a
 * `<Link asChild>` child. Pass `className` to tweak layout (e.g. `mt-auto`).
 */
const PrimaryButton = ({
  label,
  loading = false,
  loadingLabel,
  disabled = false,
  className,
  ...rest
}: PrimaryButtonProps) => {
  const inactive = disabled || loading;
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      {...rest}
      disabled={inactive}
      className={cn(
        'w-full flex-row items-center justify-center gap-3 rounded-xl py-4',
        inactive ? 'bg-primary/50' : 'bg-primary',
        className
      )}>
      {loading ? <ActivityIndicator size="small" color="#FFFFFF" /> : null}
      <Text className="text-center font-satoshiSemiBold text-lg text-white">
        {loading ? (loadingLabel ?? label) : label}
      </Text>
    </TouchableOpacity>
  );
};

export default PrimaryButton;
