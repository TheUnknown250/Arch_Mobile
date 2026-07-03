import { createClient } from '@dynamic-labs/client';
import { ReactNativeExtension } from '@dynamic-labs/react-native-extension';
import { ViemExtension } from '@dynamic-labs/viem-extension';
import { defineChain } from 'viem';
import 'fast-text-encoding';

const environmentId = process.env.EXPO_PUBLIC_ENVIRONMENT_ID as string;

if (!environmentId) {
  throw new Error('EXPO_PUBLIC_ENVIRONMENT_ID is required');
}

// Arc Testnet (Circle's Layer-1). Dynamic supports Arc out of the box, but the
// installed viem (2.38.5) predates the built-in `arcTestnet` chain, so we define
// it here once and reuse it across every viem public/wallet client in the app.
// Canonical params: https://www.dynamic.xyz/docs (Circle Arc) + viem chain def.
export const ARC_TESTNET_RPC_URL = 'https://rpc.testnet.arc.network';
export const ARC_TESTNET_EXPLORER_URL = 'https://testnet.arcscan.app';

export const arcTestnet = defineChain({
  id: 5042002,
  name: 'Arc Testnet',
  nativeCurrency: {
    decimals: 18,
    name: 'USD Coin',
    symbol: 'USDC',
  },
  rpcUrls: {
    default: {
      http: [ARC_TESTNET_RPC_URL],
    },
  },
  blockExplorers: {
    default: { name: 'ArcScan', url: ARC_TESTNET_EXPLORER_URL },
  },
  testnet: true,
});

const evmNetworks = [
  {
    blockExplorerUrls: [`${ARC_TESTNET_EXPLORER_URL}/`],
    chainId: arcTestnet.id,
    chainName: 'Arc Testnet',
    iconUrls: ['https://cdn.prod.website-files.com/685311a976e7c248b5dfde95/68921f69e5659feee825637e_9a3d143150a36125b5d7f0c2367c9ca6_arc-favicon-test.png'],
    name: 'Arc',
    nativeCurrency: {
      decimals: 18,
      name: 'USD Coin',
      symbol: 'USDC',
      iconUrl: 'https://cdn.prod.website-files.com/685311a976e7c248b5dfde95/68921f69e5659feee825637e_9a3d143150a36125b5d7f0c2367c9ca6_arc-favicon-test.png',
    },
    networkId: arcTestnet.id,

    rpcUrls: [ARC_TESTNET_RPC_URL],
    vanityName: 'Arc Testnet',
  },
];

export const dynamicClient = createClient({
  environmentId,
  evmNetworks,
  // Optional:
  appLogoUrl: 'https://cdn.prod.website-files.com/685311a976e7c248b5dfde95/68921f69e5659feee825637e_9a3d143150a36125b5d7f0c2367c9ca6_arc-favicon-test.png',
  appName: 'Arch',
})
  .extend(ReactNativeExtension())
  .extend(ViemExtension());
