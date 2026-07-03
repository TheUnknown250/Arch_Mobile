import { Text, TextInput, TouchableOpacity, View, ActivityIndicator } from 'react-native';
import React, { useMemo, useState } from 'react';
import WithArrowBack from '@/layout/WithArrowBack';
import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowRightIcon, QrCodeIcon, UserIcon, WalletIcon } from '@/components/icons';
import { makeAuthenticatedRequest } from '@/services/auth';
import { useWallet } from '@/context/global-context';
import { getAddress, isAddress } from 'viem';

// Pulls an EVM address out of free-form recipient input: a plain 0x… address,
// or a wallet/EIP-681 QR payload like "ethereum:0x…@chainId/transfer". The \b
// boundaries stop a longer hex blob (e.g. a 32-byte tx hash) from being
// mistaken for an address. Mixed-case candidates must pass the EIP-55
// checksum; single-case ones can't carry a checksum, so they're accepted and
// normalized to their checksummed form.
const extractEvmAddress = (raw: string): `0x${string}` | null => {
  const candidate = raw.trim().match(/\b(0x[0-9a-fA-F]{40})\b/)?.[1];
  if (!candidate) return null;
  const hex = candidate.slice(2);
  const isMixedCase = /[a-f]/.test(hex) && /[A-F]/.test(hex);
  if (isMixedCase && !isAddress(candidate)) return null;
  try {
    return getAddress(candidate.toLowerCase());
  } catch {
    return null;
  }
};

const shortenAddress = (address: string) => `${address.slice(0, 6)}...${address.slice(-4)}`;

const Recipient = () => {
  const localSearchParams = useLocalSearchParams();
  const payload = localSearchParams.payload as string | undefined;
  // A scanned QR may wrap the address in a URI (ethereum:0x…@chainId) — seed
  // the field with the clean address so the user sees what will be paid.
  const [recipient, setRecipient] = useState<string>(() =>
    payload ? (extractEvmAddress(payload) ?? payload) : ''
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const { walletAddress } = useWallet();

  const evmAddress = useMemo(() => (recipient ? extractEvmAddress(recipient) : null), [recipient]);
  const isSelf =
    !!evmAddress && !!walletAddress && evmAddress.toLowerCase() === walletAddress.toLowerCase();

  const handleResolveUser = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await makeAuthenticatedRequest(
        '/api/resolve-user',
        {
          method: 'POST',
          body: { payload: recipient },
        },
        walletAddress
      );
      console.log('Resolve user response:', data);
      router.push({
        pathname: '/amount',
        params: { recipient: data.user.email, address: data.user.walletAddress },
      });
    } catch (error) {
      console.error('Error resolving user:', error);
      setError('No user found. Enter a valid username, email, or wallet address.');
    } finally {
      setLoading(false);
    }
  };

  const handleContinue = () => {
    if (evmAddress) {
      if (isSelf) return;
      // A raw wallet address needs no backend resolution — go straight to the
      // amount step. The shortened form is what downstream screens display.
      router.push({
        pathname: '/amount',
        params: { recipient: shortenAddress(evmAddress), address: evmAddress },
      });
      return;
    }
    handleResolveUser();
  };

  return (
    <WithArrowBack>
      <View className="flex-1 gap-16 bg-white pt-4">
        <View className="flex-1">
          <View className="mb-8">
            <Text className="font-satoshiSemiBold text-4xl">Enter Recipient</Text>
            <Text className="font-satoshiRegular text-base text-gray-500">
              Enter the recipient&apos;s email, username, or wallet address to send money to
            </Text>
          </View>

          <View className="mb-6 flex-row items-center justify-between gap-2">
            <TextInput
              value={recipient}
              onChangeText={(text) => {
                setRecipient(text);
                if (error) setError(null);
              }}
              placeholder="Username, email, or 0x address"
              className="font-satoshiRegular flex-1 rounded-lg border border-gray-300 p-4 text-base leading-tight text-black"
              placeholderTextColor="#9CA3AF"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Link href="/scan" asChild>
              <TouchableOpacity
                activeOpacity={0.8}
                className="items-center justify-center rounded-lg border border-gray-300 p-0.5">
                <QrCodeIcon color="black" width={40} height={40} />
              </TouchableOpacity>
            </Link>
          </View>
          {recipient && recipient.length > 4 ? (
            <View className="gap-3">
              <View className="flex-row items-center gap-4">
                <View className="flex-1 flex-row items-center gap-2">
                  <View className="size-12 items-center justify-center rounded-full bg-gray-300">
                    {evmAddress ? (
                      <WalletIcon color="black" width={24} height={24} />
                    ) : (
                      <UserIcon color="black" width={24} height={24} fill="#9CA3AF" />
                    )}
                  </View>
                  <View>
                    <Text className="font-satoshiSemiBold text-base leading-tight">
                      {evmAddress ? 'External wallet' : 'Recipient'}
                    </Text>
                    <Text className="font-satoshiSemiBold text-lg leading-tight">
                      {evmAddress ? shortenAddress(evmAddress) : recipient}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  onPress={handleContinue}
                  activeOpacity={0.8}
                  disabled={loading || isSelf}>
                  <View className="">
                    {loading ? (
                      <ActivityIndicator size="small" color="black" />
                    ) : (
                      <ArrowRightIcon color="black" width={24} height={24} />
                    )}
                  </View>
                </TouchableOpacity>
              </View>
              {isSelf ? (
                <Text className="font-satoshiRegular text-sm text-error">
                  That&apos;s your own wallet address — enter someone else&apos;s.
                </Text>
              ) : null}
              {error ? (
                <Text className="font-satoshiRegular text-sm text-error">{error}</Text>
              ) : null}
            </View>
          ) : null}
        </View>
      </View>
    </WithArrowBack>
  );
};

export default Recipient;
