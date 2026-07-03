/**
 * API service for Arc blockchain data
 *
 * Reads token transfers and other blockchain data from Blockscout's hosted
 * multichain API (api.blockscout.com), routed per-chain by chain ID:
 *   https://api.blockscout.com/<chainId>/api/v2/...?apikey=<key>
 *
 * The Pro API key is issued against api.blockscout.com (not the self-hosted
 * arcscan.app mirror), so every read must go through this host with `?apikey=`
 * to get Pro rate limits. The response schema is the standard Blockscout v2
 * schema, identical to the arcscan.app mirror except transfers are keyed by
 * `transaction_hash` (arcscan additionally exposed a `tx_hash` alias).
 */
import { arcTestnet } from './config';

// Types based on the API response structure
export interface TokenTransfer {
  block_number: number;
  from: {
    hash: string;
    ens_domain_name: string | null;
    is_contract: boolean;
    is_scam: boolean;
    is_verified: boolean;
    name: string | null;
  };
  to: {
    hash: string;
    ens_domain_name: string | null;
    is_contract: boolean;
    is_scam: boolean;
    is_verified: boolean;
    name: string | null;
  };
  log_index: number;
  method: string;
  timestamp: string;
  token: {
    address: string;
    decimals: string;
    name: string;
    symbol: string;
    type: string;
  };
  total: {
    decimals: string;
    value: string;
  };
  transaction_hash: string;
  tx_hash: string;
  type: string;
}

export interface TokenTransfersResponse {
  items: TokenTransfer[];
  next_page_params: any;
}

export interface ProcessedTransaction {
  hash: string;
  from: string;
  to: string;
  value: string;
  blockNumber: number;
  timestamp: number;
  isReceiving: boolean;
  tokenInfo: {
    decimals: number;
    symbol: string;
    name: string;
  };
}

class ArcApiService {
  // Blockscout hosted multichain API, routed by chain ID (kept in lockstep with
  // the viem chain config so there's a single source of truth for the chain ID).
  private baseUrl = `https://api.blockscout.com/${arcTestnet.id}/api/v2`;
  // Optional: appended as `?apikey=` when present to unlock Pro rate limits.
  // Absent in local/dev without the env var → requests still work at free-tier
  // limits, so this stays a best-effort enhancement rather than a hard dependency.
  private apiKey = process.env.EXPO_PUBLIC_BLOCKSCOUT_API_KEY;

  /**
   * Fetch token transfers for a specific address
   */
  async getTokenTransfers(
    address: string,
    tokenAddress: string,
    options: {
      type?: string;
      filter?: 'to' | 'from';
      page?: number;
    } = {}
  ): Promise<TokenTransfersResponse> {
    const params = new URLSearchParams({
      type: options.type || 'ERC-20',
      token: tokenAddress,
    });

    // `filter` is a single-value enum on Blockscout (`to` OR `from`); omitting it
    // returns both directions, which is what we want by default. Sending the old
    // `to | from` value 422s on api.blockscout.com, so only forward an explicit,
    // valid filter when a caller actually asks to narrow the direction.
    if (options.filter === 'to' || options.filter === 'from') {
      params.append('filter', options.filter);
    }

    if (options.page) {
      params.append('page', options.page.toString());
    }

    if (this.apiKey) {
      params.append('apikey', this.apiKey);
    }

    const url = `${this.baseUrl}/addresses/${address}/token-transfers?${params.toString()}`;

    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          accept: 'application/json',
        },
      });

      if (!response.ok) {
        if (response.status === 404) {
          return {
            items: [],
            next_page_params: null,
          };
        }
        throw new Error(`API request failed: ${response.status} ${response.statusText}`);
      }

      const data: TokenTransfersResponse = await response.json();
      return data;
    } catch (error) {
      console.error('Error fetching token transfers:', error);
      throw error;
    }
  }

  /**
   * Process raw API response into our internal transaction format
   */
  processTransactions(transfers: TokenTransfer[], walletAddress: string): ProcessedTransaction[] {
    return transfers.map((transfer) => {
      const isReceiving = transfer.to.hash.toLowerCase() === walletAddress.toLowerCase();

      return {
        // api.blockscout.com keys transfers by `transaction_hash`; the old
        // arcscan.app mirror also exposed a `tx_hash` alias, so fall back to it
        // to stay compatible if the base URL is ever pointed back at the mirror.
        hash: transfer.transaction_hash ?? transfer.tx_hash,
        from: transfer.from.hash,
        to: transfer.to.hash,
        value: transfer.total.value,
        blockNumber: transfer.block_number,
        timestamp: new Date(transfer.timestamp).getTime() / 1000, // Convert to Unix timestamp
        isReceiving,
        tokenInfo: {
          decimals: parseInt(transfer.token.decimals),
          symbol: transfer.token.symbol,
          name: transfer.token.name,
        },
      };
    });
  }

  /**
   * Create a map of transactions keyed by transaction hash
   */
  createTransactionMap(transactions: ProcessedTransaction[]): Map<string, ProcessedTransaction> {
    const map = new Map<string, ProcessedTransaction>();
    transactions.forEach((tx) => {
      map.set(tx.hash, tx);
    });
    return map;
  }
}

// Export singleton instance
export const arcApi = new ArcApiService();
