import React, { useState } from 'react';
import { View, Text, Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import WithArrowBack from 'layout/WithArrowBack';
import { router, useLocalSearchParams } from 'expo-router';
import * as Crypto from 'expo-crypto';
import { UnlinkIcon } from 'components/icons';
import { useReactiveClient } from '@dynamic-labs/react-hooks';
import { arcTestnet, dynamicClient } from 'utils/config';
import { encodeFunctionData, Abi, maxUint256, parseUnits } from 'viem';
import { CASHLINK_ESCROW_ABI, ERC20_ABI } from 'utils/abi';
import { toUtf8Bytes, keccak256 } from 'ethers';
import { CASHLINK_ESCROW_ADDRESS, USDC_ADDRESS, USDC_DECIMALS } from 'utils/constants';
import { readContract, writeContract } from 'utils/contract-call';
import { makeAuthenticatedRequest } from 'services/auth';
import { useGlobalContext } from 'context/global-context';
import BrandGradient from 'components/brand-gradient';
import PrimaryButton from 'components/primary-button';

export default function ConfirmCashLink() {
  const localSearchParams = useLocalSearchParams();
  const { wallets, viem } = useReactiveClient(dynamicClient);
  const { addCashLink, fetchCashLinks } = useGlobalContext();
  const [isLoading, setIsLoading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState('');

  const cashAmount = localSearchParams.amount;

  const handleSend = async () => {
    try {
      const wallet = wallets.primary;
      if (!wallet || isLoading) {
        return;
      }

      setIsLoading(true);
      setLoadingMessage('Preparing transaction...');

      if (Platform.OS === 'ios') {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } else {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      }

      const primaryWallet = wallets.primary;
      if (!primaryWallet) {
        setIsLoading(false);
        return;
      }

      setLoadingMessage('Connecting to wallet...');

      const publicClient = viem.createPublicClient({
        chain: arcTestnet,
      });

      const walletClient = await viem.createWalletClient({
        chain: arcTestnet,
        wallet: primaryWallet,
      });

      if (!walletClient || !publicClient) {
        setIsLoading(false);
        return;
      }

      setLoadingMessage('Checking token allowance...');

      const allowance = (await readContract(publicClient, {
        address: USDC_ADDRESS,
        abi: ERC20_ABI as Abi,
        functionName: 'allowance',
        args: [walletClient.account.address, CASHLINK_ESCROW_ADDRESS],
      })) as bigint;

      if (allowance < parseUnits(cashAmount.toString(), USDC_DECIMALS)) {
        setLoadingMessage('Approving token spending...');
        // Approve unlimited allowance
        await writeContract(publicClient, walletClient, {
          account: walletClient.account,
          to: USDC_ADDRESS,
          chain: arcTestnet,
          data: encodeFunctionData({
            abi: ERC20_ABI as Abi,
            functionName: 'approve',
            args: [CASHLINK_ESCROW_ADDRESS, maxUint256],
          }),
        });
      }

      setLoadingMessage('Creating cash link...');

      // Generate a random claim code
      const randomBytes = Crypto.getRandomValues(new Uint8Array(16));
      const claimCode = Buffer.from(randomBytes).toString('hex');
      const claimHash = keccak256(toUtf8Bytes(claimCode));

      console.log(
        `==========================================
CLAIM CODE: ${claimCode}
CLAIM HASH: ${claimHash}
==========================================`
      );

      const createCashlinkReceipt = await writeContract(publicClient, walletClient, {
        account: walletClient.account,
        to: CASHLINK_ESCROW_ADDRESS,
        chain: arcTestnet,
        data: encodeFunctionData({
          abi: CASHLINK_ESCROW_ABI,
          functionName: 'createCashlink',
          args: [parseUnits(cashAmount.toString(), USDC_DECIMALS), claimHash as `0x${string}`],
        }),
      });

      if (createCashlinkReceipt.status === 'success') {
        setLoadingMessage('Transaction successful!');

        await makeAuthenticatedRequest(
          '/api/cash-link',
          {
            method: 'POST',
            body: {
              code: claimCode,
              transactionHash: createCashlinkReceipt.transactionHash,
            },
          },
          primaryWallet.address
        );
        // Optimistically add to local state then refresh from server
        addCashLink({ transactionHash: createCashlinkReceipt.transactionHash, code: claimCode });
        fetchCashLinks();
        setTimeout(() => {
          router.replace('/');
        }, 1000);
      } else {
        setIsLoading(false);
        setLoadingMessage('');
      }
    } catch (error) {
      console.error('Transaction failed:', error);
      setIsLoading(false);
      setLoadingMessage('');
    }
  };

  return (
    <WithArrowBack>
      <View className="flex-1 pt-4">
        {/* Amount Section */}
        <View>
          <View className="flex-row items-start gap-2">
            <BrandGradient className="rounded-full p-2">
              <UnlinkIcon color="white" width={24} height={24} />
            </BrandGradient>
            <View>
              <Text className="font-satoshiSemiBold text-4xl">Send to</Text>
              <Text className="-top-2 font-satoshiMedium text-xl text-black">Cash Link</Text>
            </View>
          </View>
        </View>

        <View className="flex-1 items-center justify-center">
          <Text className="smb-8 text-center font-satoshiSemiBold text-6xl text-black">
            ${cashAmount}
          </Text>
          <Text className="smb-8 text-center font-satoshiSemiBold text-xl text-gray-400">
            {cashAmount} USDC
          </Text>
        </View>

        {/* Continue Button */}
        <View className="gap-6">
          <View className="flex-row items-center justify-between">
            <Text className="smb-8 text-center font-satoshiSemiBold text-xl text-black">
              Total Amount :
            </Text>
            <Text className="smb-8 text-center font-satoshiSemiBold text-xl text-gray-400">
              {cashAmount} MUSD
            </Text>
          </View>
          <PrimaryButton
            label="Send"
            onPress={handleSend}
            loading={isLoading}
            loadingLabel={loadingMessage}
          />
        </View>
      </View>
    </WithArrowBack>
  );
}
