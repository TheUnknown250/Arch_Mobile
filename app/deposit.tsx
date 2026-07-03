import { Text, View, Image, TouchableOpacity } from 'react-native';
import React, { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { QrCodeSvg } from 'react-native-qr-svg';
import * as Clipboard from 'expo-clipboard';
import { BRAND_BLUE } from 'components/brand-gradient';
import { useWallet } from 'context/global-context';
import { formatAddress } from 'utils';
import { CopyIcon, XIcon } from 'components/icons';

const SIZE = 250;

const Deposit = () => {
  const router = useRouter();
  const { walletAddress } = useWallet();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!walletAddress) return;
    await Clipboard.setStringAsync(walletAddress);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <SafeAreaView className="flex-1 bg-white">
      {/* Grabber gives the sheet a neat top gap and a clear dismiss affordance
          (the modal's own top safe-area inset is ~0 in this presentation). */}
      <View className="items-center pb-2 pt-4">
        <View className="h-1.5 w-12 rounded-full bg-gray-300" />
      </View>
      {/* Modal header: title + close. `router.back()` dismisses the modal. */}
      <View className="flex-row items-center justify-end px-4 pt-1">
        <TouchableOpacity
          onPress={() => router.back()}
          activeOpacity={0.8}
          className="size-10 items-center justify-center rounded-full bg-light">
          <XIcon color="#111827" width={20} height={20} />
        </TouchableOpacity>
      </View>

      <View className="flex-1 items-center justify-center gap-8 px-4 pb-8 pt-4">
        <View className="w-3/5 flex-col items-center justify-center gap-2">
          <Text className="font-satoshiSemiBold text-2xl">Deposit</Text>
          <Text className="text-center font-satoshi text-base text-gray-500">
            Scan the QR code or copy your wallet address to receive funds.
          </Text>
        </View>

        <View style={{ height: SIZE + 45 }}>
          {walletAddress ? (
            <QrCodeSvg
              style={{ padding: 10, borderRadius: 20, backgroundColor: BRAND_BLUE, borderWidth: 8 }}
              value={walletAddress}
              frameSize={SIZE}
              contentCells={4}
              dotColor="#FFFFFF"
              content={
                <Image
                  source={require('../assets/images/qr-logo.png')}
                  style={{
                    width: 65,
                    height: 65,
                    alignSelf: 'center',
                    marginTop: -5,
                    marginLeft: -5,
                  }}
                />
              }
            />
          ) : null}
        </View>

        <View className="w-full items-center gap-4">
          <Text className="font-satoshiMedium text-xl tracking-widest">
            {walletAddress ? formatAddress(walletAddress) : '—'}
          </Text>
          <TouchableOpacity
            onPress={handleCopy}
            activeOpacity={0.8}
            disabled={!walletAddress}
            className="w-4/5 flex-row items-center justify-center gap-3 rounded-xl bg-primary py-4">
            <CopyIcon color="#FFFFFF" width={20} height={20} />
            <Text className="text-center font-satoshiSemiBold text-lg text-white">
              {copied ? 'Copied!' : 'Copy Address'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
};

export default Deposit;
