import BottomSheet, {
  BottomSheetBackdrop,
  BottomSheetView,
  BottomSheetTextInput,
} from '@gorhom/bottom-sheet';
import React, { useRef, useState } from 'react';
import { View, Text, Keyboard, TextInput } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReactiveClient } from '@dynamic-labs/react-hooks';
import { dynamicClient } from 'utils/config';
import PrimaryButton from 'components/primary-button';

// Same input styling as the auth sheet, for visual consistency across sheets.
// `leading-tight` matters: text-lg's tall line-height clips single-line
// TextInput glyphs with the custom Satoshi font.
const INPUT_CLASS =
  'font-satoshi h-14 rounded-xl border border-gray-300 bg-white px-4 text-lg leading-tight text-black';

interface EditUsernameBottomSheetProps {
  sheetRef: React.RefObject<BottomSheet | null>;
}

const EditUsernameBottomSheet = ({ sheetRef }: EditUsernameBottomSheetProps) => {
  const insets = useSafeAreaInsets();
  const { auth } = useReactiveClient(dynamicClient);
  const inputRef = useRef<TextInput>(null);
  const isOpenRef = useRef(false);

  const user = auth.authenticatedUser;
  const username = (user?.metadata as Record<string, string> | undefined)?.['Username'] ?? '';

  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmed = draft.trim();
  const canSave = !!trimmed && trimmed !== username;

  // Seed the draft with the CURRENT username each time the sheet opens (not on
  // mount — the name may have changed since), and reset everything on close so
  // a reopened sheet never shows a stale draft or error.
  const handleSheetChange = (index: number) => {
    if (index >= 0 && !isOpenRef.current) {
      isOpenRef.current = true;
      setDraft(username);
      setError(null);
      // Focus after the open animation settles; re-check openness in case the
      // user flicked the sheet closed within that window.
      setTimeout(() => {
        if (isOpenRef.current) inputRef.current?.focus();
      }, 350);
    }
    if (index === -1) {
      isOpenRef.current = false;
      setDraft('');
      setError(null);
      setSaving(false);
    }
  };

  const handleSave = async () => {
    if (!canSave || saving) return;
    Keyboard.dismiss();
    setSaving(true);
    setError(null);
    try {
      // The app stores the display name in Dynamic user metadata under
      // "Username" (that's what the home greeting reads) — spread the existing
      // metadata so other keys survive the update.
      await dynamicClient.auth.updateUser({
        metadata: {
          ...((user?.metadata as Record<string, unknown> | undefined) ?? {}),
          Username: trimmed,
        },
      });
      // Pull the fresh profile through the reactive store so every screen
      // reading the username re-renders with the new value.
      await dynamicClient.auth.refreshUser();
      sheetRef.current?.close();
    } catch (err) {
      console.error('Failed to update username:', err);
      setError('Could not save your username. Please try again.');
    } finally {
      setSaving(false);
    }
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
      // OS ignores the manifest's `adjustResize` and never resizes the window,
      // so the sheet has to translate itself above the keyboard (see the same
      // note in auth-bottom-sheet).
      android_keyboardInputMode="adjustPan"
      onChange={handleSheetChange}
      backdropComponent={(props) => (
        <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} pressBehavior="close" />
      )}>
      <BottomSheetView
        className="gap-5 px-5 pt-3"
        style={{ paddingBottom: Math.max(insets.bottom, 20) + 16 }}>
        <View className="gap-1">
          <Text className="font-satoshiSemiBold text-2xl text-black">Edit username</Text>
          <Text className="font-satoshi text-base text-gray-500">
            This is the name people see when you send or receive money.
          </Text>
        </View>

        <View className="gap-2">
          <BottomSheetTextInput
            ref={inputRef as any}
            value={draft}
            onChangeText={(text) => {
              setDraft(text);
              if (error) setError(null);
            }}
            placeholder="Username"
            placeholderTextColor="#9CA3AF"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={24}
            returnKeyType="done"
            onSubmitEditing={handleSave}
            editable={!saving}
            className={INPUT_CLASS}
          />
          {error ? <Text className="font-satoshi text-sm text-error">{error}</Text> : null}
        </View>

        <PrimaryButton
          label="Save"
          loadingLabel="Saving..."
          loading={saving}
          disabled={!canSave}
          onPress={handleSave}
        />
      </BottomSheetView>
    </BottomSheet>
  );
};

export default EditUsernameBottomSheet;
