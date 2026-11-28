// app/core/test/providers/rpc_rate_limit.test.ts

/**
 * Phase 12 — free-plan pacing. Verifies that the RPC request
 * budget is configured in ONE place (the provider's transport)
 * and therefore covers every RPC method, and that the env-value
 * parser maps the documented plan names onto a requests-per-second
 * number.
 *
 * No network access: `globalThis.fetch` is stubbed, so the only
 * thing under test is the pacing logic.
 */

import { mainnet } from 'viem/chains';

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  FREE_PLAN_MAX_REQUESTS_PER_SECOND,
  UNLIMITED_MAX_REQUESTS_PER_SECOND,
  createRpcProvider,
  parseMaxRequestsPerSecond,
} from '@core/providers/rpc';

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
  vi.restoreAllMocks();
});

/**
 * Stub `fetch` with a JSON-RPC responder that echoes the request
 * id (viem rejects a mismatched id) and records the wall-clock
 * time of every call.
 */
function stubFetch(): { calls: number[] } {
  const calls: number[] = [];

  globalThis.fetch = vi.fn(async (_input: unknown, init?: RequestInit) => {
    calls.push(Date.now());

    const body = JSON.parse(String(init?.body ?? '{}')) as {
      id?: number | string;
    };

    return new Response(
      JSON.stringify({ jsonrpc: '2.0', id: body.id ?? 1, result: '0x2a' }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  }) as unknown as typeof fetch;

  return { calls };
}

describe('parseMaxRequestsPerSecond — plan detection', () => {
  it('maps the free plan onto one request per second', () => {
    expect(parseMaxRequestsPerSecond('free')).toBe(FREE_PLAN_MAX_REQUESTS_PER_SECOND);
    expect(parseMaxRequestsPerSecond('public')).toBe(FREE_PLAN_MAX_REQUESTS_PER_SECOND);
    expect(parseMaxRequestsPerSecond('FREE')).toBe(FREE_PLAN_MAX_REQUESTS_PER_SECOND);
  });

  it('maps the paid / unlimited plan onto no limit', () => {
    expect(parseMaxRequestsPerSecond('unlimited')).toBe(UNLIMITED_MAX_REQUESTS_PER_SECOND);
    expect(parseMaxRequestsPerSecond('paid')).toBe(UNLIMITED_MAX_REQUESTS_PER_SECOND);
    expect(parseMaxRequestsPerSecond('off')).toBe(UNLIMITED_MAX_REQUESTS_PER_SECOND);
  });

  it('treats an unset / empty value as unlimited', () => {
    expect(parseMaxRequestsPerSecond(undefined)).toBe(UNLIMITED_MAX_REQUESTS_PER_SECOND);
    expect(parseMaxRequestsPerSecond(null)).toBe(UNLIMITED_MAX_REQUESTS_PER_SECOND);
    expect(parseMaxRequestsPerSecond('')).toBe(UNLIMITED_MAX_REQUESTS_PER_SECOND);
    expect(parseMaxRequestsPerSecond('   ')).toBe(UNLIMITED_MAX_REQUESTS_PER_SECOND);
  });

  it('accepts an explicit number', () => {
    expect(parseMaxRequestsPerSecond('1')).toBe(1);
    expect(parseMaxRequestsPerSecond('5')).toBe(5);
    expect(parseMaxRequestsPerSecond(3)).toBe(3);
  });

  it('falls back to unlimited for a garbage value', () => {
    expect(parseMaxRequestsPerSecond('free-ish')).toBe(UNLIMITED_MAX_REQUESTS_PER_SECOND);
    expect(parseMaxRequestsPerSecond('-2')).toBe(UNLIMITED_MAX_REQUESTS_PER_SECOND);
  });
});

describe('RpcProvider — budget wiring', () => {
  it('paces requests when a budget is set', async () => {
    const { calls } = stubFetch();

    const rpc = createRpcProvider({
      chain: mainnet,
      rpcUrls: ['https://example.com'],
      maxRequestsPerSecond: 1,
    });

    await Promise.all([rpc.getBlock(1n), rpc.getBlock(2n)]);

    expect(calls.length).toBe(2);
    expect(calls[1]! - calls[0]!).toBeGreaterThanOrEqual(900);
  });

  it('leaves the transport untouched when no budget is set', async () => {
    const { calls } = stubFetch();

    const rpc = createRpcProvider({
      chain: mainnet,
      rpcUrls: ['https://example.com'],
    });

    await Promise.all([rpc.getBlock(1n), rpc.getBlock(2n)]);

    expect(calls.length).toBe(2);
    expect(calls[1]! - calls[0]!).toBeLessThan(200);
  });

  it('treats an explicit zero budget as unlimited', async () => {
    const { calls } = stubFetch();

    const rpc = createRpcProvider({
      chain: mainnet,
      rpcUrls: ['https://example.com'],
      maxRequestsPerSecond: 0,
    });

    await Promise.all([rpc.getBlock(1n), rpc.getBlock(2n)]);

    expect(calls.length).toBe(2);
    expect(calls[1]! - calls[0]!).toBeLessThan(200);
  });

  it('shares one budget across the whole fallback URL list', async () => {
    const { calls } = stubFetch();

    const rpc = createRpcProvider({
      chain: mainnet,
      rpcUrls: ['https://example.com/a', 'https://example.com/b'],
      maxRequestsPerSecond: 1,
    });

    await Promise.all([rpc.getBlock(1n), rpc.getBlock(2n)]);

    // Both requests went out through the same provider, so the
    // second one waited for the first one's slot — even though the
    // provider carries two endpoints.
    expect(calls.length).toBe(2);
    expect(calls[1]! - calls[0]!).toBeGreaterThanOrEqual(900);
  });
});

describe('RpcProvider — paced requests', () => {
  it('paces two requests one second apart on the free plan', async () => {
    const { calls } = stubFetch();

    const rpc = createRpcProvider({
      chain: mainnet,
      rpcUrls: ['https://example.com'],
      maxRequestsPerSecond: 1,
    });

    // Different blocks → two distinct JSON-RPC calls (viem caches
    // `eth_blockNumber` for a few seconds, so it can't be used to
    // prove that a second request went out).
    await Promise.all([rpc.getBlock(1n), rpc.getBlock(2n)]);

    expect(calls.length).toBe(2);
    expect(calls[1]! - calls[0]!).toBeGreaterThanOrEqual(900);
  });

  it('does not pace anything on the unlimited plan', async () => {
    const { calls } = stubFetch();

    const rpc = createRpcProvider({
      chain: mainnet,
      rpcUrls: ['https://example.com'],
    });

    await Promise.all([rpc.getBlock(1n), rpc.getBlock(2n)]);

    expect(calls.length).toBe(2);
    expect(calls[1]! - calls[0]!).toBeLessThan(200);
  });

  it('paces every provider method, not just one of them', async () => {
    const { calls } = stubFetch();

    const rpc = createRpcProvider({
      chain: mainnet,
      rpcUrls: ['https://example.com'],
      maxRequestsPerSecond: 1,
    });

    await Promise.all([
      rpc.getBlockNumber(),
      rpc.getBlock(1n),
    ]);

    expect(calls.length).toBe(2);
    expect(calls[1]! - calls[0]!).toBeGreaterThanOrEqual(900);
  });
});
