import * as SplashScreen from 'expo-splash-screen';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { dynamicClient } from 'utils/config';
import { useReactiveClient } from '@dynamic-labs/react-hooks';
import { GlobalProvider } from '../context/global-context';
import '../global.css';
import { BottomSheetProvider } from 'context/bottom-sheet';
import TransactionBottomSheet from 'components/bottom-sheets/tx-bottom-sheet';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import DepositOptionsBottomSheet from 'components/bottom-sheets/deposit-options-bottom-sheet';
import DonationsBottomSheet from 'components/bottom-sheets/donations-bottom-sheet';
import BrandGradient from 'components/brand-gradient';
import * as Linking from 'expo-linking';

SplashScreen.setOptions({
  duration: 1000,
  fade: true,
});

SplashScreen.preventAutoHideAsync();

const Layout = () => {
  const { sdk, auth, wallets } = useReactiveClient(dynamicClient);
  const router = useRouter();
  const pendingTokenRef = useRef<string | null>(null);

  // `auth.token` is Dynamic's source of truth for "is the user logged in".
  // Basing the route guard on the token (not the wallet) keeps a returning
  // user from ever being bounced to the login screen mid-session.
  const isAuthenticated = !!auth.token;
  const walletReady = !!wallets.primary;

  // `sdk.loaded` and the restored `auth.token` live in SEPARATE reactive stores,
  // synced from Dynamic's WebView bridge as independent messages, so on a cold
  // start `loaded` can flip true a few frames before a persisted token lands.
  // Treating that gap as "logged out" is what flashed the login screen under the
  // splash fade. A present token settles auth immediately; the ABSENCE of one is
  // only trusted after a short settle window past `sdk.loaded`, long enough for
  // a trailing token message to arrive. Once settled, stays settled — mid-session
  // logout must not re-hold the UI.
  const [authSettled, setAuthSettled] = useState(false);
  useEffect(() => {
    if (!sdk.loaded || authSettled) return;
    if (isAuthenticated) {
      setAuthSettled(true);
      return;
    }
    const timeout = setTimeout(() => setAuthSettled(true), 300);
    return () => clearTimeout(timeout);
  }, [sdk.loaded, isAuthenticated, authSettled]);

  // Only reveal the app once auth state has settled AND, for a logged-in user,
  // the primary wallet has finished restoring. Holding the splash across the
  // token -> wallet hydration gap is what removes the login <-> dashboard flash.
  const navReady = authSettled && (!isAuthenticated || walletReady);

  useEffect(() => {
    if (navReady) {
      SplashScreen.hideAsync();
    }
  }, [navReady]);

  // Hard safety net, armed unconditionally on mount: if the SDK never loads or
  // the wallet never hydrates (init/network error), never strand the user on the
  // splash screen. hideAsync is idempotent, so this composes with the navReady
  // hide above.
  useEffect(() => {
    const timeout = setTimeout(() => {
      SplashScreen.hideAsync();
    }, 8000);
    return () => clearTimeout(timeout);
  }, []);

  // Once a logged-in user's wallet is set on a fresh (interactive) login, the
  // splash is already gone, so we briefly show a loading overlay to cover the
  // token -> wallet hydration gap instead of flashing an empty dashboard. The
  // ref ensures a transient mid-session wallet refresh can't re-trigger it, and
  // it is reset on logout so a second in-session login still gets the overlay.
  const hasBeenReadyRef = useRef(false);
  useEffect(() => {
    if (walletReady) hasBeenReadyRef.current = true;
    else if (!isAuthenticated) hasBeenReadyRef.current = false;
  }, [walletReady, isAuthenticated]);

  const waitingForWallet =
    sdk.loaded && isAuthenticated && !walletReady && !hasBeenReadyRef.current;

  // Post-interactive-login only. The SDK-loading window is intentionally NOT
  // covered here: the native splash (held until `navReady`) owns that, so a
  // logged-out user reloading the auth screen sees the splash resolve straight
  // into the login page — never a spinner over it. The one gap the splash can't
  // cover is a fresh interactive login: `auth.token` flips while the splash is
  // already gone and the wallet hydrates a beat later, so we briefly cover that
  // with an overlay instead of flashing an empty dashboard.
  const appLoading = waitingForWallet;

  // Don't trap the user behind the overlay forever if the SDK never loads or the
  // wallet never hydrates. After a bounded wait, drop the overlay and let them
  // into the app (login screen, or a degraded dashboard whose profile menu offers
  // re-auth/sign-out) so they always have a way to act.
  const [appLoadingExpired, setAppLoadingExpired] = useState(false);
  useEffect(() => {
    if (!appLoading) {
      setAppLoadingExpired(false);
      return;
    }
    const timeout = setTimeout(() => setAppLoadingExpired(true), 12000);
    return () => clearTimeout(timeout);
  }, [appLoading]);

  const showAppLoading = appLoading && !appLoadingExpired;

  // Handle deep links for arch://token:<TOKEN>
  useEffect(() => {
    const navigateToClaimCashLink = (token: string) => {
      // Navigate to home first to ensure proper back stack
      router.replace('/(tabs)');
      // Use requestAnimationFrame to ensure navigation completes before pushing
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          router.push({
            pathname: '/claim-cash-link',
            params: { token, fromDeepLink: 'true' },
          });
        });
      });
    };

    const handleDeepLink = (event: { url: string }) => {
      const { url } = event;

      // Parse arch://token:<TOKEN> pattern
      const tokenMatch = url.match(/arch:\/\/token:(.+)/);
      if (tokenMatch && tokenMatch[1]) {
        const token = tokenMatch[1];

        // If wallet is connected, navigate immediately
        if (wallets.primary) {
          navigateToClaimCashLink(token);
        } else {
          // Store token for later navigation after authentication
          pendingTokenRef.current = token;
        }
      }
    };

    // Handle initial URL (when app is opened via deep link)
    Linking.getInitialURL().then((url) => {
      if (url) {
        handleDeepLink({ url });
      }
    });

    // Handle deep links when app is already running
    const subscription = Linking.addEventListener('url', handleDeepLink);

    return () => {
      subscription.remove();
    };
  }, [wallets.primary, router]);

  // Navigate to claim-cash-link when wallet becomes available and there's a pending token
  useEffect(() => {
    if (wallets.primary && pendingTokenRef.current) {
      const token = pendingTokenRef.current;
      pendingTokenRef.current = null;

      // Navigate to home first to ensure proper back stack
      router.replace('/(tabs)');
      // Use requestAnimationFrame to ensure navigation completes before pushing
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          router.push({
            pathname: '/claim-cash-link',
            params: { token, fromDeepLink: 'true' },
          });
        });
      });
    }
  }, [wallets.primary, router]);

  return (
    <>
      <dynamicClient.reactNative.WebView />
      <GlobalProvider>
        <BottomSheetProvider>
          <GestureHandlerRootView className="flex-2">
            <Stack screenOptions={{ headerShown: false }}>
              <Stack.Protected guard={isAuthenticated}>
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="qr" />
                <Stack.Screen name="claim-cash-link" />
                <Stack.Screen name="scan" />
                <Stack.Screen name="swap" />
                {/* Opened from the top-LEFT avatar, so it enters from the left
                    (a normal push slides in from the right). */}
                <Stack.Screen name="profile" options={{ animation: 'slide_from_left' }} />
                <Stack.Screen name="deposit" options={{ presentation: 'modal' }} />
              </Stack.Protected>
              <Stack.Protected guard={!isAuthenticated}>
                <Stack.Screen name="login" />
              </Stack.Protected>
            </Stack>
            <TransactionBottomSheet />
            <DepositOptionsBottomSheet />
            <DonationsBottomSheet />
            {showAppLoading && (
              <BrandGradient className="absolute inset-0 items-center justify-center">
                <ActivityIndicator size="large" color="#FFFFFF" />
              </BrandGradient>
            )}
          </GestureHandlerRootView>
        </BottomSheetProvider>
      </GlobalProvider>
    </>
  );
};

export default Layout;
