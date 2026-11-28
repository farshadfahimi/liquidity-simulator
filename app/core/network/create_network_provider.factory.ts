// app/core/network/create_network_provider.factory.ts

import { NetworkProvider } from './network_provider.class';
import type { INetworkProvider } from './network_provider.interface';
import type { INetworkRegistry } from './network_registry.interface';
import type { TChainId } from '@core/shared/types';

export interface ICreateNetworkProviderOptions {
  registry: INetworkRegistry;

  chainId: TChainId;

  /**
   * Outbound RPC request budget, in requests per second.
   *
   * `0` / omitted → unlimited (the default). `1` → one request
   * per second, which is what free public endpoints allow. The
   * budget is enforced inside the provider's transport, so it
   * covers every RPC call the app makes on that chain.
   */
  maxRequestsPerSecond?: number;
}

/**
 * Compose a NetworkProvider pinned to an initial chain.
 */
export function createNetworkProvider(
  opts: ICreateNetworkProviderOptions,
): INetworkProvider {
  return new NetworkProvider(opts.registry, opts.chainId, {
    maxRequestsPerSecond: opts.maxRequestsPerSecond ?? 0,
  });
}
