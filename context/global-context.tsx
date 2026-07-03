import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  ReactNode,
} from 'react';
import { ethers } from 'ethers';
import { useReactiveClient } from '@dynamic-labs/react-hooks';
import { ARC_TESTNET_RPC_URL, dynamicClient } from '../utils/config';
import { arcApi } from '../utils/api';
import { USDC_ADDRESS, TRANSACTION_TOKENS } from '../utils/constants';
import {
  makeAuthenticatedRequest,
  getSessionToken,
  migrateLegacySession,
  signInUser,
  persistSession,
} from '../services/auth';
import { GlobalContextType, TokenBalance, Transaction, CashLink } from '../types';

// Max bounded retries for a transient backend session-sync failure.
const MAX_SESSION_RETRIES = 3;

// Create Context
const GlobalContext = createContext<GlobalContextType | undefined>(undefined);

// Provider Component
interface GlobalProviderProps {
  children: ReactNode;
  initialRpcUrl?: string;
}

export const GlobalProvider: React.FC<GlobalProviderProps> = ({
  children,
  initialRpcUrl = ARC_TESTNET_RPC_URL,
}) => {
  // Dynamic wallet integration
  const { sdk, auth, wallets } = useReactiveClient(dynamicClient);

  // State
  const [balance, setBalance] = useState<TokenBalance | null>(null);
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [tokenAddress, setTokenAddress] = useState<string>(USDC_ADDRESS); // Default token (Arc USDC)
  const [rpcUrl, setRpcUrl] = useState(initialRpcUrl);
  const [tokenContract, setTokenContract] = useState<ethers.Contract | null>(null);
  const [transactionRefreshTrigger, setTransactionRefreshTrigger] = useState(0);
  const balanceLoadingRef = useRef(false);

  // Backend session state. This is the single source of truth for "the backend
  // session is established", and it is what gates authenticated data fetching.
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  // Tracks which wallet we've launched a backend-session sync for, so we sync
  // exactly once per wallet per app launch instead of on every render.
  const syncedAddressRef = useRef<string | null>(null);

  // Transactions state
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [transactionsLoading, setTransactionsLoading] = useState<boolean>(true);
  const [transactionsRefreshing, setTransactionsRefreshing] = useState<boolean>(false);
  const [transactionsError, setTransactionsError] = useState<string | null>(null);

  // CashLinks state
  const [cashlinks, setCashlinks] = useState<CashLink[]>([]);
  const [cashlinksLoading, setCashlinksLoading] = useState<boolean>(false);
  const [cashlinksError, setCashlinksError] = useState<string | null>(null);

  // Auto-extract wallet address from Dynamic
  const walletAddress = wallets.primary?.address || null;
  // Use `auth.token` as the canonical "logged in" signal so this stays in lockstep
  // with the navigation guard in the root layout.
  const isConnected = !!auth.token;
  const user = auth.authenticatedUser;
  // Keep the latest user in a ref so the session-sync effect can read fresh
  // profile fields without taking the (frequently re-created) user object as a
  // dependency, which would otherwise churn the effect on every JWT rotation.
  const userRef = useRef(user);
  userRef.current = user;

  // Keep the backend session in sync with Dynamic's auth state. Driven by SDK
  // readiness, login state, and wallet readiness (not one-off auth events), so it
  // resolves correctly on a fresh login AND on a cold start that restored a
  // session. The deps are intentionally STABLE scalars — `isConnected` (a boolean,
  // unchanged by JWT rotation) and the `walletAddress` string — rather than the
  // `auth.token`/`user` objects Dynamic re-creates on every push. That keeps the
  // effect from re-running on benign reference churn, so the `cancelled` flag below
  // is tripped only by a real change (logout / wallet switch / unmount) and never
  // orphans an in-flight result. Retries happen inside the loop, not via re-runs.
  useEffect(() => {
    // Wait until Dynamic has finished restoring any persisted session. Before
    // `sdk.loaded`, the token is null even for a logged-in user, so acting now
    // would wrongly treat a returning user as logged out and wipe their session.
    if (!sdk.loaded) return;

    // Logged out: clear in-memory session state, but intentionally KEEP the
    // persisted backend session. `/api/mobile-auth` is register-once (not
    // idempotent), so a deleted token can never be re-issued for an
    // already-registered wallet — deleting it would permanently brick the session
    // on the next login. Keeping it lets the same user log back in and reuse it;
    // a different account reads a different per-wallet SecureStore key, so it can
    // never see this wallet's token.
    if (!isConnected) {
      syncedAddressRef.current = null;
      setSessionToken(null);
      setCashlinks([]);
      return;
    }

    // Logged in, but the embedded wallet hasn't hydrated yet. Wait for it so we
    // never register a session with a missing wallet address.
    if (!walletAddress) return;

    // Already launched a sync for this wallet this app launch.
    if (syncedAddressRef.current === walletAddress) return;
    syncedAddressRef.current = walletAddress;

    let cancelled = false;

    const establishSession = async () => {
      // 1. Reuse this wallet's persisted session — no network call. Tokens are
      //    keyed per wallet, so this can only ever return THIS wallet's token.
      //    This is the cold-start / re-login happy path and works offline.
      try {
        let storedToken = await getSessionToken(walletAddress);
        if (cancelled) return;
        if (!storedToken) {
          // One-time migration from the old single-slot storage scheme.
          storedToken = await migrateLegacySession(walletAddress);
          if (cancelled) return;
        }
        if (storedToken) {
          setSessionToken(storedToken);
          return;
        }
      } catch (err) {
        console.error('Failed to read stored session:', err);
        if (cancelled) return;
      }

      // 2. No usable session for this wallet — register. `/api/mobile-auth` is
      //    not idempotent (HTTP 500 for an already-registered wallet), so we get
      //    here only when there is genuinely no stored session for this account.
      const username =
        (userRef.current?.metadata as Record<string, string> | undefined)?.['Username'] ?? '';
      const userData = {
        username,
        email: userRef.current?.email ?? '',
        walletAddress,
      };

      // Register exactly once (retrying ONLY transient register failures). Once a
      // token is issued we must never call signInUser again for this wallet — the
      // endpoint is register-once, so re-calling would 500 and the issued token
      // would be lost.
      let session: Awaited<ReturnType<typeof signInUser>> | null = null;
      for (let attempt = 0; attempt <= MAX_SESSION_RETRIES; attempt++) {
        try {
          const res = await signInUser(userData);
          if (cancelled) return;
          if (res.sessionToken) {
            session = res;
            break;
          }
          // 200 without a token — fall through to a bounded retry.
        } catch (err) {
          console.error('Failed to register backend session:', err);
          if (cancelled) return;
          // Fall through to a bounded retry.
        }

        // Back off before the next attempt (exponential), unless that was the last.
        if (attempt < MAX_SESSION_RETRIES) {
          await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt));
          if (cancelled) return;
        }
      }

      // Registration exhausted: leave syncedAddressRef set so we don't re-hit the
      // non-idempotent endpoint on every JWT rotation. The session stays
      // unestablished until the next real auth change or app relaunch.
      if (!session?.sessionToken) return;

      // Persist the issued token, retrying ONLY the SecureStore write — never the
      // register. We only expose the session in memory once it is durably stored,
      // so `makeAuthenticatedRequest` (which reads the token back from SecureStore)
      // and the in-memory readiness flag never disagree.
      for (let attempt = 0; attempt <= MAX_SESSION_RETRIES; attempt++) {
        try {
          await persistSession(userData, session);
          if (cancelled) return;
          setSessionToken(session.sessionToken);
          return;
        } catch (persistErr) {
          console.error('Failed to persist backend session:', persistErr);
          if (cancelled) return;
          if (attempt < MAX_SESSION_RETRIES) {
            await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt));
            if (cancelled) return;
          }
        }
      }
    };

    establishSession();

    return () => {
      cancelled = true;
    };
  }, [sdk.loaded, isConnected, walletAddress]);

  // Initialize token contract when addresses change
  useEffect(() => {
    if (walletAddress && tokenAddress && rpcUrl) {
      // Create provider with better configuration
      const provider = new ethers.JsonRpcProvider(rpcUrl, undefined, {
        polling: true,
        pollingInterval: 4000,
        batchMaxCount: 1,
        batchMaxSize: 1024,
        batchStallTime: 100,
      });

      const contract = new ethers.Contract(
        tokenAddress,
        [
          'function balanceOf(address) view returns (uint256)',
          'function decimals() view returns (uint8)',
          'function symbol() view returns (string)',
          'event Transfer(address indexed from, address indexed to, uint256 value)',
        ],
        provider
      );
      setTokenContract(contract);
    } else {
      setTokenContract(null);
      clearBalance();
    }
  }, [walletAddress, tokenAddress, rpcUrl]);

  // Fetch balance function with retry logic
  const fetchBalance = useCallback(
    async (retryCount = 0) => {
      if (!tokenContract || !walletAddress) {
        setBalanceError('Contract or wallet address not available');
        return;
      }

      const maxRetries = 3;
      const retryDelay = 1000 * Math.pow(2, retryCount); // Exponential backoff

      try {
        setBalanceLoading(true);
        balanceLoadingRef.current = true;
        setBalanceError(null);

        // Add timeout to prevent hanging requests
        const timeoutPromise = new Promise((_, reject) => {
          setTimeout(() => reject(new Error('Request timeout')), 10000);
        });

        const balancePromise = Promise.all([
          tokenContract.balanceOf(walletAddress),
          tokenContract.decimals(),
          tokenContract.symbol(),
        ]);

        const [balanceRaw, decimals, symbol] = (await Promise.race([
          balancePromise,
          timeoutPromise,
        ])) as [bigint, number, string];

        const formatted = ethers.formatUnits(balanceRaw, decimals);
        setBalance({
          formatted,
          symbol,
          raw: balanceRaw.toString(),
        });
      } catch (err) {
        console.error(`Balance fetch attempt ${retryCount + 1} failed:`, err);

        if (retryCount < maxRetries) {
          // Retry with exponential backoff
          setTimeout(() => {
            fetchBalance(retryCount + 1);
          }, retryDelay);
          return;
        }

        // Preserve last known balance on error for silent updates
        setBalanceError(err instanceof Error ? err.message : 'An unknown error occurred');
      } finally {
        setBalanceLoading(false);
        balanceLoadingRef.current = false;
      }
    },
    [tokenContract, walletAddress]
  );

  // Refresh balance function
  const refreshBalance = async () => {
    await fetchBalance();
  };

  // Retry balance function (force retry even if there's an error)
  const retryBalance = async () => {
    setBalanceError(null);
    await fetchBalance();
  };

  // Clear balance function
  const clearBalance = () => {
    setBalance(null);
    setBalanceError(null);
    setBalanceLoading(false);
  };

  // Trigger transaction refresh function
  const triggerTransactionRefresh = useCallback(() => {
    setTransactionRefreshTrigger((prev) => prev + 1);
  }, []);

  // CashLink management functions
  const addCashLink = useCallback((cashlink: CashLink) => {
    setCashlinks((prev) => [...prev, cashlink]);
  }, []);

  const updateCashLink = useCallback((transactionHash: string, updates: Partial<CashLink>) => {
    setCashlinks((prev) =>
      prev.map((cashlink) =>
        cashlink.transactionHash === transactionHash ? { ...cashlink, ...updates } : cashlink
      )
    );
  }, []);

  // Fetch cashlinks from API
  const fetchCashLinks = useCallback(async () => {
    if (!walletAddress) return;
    try {
      setCashlinksLoading(true);
      setCashlinksError(null);

      const response = await makeAuthenticatedRequest(
        '/api/cash-link',
        { method: 'GET' },
        walletAddress
      );

      // Convert the response format {<txHash>: <cashLink>} to CashLink array
      const cashlinksArray: CashLink[] = Object.entries(response).map(([txHash, cashLinkCode]) => ({
        transactionHash: txHash,
        code: String(cashLinkCode),
      }));

      setCashlinks(cashlinksArray);
    } catch (err) {
      console.error('Error fetching cashlinks:', err);
      setCashlinksError(
        err instanceof Error ? err.message : 'An error occurred while fetching cashlinks'
      );
    } finally {
      setCashlinksLoading(false);
    }
  }, [walletAddress]);

  // Auto-fetch cashlinks once the backend session is established. Gating on the
  // session token (instead of polling for it) means the request never races
  // ahead of authentication.
  useEffect(() => {
    if (!sessionToken) return;
    fetchCashLinks();
  }, [sessionToken, fetchCashLinks]);

  // Fetch transactions function. The activity feed spans every token in
  // TRANSACTION_TOKENS (USDC + EURC), so we fetch each token's transfers in
  // parallel and merge them into one chronological list. Per-token `tokenInfo`
  // (symbol/decimals) rides along on each transfer, so the UI renders the right
  // currency per row without any further lookups.
  const refreshTransactions = useCallback(
    async (isRefresh = false) => {
      if (!walletAddress) {
        setTransactionsLoading(false);
        setTransactionsRefreshing(false);
        return;
      }

      try {
        if (isRefresh) {
          setTransactionsRefreshing(true);
        } else {
          setTransactionsLoading(true);
        }
        setTransactionsError(null);

        // allSettled (not all): one token's request failing must not wipe out
        // the other token's history.
        const settled = await Promise.allSettled(
          TRANSACTION_TOKENS.map((token) => arcApi.getTokenTransfers(walletAddress, token))
        );

        if (settled.every((r) => r.status === 'rejected')) {
          throw (settled[0] as PromiseRejectedResult).reason;
        }

        const items = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value.items : []));
        const processedTxs = arcApi.processTransactions(items, walletAddress);
        processedTxs.sort((a: Transaction, b: Transaction) => b.blockNumber - a.blockNumber);
        setTransactions(processedTxs);
      } catch (err) {
        console.error('Error fetching transactions:', err);
        setTransactionsError(err instanceof Error ? err.message : 'An error occurred');
      } finally {
        setTransactionsLoading(false);
        setTransactionsRefreshing(false);
      }
    },
    [walletAddress]
  );

  // Initial transactions fetch
  useEffect(() => {
    refreshTransactions();
  }, [refreshTransactions]);

  // Refetch transactions when balance changes signal comes in
  useEffect(() => {
    if (transactionRefreshTrigger > 0 && walletAddress && tokenAddress) {
      const timer = setTimeout(() => {
        refreshTransactions(true);
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [transactionRefreshTrigger, walletAddress, tokenAddress, refreshTransactions]);

  // Set up event listeners when contract is available
  useEffect(() => {
    if (!tokenContract || !walletAddress) return;

    // Set up event listeners for transfers
    const filterTo = tokenContract.filters.Transfer(null, walletAddress);
    const filterFrom = tokenContract.filters.Transfer(walletAddress, null);

    const handleTransfer = () => {
      fetchBalance();
      // Trigger transaction refresh when balance updates
      triggerTransactionRefresh();
    };

    tokenContract.on(filterTo, handleTransfer);
    tokenContract.on(filterFrom, handleTransfer);

    // Initial balance fetch
    fetchBalance();

    // Set up periodic balance refresh (every 30 seconds)
    const intervalId = setInterval(() => {
      // Only fetch if not currently loading to avoid overlapping requests
      if (!balanceLoadingRef.current) {
        fetchBalance();
      }
    }, 30000);

    // Cleanup
    return () => {
      tokenContract.removeAllListeners();
      clearInterval(intervalId);
    };
  }, [tokenContract, walletAddress, fetchBalance, triggerTransactionRefresh]);

  // Context value
  const contextValue: GlobalContextType = {
    // State
    balance,
    balanceLoading,
    balanceError,
    walletAddress,
    tokenAddress,
    rpcUrl,

    // Dynamic Wallet State
    isConnected,
    user,

    // Actions
    setTokenAddress,
    setRpcUrl,
    refreshBalance,
    clearBalance,
    retryBalance,

    // Transaction refresh
    transactionRefreshTrigger,
    triggerTransactionRefresh,

    // Transactions
    transactions,
    transactionsLoading,
    transactionsRefreshing,
    transactionsError,
    refreshTransactions,

    // CashLinks
    cashlinks,
    cashlinksLoading,
    cashlinksError,
    addCashLink,
    updateCashLink,
    fetchCashLinks,
  };

  return <GlobalContext.Provider value={contextValue}>{children}</GlobalContext.Provider>;
};

// Custom hook to use the context
export const useGlobalContext = (): GlobalContextType => {
  const context = useContext(GlobalContext);
  if (context === undefined) {
    throw new Error('useGlobalContext must be used within a GlobalProvider');
  }
  return context;
};

// Specific hooks for balance management
export const useTokenBalance = () => {
  const { balance, balanceLoading, balanceError, refreshBalance, clearBalance, retryBalance } =
    useGlobalContext();
  return {
    balance,
    balanceLoading,
    balanceError,
    refreshBalance,
    clearBalance,
    retryBalance,
  };
};

export const useWallet = () => {
  const {
    walletAddress,
    tokenAddress,
    rpcUrl,
    setTokenAddress,
    setRpcUrl,
    isConnected,
    user,
    transactionRefreshTrigger,
    triggerTransactionRefresh,
  } = useGlobalContext();
  return {
    walletAddress,
    tokenAddress,
    rpcUrl,
    setTokenAddress,
    setRpcUrl,
    isConnected,
    user,
    transactionRefreshTrigger,
    triggerTransactionRefresh,
  };
};

export const useCashLinks = () => {
  const {
    cashlinks,
    cashlinksLoading,
    cashlinksError,
    addCashLink,
    updateCashLink,
    fetchCashLinks,
  } = useGlobalContext();
  return {
    cashlinks,
    cashlinksLoading,
    cashlinksError,
    addCashLink,
    updateCashLink,
    fetchCashLinks,
  };
};

export default GlobalContext;
