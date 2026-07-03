## Mezo Lite Mobile

Self-custodial, mobile-first USDC wallet on Circle's Arc Testnet. Send, receive, and spend in USD (USDC) with fast, low-fee settlement; one-tap swap UX and cash-link flows.

### Features

- USD unit-of-account with USDC on Arc Testnet
- P2P payments, QR scan, payment links (cash links)
- Donations with permit-style flows (gas-efficient approvals)
- Transaction history via Arc (ArcScan) explorer API
- Secure key handling with Dynamic Labs + device secure storage

### Tech Stack

- React Native + Expo (SDK 54), Expo Router, TypeScript
- nativewind (Tailwind for RN), Reanimated, @gorhom/bottom-sheet, Skia
- viem + ethers v6, Dynamic Labs (RN + viem extensions)
- Expo SecureStore, Camera, Linking, WebBrowser

---

## Getting Started

### Prerequisites

- Node 18+
- Expo CLI / EAS CLI
- iOS Simulator or Android Emulator (or a device with Expo Go/dev client)

### 1) Environment

Create a `.env` in the repo root with your Dynamic Labs environment id:

```
EXPO_PUBLIC_ENVIRONMENT_ID=your_dynamic_environment_id
```

That variable is required at runtime (see `utils/config.ts`).

### 2) Install deps

```bash
pnpm i # or npm i / yarn
```

### 3) Run

```bash
pnpm start            # starts Expo
pnpm android          # build/run Android dev client
pnpm ios              # build/run iOS dev client
```

### 4) Build (EAS)

```bash
eas build --profile development --platform android
eas build --profile development --platform ios
```

---

## Contracts & On-chain Interaction

### Network

- Chain: Arc Testnet (`chainId: 5042002`)
- RPC: `https://rpc.testnet.arc.network`
- Explorer: `https://testnet.arcscan.app/` (ArcScan — a Blockscout instance)

Configured in `utils/config.ts` via Dynamic Labs viem extension (Dynamic supports Arc out of the box). The shared `arcTestnet` viem chain is also exported from there for all public/wallet clients.

### Addresses

- USDC (ERC20, **6 decimals**): `0x3600000000000000000000000000000000000000`
- CashLink Escrow: `0xD60e914Ff6f3E86B3ACf060AF98152E38702fCcC` — ⚠️ original Mezo deployment; redeploy on Arc and update before the cash-link flow will work
- Donation recipient (example): `0x6e80164ea60673D64d5d6228beb684a1274Bb017` — ⚠️ original Mezo deployment; redeploy on Arc

Defined in `utils/constants.tsx`. Note Arc's native USDC gas token uses 18 decimals, but the ERC-20 USDC interface uses 6 — use `USDC_DECIMALS` for all transfer/allowance math.

### ABIs

- `utils/abi.ts` exports:
  - `ERC20_ABI` (transfer, approve, allowance, balanceOf, nonces, DOMAIN_SEPARATOR)
  - `CASHLINK_ESCROW_ABI` (createCashlink, claim, revoke, events)
  - `DONATION_ABI` (donate, donateWithPermit)

### Read/Write Helpers

- `utils/contract-call.ts` provides:
  - `readContract(publicClient, params)` — viem `readContract`
  - `writeContract(publicClient, walletClient, request)` — prepare, sign, and `sendRawTransaction`, then wait for receipt

### Example Flows

- Cash Link create/claim: see `app/confirm-cash-link.tsx` and `app/claim-cash-link.tsx`
  - Reads allowance on USDC, approves if needed, then calls escrow methods (`createCashlink`, `claim`) using viem `encodeFunctionData`.
- Donations: see `components/bottom-sheets/donations-bottom-sheet.tsx`
  - Reads USDC `nonces`, computes permit data, and submits donate or donateWithPermit.

### Off-chain Indexing

- `utils/api.ts` calls the Arc (ArcScan) Blockscout API to fetch and normalize token transfer history for the wallet.

---

## Security Notes

- Keys remain client-side (Dynamic Labs RN + SecureStore). Never commit secrets.
- Always verify addresses before mainnet usage. Current config targets Arc Testnet.
