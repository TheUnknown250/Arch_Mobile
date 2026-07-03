import { Text, View } from 'react-native';

// Arc Testnet USDC. Note: Arc's NATIVE USDC gas token uses 18 decimals, but the
// ERC-20 USDC interface below uses 6 decimals — use USDC_DECIMALS for any
// transfer/allowance math and never mix the two. See arc.io docs.
export const USDC_ADDRESS = '0x3600000000000000000000000000000000000000';
export const USDC_DECIMALS = 6;

// Arc Testnet EURC (Circle's euro stablecoin), 6 decimals like USDC.
export const EURC_ADDRESS = '0x89B50855Aa3bE2F677cD6303Cec089B5F319D72a';
export const EURC_DECIMALS = 6;

// The set of tokens whose transfers make up the user's activity feed. Add a
// token here and its transactions show up everywhere the feed is rendered
// (home "Recent Activity" + full History).
export const TRANSACTION_TOKENS = [USDC_ADDRESS, EURC_ADDRESS];

// StableSwapDEX v6 — a verified, permissionless Curve-style stablecoin AMM on
// Arc Testnet (source: testnet.arcscan.app/address/0x61943D…39D). It is the only
// open USDC/EURC venue on Arc Testnet today: Circle's own FxEscrow (StableFX)
// requires an enterprise API key for quotes, and the UniswapV2 USDC/EURC pair
// on-chain has zero reserves. Pool #1 is USDC/EURC (A=200, 4bps fee) and its id
// comes from tokenToPid(EURC), verified on-chain — re-check it if the pool is
// ever recreated.
export const STABLESWAP_DEX_ADDRESS = '0x61943D78c488755d7126d86056B54bF55859039D';
export const STABLESWAP_POOL_ID = 1n;

// NOTE: The cash-link escrow and donation contracts below are the original Mezo
// deployments and DO NOT exist on Arc Testnet. The direct USDC send flow works
// on Arc as-is, but the cash-link and donation flows will revert until these are
// redeployed on Arc and these addresses (plus DONATION_CONTRACT_ADDRESS in
// components/bottom-sheets/donations-bottom-sheet.tsx) are updated.
export const CASHLINK_ESCROW_ADDRESS = '0xD60e914Ff6f3E86B3ACf060AF98152E38702fCcC';
export const DONATION_RECIPIENT_ADDRESS = '0x6e80164ea60673D64d5d6228beb684a1274Bb017';

export const DONATIONS = {
  BRINK: {
    address: USDC_ADDRESS,
    name: 'Brink',
    description: 'Support open source Bitcoin protocol developers.',
    image: require('../assets/others/brink.png'),
    amounts: [5, 10, 20, 50],
    details: (
      <View className="flex-1">
        <Text className="mb-2 font-satoshiSemiBold text-2xl">Donate to Brink</Text>
        <Text className="mb-8 font-sans text-lg leading-5">
          Support open source Bitcoin development with a direct USDC donation to Brink, a nonprofit
          that funds Bitcoin Core contributors and helps strengthen the network. Learn more at
          brink.dev.
        </Text>

        <Text className="mb-2 font-satoshiSemiBold text-xl">Details</Text>
        <Text className="font-sans text-lg leading-5">
          Brink is entirely funded by donations from people and organizations who care about
          Bitcoin&apos;s future. They provide grants, mentorship, and education to developers around
          the world. We&apos;ll match up to $50K in USDC donations.
        </Text>
      </View>
    ),
  },
  SHEFI: {
    address: USDC_ADDRESS,
    name: 'Shefi',
    description: 'Support education and inclusion for women in Web3 and crypto',
    image: require('../assets/others/shefi.png'),
    amounts: [5, 10, 20, 50],
    details: (
      <View className="flex-1">
        <Text className="mb-2 font-satoshiSemiBold text-2xl">Contribute to SheFi</Text>
        <Text className="mb-8 font-sans text-lg leading-5">
          SheFi is an 8-week program and global community helping women and nonbinary folks master
          crypto and Web3 through hands-on learning, peer collaboration, and practical experience.
          Learn more at shefi.org.
        </Text>

        <Text className="mb-2 font-satoshiSemiBold text-xl">Details</Text>
        <Text className="font-sans text-lg leading-5">
          Your USDC contributions will go to SheFi to provide women and nonbinary scholars the
          opportunity to join the course. We&apos;ll match up to $50K worth of contributions in
          USDC.
        </Text>
      </View>
    ),
  },
};
