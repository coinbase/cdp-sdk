// Usage: pnpm tsx x402/clients/payForBatchSettlement.ts

/**
 * Pay for a `batch-settlement` route over one reusable payment channel, then refund the rest.
 *
 * The first request opens a channel with a deposit; later requests only sign off-chain vouchers
 * against it. `refund` closes the channel and returns the unused deposit.
 *
 * `spendControls.maxAmountPerPayment` also bounds the deposit: a channel never escrows more than a
 * small multiple of it. Set it, or the deposit is sized by the server's announced `minDeposit`.
 *
 * Setup:
 *   Set CDP_API_KEY_ID, CDP_API_KEY_SECRET, CDP_WALLET_SECRET in your .env.
 *   Run the Express server (x402/servers/express, APPROACH=2) and fund the printed wallet with
 *   Base Sepolia USDC. See the x402 examples README for funding options.
 */
import "dotenv/config";

import { CdpClient } from "@coinbase/cdp-sdk";
import { CdpX402Client } from "@coinbase/cdp-sdk/x402";
import { x402HTTPClient } from "@x402/core/client";
import { wrapFetchWithPayment } from "@x402/fetch";

import type { HTTPResourceResponse } from "@x402/core/client";
import type { PaymentRequired, SettleResponse } from "@x402/core/types";

const USDC_BASE_SEPOLIA = "0x036cbd53842c5426634e7929541ec2318f3dcf7e";
const X402_PAID_API_URL =
  process.env.X402_API_URL ?? "http://localhost:8402/batch";

function isSettleResponse(header: PaymentRequired | SettleResponse): header is SettleResponse {
  return "success" in header;
}

function formatPaymentFailure(parsed: HTTPResourceResponse): string {
  const lines = [
    `Payment did not complete (HTTP ${parsed.status}, x402 status: ${parsed.paymentStatus})`,
  ];

  const header = parsed.header;
  if (header && !isSettleResponse(header) && header.error) {
    lines.push(`Server / PAYMENT-REQUIRED: ${header.error}`);
  }
  if (header && isSettleResponse(header) && !header.success) {
    if (header.errorReason) lines.push(`Settle errorReason: ${header.errorReason}`);
    if (header.errorMessage) lines.push(`Settle errorMessage: ${header.errorMessage}`);
  }

  if (
    parsed.body &&
    typeof parsed.body === "object" &&
    "error" in parsed.body &&
    typeof (parsed.body as { error: unknown }).error === "string"
  ) {
    lines.push(`Response body: ${(parsed.body as { error: string }).error}`);
  }

  lines.push(
    "If this is the first batch call, fund the EVM address printed above with Base Sepolia USDC " +
      "(channel deposit), or run once with X402_FUND_FROM_FAUCET=true.",
  );

  return lines.join("\n");
}

async function logPaidResponse(
  httpClient: x402HTTPClient,
  response: Response,
  label: string,
): Promise<void> {
  if (!response.ok) {
    const parsed = await httpClient.processResponse(response);
    throw new Error(formatPaymentFailure(parsed));
  }

  const parsed = await httpClient.processResponse(response.clone());
  console.log(`${label}: HTTP ${response.status} (x402: ${parsed.paymentStatus})`);

  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    console.log("  Response:", JSON.stringify(await response.json(), null, 2));
  } else {
    const text = await response.text();
    console.log(
      "  Response:",
      text.length > 500 ? `${text.slice(0, 500)}… (${text.length} bytes)` : text,
    );
  }
}

async function main() {
  const client = new CdpX402Client({
    environment: "development",
    spendControls: {
      maxAmountPerPayment: { atomic: 10_000n, asset: USDC_BASE_SEPOLIA },
    },
  });
  const httpClient = new x402HTTPClient(client);

  const { evmAddress, svmAddress } = await client.getAddresses();
  console.log("CDP-managed x402 client ready");
  console.log("  EVM address:", evmAddress);
  console.log("  Solana address:", svmAddress);
  console.log(
    "  Fund the EVM address with USDC on Base Sepolia before opening a batch channel:",
  );
  console.log('    CDP Faucet: https://portal.cdp.coinbase.com -> "Onchain Tools" -> "Faucet"\n');

  if (process.env.X402_FUND_FROM_FAUCET === "true") {
    console.log("Requesting USDC from the CDP faucet...");
    try {
      const cdpClient = new CdpClient();
      const { transactionHash } = await cdpClient.evm.requestFaucet({
        address: evmAddress,
        network: "base-sepolia",
        token: "usdc",
      });
      console.log(`  Faucet tx: ${transactionHash}`);
      console.log("  Wait for it to confirm, then re-run without the flag to pay.\n");
      return;
    } catch {
      console.warn("  Faucet request failed — you may already be funded, or hit the project limit.");
      console.warn(
        '  Fund manually if needed: https://portal.cdp.coinbase.com -> "Onchain Tools" -> "Faucet"\n',
      );
    }
  }

  const fetchWithPayment = wrapFetchWithPayment(globalThis.fetch, client);
  console.log(`Requesting: ${X402_PAID_API_URL}\n`);

  for (let call = 1; call <= 3; call++) {
    const response = await fetchWithPayment(X402_PAID_API_URL);
    await logPaidResponse(httpClient, response, `Call ${call}`);
  }

  const refund = await client.refund(X402_PAID_API_URL);
  console.log("Refund:", refund.transaction);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});