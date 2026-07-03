import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useReactiveClient } from '@dynamic-labs/react-hooks';
import { Abi, encodeFunctionData, formatUnits, parseUnits } from 'viem';
import WithArrowBack from 'layout/WithArrowBack';
import PrimaryButton from 'components/primary-button';
import { EurcIcon, RepeatIcon, UsdcIcon } from 'components/icons';
import { arcTestnet, dynamicClient } from 'utils/config';
import { ERC20_ABI, STABLESWAP_ABI } from 'utils/abi';
import {
  EURC_ADDRESS,
  EURC_DECIMALS,
  STABLESWAP_DEX_ADDRESS,
  STABLESWAP_POOL_ID,
  USDC_ADDRESS,
  USDC_DECIMALS,
} from 'utils/constants';
import { readContract, writeContract } from 'utils/contract-call';
import { useGlobalContext } from 'context/global-context';
import { cn } from 'utils';

// USDC <-> EURC swap against the on-chain StableSwap pool (see
// STABLESWAP_DEX_ADDRESS). The pool quotes both directions via getAmountOut, so
// the "You receive" side is always the pool's own math — what you see quoted is
// exactly what minAmountOut protects at execution time (minus slippage).
const TOKENS = {
  USDC: { symbol: 'USDC', address: USDC_ADDRESS, decimals: USDC_DECIMALS, Icon: UsdcIcon },
  EURC: { symbol: 'EURC', address: EURC_ADDRESS, decimals: EURC_DECIMALS, Icon: EurcIcon },
} as const;
type TokenSymbol = keyof typeof TOKENS;

// Max slippage between the displayed quote and execution, in basis points.
// Stable pairs on a Curve-style pool barely move, so 0.5% is generous.
const SLIPPAGE_BPS = 50n;
// Pool fee (4 bps) — mirrored from the pool's swapFee, shown in the details card.
const POOL_FEE_LABEL = '0.04%';

// USDC doubles as Arc's native gas token (same funds behind the ERC-20
// interface), so "Max" must leave a sliver behind or the swap tx itself can't
// pay for gas.
const USDC_GAS_BUFFER = parseUnits('0.05', USDC_DECIMALS);

const QUOTE_DEBOUNCE_MS = 350;

const formatToken = (value: bigint, decimals: number, maxDp = 4) =>
  Number(formatUnits(value, decimals)).toLocaleString(undefined, {
    maximumFractionDigits: maxDp,
  });

export default function Swap() {
  const { wallets, viem } = useReactiveClient(dynamicClient);
  const { refreshBalance, triggerTransactionRefresh } = useGlobalContext();
  const walletAddress = wallets.primary?.address as `0x${string}` | undefined;

  const publicClient = useMemo(() => viem.createPublicClient({ chain: arcTestnet }), [viem]);

  const [fromSymbol, setFromSymbol] = useState<TokenSymbol>('USDC');
  const toSymbol: TokenSymbol = fromSymbol === 'USDC' ? 'EURC' : 'USDC';
  const from = TOKENS[fromSymbol];
  const to = TOKENS[toSymbol];

  const [amountIn, setAmountIn] = useState('');
  const [quote, setQuote] = useState<{ amountOut: bigint; fee: bigint } | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  // Rate for 1 whole unit of `from`, kept separate from the live quote so the
  // details card can show a rate before the user types anything.
  const [unitRate, setUnitRate] = useState<bigint | null>(null);
  const [balances, setBalances] = useState<Partial<Record<TokenSymbol, bigint>>>({});
  const [isSwapping, setIsSwapping] = useState(false);
  const [swapMessage, setSwapMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  // Monotonic id so a stale (slower) quote response can never overwrite a
  // newer one after the user keeps typing.
  const quoteSeq = useRef(0);

  // parseUnits throws on transient states like "." while typing.
  const amountInUnits = useMemo(() => {
    try {
      const parsed = parseUnits(amountIn as `${number}`, from.decimals);
      return parsed > 0n ? parsed : null;
    } catch {
      return null;
    }
  }, [amountIn, from.decimals]);

  const loadBalances = useCallback(async () => {
    if (!walletAddress) return;
    try {
      const [usdc, eurc] = (await Promise.all(
        [USDC_ADDRESS, EURC_ADDRESS].map((address) =>
          readContract(publicClient, {
            address: address as `0x${string}`,
            abi: ERC20_ABI as Abi,
            functionName: 'balanceOf',
            args: [walletAddress],
          })
        )
      )) as [bigint, bigint];
      setBalances({ USDC: usdc, EURC: eurc });
    } catch (err) {
      console.error('Failed to load swap balances:', err);
    }
  }, [publicClient, walletAddress]);

  useEffect(() => {
    loadBalances();
  }, [loadBalances]);

  const getQuote = useCallback(
    async (tokenIn: `0x${string}` | string, units: bigint) => {
      const [amountOut, fee] = (await readContract(publicClient, {
        address: STABLESWAP_DEX_ADDRESS as `0x${string}`,
        abi: STABLESWAP_ABI as Abi,
        functionName: 'getAmountOut',
        args: [STABLESWAP_POOL_ID, tokenIn, units],
      })) as [bigint, bigint];
      return { amountOut, fee };
    },
    [publicClient]
  );

  // Baseline 1-unit rate, refreshed whenever the direction flips.
  useEffect(() => {
    let cancelled = false;
    setUnitRate(null);
    getQuote(from.address, parseUnits('1', from.decimals))
      .then(({ amountOut }) => {
        if (!cancelled) setUnitRate(amountOut);
      })
      .catch((err) => console.error('Failed to fetch unit rate:', err));
    return () => {
      cancelled = true;
    };
  }, [from.address, from.decimals, getQuote]);

  // Live quote for the entered amount, debounced against typing.
  useEffect(() => {
    const seq = ++quoteSeq.current;
    if (!amountInUnits) {
      setQuote(null);
      setQuoteError(null);
      setQuoteLoading(false);
      return;
    }
    setQuoteLoading(true);
    const timer = setTimeout(async () => {
      try {
        const result = await getQuote(from.address, amountInUnits);
        if (quoteSeq.current !== seq) return;
        setQuote(result);
        setQuoteError(null);
      } catch (err) {
        if (quoteSeq.current !== seq) return;
        console.error('Failed to fetch swap quote:', err);
        setQuote(null);
        setQuoteError(
          err instanceof Error && err.message.includes('InsufficientLiquidity')
            ? 'That amount exceeds the available pool liquidity.'
            : 'Could not fetch a quote. Check your connection and try again.'
        );
      } finally {
        if (quoteSeq.current === seq) setQuoteLoading(false);
      }
    }, QUOTE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [amountInUnits, from.address, getQuote]);

  const handleAmountChange = (text: string) => {
    let next = text.replace(/[^0-9.]/g, '');
    const firstDot = next.indexOf('.');
    if (firstDot !== -1) {
      next = next.slice(0, firstDot + 1) + next.slice(firstDot + 1).replace(/\./g, '');
      const [whole, frac] = next.split('.');
      if (frac && frac.length > from.decimals) next = `${whole}.${frac.slice(0, from.decimals)}`;
    }
    setAmountIn(next);
    setSuccessMessage(null);
  };

  const handleFlip = async () => {
    if (isSwapping) return;
    if (Platform.OS === 'ios') {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } else {
      await Haptics.selectionAsync();
    }
    setQuote(null);
    setSuccessMessage(null);
    setFromSymbol(toSymbol);
  };

  const handleMax = () => {
    const balance = balances[fromSymbol];
    if (balance === undefined) return;
    const max = fromSymbol === 'USDC' && balance > USDC_GAS_BUFFER ? balance - USDC_GAS_BUFFER : balance;
    setAmountIn(formatUnits(max, from.decimals));
    setSuccessMessage(null);
  };

  const fromBalance = balances[fromSymbol];
  const insufficientBalance =
    amountInUnits !== null && fromBalance !== undefined && amountInUnits > fromBalance;

  // Approximate USD value per EURC, derived from whichever pool quote is
  // freshest. USDC is treated as $1, so the USDC leg's fiat line is itself.
  const usdPerEurc = useMemo(() => {
    if (quote && amountInUnits) {
      const inN = Number(formatUnits(amountInUnits, from.decimals));
      const outN = Number(formatUnits(quote.amountOut, to.decimals));
      if (inN > 0 && outN > 0) return fromSymbol === 'USDC' ? inN / outN : outN / inN;
    }
    if (unitRate) {
      const rate = Number(formatUnits(unitRate, to.decimals));
      if (rate > 0) return fromSymbol === 'USDC' ? 1 / rate : rate;
    }
    return null;
  }, [quote, amountInUnits, unitRate, fromSymbol, from.decimals, to.decimals]);

  const fiatFor = (symbol: TokenSymbol, units: bigint | null) => {
    if (units === null) return null;
    const n = Number(formatUnits(units, TOKENS[symbol].decimals));
    const usd = symbol === 'USDC' ? n : usdPerEurc !== null ? n * usdPerEurc : null;
    return usd === null ? null : `$${usd.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  };

  const minAmountOut = quote ? (quote.amountOut * (10000n - SLIPPAGE_BPS)) / 10000n : null;

  const handleSwap = async () => {
    const wallet = wallets.primary;
    if (!wallet || !walletAddress || !amountInUnits || !quote || !minAmountOut || isSwapping) {
      return;
    }

    try {
      setIsSwapping(true);
      setSuccessMessage(null);
      setSwapMessage('Preparing swap...');

      if (Platform.OS === 'ios') {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } else {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      }

      const walletClient = await viem.createWalletClient({
        chain: arcTestnet,
        wallet,
      });
      if (!walletClient) {
        setIsSwapping(false);
        return;
      }

      setSwapMessage('Checking balance...');
      const balance = (await readContract(publicClient, {
        address: from.address as `0x${string}`,
        abi: ERC20_ABI as Abi,
        functionName: 'balanceOf',
        args: [walletAddress],
      })) as bigint;
      if (balance < amountInUnits) {
        setIsSwapping(false);
        setSwapMessage('');
        alert(`Insufficient ${from.symbol} balance`);
        return;
      }

      // The DEX pulls tokenIn with transferFrom, so make sure it has allowance.
      const allowance = (await readContract(publicClient, {
        address: from.address as `0x${string}`,
        abi: ERC20_ABI as Abi,
        functionName: 'allowance',
        args: [walletAddress, STABLESWAP_DEX_ADDRESS],
      })) as bigint;

      if (allowance < amountInUnits) {
        setSwapMessage(`Approving ${from.symbol}...`);
        const approveReceipt = await writeContract(publicClient, walletClient, {
          account: walletClient.account,
          to: from.address as `0x${string}`,
          chain: arcTestnet,
          data: encodeFunctionData({
            abi: ERC20_ABI as Abi,
            functionName: 'approve',
            args: [STABLESWAP_DEX_ADDRESS, amountInUnits],
          }),
        });
        if (approveReceipt.status !== 'success') {
          setIsSwapping(false);
          setSwapMessage('');
          alert('Token approval failed. Please try again.');
          return;
        }
      }

      setSwapMessage('Swapping...');
      const receipt = await writeContract(publicClient, walletClient, {
        account: walletClient.account,
        to: STABLESWAP_DEX_ADDRESS as `0x${string}`,
        chain: arcTestnet,
        data: encodeFunctionData({
          abi: STABLESWAP_ABI as Abi,
          functionName: 'swap',
          args: [STABLESWAP_POOL_ID, from.address, amountInUnits, minAmountOut],
        }),
      });

      if (receipt.status === 'success') {
        if (Platform.OS === 'ios') {
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        }
        setSuccessMessage(
          `Swapped ${formatToken(amountInUnits, from.decimals)} ${from.symbol} for ~${formatToken(
            quote.amountOut,
            to.decimals
          )} ${to.symbol}`
        );
        setAmountIn('');
        setQuote(null);
        // Refresh this screen's balances plus the home screen balance/activity.
        loadBalances();
        refreshBalance();
        triggerTransactionRefresh();
      } else {
        alert('Swap failed. Please try again.');
      }
    } catch (error) {
      console.error('Swap failed:', error);
      alert('Swap failed. Please try again.');
    } finally {
      setIsSwapping(false);
      setSwapMessage('');
    }
  };

  const rateText = (() => {
    const rate =
      quote && amountInUnits
        ? (() => {
            const inN = Number(formatUnits(amountInUnits, from.decimals));
            const outN = Number(formatUnits(quote.amountOut, to.decimals));
            return inN > 0 ? outN / inN : null;
          })()
        : unitRate
          ? Number(formatUnits(unitRate, to.decimals))
          : null;
    return rate === null
      ? '—'
      : `1 ${from.symbol} ≈ ${rate.toLocaleString(undefined, { maximumFractionDigits: 4 })} ${to.symbol}`;
  })();

  const buttonLabel = insufficientBalance
    ? `Insufficient ${from.symbol} balance`
    : quoteError
      ? 'Swap unavailable'
      : 'Swap now';

  const TokenBadge = ({ symbol }: { symbol: TokenSymbol }) => {
    const { Icon } = TOKENS[symbol];
    return (
      <View className="flex-row items-center gap-2 rounded-full bg-gray-100 py-1.5 pl-1.5 pr-3">
        <Icon width={28} height={28} />
        <Text className="font-satoshiSemiBold text-lg text-black">{symbol}</Text>
      </View>
    );
  };

  const DetailRow = ({ label, value }: { label: string; value: string }) => (
    <View className="flex-row items-center justify-between bg-white p-3">
      <Text className="font-satoshi text-sm text-gray-500">{label}</Text>
      <Text className="font-satoshiMedium text-sm text-black">{value}</Text>
    </View>
  );

  return (
    <WithArrowBack>
      <View className="flex-1 pt-4">
        <View className="mb-6">
          <Text className="font-satoshiSemiBold text-4xl">Swap tokens</Text>
          <Text className="mt-1 font-satoshi text-base text-gray-500">
            Exchange between digital dollars and euros instantly.
          </Text>
        </View>

        <View className="rounded-3xl bg-gray-100 p-1">
          {/* You pay */}
          <View className="gap-1 rounded-b-lg rounded-t-[20px] bg-white p-4">
            <Text className="font-satoshi text-sm text-gray-500">You pay</Text>
            <View className="flex-row items-center justify-between gap-3">
              <TextInput
                value={amountIn}
                onChangeText={handleAmountChange}
                placeholder="0"
                placeholderTextColor="#D1D5DB"
                keyboardType="decimal-pad"
                editable={!isSwapping}
                className="flex-1 p-0 font-satoshiSemiBold text-4xl leading-tight text-black"
              />
              <TokenBadge symbol={fromSymbol} />
            </View>
            <View className="flex-row items-center justify-between">
              <Text className="font-satoshi text-sm text-gray-400">
                {fiatFor(fromSymbol, amountInUnits) ?? ' '}
              </Text>
              <View className="flex-row items-center gap-2">
                <Text className="font-satoshi text-sm text-gray-400">
                  Balance:{' '}
                  {fromBalance !== undefined ? formatToken(fromBalance, from.decimals, 2) : '—'}
                </Text>
                <TouchableOpacity onPress={handleMax} disabled={isSwapping}>
                  <Text className="font-satoshiMedium text-sm text-primary">Max</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>

          {/* Direction flip, overlapping both cards like the reference design */}
          <View className="z-10 -my-[18px] items-center">
            <TouchableOpacity
              onPress={handleFlip}
              disabled={isSwapping}
              activeOpacity={0.8}
              className="size-9 items-center justify-center rounded-full border border-gray-200 bg-white">
              <RepeatIcon
                color="#2f578c"
                width={18}
                height={18}
                style={{ transform: [{ rotate: '90deg' }] }}
              />
            </TouchableOpacity>
          </View>

          {/* You receive */}
          <View className="mt-1 gap-1 rounded-b-[20px] rounded-t-lg bg-white p-4">
            <Text className="font-satoshi text-sm text-gray-500">You receive</Text>
            <View className="flex-row items-center justify-between gap-3">
              <Text
                className={cn(
                  'flex-1 font-satoshiSemiBold text-4xl leading-tight',
                  quote ? 'text-black' : 'text-gray-300',
                  quoteLoading && 'opacity-50'
                )}
                numberOfLines={1}>
                {quote ? formatToken(quote.amountOut, to.decimals) : '0'}
              </Text>
              <TokenBadge symbol={toSymbol} />
            </View>
            <View className="flex-row items-center justify-between">
              <Text className="font-satoshi text-sm text-gray-400">
                {fiatFor(toSymbol, quote?.amountOut ?? null) ?? ' '}
              </Text>
              <Text className="font-satoshi text-sm text-gray-400">
                Balance:{' '}
                {balances[toSymbol] !== undefined
                  ? formatToken(balances[toSymbol]!, to.decimals, 2)
                  : '—'}
              </Text>
            </View>
          </View>
        </View>

        {/* Swap details */}
        <View className="mt-4 gap-px overflow-hidden rounded-2xl bg-gray-100">
          <DetailRow label="Provider" value="Arc StableSwap" />
          <DetailRow label="Rate" value={rateText} />
          <DetailRow
            label={`Fee (${POOL_FEE_LABEL})`}
            value={quote ? `${formatToken(quote.fee, from.decimals)} ${from.symbol}` : '—'}
          />
          <DetailRow label="Max slippage" value="0.5%" />
          <DetailRow
            label="Minimum received"
            value={minAmountOut ? `${formatToken(minAmountOut, to.decimals)} ${to.symbol}` : '—'}
          />
        </View>

        <View className="mt-auto gap-3 pb-2">
          {quoteError ? (
            <Text className="text-center font-satoshi text-sm text-error">{quoteError}</Text>
          ) : null}
          {successMessage ? (
            <Text className="text-center font-satoshiMedium text-sm text-success">
              {successMessage}
            </Text>
          ) : null}
          <PrimaryButton
            label={buttonLabel}
            loading={isSwapping}
            loadingLabel={swapMessage}
            disabled={!quote || !amountInUnits || insufficientBalance || !!quoteError || quoteLoading}
            onPress={handleSwap}
          />
        </View>
      </View>
    </WithArrowBack>
  );
}
