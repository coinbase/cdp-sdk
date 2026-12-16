/**
 * Pay for any Base Mainnet (eip155:8453) x402 v2 endpoint using CdpX402Client.
 *
 * Complements payForApi.ts (which runs on Base Sepolia / development) with a
 * production Base Mainnet example that accepts any x402-enabled URL via CLI arg
 * or X402_URL env var.
 *
 * Prerequisites (for live settlement; omit to run a zero-cost 402 preflight):
 *   export CDP_API_KEY_ID="..."
 *   export CDP_API_KEY_SECRET="..."
 *   export CDP_WALLET_SECRET="..."
 *   Fund the printed EVM address with USDC on Base Mainnet.
 *
 * Run (from examples/typescript):
 *   pnpm tsx x402/clients/payForApiBaseMainnet.ts "https://your-x402-endpoint.example/resource"
 *   X402_URL="https://x402apis.dev/v1/domain-trust?domain=stripe.com" pnpm tsx x402/clients/payForApiBaseMainnet.ts
 */

import "dotenv/config";
import { CdpX402Client } from "@coinbase/cdp-sdk/x402";
import { wrapFetchWithPayment } from "@x402/fetch";

const DEFAULT_MAINNET_URL = "https://x402apis.dev/v1/domain-trust?domain=stripe.com";

async function runPreflight(url: string): Promise<void> {
  console.log("CDP credentials not set — running zero-cost HTTP 402 preflight.\n");
  const probe = await globalThis.fetch(url, { method: "GET" });
  console.log(
    `Probe (GET ${url}): HTTP ${probe.status} | PAYMENT-REQUIRED: ${probe.headers.has("payment-required")}`,
  );
  console.log(await probe.text());
}

async function main(): Promise<void> {
  const url = process.argv[2] ?? process.env.X402_URL ?? DEFAULT_MAINNET_URL;

  const hasCdpCreds = Boolean(
    process.env.CDP_API_KEY_ID && process.env.CDP_API_KEY_SECRET && process.env.CDP_WALLET_SECRET,
  );
  if (!hasCdpCreds) {
    await runPreflight(url);
    return;
  }

  const client = new CdpX402Client({ environment: "production" });
  const { evmAddress } = await client.getAddresses();
  console.log("CDP production x402 client ready");
  console.log("  Base Mainnet EVM address:", evmAddress);

  const fetchWithPayment = wrapFetchWithPayment(globalThis.fetch, client);
  const response = await fetchWithPayment(url, { method: "GET" });

  console.log(`Endpoint: GET ${url}`);
  console.log(`HTTP Status: ${response.status}`);

  const text = await response.text();
  try {
    console.log(JSON.stringify(JSON.parse(text), null, 2));
  } catch {
    console.log(text);
  }

  if (!response.ok) {
    process.exitCode = 1;
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
