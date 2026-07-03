import BottomSheet, {
  BottomSheetBackdrop,
  BottomSheetView,
  BottomSheetTextInput,
} from '@gorhom/bottom-sheet';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, Keyboard, TextInput } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dynamicClient } from 'utils/config';
import { cn } from 'utils';
import PrimaryButton from 'components/primary-button';

// Custom email-OTP login, replacing Dynamic's prebuilt `ui.auth.show()` flow.
// We drive Dynamic's headless auth API directly and let the root layout's
// `Stack.Protected` guard (which keys off the reactive `auth.token`) navigate
// away from `/login` the moment `verifyOTP` completes — so this sheet only has
// to collect the email + code and surface errors.
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_LENGTH = 6;

// Shared styling so both steps stay visually consistent. `bg-primary` is the
// same brand blue (#2f578c / BRAND_BLUE) used as the navigation active tint.
// `leading-tight` is required: `text-lg` also sets a 28px line-height, and a
// tall line-height on a single-line TextInput offsets/clips the text vertically
// in its padded box (worse with the custom Satoshi font), so we tighten it back
// to the glyph height so the text sits centered.
const INPUT_CLASS =
  'font-satoshi h-14 rounded-xl border border-gray-300 bg-white px-4 text-lg leading-tight text-black';

type Step = 'email' | 'otp';

interface AuthBottomSheetProps {
  sheetRef: React.RefObject<BottomSheet | null>;
}

const AuthBottomSheet = ({ sheetRef }: AuthBottomSheetProps) => {
  const insets = useSafeAreaInsets();
  const otpInputRef = useRef<TextInput>(null);

  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resending, setResending] = useState(false);

  const emailValid = EMAIL_REGEX.test(email.trim());
  const otpValid = otp.length === OTP_LENGTH;

  // Reset to a clean email step whenever the sheet is fully dismissed, so a
  // reopened sheet never shows a stale code/step or a lingering error.
  const resetState = useCallback(() => {
    setStep('email');
    setEmail('');
    setOtp('');
    setError(null);
    setIsSubmitting(false);
    setResending(false);
  }, []);

  // Focus the code field as soon as we advance to the OTP step.
  useEffect(() => {
    if (step === 'otp') {
      const timer = setTimeout(() => otpInputRef.current?.focus(), 350);
      return () => clearTimeout(timer);
    }
  }, [step]);

  const handleSendOTP = async () => {
    if (!emailValid || isSubmitting) return;
    Keyboard.dismiss();
    setError(null);
    setIsSubmitting(true);
    try {
      await dynamicClient.auth.email.sendOTP(email.trim().toLowerCase());
      setOtp('');
      setStep('otp');
    } catch (err) {
      console.error('Failed to send OTP:', err);
      setError('Could not send the code. Check the email and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Accepts the code explicitly so it can be driven straight from the last
  // keystroke (auto-submit) without waiting for the async `otp` state to commit.
  const handleVerifyOTP = async (code: string = otp) => {
    if (code.length !== OTP_LENGTH || isSubmitting) return;
    Keyboard.dismiss();
    setError(null);
    setIsSubmitting(true);
    try {
      await dynamicClient.auth.email.verifyOTP(code);
      // Success: the reactive `auth.token` now flips `isAuthenticated` in the
      // root layout, which swaps to the authenticated stack and unmounts this
      // screen. Close the sheet so it isn't mid-animation during that swap.
      sheetRef.current?.close();
    } catch (err) {
      console.error('Failed to verify OTP:', err);
      setError('That code was incorrect or expired. Try again.');
      setOtp('');
      otpInputRef.current?.focus();
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendOTP = async () => {
    if (resending || isSubmitting) return;
    setError(null);
    setResending(true);
    try {
      await dynamicClient.auth.email.resendOTP();
    } catch (err) {
      console.error('Failed to resend OTP:', err);
      setError('Could not resend the code. Please try again.');
    } finally {
      setResending(false);
    }
  };

  const handleChangeEmail = () => {
    setOtp('');
    setError(null);
    setStep('email');
  };

  return (
    <BottomSheet
      ref={sheetRef}
      index={-1}
      enablePanDownToClose
      enableDynamicSizing
      keyboardBehavior="interactive"
      keyboardBlurBehavior="restore"
      // Must stay `adjustPan`: SDK 54 Android is always edge-to-edge, where the
      // OS ignores the manifest's `adjustResize` and never resizes the window.
      // With the prop set to `adjustResize` the sheet trusts that resize to lift
      // it (it zeroes its own keyboard offset), so the keyboard just covers it.
      // `adjustPan` makes the sheet translate itself by the keyboard height.
      android_keyboardInputMode="adjustPan"
      onClose={resetState}
      backdropComponent={(props) => (
        <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} pressBehavior="close" />
      )}>
      <BottomSheetView
        className="gap-5 px-5 pt-3"
        style={{ paddingBottom: Math.max(insets.bottom, 20) + 16 }}>
        {step === 'email' ? (
          <>
            <View className="gap-1">
              <Text className="font-satoshiSemiBold text-2xl text-black">Log in or sign up</Text>
              <Text className="font-satoshi text-base text-gray-500">
                Enter your email and we&apos;ll send you a verification code.
              </Text>
            </View>

            <View className="gap-2">
              <BottomSheetTextInput
                value={email}
                onChangeText={(text) => {
                  setEmail(text);
                  if (error) setError(null);
                }}
                placeholder="you@example.com"
                placeholderTextColor="#9CA3AF"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType="go"
                onSubmitEditing={handleSendOTP}
                editable={!isSubmitting}
                className={INPUT_CLASS}
              />
              {error ? <Text className="font-satoshi text-sm text-error">{error}</Text> : null}
            </View>

            <PrimaryButton
              label="Continue"
              loadingLabel="Sending code..."
              loading={isSubmitting}
              disabled={!emailValid}
              onPress={handleSendOTP}
            />
          </>
        ) : (
          <>
            <View className="gap-1">
              <Text className="font-satoshiSemiBold text-2xl text-black">Enter code</Text>
              <Text className="font-satoshi text-base text-gray-500">
                We sent a {OTP_LENGTH}-digit code to{' '}
                <Text className="font-satoshiMedium text-black">{email.trim().toLowerCase()}</Text>.
              </Text>
            </View>

            <View className="gap-2">
              <BottomSheetTextInput
                ref={otpInputRef as any}
                value={otp}
                onChangeText={(text) => {
                  const next = text.replace(/[^0-9]/g, '').slice(0, OTP_LENGTH);
                  setOtp(next);
                  if (error) setError(null);
                  // Auto-verify once the full code is entered (or pasted) — a
                  // number pad has no natural submit key, so this is the submit.
                  if (next.length === OTP_LENGTH) handleVerifyOTP(next);
                }}
                placeholder="123456"
                placeholderTextColor="#9CA3AF"
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                maxLength={OTP_LENGTH}
                editable={!isSubmitting}
                // pl-6 offsets the 8px trailing letter-spacing so the code reads centered.
                className={cn(INPUT_CLASS, 'text-center tracking-[8px] pl-6')}
              />
              {error ? <Text className="font-satoshi text-sm text-error">{error}</Text> : null}
            </View>

            <PrimaryButton
              label="Verify"
              loadingLabel="Verifying..."
              loading={isSubmitting}
              disabled={!otpValid}
              onPress={() => handleVerifyOTP()}
            />

            <View className="flex-row items-center justify-center gap-1">
              <Text className="font-satoshi text-sm text-gray-500">Didn&apos;t get a code?</Text>
              <TouchableOpacity onPress={handleResendOTP} disabled={resending || isSubmitting}>
                <Text className="font-satoshiMedium text-sm text-primary">
                  {resending ? 'Resending...' : 'Resend'}
                </Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity onPress={handleChangeEmail} disabled={isSubmitting}>
              <Text className="text-center font-satoshiMedium text-sm text-gray-500">
                Use a different email
              </Text>
            </TouchableOpacity>
          </>
        )}
      </BottomSheetView>
    </BottomSheet>
  );
};

export default AuthBottomSheet;
