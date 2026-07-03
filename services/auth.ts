// app/services/auth.ts
import * as SecureStore from 'expo-secure-store';

const API_URL = process.env.EXPO_PUBLIC_WEB_URI!;

const X_AUTH_KEY = process.env.EXPO_PUBLIC_X_AUTH_KEY!;

interface UserData {
  email: string;
  username: string;
  walletAddress: string;
}

interface AuthResponse {
  success: boolean;
  user?: UserData;
  sessionToken?: string;
  message?: string;
}

interface SessionValidationResponse {
  valid: boolean;
  user?: UserData;
  message?: string;
}

export async function signInUser(userData: UserData): Promise<AuthResponse> {
  console.log('Making request to:', `${API_URL}/api/mobile-auth`);
  
  const response = await fetch(`${API_URL}/api/mobile-auth`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-auth-key': X_AUTH_KEY,
    },
    body: JSON.stringify(userData),
  });

  const data: AuthResponse = await response.json();
  console.log('Auth Response:', data);
  if (!response.ok) throw new Error(data.message);

  // Note: persistence is intentionally NOT done here. The caller persists via
  // `persistSession` only after confirming the request is still current, so a
  // stale/cancelled sync can never write a token that clobbers a newer session.
  return data;
}

// Session tokens are keyed PER WALLET so that multiple accounts on one device
// never share a slot. This guarantees a request can only ever read the active
// wallet's token (no cross-account leak), and switching accounts never destroys
// another account's token — which matters because `/api/mobile-auth` is
// register-once and cannot re-issue a token for an already-registered wallet.
// NB: expo-secure-store only allows keys matching /^[\w.-]+$/ (alphanumeric, '.',
// '-', '_'). A ':' separator would make every read/write throw, so use '.'.
const sessionTokenKey = (wallet: string) => `sessionToken.${wallet.toLowerCase()}`;
const userKey = (wallet: string) => `user.${wallet.toLowerCase()}`;

// Single-slot keys used before per-wallet keying was introduced.
const LEGACY_TOKEN_KEY = 'sessionToken';
const LEGACY_USER_KEY = 'user';

// Persist a freshly obtained session under its wallet's keys. Stores the wallet
// address we authenticated with so the stored user always carries it, regardless
// of what the backend echoes back in `data.user`.
export async function persistSession(userData: UserData, data: AuthResponse): Promise<void> {
  if (!data.sessionToken || !userData.walletAddress) return;
  const persistedUser = { ...(data.user ?? {}), ...userData };
  await SecureStore.setItemAsync(sessionTokenKey(userData.walletAddress), data.sessionToken);
  await SecureStore.setItemAsync(userKey(userData.walletAddress), JSON.stringify(persistedUser));
}

export const getSessionToken = async (wallet: string | null): Promise<string | null> => {
  if (!wallet) return null;
  try {
    return await SecureStore.getItemAsync(sessionTokenKey(wallet));
  } catch (error) {
    console.error('Error getting session token:', error);
    return null;
  }
};

export const getStoredUser = async (wallet: string | null) => {
  if (!wallet) return null;
  try {
    const userStr = await SecureStore.getItemAsync(userKey(wallet));
    return userStr ? JSON.parse(userStr) : null;
  } catch (error) {
    console.error('Error getting stored user:', error);
    return null;
  }
};

// One-time migration of a pre-per-wallet single-slot session into per-wallet
// storage. Adopts the legacy token for `wallet` only if it was stamped for this
// wallet or carries no stamp (single-wallet app: it is this user's own token).
// Returns the adopted token, or null if there is nothing to migrate.
export async function migrateLegacySession(wallet: string | null): Promise<string | null> {
  if (!wallet) return null;
  try {
    const legacyToken = await SecureStore.getItemAsync(LEGACY_TOKEN_KEY);
    if (!legacyToken) return null;

    const legacyUserStr = await SecureStore.getItemAsync(LEGACY_USER_KEY);
    const legacyUser = legacyUserStr ? JSON.parse(legacyUserStr) : null;
    const legacyWallet = legacyUser?.walletAddress?.toLowerCase();

    // Never adopt a token explicitly stamped for a different wallet.
    if (legacyWallet && legacyWallet !== wallet.toLowerCase()) return null;

    await SecureStore.setItemAsync(sessionTokenKey(wallet), legacyToken);
    await SecureStore.setItemAsync(
      userKey(wallet),
      JSON.stringify({ ...(legacyUser ?? {}), walletAddress: wallet })
    );
    // Remove the legacy slot so it can't later be mis-adopted by a different wallet.
    await SecureStore.deleteItemAsync(LEGACY_TOKEN_KEY);
    await SecureStore.deleteItemAsync(LEGACY_USER_KEY);
    return legacyToken;
  } catch (error) {
    console.error('Error migrating legacy session:', error);
    return null;
  }
}

// Remove a specific wallet's stored session. Not used on logout (we keep the
// token so the same user can re-login and reuse it), but available for an
// explicit "forget this account" action.
export async function clearSession(wallet: string | null): Promise<void> {
  if (!wallet) return;
  await SecureStore.deleteItemAsync(sessionTokenKey(wallet));
  await SecureStore.deleteItemAsync(userKey(wallet));
}

export const makeAuthenticatedRequest = async (
  endpoint: string,
  options: any = {},
  wallet: string | null
) => {
  // Reading by the active wallet's key means a request can never send another
  // account's bearer token, even if one is still stored on the device.
  const sessionToken = await getSessionToken(wallet);

  if (!sessionToken) {
    throw new Error('No session token available');
  }

  const res = await fetch(`${API_URL}${endpoint}`, {
    method: options.method || 'GET',
    body: options.body ? JSON.stringify(options.body) : undefined,
    headers: {
      ...(options.headers || {}),
      Authorization: `Bearer ${sessionToken}`,
      'X-AUTH-KEY': X_AUTH_KEY,
      'Content-Type': options.body ? 'application/json' : undefined,
    },
  });

  if (!res.ok) {
    throw new Error(`HTTP error! status: ${res.status}`);
  }

  return res.json();
};

// export async function validateSession(): Promise<SessionValidationResponse> {
//   try {
//     const sessionToken = await getSessionToken();

//     if (!sessionToken) {
//       return { valid: false, message: 'No session token found' };
//     }

//     const response = await fetch(`${VALIDATE_SESSION_URL}`, {
//       method: 'POST',
//       headers: {
//         'Content-Type': 'application/json',
//         'Authorization': `Bearer ${sessionToken}`
//       }
//     });

//     const data: SessionValidationResponse = await response.json();

//     if (!response.ok) {
//       // If session is invalid, clear stored data
//       if (response.status === 401) {
//         await signOutUser();
//       }
//       return data;
//     }

//     // Update stored user data if validation was successful
//     if (data.valid && data.user) {
//       await SecureStore.setItemAsync('user', JSON.stringify(data.user));
//     }

//     return data;
//   } catch (error) {
//     console.error('Error validating session:', error);
//     return { valid: false, message: 'Network error during validation' };
//   }
// }

// export async function isUserAuthenticated(): Promise<boolean> {
//   const validation = await validateSession();
//   return validation.valid;
// }
