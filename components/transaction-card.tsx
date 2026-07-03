import { View, Text, TouchableOpacity } from 'react-native';
import React from 'react';
import {
  ArrowBigDownLinesIcon,
  ArrowBigUpLinesIcon,
  ReceiptDollarIcon,
  UsdcIcon,
  EurcIcon,
} from './icons';
import Shimmer from './shimmer';
import { cn, formatAddress, formatAmount, formatDate } from 'utils';
import { useBottomSheetContext } from 'context/bottom-sheet';
import { Transaction } from '../types';
import { CASHLINK_ESCROW_ADDRESS, DONATION_RECIPIENT_ADDRESS } from 'utils/constants';

const TransactionCard = ({
  isReceiving,
  amount,
  timestamp,
  address,
  decimals,
  symbol,
  transaction,
}: {
  isReceiving: boolean;
  amount: number;
  timestamp: number;
  address: string;
  decimals: number;
  symbol: string;
  transaction: Transaction;
}) => {
  const { open } = useBottomSheetContext();
  const isCashLink = address.toLowerCase() === CASHLINK_ESCROW_ADDRESS.toLowerCase();
  const isDonation = address.toLowerCase() === DONATION_RECIPIENT_ADDRESS.toLowerCase();
  // Show the currency sign for the row's own token, not a hardcoded '$', now
  // that the feed mixes USDC and EURC.
  const currencySymbol = symbol === 'EURC' ? '€' : '$';
  // Direction (send/receive) is the main tinted avatar; the token's coin mark
  // sits as a small badge at the bottom-right.
  const CoinIcon = symbol === 'EURC' ? EurcIcon : UsdcIcon;

  const handleOpenBottomSheet = () => {
    open('transaction', { transaction });
  };

  return (
    <TouchableOpacity
      className="my-2 flex-row items-center justify-between gap-4"
      onPress={handleOpenBottomSheet}
      activeOpacity={0.8}>
      <View className="relative size-12">
        <View
          className={cn(
            'size-12 flex-row items-center justify-center rounded-full',
            isReceiving ? 'bg-success/25' : 'bg-error/25'
          )}>
          {isCashLink ? (
            <ReceiptDollarIcon color={isReceiving ? '#4CAF50' : '#F44336'} />
          ) : isReceiving ? (
            <ArrowBigDownLinesIcon color="#4CAF50" />
          ) : (
            <ArrowBigUpLinesIcon color="#F44336" />
          )}
        </View>
        <View className="absolute -bottom-1 -right-1 rounded-full border-2 border-white bg-white">
          <CoinIcon width={20} height={20} />
        </View>
      </View>
      <View className="flex-1">
        <Text className="font-satoshiSemiBold text-lg">
          {isDonation
            ? 'Donation'
            : isCashLink
              ? isReceiving
                ? 'Claimed Cash Link'
                : 'Sent Cash Link'
              : formatAddress(address)}
        </Text>
        <Text className="-top-1 font-satoshi text-sm text-gray-400">{formatDate(timestamp)}</Text>
      </View>
      <View>
        <Text
          className={cn(
            'font-satoshiSemiBold text-lg',
            isReceiving ? 'text-success' : 'text-error'
          )}>
          {isReceiving ? '+' : '-'}
          {currencySymbol}
          {Number(formatAmount(amount, decimals)).toFixed(2)}
        </Text>
      </View>
    </TouchableOpacity>
  );
};

const TransactionShimmer = () => {
  return (
    <View className="mt-4 flex-row items-center justify-between gap-4">
      <Shimmer width={42} height={42} radius={9999} />

      <View className="flex-1">
        <View className="mb-1">
          <Shimmer width="70%" height={16} radius={6} />
        </View>
        <Shimmer width="40%" height={12} radius={6} />
      </View>

      <Shimmer width={50} height={16} radius={6} />
    </View>
  );
};

export { TransactionCard, TransactionShimmer };
