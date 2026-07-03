import { Text, View, Image, TouchableOpacity, Alert } from 'react-native';
import React, { useMemo, useRef, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import { useReactiveClient } from '@dynamic-labs/react-hooks';
import type BottomSheet from '@gorhom/bottom-sheet';
import WithArrowBack from 'layout/WithArrowBack';
import PrimaryButton from 'components/primary-button';
import EditUsernameBottomSheet from 'components/bottom-sheets/edit-username-bottom-sheet';
import { CopyIcon, PencilIcon } from 'components/icons';
import { ARC_TESTNET_EXPLORER_URL, dynamicClient } from 'utils/config';
import { useWallet } from 'context/global-context';
import { formatAddress } from 'utils';

const Profile = () => {
  const { auth } = useReactiveClient(dynamicClient);
  const { walletAddress } = useWallet();
  const editUsernameSheetRef = useRef<BottomSheet>(null);
  const [copied, setCopied] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const user = useMemo(() => auth.authenticatedUser, [auth.authenticatedUser]);
  const username = useMemo(
    () => (user?.metadata as Record<string, string> | undefined)?.['Username'] ?? '',
    [user]
  );

  const handleCopyAddress = async () => {
    if (!walletAddress) return;
    await Clipboard.setStringAsync(walletAddress);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleOpenExplorer = () => {
    if (!walletAddress) return;
    WebBrowser.openBrowserAsync(`${ARC_TESTNET_EXPLORER_URL}/address/${walletAddress}`);
  };

  const handleLogout = () => {
    Alert.alert('Log out', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log out',
        style: 'destructive',
        onPress: async () => {
          try {
            setLoggingOut(true);
            // The root layout's `Stack.Protected` guard keys off `auth.token`,
            // so this swaps the app to the login screen on its own.
            await dynamicClient.auth.logout();
          } catch (error) {
            console.error('Logout failed:', error);
            setLoggingOut(false);
            alert('Could not log out. Please try again.');
          }
        },
      },
    ]);
  };

  const DetailRow = ({
    label,
    value,
    onPress,
    trailing,
  }: {
    label: string;
    value: string;
    onPress?: () => void;
    trailing?: React.ReactNode;
  }) => {
    const Row = (
      <View className="flex-row items-center justify-between bg-white p-4">
        <Text className="font-satoshi text-base text-gray-500">{label}</Text>
        <View className="flex-row items-center gap-2">
          <Text className="font-satoshiMedium text-base text-black">{value}</Text>
          {trailing}
        </View>
      </View>
    );
    return onPress ? (
      <TouchableOpacity activeOpacity={0.6} onPress={onPress}>
        {Row}
      </TouchableOpacity>
    ) : (
      Row
    );
  };

  return (
    <WithArrowBack>
      <View className="flex-1 pt-4">
        {/* Identity header */}
        <View className="items-center gap-3 py-8">
          <Image
            source={require('../assets/images/avatar.png')}
            className="size-24 rounded-full bg-gray-100"
          />
          <View className="flex-row items-center gap-2">
            <Text
              className={
                username
                  ? 'font-satoshiSemiBold text-3xl capitalize text-black'
                  : 'font-satoshiSemiBold text-3xl text-gray-400'
              }>
              {username || 'Add username'}
            </Text>
            <TouchableOpacity onPress={() => editUsernameSheetRef.current?.expand()} hitSlop={8}>
              <PencilIcon color="#2f578c" width={20} height={20} />
            </TouchableOpacity>
          </View>
          <Text className="font-satoshi text-base text-gray-500">{user?.email ?? ''}</Text>
        </View>

        {/* Account details */}
        <View className="gap-px overflow-hidden rounded-2xl bg-gray-100">
          <DetailRow
            label="Wallet address"
            value={copied ? 'Copied!' : walletAddress ? formatAddress(walletAddress) : '—'}
            onPress={handleCopyAddress}
            trailing={<CopyIcon color="#2f578c" width={18} height={18} />}
          />
          <DetailRow label="Network" value="Arc Testnet" />
        </View>

        <TouchableOpacity activeOpacity={0.6} onPress={handleOpenExplorer} className="p-4">
          <Text className="text-center font-satoshiMedium text-base text-primary">
            View wallet on ArcScan
          </Text>
        </TouchableOpacity>

        <PrimaryButton
          label="Log out"
          loading={loggingOut}
          loadingLabel="Logging out..."
          onPress={handleLogout}
          className="mt-auto mb-2 bg-error"
        />
      </View>
      <EditUsernameBottomSheet sheetRef={editUsernameSheetRef} />
    </WithArrowBack>
  );
};

export default Profile;
