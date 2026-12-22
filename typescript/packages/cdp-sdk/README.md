# Coinbase Developer Platform (CDP) TypeScript SDK

## Table of Contents

- [CDP SDK](#cdp-sdk)
- [Documentation](#documentation)
- [Installation](#installation)
- [API Keys](#api-keys)
- [Usage](#usage)
  - [Initialization](#initialization)
  - [Creating Accounts](#creating-evm-or-solana-accounts)
  - [Updating Accounts](#updating-evm-or-solana-accounts)
  - [Testnet Faucet](#testnet-faucet)
  - [Sending Transactions](#sending-transactions)
  - [EIP-7702 delegation](#eip-7702-delegation)
  - [EVM Smart Accounts](#evm-smart-accounts)
  - [EVM Swaps](#evm-swaps)
  - [Transferring Tokens](#transferring-tokens)
  - [Account Actions](#account-actions)
- [Policy Management](#policy-management)
  - [End User Policies](#end-user-policies)
- [End-user Management](#end-user-management)
  - [Create End User](#create-end-user)
  - [Import End User](#import-end-user)
  - [Add EVM Account to End User](#add-evm-account-to-end-user)
  - [Add EVM Smart Account to End User](#add-evm-smart-account-to-end-user)
  - [Add Solana Account to End User](#add-solana-account-to-end-user)
  - [Validate Access Token](#validate-access-token)
- [Delegated Signing Operations](#delegated-signing-operations)
  - [Revoke Delegation](#revoke-delegation)
  - [EVM Signing](#evm-signing)
  - [EVM Sending](#evm-sending)
  - [EVM EIP-7702 Delegation](#evm-eip-7702-delegation)
  - [Solana Signing](#solana-signing)
  - [Solana Sending](#solana-sending)
- [Webhooks](#webhooks)
  - [Create Subscription](#create-subscription)
- [x402 Payment Protocol](#x402-payment-protocol)
  - [Pay for an x402-protected API](#pay-for-an-x402-protected-api)
  - [Apply spend controls](#apply-spend-controls)
  - [Gate an HTTP endpoint](#gate-an-http-endpoint)
  - [Use the CDP-hosted facilitator](#use-the-cdp-hosted-facilitator)
  - [Use a CDP wallet with an existing x402 client](#use-a-cdp-wallet-with-an-existing-x402-client)
  - [Sign an x402 payment payload directly](#sign-an-x402-payment-payload-directly)
- [Authentication tools](#authentication-tools)
- [Error Reporting](#error-reporting)
- [Usage Tracking](#usage-tracking)
- [License](#license)
- [Support](#support)
- [Security](#security)
- [FAQ](#faq)

> [!TIP]
>
> If you're looking to contribute to the SDK, please see the [Contributing Guide](https://github.com/coinbase/cdp-sdk/blob/main/typescript/CONTRIBUTING.md).

## CDP SDK

This module contains the TypeScript CDP SDK, which is a library that provides a client for interacting with the [Coinbase Developer Platform (CDP)](https://docs.cdp.coinbase.com/). It includes a CDP Client for interacting with EVM and Solana APIs to create accounts and send transactions, policy APIs to govern transaction permissions, as well as authentication tools for interacting directly with the CDP APIs.

## Documentation

CDP SDK has [auto-generated docs for the Typescript SDK](https://docs.cdp.coinbase.com/sdks/cdp-sdks-v2/typescript).

Further documentation is also available on the CDP docs website:

- [Wallet API v2](https://docs.cdp.coinbase.com/wallet-api-v2/docs/welcome)
- [API Reference](https://docs.cdp.coinbase.com/api-v2/docs/welcome)

## Installation

```bash
npm install @coinbase/cdp-sdk
```

## API Keys

To start, [create a CDP API Key](https://portal.cdp.coinbase.com/access/api). Save the `API Key ID` and `API Key Secret` for use in the SDK. You will also need to create a wallet secret in the Portal to sign transactions.

Most CDP API endpoints require API key credentials. Public (unauthenticated) endpoints can be called without credentials, and authenticated endpoints will raise a clear request-time error if credentials are missing.

## Usage

### Initialization

#### Load client config from shell

One option is to export your CDP API Key and Wallet Secret as environment variables:

```bash
export CDP_API_KEY_ID="YOUR_API_KEY_ID"
export CDP_API_KEY_SECRET="YOUR_API_KEY_SECRET"
export CDP_WALLET_SECRET="YOUR_WALLET_SECRET"
```

Then, initialize the client:

```typescript
import { CdpClient } from "@coinbase/cdp-sdk";

const cdp = new CdpClient();
```

If you are only calling public (unauthenticated) endpoints, constructing `CdpClient` without credentials is supported:

```typescript
import { CdpClient } from "@coinbase/cdp-sdk";

const cdp = new CdpClient();
```

#### Load client config from `.env` file

Another option is to save your CDP API Key and Wallet Secret in a `.env` file:

```bash
touch .env
echo "CDP_API_KEY_ID=YOUR_API_KEY_ID" >> .env
echo "CDP_API_KEY_SECRET=YOUR_API_KEY_SECRET" >> .env
echo "CDP_WALLET_SECRET=YOUR_WALLET_SECRET" >> .env
```

Then, load the client config from the `.env` file:

```typescript
import { CdpClient } from "@coinbase/cdp-sdk";
import dotenv from "dotenv";

dotenv.config();

const cdp = new CdpClient();
```

#### Pass the API Key and Wallet Secret to the client

Another option is to directly pass the API Key and Wallet Secret to the client:

```typescript
const cdp = new CdpClient({
  apiKeyId: "YOUR_API_KEY_ID",
  apiKeySecret: "YOUR_API_KEY_SECRET",
  walletSecret: "YOUR_WALLET_SECRET",
});
```

### Client Lifecycle

The CDP client wraps an HTTP client (Axios) and should be created once and reused throughout your application's lifecycle. The underlying HTTP client handles connection pooling automatically, so there's no need to recreate the client per request—doing so would be less efficient.

- **Long-lived services**: Create a single client instance at startup
- **Serverless/request-based runtimes**: Create once per cold start, or use a module-level singleton
- **Concurrency**: The client is safe to use across concurrent async operations

### Creating EVM or Solana accounts

#### Create an EVM account as follows:

```typescript
const account = await cdp.evm.createAccount();
```

#### Import an EVM account as follows:

```typescript
const account = await cdp.evm.importAccount({
  privateKey: "0x123456",
  name: "MyAccount",
});
```

#### Create a Solana account as follows:

```typescript
const account = await cdp.solana.createAccount();
```

#### Import a Solana account as follows:

```typescript
const account = await cdp.solana.importAccount({
  privateKey: "3MLZ...Uko8zz",
  name: "MyAccount",
});
```

### Exporting EVM or Solana accounts

#### Export an EVM account as follows:

```typescript
// by name
const privateKey = await cdp.evm.exportAccount({
  name: "MyAccount",
});

// by address
const privateKey = await cdp.evm.exportAccount({
  address: "0x123",
});
```

#### Export a Solana account as follows:

```typescript
// by name
const privateKey = await cdp.solana.exportAccount({
  name: "MyAccount",
});

// by address
const privateKey = await cdp.solana.exportAccount({
  address: "Abc",
});
```

#### Get or Create an EVM account as follows:

```typescript
const account = await cdp.evm.getOrCreateAccount({
  name: "Account1",
});
```

#### Get or Create a Solana account as follows:

```typescript
const account = await cdp.solana.getOrCreateAccount({
  name: "Account1",
});
```

#### Get or Create a Smart Account as follows:

```typescript
const owner = await cdp.evm.createAccount();
const account = await cdp.evm.getOrCreateSmartAccount({
  name: "Account1",
  owner,
});
```

### Creating EVM or Solana accounts with policies

#### Create an EVM account with policy as follows:

```typescript
const account = await cdp.evm.createAccount({
  name: "AccountWithPolicy",
  accountPolicy: "abcdef12-3456-7890-1234-567890123456",
});
```

#### Create a Solana account with policy as follows:

```typescript
const account = await cdp.solana.createAccount({
  name: "AccountWithPolicy",
  accountPolicy: "abcdef12-3456-7890-1234-567890123456",
});
```

### Updating EVM or Solana accounts

#### Update an EVM account as follows:

```typescript
const account = await cdp.evm.updateAccount({
  addresss: account.address,
  update: {
    name: "Updated name",
    accountPolicy: "1622d4b7-9d60-44a2-9a6a-e9bbb167e412",
  },
});
```

#### Update a Solana account as follows:

```typescript
const account = await cdp.solana.updateAccount({
  addresss: account.address,
  update: {
    name: "Updated name",
    accountPolicy: "1622d4b7-9d60-44a2-9a6a-e9bbb167e412",
  },
});
```

### Testnet faucet

You can use the faucet function to request testnet ETH or SOL from the CDP.

#### Request testnet ETH as follows:

```typescript
const faucetResp = await cdp.evm.requestFaucet({
  address: evmAccount.address,
  network: "base-sepolia",
  token: "eth",
});
```

#### Request testnet SOL as follows:

```typescript
const faucetResp = await cdp.solana.requestFaucet({
  address: fromAddress,
  token: "sol",
});
```

### Sending transactions

#### EVM

You can use CDP SDK to send transactions on EVM networks.

```typescript
import { CdpClient } from "@coinbase/cdp-sdk";
import { parseEther, createPublicClient, http } from "viem";
import { baseSepolia } from "viem/chains";

const publicClient = createPublicClient({
  chain: baseSepolia,
  transport: http(),
});

const cdp = new CdpClient();

const account = await cdp.evm.createAccount();

const faucetResp = await cdp.evm.requestFaucet({
  address: account.address,
  network: "base-sepolia",
  token: "eth",
});

const faucetTxReceipt = await publicClient.waitForTransactionReceipt({
  hash: faucetResp.transactionHash,
});

const { transactionHash } = await cdp.evm.sendTransaction({
  address: account.address,
  network: "base-sepolia",
  transaction: {
    to: "0x4252e0c9A3da5A2700e7d91cb50aEf522D0C6Fe8",
    value: parseEther("0.000001"),
  },
});

await publicClient.waitForTransactionReceipt({ hash: transactionHash });

console.log(
  `Transaction confirmed! Explorer link: https://sepolia.basescan.org/tx/${transactionHash}`,
);
```

CDP SDK is fully viem-compatible, so you can optionally use a `walletClient` to send transactions.

```typescript
import { CdpClient } from "@coinbase/cdp-sdk";
import { parseEther, createPublicClient, http, createWalletClient, toAccount } from "viem";
import { baseSepolia } from "viem/chains";

const publicClient = createPublicClient({
  chain: baseSepolia,
  transport: http(),
});

const cdp = new CdpClient();

const account = await cdp.evm.createAccount();

const faucetResp = await cdp.evm.requestFaucet({
  address: account.address,
  network: "base-sepolia",
  token: "eth",
});

const faucetTxReceipt = await publicClient.waitForTransactionReceipt({
  hash: faucetResp.transactionHash,
});

const walletClient = createWalletClient({
  account: toAccount(serverAccount),
  chain: baseSepolia,
  transport: http(),
});

// Step 3: Sign the transaction with CDP and broadcast it using the wallet client.
const hash = await walletClient.sendTransaction({
  to: "0x4252e0c9A3da5A2700e7d91cb50aEf522D0C6Fe8",
  value: parseEther("0.000001"),
});

console.log(`Transaction confirmed! Explorer link: https://sepolia.basescan.org/tx/${hash}`);
```

#### Solana

You can use CDP SDK to send transactions on Solana.

For complete examples, check out [sendTransaction.ts](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/solana/sendTransaction.ts), [sendManyTransactions.ts](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/solana/sendManyTransactions.ts), and [sendManyBatchedTransactions.ts](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/solana/sendManyBatchedTransactions.ts).

```typescript
import { CdpClient } from "@coinbase/cdp-sdk";
import "dotenv/config";

import {
  address as solanaAddress,
  appendTransactionMessageInstructions,
  compileTransaction,
  createNoopSigner,
  createSolanaRpc,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
} from "@solana/kit";
import { getTransferSolInstruction } from "@solana-program/system";

const cdp = new CdpClient();

const account = await cdp.solana.createAccount();

await cdp.solana.requestFaucet({
  address: account.address,
  token: "sol",
});

const rpc = createSolanaRpc("https://api.devnet.solana.com");
const {
  value: { blockhash, lastValidBlockHeight },
} = await rpc.getLatestBlockhash().send();

const instruction = getTransferSolInstruction({
  source: createNoopSigner(solanaAddress(account.address)),
  destination: solanaAddress("3KzDtddx4i53FBkvCzuDmRbaMozTZoJBb1TToWhz3JfE"),
  amount: 10000n,
});

const txMsg = pipe(
  createTransactionMessage({ version: 0 }),
  tx => setTransactionMessageFeePayer(solanaAddress(account.address), tx),
  tx => setTransactionMessageLifetimeUsingBlockhash({ blockhash, lastValidBlockHeight }, tx),
  tx => appendTransactionMessageInstructions([instruction], tx),
);

const serializedTx = getBase64EncodedWireTransaction(compileTransaction(txMsg));

console.log("Transaction serialized successfully");

const txResult = await cdp.solana.sendTransaction({
  network: "solana-devnet",
  transaction: serializedTx,
});

console.log(
  `Transaction confirmed! Explorer link: https://explorer.solana.com/tx/${txResult.signature}?cluster=devnet`,
);
```

To have CDP sponsor the transaction fees, pass `useCdpSponsor: true`. When enabled, CDP pays the network fee so the sender does not need SOL for fees.

```typescript
const txResult = await cdp.solana.sendTransaction({
  network: "solana-devnet",
  transaction: serializedTx,
  useCdpSponsor: true,
});
```

### EIP-7702 delegation

You can create an [EIP-7702](https://eips.ethereum.org/EIPS/eip-7702) delegation for an existing EOA, upgrading it with smart account capabilities on supported networks. The delegated EOA can then use batched transactions and gas sponsorship via paymaster.

```typescript
import { CdpClient } from "@coinbase/cdp-sdk";
import { createPublicClient, http } from "viem";
import { baseSepolia } from "viem/chains";

const cdp = new CdpClient();
const publicClient = createPublicClient({
  chain: baseSepolia,
  transport: http(),
});

const account = await cdp.evm.getOrCreateAccount({ name: "MyAccount" });

const { delegationOperationId } = await cdp.evm.createEvmEip7702Delegation({
  address: account.address,
  network: "base-sepolia",
  enableSpendPermissions: false, // optional, defaults to false
  idempotencyKey: "optional-uuid", // optional
});

// Wait for the delegation operation to complete
const delegationOperation = await cdp.evm.waitForEvmEip7702DelegationOperationStatus({
  delegationOperationId,
});
console.log(`Delegation confirmed (status: ${delegationOperation.status})`);
```

For a runnable example that includes faucet and receipt waiting, see [examples/typescript/evm/eip7702/createEip7702Delegation.ts](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/evm/eip7702/createEip7702Delegation.ts).

### EVM Smart Accounts

For EVM, we support Smart Accounts which are account-abstraction (ERC-4337) accounts. Currently there is only support for Base Sepolia and Base Mainnet for Smart Accounts.

#### Create an EVM account and a smart account as follows:

```typescript
const evmAccount = await cdp.evm.createAccount();
const smartAccount = await cdp.evm.createSmartAccount({
  owner: evmAccount,
});
```

#### Sending User Operations

```typescript
const userOperation = await cdp.evm.sendUserOperation({
  smartAccount: smartAccount,
  network: "base-sepolia",
  calls: [
    {
      to: "0x0000000000000000000000000000000000000000",
      value: parseEther("0.000001"),
      data: "0x",
    },
  ],
});
```

#### In Base Sepolia, all user operations are gasless by default. If you'd like to specify a different paymaster, you can do so as follows:

```typescript
const userOperation = await cdp.sendUserOperation({
  smartAccount: smartAccount,
  network: "base-sepolia",
  calls: [
    {
      to: "0x0000000000000000000000000000000000000000",
      value: parseEther("0"),
      data: "0x",
    },
  ],
  paymasterUrl: "https://some-paymaster-url.com",
});
```

### EVM Swaps

You can use the CDP SDK to swap tokens on EVM networks using both regular accounts (EOAs) and smart accounts.

The SDK provides three approaches for performing token swaps:

#### 1. All-in-one pattern (Recommended)

The simplest approach for performing swaps. Creates and executes the swap in a single line of code:

**Regular Account (EOA):**

```typescript
// Retrieve an existing EVM account with funds already in it
const account = await cdp.evm.getOrCreateAccount({ name: "MyExistingFundedAccount" });

// Execute a swap directly on an EVM account in one line
const { transactionHash } = await account.swap({
  network: "base",
  toToken: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", // USDC on Base
  fromToken: "0x4200000000000000000000000000000000000006", // WETH on Base
  fromAmount: BigInt("1000000000000000000"), // 1 WETH in wei
  slippageBps: 100, // 1% slippage tolerance
});

console.log(`Swap executed: ${transactionHash}`);
```

**Smart Account:**

```typescript
// Create or retrieve a smart account with funds already in it
const owner = await cdp.evm.getOrCreateAccount({ name: "MyOwnerAccount" });
const smartAccount = await cdp.evm.getOrCreateSmartAccount({
  name: "MyExistingFundedSmartAccount",
  owner,
});

// Execute a swap directly on a smart account in one line
const { userOpHash } = await smartAccount.swap({
  network: "base",
  toToken: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", // USDC on Base
  fromToken: "0x4200000000000000000000000000000000000006", // WETH on Base
  fromAmount: BigInt("1000000000000000000"), // 1 WETH in wei
  slippageBps: 100, // 1% slippage tolerance
  // Optional: paymasterUrl: "https://paymaster.example.com" // For gas sponsorship
});

console.log(`Smart account swap executed: ${userOpHash}`);

// Wait for the user operation to complete
const receipt = await smartAccount.waitForUserOperation({ userOpHash });
console.log(`Status: ${receipt.status}`);
```

#### 2. Get pricing information

Use `getSwapPrice` for quick price estimates and display purposes. This is ideal for showing exchange rates without committing to a swap:

```typescript
const swapPrice = await cdp.evm.getSwapPrice({
  network: "ethereum",
  toToken: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", // USDC
  fromToken: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", // WETH
  fromAmount: BigInt("1000000000000000000"), // 1 WETH in wei
  taker: "0x1234567890123456789012345678901234567890",
});

if (swapPrice.liquidityAvailable) {
  console.log(`You'll receive: ${swapPrice.toAmount} USDC`);
  console.log(`Minimum after slippage: ${swapPrice.minToAmount} USDC`);
}
```

**Note:** `getSwapPrice` does not reserve funds or signal commitment to swap, making it suitable for more frequent price updates with less strict rate limiting - although the data may be slightly less precise.

#### 3. Create and execute separately

Use `account.quoteSwap()` / `smartAccount.quoteSwap()` when you need full control over the swap process. This returns complete transaction data for execution:

**Important:** `quoteSwap()` signals a soft commitment to swap and may reserve funds on-chain. It is rate-limited more strictly than `getSwapPrice` to prevent abuse.

**Regular Account (EOA):**

```typescript
// Retrieve an existing EVM account with funds already in it
const account = await cdp.evm.getOrCreateAccount({ name: "MyExistingFundedAccount" });

// Step 1: Create a swap quote with full transaction details
const swapQuote = await account.quoteSwap({
  network: "base",
  toToken: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", // USDC
  fromToken: "0x4200000000000000000000000000000000000006", // WETH
  fromAmount: BigInt("1000000000000000000"), // 1 WETH in wei
  slippageBps: 100, // 1% slippage tolerance
});

// Step 2: Check if liquidity is available, and/or perform other analysis on the swap quote
if (!swapQuote.liquidityAvailable) {
  console.error("Insufficient liquidity for swap");
  return;
}

// Step 3: Execute using the quote
const { transactionHash } = await swapQuote.execute();
```

**Smart Account:**

```typescript
// Create or retrieve a smart account with funds already in it
const owner = await cdp.evm.getOrCreateAccount({ name: "MyOwnerAccount" });
const smartAccount = await cdp.evm.getOrCreateSmartAccount({
  name: "MyExistingFundedSmartAccount",
  owner,
});

// Step 1: Create a swap quote with full transaction details for smart account
const swapQuote = await smartAccount.quoteSwap({
  network: "base",
  toToken: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", // USDC
  fromToken: "0x4200000000000000000000000000000000000006", // WETH
  fromAmount: BigInt("1000000000000000000"), // 1 WETH in wei
  slippageBps: 100, // 1% slippage tolerance
});

// Step 2: Check if liquidity is available, and/or perform other analysis on the swap quote
if (!swapQuote.liquidityAvailable) {
  console.error("Insufficient liquidity for swap");
  return;
}

// Step 3: Execute using the quote
const { userOpHash } = await swapQuote.execute();

// Wait for the user operation to complete
const receipt = await smartAccount.waitForUserOperation({ userOpHash });
console.log(`Status: ${receipt.status}`);
```

#### When to use each approach:

- **All-in-one (`account.swap()` / `smartAccount.swap()`)**: Best for most use cases. Simple, handles everything automatically.
- **Price only (`getSwapPrice`)**: For displaying exchange rates, building price calculators, or checking liquidity without executing. Suitable when frequent price updates are needed - although the data may be slightly less precise.
- **Create then execute (`account.quoteSwap()` / `smartAccount.quoteSwap()`)**: When you need to inspect swap details, implement custom logic, or handle complex scenarios before execution. Note: May reserve funds on-chain and is more strictly rate-limited.

#### Key differences between Regular Accounts (EOAs) and Smart Accounts:

- **Regular accounts (EOAs)** return `transactionHash` and execute immediately on-chain
- **Smart accounts** return `userOpHash` and execute via user operations with optional gas sponsorship through paymasters
- **Smart accounts** require an owner account for signing operations
- **Smart accounts** support batch operations and advanced account abstraction features

All approaches handle Permit2 signatures automatically for ERC20 token swaps. Make sure tokens have proper allowances set for the Permit2 contract before swapping.

#### Example implementations

To help you get started with token swaps in your application, we provide the following fully-working examples demonstrating different scenarios:

**Regular account (EOA) swap examples:**

- [Execute a swap transaction using account (RECOMMENDED)](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/evm/swaps/account.swap.ts) - All-in-one regular account swap execution
- [Quote swap using account convenience method](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/evm/swaps/account.quoteSwap.ts) - Account convenience method for creating quotes
- [Two-step quote and execute process](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/evm/swaps/account.quoteSwapAndExecute.ts) - Detailed two-step approach with analysis
- [Swap with network hoisting](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/evm/swaps/account.swapWithNetworkHoisting.ts) - All-in-one swap and two-step approach swap for EVM chains

**Smart account swap examples:**

- [Execute a swap transaction using smart account (RECOMMENDED)](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/evm/smart-accounts/swap.ts) - All-in-one smart account swap execution with user operations and optional paymaster support
- [Quote swap using smart account convenience method](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/evm/smart-accounts/smartAccount.quoteSwap.ts) - Smart account convenience method for creating quotes
- [Two-step quote and execute process](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/evm/smart-accounts/smartAccount.quoteSwapAndExecute.ts) - Detailed two-step approach with analysis
- [Smart account swap with network hoisting](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/evm/swaps/smartAccount.swapWithNetworkHoisting.ts) - All-in-one smart account swap and two-step approach smart account swap for EVM chains

**BYO wallet (viem) regular account (EOA) swap examples:**

- [Execute a swap transaction using viem account](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/evm/viem.account.swap.ts) - All-in-one swap execution with viem wallets
- [Two-step quote and execute process using viem account](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/evm/viem.account.quoteSwapAndExecute.ts) - Detailed two-step approach with viem wallets

**BYO wallet (viem + account abstraction) smart account swap examples:**

- [Execute a swap transaction using viem smart account](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/evm/viem.smartAccount.swap.ts) - All-in-one smart account swap with custom bundler/paymaster setup
- [Two-step quote and execute process using viem smart account](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/evm/viem.smartAccount.quoteSwapAndExecute.ts) - Advanced account abstraction integration

**Note:** The viem smart account examples require additional dependencies (`permissionless` package) and external service setup (bundler, optional paymaster). For simpler smart account usage, consider CDP's built-in smart account features instead.

### Transferring tokens

#### EVM

For complete examples, check out [evm/account.transfer.ts](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/evm/account.transfer.ts) and [evm/smartAccount.transfer.ts](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/evm/smartAccount.transfer.ts).

You can transfer tokens between accounts using the `transfer` function:

```typescript
const sender = await cdp.evm.createAccount({ name: "Sender" });

const { transactionHash } = await sender.transfer({
  to: "0x9F663335Cd6Ad02a37B633602E98866CF944124d",
  amount: 10000n, // equivalent to 0.01 USDC
  token: "usdc",
  network: "base-sepolia",
});
```

You can then [wait for the transaction receipt with a viem Public Client](https://viem.sh/docs/actions/public/waitForTransactionReceipt#waitfortransactionreceipt):

```typescript
import { createPublicClient, http } from "viem";
import { baseSepolia } from "viem/chains";

const publicClient = createPublicClient({
  chain: baseSepolia,
  transport: http(),
});

const receipt = await publicClient.waitForTransactionReceipt({ hash: transactionHash });
```

Smart Accounts also have a `transfer` function:

```typescript
const sender = await cdp.evm.createSmartAccount({
  owner: privateKeyToAccount(generatePrivateKey()),
});
console.log("Created smart account", sender);

const { userOpHash } = await sender.transfer({
  to: "0x9F663335Cd6Ad02a37B633602E98866CF944124d",
  amount: 10000n, // equivalent to 0.01 USDC
  token: "usdc",
  network: "base-sepolia",
});
```

One difference is that the `transfer` function returns the user operation hash, which is different from the transaction hash. You can use the returned user operation hash in a call to `waitForUserOperation` to get the result of the transaction:

```typescript
const receipt = await sender.waitForUserOperation({
  hash: userOpHash,
});

if (receipt.status === "complete") {
  console.log(
    `Transfer successful! Explorer link: https://sepolia.basescan.org/tx/${receipt.userOpHash}`,
  );
} else {
  console.log(`Something went wrong! User operation hash: ${receipt.userOpHash}`);
}
```

Using Smart Accounts, you can also specify a paymaster URL:

```typescript
await sender.transfer({
  to: "0x9F663335Cd6Ad02a37B633602E98866CF944124d",
  amount: "0.01",
  token: "usdc",
  network: "base-sepolia",
  paymasterUrl: "https://some-paymaster-url.com",
});
```

Transfer amount must be passed as a bigint. To convert common tokens from whole units, you can use utilities such as [`parseEther`](https://viem.sh/docs/utilities/parseEther#parseether) and [`parseUnits`](https://viem.sh/docs/utilities/parseUnits#parseunits) from viem.

```typescript
await sender.transfer({
  to: "0x9F663335Cd6Ad02a37B633602E98866CF944124d",
  amount: parseUnits("0.01", 6), // USDC has 6 decimals
  token: "usdc",
  network: "base-sepolia",
});
```

You can pass `usdc` or `eth` as the token to transfer, or you can pass a contract address directly:

```typescript
await sender.transfer({
  to: "0x9F663335Cd6Ad02a37B633602E98866CF944124d",
  amount: parseUnits("0.000001", 18), // WETH has 18 decimals. equivalent to calling `parseEther("0.000001")`
  token: "0x4200000000000000000000000000000000000006", // WETH on Base Sepolia
  network: "base-sepolia",
});
```

You can also pass another account as the `to` parameter:

```typescript
const sender = await cdp.evm.createAccount({ name: "Sender" });

const receiver = await cdp.evm.createAccount({ name: "Receiver" });

await sender.transfer({
  to: receiver,
  amount: 10000n, // equivalent to 0.01 USDC
  token: "usdc",
  network: "base-sepolia",
});
```

#### Solana

For complete examples, check out [solana/account.transfer.ts](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/solana/account.transfer.ts).

You can transfer tokens between accounts using the `transfer` function:

```typescript
import { createSolanaRpc, type Signature } from "@solana/kit";

const sender = await cdp.solana.createAccount();

const { signature } = await sender.transfer({
  to: "3KzDtddx4i53FBkvCzuDmRbaMozTZoJBb1TToWhz3JfE",
  amount: 10_000_000n, // 0.01 SOL in lamports
  token: "sol",
  network: "devnet",
});

// Poll for confirmation using @solana/kit
const rpc = createSolanaRpc("https://api.devnet.solana.com");
const result = await rpc.getSignatureStatuses([signature as Signature]).send();
const status = result.value[0];

if (status?.err) {
  console.log(`Something went wrong! Error: ${JSON.stringify(status.err)}`);
} else {
  console.log(
    `Transaction confirmed: Link: https://explorer.solana.com/tx/${signature}?cluster=devnet`,
  );
}
```

You can also easily send USDC:

```typescript
const { signature } = await sender.transfer({
  to: "3KzDtddx4i53FBkvCzuDmRbaMozTZoJBb1TToWhz3JfE",
  amount: "0.01",
  token: "usdc",
  network: "devnet",
});
```

If you want to use your own RPC client, you can pass one to the `network` parameter:

```typescript
import { createSolanaRpc } from "@solana/kit";

const rpc = createSolanaRpc("YOUR_RPC_URL");

const { signature } = await sender.transfer({
  to: "3KzDtddx4i53FBkvCzuDmRbaMozTZoJBb1TToWhz3JfE",
  amount: "0.01",
  token: "usdc",
  network: rpc,
});
```

## Account Actions

Account objects have actions that can be used to interact with the account. These can be used in place of the `cdp` client.

### EVM account actions

Here are some examples for actions on EVM accounts.

For example, instead of:

```typescript
const balances = await cdp.evm.listTokenBalances({
  address: account.address,
  network: "base-sepolia",
});
```

You can use the `listTokenBalances` action:

```typescript
const account = await cdp.evm.createAccount();
const balances = await account.listTokenBalances({ network: "base-sepolia" });
```

EvmAccount supports the following actions:

- `listTokenBalances`
- `requestFaucet`
- `signTransaction`
- `sendTransaction`
- `transfer`

EvmSmartAccount supports the following actions:

- `listTokenBalances`
- `requestFaucet`
- `sendUserOperation`
- `waitForUserOperation`
- `getUserOperation`
- `transfer`

### Solana account actions

Here are some examples for actions on Solana accounts.

```typescript
const balances = await cdp.solana.signMessage({
  address: account.address,
  message: "Hello, world!",
});
```

You can use the `signMessage` action:

```typescript
const account = await cdp.solana.createAccount();
const { signature } = await account.signMessage({
  message: "Hello, world!",
});
```

SolanaAccount supports the following actions:

- `requestFaucet`
- `signMessage`
- `signTransaction`

## Policy Management

You can use the policies SDK to manage sets of rules that govern the behavior of accounts and projects, such as enforce allowlists and denylists.

> [!IMPORTANT]
> A policy only restricts the operations its rules target. An operation that no rule targets is accepted by default, which `simulate` reports as `no_rule_for_operation`. For example, a policy whose only rules are for `sendEvmTransaction` still accepts any `signEvmTransaction`, `signEvmMessage` or `signEvmHash` request. Add a rule for each operation you want to restrict.

### Create a Project-level policy that applies to all accounts

This policy will accept any account sending less than a specific amount of ETH to a specific address.

```typescript
const policy = await cdp.policies.createPolicy({
  policy: {
    scope: "project",
    description: "Project Allowlist Policy",
    rules: [
      {
        action: "accept",
        operation: "signEvmTransaction",
        criteria: [
          {
            type: "ethValue",
            ethValue: "1000000000000000000",
            operator: "<=",
          },
          {
            type: "evmAddress",
            addresses: ["0x000000000000000000000000000000000000dEaD"],
            operator: "in",
          },
        ],
      },
    ],
  },
});
```

### Create an Account-level policy

This policy will accept any transaction with a value less than or equal to 1 ETH to a specific address.

```typescript
const policy = await cdp.policies.createPolicy({
  policy: {
    scope: "account",
    description: "Account Allowlist Policy",
    rules: [
      {
        action: "accept",
        operation: "signEvmTransaction",
        criteria: [
          {
            type: "ethValue",
            ethValue: "1000000000000000000",
            operator: "<=",
          },
          {
            type: "evmAddress",
            addresses: ["0x000000000000000000000000000000000000dEaD"],
            operator: "in",
          },
        ],
      },
    ],
  },
});
```

### Select a Policy Group

Policy requests use the project policy group by default. `groupType: "entity"` selects the entity policy group, which holds only custodial `transfer` rule policies. Omitting `groupType` sends no `groupType` query parameter.

`groupType` is accepted by `createPolicy`, `listPolicies`, `getPolicyById`, `updatePolicy`, `deletePolicy`, `pausePolicy`, `resumePolicy`, and `simulate`.

```typescript
const entityPolicies = await cdp.policies.listPolicies({ groupType: "entity" });
```

### Create a Custodial Transfer Policy

Entity policies only support `transfer` rules. Transfer rules require `groupType: "entity"`.

In `transfer` rules, `evmAddress` and `solAddress` criteria only accept `operator: "in"`. Transaction rules still support `"not in"` for these criteria.

```typescript
const policy = await cdp.policies.createPolicy({
  groupType: "entity",
  policy: {
    scope: "account",
    description: "Custodial transfer limits",
    rules: [
      {
        action: "reject",
        operation: "transfer",
        criteria: [
          {
            type: "transferAmount",
            currency: "usd",
            amount: "10000.00",
            operator: ">",
          },
        ],
      },
      {
        action: "accept",
        operation: "transfer",
        criteria: [
          {
            type: "transferAmount",
            currency: "usd",
            amount: "1000.00",
            operator: "<=",
          },
          {
            type: "evmNetwork",
            networks: ["base"],
            operator: "in",
          },
        ],
      },
    ],
  },
});
```

### Apply a Policy to a Custodial Account

Apply an entity policy to a custodial account with `cdp.accounts.updatePolicy`. Remove the account policy binding before deleting the policy.

```typescript
await cdp.accounts.updatePolicy({ accountId, accountPolicyId: policy.id });
const accountPolicy = await cdp.accounts.getPolicy({ accountId });
await cdp.accounts.deletePolicy({ accountId });
```

### Create a Solana Allowlist Policy

```typescript
const policy = await cdp.policies.createPolicy({
  policy: {
    scope: "account",
    description: "Account Allowlist Policy",
    rules: [
      {
        action: "accept",
        operation: "signSolTransaction",
        criteria: [
          {
            type: "solAddress",
            addresses: ["DtdSSG8ZJRZVv5Jx7K1MeWp7Zxcu19GD5wQRGRpQ9uMF"],
            operator: "in",
          },
        ],
      },
    ],
  },
});
```

### List Policies

You can filter by account:

```typescript
const policy = await cdp.policies.listPolicies({
  scope: "account",
});
```

You can also filter by project:

```typescript
const policy = await cdp.policies.listPolicies({
  scope: "project",
});
```

### Retrieve a Policy

```typescript
const policy = await cdp.policies.getPolicyById({
  id: "__POLICY_ID__",
});
```

### Update a Policy

This policy will update an existing policy to accept transactions to any address except one.

```typescript
const policy = await cdp.policies.updatePolicy({
  id: "__POLICY_ID__",
  policy: {
    description: "Updated Account Denylist Policy",
    rules: [
      {
        action: "accept",
        operation: "signEvmTransaction",
        criteria: [
          {
            type: "evmAddress",
            addresses: ["0x000000000000000000000000000000000000dEaD"],
            operator: "not in",
          },
        ],
      },
    ],
  },
});
```

### Pause and Resume a Policy

A paused policy is skipped during evaluation and keeps its ID, scope, and rules.

```typescript
const pausedPolicy = await cdp.policies.pausePolicy({
  id: "__POLICY_ID__",
  resumeAt: new Date(Date.now() + 60 * 60 * 1000),
});

const resumedPolicy = await cdp.policies.resumePolicy({
  id: "__POLICY_ID__",
});
```

### Delete a Policy

> [!WARNING] Attempting to delete an account-level policy in-use by at least one account will fail.

```typescript
const policy = await cdp.policies.deletePolicy({
  id: "__POLICY_ID__",
});
```

### Validate a Policy

If you're integrating policy editing into your application, you may find it useful to validate policies ahead of time to provide a user with feedback. The `CreatePolicyBodySchema` and `UpdatePolicyBodySchema` can be used to get actionable structured information about any issues with a policy. Read more about [handling ZodErrors](https://zod.dev/ERROR_HANDLING).

```ts
import { CreatePolicyBodySchema, UpdatePolicyBodySchema } from "@coinbase/cdp-sdk";

// Validate a new Policy with many issues, will throw a ZodError with actionable validation errors
try {
  CreatePolicyBodySchema.parse({
    description: "Bad description with !#@ characters, also is wayyyyy toooooo long!!",
    rules: [
      {
        action: "acept",
        operation: "unknownOperation",
        criteria: [
          {
            type: "ethValue",
            ethValue: "not a number",
            operator: "<=",
          },
          {
            type: "evmAddress",
            addresses: ["not an address"],
            operator: "in",
          },
          {
            type: "evmAddress",
            addresses: ["not an address"],
            operator: "invalid operator",
          },
        ],
      },
    ],
  });
} catch (e) {
  console.error(e);
}
```

### Simulate a Policy

`simulate` evaluates the project and account policies for one operation without signing it, and reports the action plus the rules that matched or failed to match.

```ts
import { parseEther, serializeTransaction } from "viem";
import { baseSepolia } from "viem/chains";

const policy = await cdp.policies.createPolicy({
  policy: {
    scope: "account",
    rules: [
      {
        action: "accept",
        operation: "signEvmTransaction",
        criteria: [{ type: "ethValue", ethValue: parseEther("1").toString(), operator: "<=" }],
      },
    ],
  },
});
const account = await cdp.evm.createAccount({ accountPolicy: policy.id });

const result = await cdp.policies.simulate({
  operation: "signEvmTransaction",
  address: account.address,
  transaction: serializeTransaction({
    chainId: baseSepolia.id,
    type: "eip1559",
    to: "0x000000000000000000000000000000000000dEaD",
    value: parseEther("2"),
  }),
});

console.log(result.action); // "reject"
console.log(result.reason); // "no_rule_matched"
console.log(result.unmatchedRules); // the ethValue criterion and the observed value
```

A rejection comes back as a normal result with `action: "reject"`. Only request failures throw.

#### Supported Policy Rules

We currently support the following policy rules:

**Server wallet rules:**

- [SignEvmTransactionRule](https://docs.cdp.coinbase.com/api-reference/v2/rest-api/policy-engine/create-a-policy#signevmtransactionrule)
- [SendEvmTransactionRule](https://docs.cdp.coinbase.com/api-reference/v2/rest-api/policy-engine/create-a-policy#sendevmtransactionrule)
- [SignEvmMessageRule](https://docs.cdp.coinbase.com/api-reference/v2/rest-api/policy-engine/create-a-policy#signevmmessagerule)
- [SignEvmTypedDataRule](https://docs.cdp.coinbase.com/api-reference/v2/rest-api/policy-engine/create-a-policy#signevmtypeddatarule)
- [SignSolanaTransactionRule](https://docs.cdp.coinbase.com/api-reference/v2/rest-api/policy-engine/create-a-policy#signsolanatransactionrule)
- [SendSolanaTransactionRule](https://docs.cdp.coinbase.com/api-reference/v2/rest-api/policy-engine/create-a-policy#sendsolanatransactionrule)
- [SignEvmHashRule](https://docs.cdp.coinbase.com/api-reference/v2/rest-api/policy-engine/create-a-policy#signevmhashrule)
- [PrepareUserOperationRule](https://docs.cdp.coinbase.com/api-reference/v2/rest-api/policy-engine/create-a-policy#prepareuseroperationrule)
- [SendUserOperationRule](https://docs.cdp.coinbase.com/api-reference/v2/rest-api/policy-engine/create-a-policy#senduseroperationrule)

**End user rules:**

- `SignEndUserEvmTransactionRule` — operation: `signEndUserEvmTransaction` (criteria: `ethValue`, `evmAddress`, `evmData`, `netUSDChange`)
- `SendEndUserEvmTransactionRule` — operation: `sendEndUserEvmTransaction` (criteria: `ethValue`, `evmAddress`, `evmNetwork`, `evmData`, `netUSDChange`)
- `SignEndUserEvmMessageRule` — operation: `signEndUserEvmMessage` (criteria: `evmMessage`)
- `SignEndUserEvmTypedDataRule` — operation: `signEndUserEvmTypedData` (criteria: `evmTypedDataField`, `evmTypedDataVerifyingContract`)
- `SignEndUserSolTransactionRule` — operation: `signEndUserSolTransaction` (criteria: `solAddress`, `solValue`, `splAddress`, `splValue`, `mintAddress`, `solData`, `programId`)
- `SendEndUserSolTransactionRule` — operation: `sendEndUserSolTransaction` (criteria: `solAddress`, `solValue`, `splAddress`, `splValue`, `mintAddress`, `solData`, `programId`, `solNetwork`)
- `SignEndUserSolMessageRule` — operation: `signEndUserSolMessage` (criteria: `solMessage`)

End user rules use the same criteria types as their server wallet counterparts. For example, `signEndUserEvmTransaction` supports the same `ethValue`, `evmAddress`, and `evmData` criteria as `signEvmTransaction`.

### End User Policies

You can create policies that govern end-user operations using the same criteria types available for server wallet policies. The only difference is the `operation` value, which targets end-user-specific actions.

#### End User EVM Policy

This policy restricts end-user EVM transaction signing to a max value and allowlisted recipients — the same criteria used in `signEvmTransaction`:

```typescript
const policy = await cdp.policies.createPolicy({
  policy: {
    scope: "project",
    description: "End User EVM Policy",
    rules: [
      {
        action: "accept",
        operation: "signEndUserEvmTransaction",
        criteria: [
          {
            type: "ethValue",
            ethValue: "1000000000000000000", // 1 ETH in wei
            operator: "<=",
          },
          {
            type: "evmAddress",
            addresses: ["0x000000000000000000000000000000000000dEaD"],
            operator: "in",
          },
        ],
      },
    ],
  },
});
```

#### End User Solana Policy

This policy restricts end-user Solana transaction signing to allowlisted recipients under a SOL value threshold — the same criteria used in `signSolTransaction`:

```typescript
const policy = await cdp.policies.createPolicy({
  policy: {
    scope: "project",
    description: "End User Solana Policy",
    rules: [
      {
        action: "accept",
        operation: "signEndUserSolTransaction",
        criteria: [
          {
            type: "solAddress",
            addresses: ["11111111111111111111111111111111"],
            operator: "in",
          },
          {
            type: "solValue",
            solValue: "1000000000", // 1 SOL in lamports
            operator: "<=",
          },
        ],
      },
    ],
  },
});
```

> For a comprehensive example demonstrating all 7 end-user operations, see [createEndUserPolicy.ts](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/end-users/createEndUserPolicy.ts).

### End-user Management

You can use the End User SDK to manage the users of your applications.

#### Create End User

You can create an end user with authentication methods and optionally create EVM and Solana accounts for them.

```typescript
const endUser = await cdp.endUser.createEndUser({
  authenticationMethods: [{ type: "email", email: "user@example.com" }],
  evmAccount: { createSmartAccount: true },
  solanaAccount: { createSmartAccount: false },
});

console.log(endUser);
```

#### Import End User

You can import an existing private key for an end user:

```typescript
const endUser = await cdp.endUser.importEndUser({
  authenticationMethods: [{ type: "email", email: "user@example.com" }],
  privateKey: "0x...", // EVM private key (hex string)
  keyType: "evm",
});

console.log(endUser);
```

You can also import a Solana private key:

```typescript
const endUser = await cdp.endUser.importEndUser({
  authenticationMethods: [{ type: "email", email: "user@example.com" }],
  privateKey: "3Kzj...", // base58 encoded
  keyType: "solana",
});

console.log(endUser);
```

#### Add EVM Account to End User

Add an additional EVM EOA (Externally Owned Account) to an existing end user. You can call the method directly on the EndUser object:

```typescript
// Using the EndUser object method (recommended)
const result = await endUser.addEvmAccount();
console.log(`Added EVM account: ${result.evmAccount.address}`);

// Or using the client method
const result = await cdp.endUser.addEndUserEvmAccount({
  userId: endUser.userId,
});
console.log(`Added EVM account: ${result.evmAccount.address}`);
```

#### Add EVM Smart Account to End User

Add an EVM smart account to an existing end user:

```typescript
// Using the EndUser object method (recommended)
const result = await endUser.addEvmSmartAccount({ enableSpendPermissions: true });
console.log(`Added EVM smart account: ${result.evmSmartAccount.address}`);

// Or using the client method
const result = await cdp.endUser.addEndUserEvmSmartAccount({
  userId: endUser.userId,
  enableSpendPermissions: true,
});
console.log(`Added EVM smart account: ${result.evmSmartAccount.address}`);
```

#### Add Solana Account to End User

Add an additional Solana account to an existing end user:

```typescript
// Using the EndUser object method (recommended)
const result = await endUser.addSolanaAccount();
console.log(`Added Solana account: ${result.solanaAccount.address}`);

// Or using the client method
const result = await cdp.endUser.addEndUserSolanaAccount({
  userId: endUser.userId,
});
console.log(`Added Solana account: ${result.solanaAccount.address}`);
```

#### Validate Access Token

When your end user has signed in with an [Embedded Wallet](https://docs.cdp.coinbase.com/embedded-wallets/welcome), you can check whether the access token they were granted is valid, and which of your user's it is associated with.

```typescript
try {
  const endUser = await cdp.endUser.validateAccessToken({
    accessToken,
  });
  console.log(endUser);
} catch (e) {
  // the access token is not valid or expired
}
```

## Delegated Signing Operations

When an end user has granted a delegation, you can sign and send transactions on their behalf using the `cdp.endUser` client methods or directly on the `EndUserAccount` object.

All delegated operations are available both as client methods (passing `userId` explicitly) and as convenience methods on the `EndUserAccount` object (where `userId` is automatically bound and `address` defaults to the first account if not specified).

### Revoke Delegation

Revoke all active delegations for an end user:

```typescript
// Using the client method
await cdp.endUser.revokeDelegationForEndUser({
  userId: "user-123",
});

// Or using the EndUser object
const endUser = await cdp.endUser.getEndUser({ userId: "user-123" });
await endUser.revokeDelegation();
```

For a complete example, see [end-users/revokeDelegation.ts](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/end-users/revokeDelegation.ts).

### EVM Signing

#### Sign an EVM Transaction

```typescript
const result = await cdp.endUser.signEvmTransaction({
  userId: "user-123",
  address: "0x1234...",
  transaction: "0x02...", // RLP-serialized EIP-1559 transaction, hex-encoded
});
console.log(result.signedTransaction);

// Or using the EndUser object
const result = await endUser.signEvmTransaction({
  transaction: "0x02...",
});
console.log(result.signedTransaction);
```

#### Sign an EVM Message (EIP-191)

```typescript
const result = await cdp.endUser.signEvmMessage({
  userId: "user-123",
  address: "0x1234...",
  message: "Hello, World!",
});
console.log(result.signature);

// Or using the EndUser object
const result = await endUser.signEvmMessage({
  message: "Hello, World!",
});
console.log(result.signature);
```

#### Sign EVM Typed Data (EIP-712)

```typescript
const result = await cdp.endUser.signEvmTypedData({
  userId: "user-123",
  address: "0x1234...",
  typedData: {
    domain: { name: "Example" },
    types: { Message: [{ name: "content", type: "string" }] },
    primaryType: "Message",
    message: { content: "Hello" },
  },
});
console.log(result.signature);

// Or using the EndUser object
const result = await endUser.signEvmTypedData({
  typedData: {
    domain: { name: "Example" },
    types: { Message: [{ name: "content", type: "string" }] },
    primaryType: "Message",
    message: { content: "Hello" },
  },
});
console.log(result.signature);
```

### EVM Sending

#### Send an EVM Transaction

```typescript
const result = await cdp.endUser.sendEvmTransaction({
  userId: "user-123",
  address: "0x1234...",
  transaction: "0x02...", // RLP-serialized EIP-1559 transaction, hex-encoded
  network: "base-sepolia",
});
console.log(result.transactionHash);

// Or using the EndUser object
const result = await endUser.sendEvmTransaction({
  transaction: "0x02...",
  network: "base-sepolia",
});
console.log(result.transactionHash);
```

For a complete example, see [end-users/sendEvmTransaction.ts](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/end-users/sendEvmTransaction.ts).

#### Send an EVM Asset

Send tokens (e.g. USDC) on behalf of an end user:

```typescript
const result = await cdp.endUser.sendEvmAsset({
  userId: "user-123",
  address: "0x1234...",
  to: "0xabcd...",
  amount: "1000000",
  network: "base-sepolia",
  asset: "usdc", // optional, defaults to "usdc"
  useCdpPaymaster: true, // optional
});
console.log(result.transactionHash);

// Or using the EndUser object
const result = await endUser.sendEvmAsset({
  to: "0xabcd...",
  amount: "1000000",
  network: "base-sepolia",
});
console.log(result.transactionHash);
```

For a complete example, see [end-users/sendEvmAsset.ts](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/end-users/sendEvmAsset.ts).

#### Send a User Operation (Smart Account)

Send a user operation via an end user's smart account:

```typescript
const result = await cdp.endUser.sendUserOperation({
  userId: "user-123",
  address: "0x1234...", // smart account address
  network: "base-sepolia",
  calls: [
    {
      to: "0xabcd...",
      value: "0",
      data: "0x",
    },
  ],
  useCdpPaymaster: true,
});

// Or using the EndUser object (address defaults to the first smart account)
const result = await endUser.sendUserOperation({
  network: "base-sepolia",
  calls: [
    {
      to: "0xabcd...",
      value: "0",
      data: "0x",
    },
  ],
  useCdpPaymaster: true,
});
```

For a complete example, see [end-users/sendUserOperation.ts](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/end-users/sendUserOperation.ts).

### EVM EIP-7702 Delegation

Create an EIP-7702 delegation on behalf of an end user, upgrading their EOA with smart account capabilities:

```typescript
const result = await cdp.endUser.createEvmEip7702Delegation({
  userId: "user-123",
  address: "0x1234...",
  network: "base-sepolia",
  enableSpendPermissions: false, // optional
});
console.log(result.delegationOperationId);

// Or using the EndUser object
const result = await endUser.createEvmEip7702Delegation({
  network: "base-sepolia",
});
console.log(result.delegationOperationId);
```

For a complete example, see [end-users/createEvmEip7702Delegation.ts](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/end-users/createEvmEip7702Delegation.ts).

### Solana Signing

#### Sign a Solana Message

```typescript
const result = await cdp.endUser.signSolanaMessage({
  userId: "user-123",
  address: "So1ana...",
  message: "base64message...",
});
console.log(result.signature);

// Or using the EndUser object
const result = await endUser.signSolanaMessage({
  message: "base64message...",
});
console.log(result.signature);
```

For a complete example, see [end-users/signSolanaMessage.ts](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/end-users/signSolanaMessage.ts).

#### Sign a Solana Transaction

```typescript
const result = await cdp.endUser.signSolanaTransaction({
  userId: "user-123",
  address: "So1ana...",
  transaction: "base64tx...",
});
console.log(result.signedTransaction);

// Or using the EndUser object
const result = await endUser.signSolanaTransaction({
  transaction: "base64tx...",
});
console.log(result.signedTransaction);
```

### Solana Sending

#### Send a Solana Transaction

```typescript
const result = await cdp.endUser.sendSolanaTransaction({
  userId: "user-123",
  address: "So1ana...",
  transaction: "base64tx...",
  network: "solana-devnet",
});
console.log(result.transactionSignature);

// Or using the EndUser object
const result = await endUser.sendSolanaTransaction({
  transaction: "base64tx...",
  network: "solana-devnet",
});
console.log(result.transactionSignature);
```

#### Send a Solana Asset

```typescript
const result = await cdp.endUser.sendSolanaAsset({
  userId: "user-123",
  address: "So1ana...",
  to: "Recipi...",
  amount: "1000000",
  network: "solana-devnet",
  asset: "usdc", // optional, defaults to "usdc"
  createRecipientAta: true, // optional, creates recipient's associated token account
});
console.log(result.transactionSignature);

// Or using the EndUser object
const result = await endUser.sendSolanaAsset({
  to: "Recipi...",
  amount: "1000000",
  network: "solana-devnet",
});
console.log(result.transactionSignature);
```

## x402 Payment Protocol

[x402](https://x402.org) is an open payment protocol that lets clients pay for HTTP requests using the `402 Payment Required` status code. The SDK ships x402 support in the `@coinbase/cdp-sdk/x402` subpath, which builds on top of the [`@x402`](https://www.npmjs.com/org/x402) packages:

- **Payment client** (`CdpX402Client`) — pay for x402-protected APIs with a CDP-managed wallet
- **Spend controls** — SDK-managed guardrails (per-payment caps, cumulative caps, allowlists) for autonomous agents
- **Resource server** (`createX402Server`) — add x402 payment gating to your HTTP endpoints
- **Facilitator** (`createCdpFacilitatorClient`) — the CDP-hosted payment facilitator for verifying and settling payments
- **Signer adapters** (`fromCdpEvmAccount`, `fromCdpSmartWallet`, `cdpSolanaAccountToSvmSigner`) — bridge CDP accounts into an existing `@x402` setup
- **Direct signing** (`signX402Payment`) — sign a payment payload with a CDP account without an HTTP round-trip

All entry points resolve `CDP_API_KEY_ID`, `CDP_API_KEY_SECRET`, and (where a wallet is required) `CDP_WALLET_SECRET` from environment variables, and accept explicit overrides via config. See the [x402 examples](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/x402) for complete, runnable programs.

`@x402/core`, `@x402/evm`, `@x402/extensions`, and `@x402/svm` are optional peer dependencies — install the ones you need alongside `@coinbase/cdp-sdk` (e.g. `npm install @x402/core @x402/evm @x402/svm`) rather than expecting them to come along automatically. `@x402/fetch` isn't used by the SDK itself, but pairs well with `CdpX402Client` if you want its `wrapFetchWithPayment` helper — install it separately if so.

### Pay for an x402-protected API

`CdpX402Client` extends `@x402/core`'s `x402Client` and auto-provisions a CDP-managed wallet on the first payment. Pass it to `wrapFetchWithPayment` from `@x402/fetch` to transparently pay for `402`-gated requests.

```typescript
import { CdpX402Client } from "@coinbase/cdp-sdk/x402";
import { wrapFetchWithPayment } from "@x402/fetch";

// Set CDP_API_KEY_ID, CDP_API_KEY_SECRET, CDP_WALLET_SECRET in your environment.
const client = new CdpX402Client();
const fetchWithPayment = wrapFetchWithPayment(fetch, client);

const response = await fetchWithPayment("https://api.example.com/report");
```

The wallet used for payment is managed internally (a CDP Server Wallet named `"x402-client-wallet-1"` by default). To find its address — for example, to fund it before paying — call `getAddresses()`, which provisions the wallet eagerly instead of waiting for the first payment:

```typescript
const client = new CdpX402Client();
const { evmAddress, svmAddress } = await client.getAddresses();
console.log("Fund this address before paying:", evmAddress, svmAddress);
```

By default the client uses a CDP Server Wallet (EOA). To pay from a CDP Smart Account instead, supply a `walletConfig`:

```typescript
const client = new CdpX402Client({
  walletConfig: {
    type: "smart",
    accountName: "my-smart-wallet",
    ownerAccountName: "my-owner",
  },
});
```

By default `CdpX402Client` registers `exact`, `upto`, and `authCapture` on Base (mainnet or Sepolia, depending on `environment`). Use `networkSchemes` to add Solana, other EVM networks, or opt into `batchSettlement`:

```typescript
const client = new CdpX402Client({
  networkSchemes: [
    // Solana: `exact` and `upto` both fall back to a public RPC — no `rpcUrl` needed.
    { network: "solana", scheme: { exact: true, upto: true } },
    // Base: opt into batch-settlement (deferred, batched settlement) on top
    // of the exact/upto/authCapture baseline.
    {
      network: "base",
      scheme: { exact: true, upto: true, authCapture: true, batchSettlement: true },
    },
  ],
});
```

`batchSettlement` and `authCapture` are EVM-only upstream — configuring either for a Solana network entry is skipped with a warning rather than throwing. `authCapture` holds funds in escrow instead of transferring them immediately, but a client only ever signs what a resource server's route actually requests, so it's registered by default alongside `exact`/`upto`. `batchSettlement` remains opt-in.

Every `CdpX402Client` always attaches its own `cdp_sdk_client` service code to the [builder-code](https://github.com/x402-foundation/x402/blob/main/specs/extensions/builder_code.md) extension, for on-chain attribution of payments made through the CDP SDK. To attribute payments to your own app or service too, pass an optional `builderCode` (1–32 lowercase alphanumeric / underscore characters, or an array of up to four codes when several participants share attribution) — it's added to `s` alongside the SDK's own code:

```typescript
const client = new CdpX402Client({ builderCode: "my_client" });
```

Service codes are attached even when the resource server does not advertise the extension. When it does, client and server service codes are merged and deduplicated.

### Apply spend controls

> [!WARNING] `CdpX402Client` does not assign any default `spendControls`. If you plan to use spend controls, you must configure them yourself (below); otherwise no cap is applied. `CdpX402Client` logs a `console.warn` on construction when `spendControls` is unset.

Attach `spendControls` to `CdpX402Client` to enforce per-payment and cumulative caps, restrict networks/assets/payees, and receive callbacks as spend approaches a limit. A blocked payment throws a `SpendControlError` with a machine-readable `code`.

```typescript
import { CdpX402Client, SpendControlError } from "@coinbase/cdp-sdk/x402";

const USDC_BASE = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";

const client = new CdpX402Client({
  spendControls: {
    maxAmountPerPayment: { atomic: 10_000n, asset: USDC_BASE },
    maxCumulativeSpend: { atomic: 50_000n, asset: USDC_BASE },
    maxCumulativeSpendWindow: "24h",
    allowedNetworks: ["eip155:8453"],
    onApproachingLimit: (spent, limit) => {
      const pct = (Number(spent.atomic) / Number(limit.atomic)) * 100;
      console.warn(`Approaching spend limit: ${pct.toFixed(0)}% of cap used`);
    },
  },
});
```

Spend controls can also be applied to any `@x402/core` client directly via `applySpendControls(client, controls)`. Provide a persistent `SpendStore` (via the `store` option) if you need the cumulative ledger to survive process restarts — the default store is in-memory.

When `allowedPayees` is non-empty, fee-bearing requirements with a non-zero `extra.maxFeeBps` (such as `auth-capture` payments with fees) must also specify a non-zero `extra.feeRecipient` in that allowlist, or they are rejected with `payee_not_allowed` before signing. Requirements with `extra.maxFeeBps` absent or `0` are unaffected. Likewise, Solana split payments (`extra.splits`) require every split `payTo` address to be in `allowedPayees`.

`spendControls` validates payment requirements (amount, cumulative spend, network, asset, and payee) and does not inspect the HTTP request URL. To enforce URL- or host-level rules (such as an allowed-hosts list), wrap `CdpX402Client` in `x402HTTPClient` and register an `onPaymentRequired` hook before passing it to `wrapFetchWithPayment`:

```typescript
import { CdpX402Client } from "@coinbase/cdp-sdk/x402";
import { wrapFetchWithPayment, x402HTTPClient } from "@x402/fetch";

const ALLOWED_HOSTS = new Set(["api.example.com"]);

const client = new CdpX402Client({ spendControls });
const httpClient = new x402HTTPClient(client).onPaymentRequired(async ({ requestUrl }) => {
  const { hostname } = new URL(requestUrl);
  if (!ALLOWED_HOSTS.has(hostname)) {
    throw new Error(`Refusing x402 payment for disallowed host: ${hostname}`);
  }
});

const fetchWithPayment = wrapFetchWithPayment(fetch, httpClient);
```

Throwing from `onPaymentRequired` rejects before the CDP wallet is initialized or asked to sign and before `spendControls` run. `requestUrl` is the final URL after redirects (`response.url || request.url`), and the hook receives `{ paymentRequired, requestUrl }` (not the HTTP method). Import `x402HTTPClient` from `@x402/fetch` so it matches the class `wrapFetchWithPayment` checks with `instanceof`.

### Gate an HTTP endpoint

`createX402Server` provisions a receiver wallet and returns a server descriptor you can hand to an `@x402` HTTP middleware (for example `@x402/express`).

```typescript
import { createX402Server } from "@coinbase/cdp-sdk/x402";
import { paymentMiddlewareFromHTTPServer } from "@x402/express";

// Set CDP_API_KEY_ID, CDP_API_KEY_SECRET, CDP_WALLET_SECRET in your environment.
const server = await createX402Server({
  routes: { "GET /report": { price: "$0.01", description: "AI-generated report" } },
});

app.use(paymentMiddlewareFromHTTPServer(server));
console.log("Receiving EVM payments at", server.payToEvmAddress);
console.log("Receiving Solana payments at", server.payToSvmAddress);
```

`exact` and `upto` are both registered by default for Base (`eip155:*`) and Solana (`solana:*`) — no extra configuration needed. On Solana, `upto` delegates the payment channel's `authorized_signer` to the CDP facilitator by default: the server advertises the `receiverAuthorizer` published under `/supported`, and the facilitator signs each settlement voucher. `batchSettlement` and `authCapture` aren't prescribed server-side yet.

A route with `scheme: "upto"` and no explicit `networks` therefore expands to Base **and** Solana, matching `scheme: "exact"`. Pass an explicit `networks` list to keep a route EVM-only.

Every route with an EVM payment option always advertises the [builder-code](https://github.com/x402-foundation/x402/blob/main/specs/extensions/builder_code.md) extension with the SDK's own `cdp_sdk_server` service code, for on-chain attribution of payments received through the CDP SDK. Solana-only routes are skipped, since the attribution suffix is ERC-8021 EVM calldata. To additionally attribute settled payments to your own app, pass optional `builderCode` — it's declared as the app code (`a`) alongside the SDK's own service code:

```typescript
const server = await createX402Server({
  builderCode: "my_app",
  routes: { "GET /report": { price: "$0.01", description: "AI-generated report" } },
});
```

### Use the CDP-hosted facilitator

`createCdpFacilitatorClient` returns a CDP-authenticated `HTTPFacilitatorClient` that verifies and settles payments through the CDP-hosted facilitator. It is a drop-in replacement for a self-hosted facilitator and only needs API-key credentials (no wallet secret).

```typescript
import { createCdpFacilitatorClient } from "@coinbase/cdp-sdk/x402";
import { x402ResourceServer } from "@x402/core/server";
import { ExactEvmScheme } from "@x402/evm/exact/server";

// Set CDP_API_KEY_ID and CDP_API_KEY_SECRET in your environment.
const facilitator = createCdpFacilitatorClient();

const server = new x402ResourceServer(facilitator).register("eip155:8453", new ExactEvmScheme());
```

### Use a CDP wallet with an existing x402 client

If you already have an `@x402` client set up, use the signer adapters to sign with a CDP-managed account instead of a local private key.

```typescript
import { CdpClient } from "@coinbase/cdp-sdk";
import { fromCdpEvmAccount } from "@coinbase/cdp-sdk/x402";
import { x402Client } from "@x402/core/client";
import { registerExactEvmScheme } from "@x402/evm/exact/client";

const cdp = new CdpClient();
const account = await cdp.evm.getOrCreateAccount({ name: "my-signer" });

const client = new x402Client();
registerExactEvmScheme(client, { signer: fromCdpEvmAccount(account) });
```

Use `fromCdpSmartWallet` for a CDP Smart Account and `cdpSolanaAccountToSvmSigner` for a CDP Solana account.

### Sign an x402 payment payload directly

CDP accounts can also sign x402 payment payloads directly. Direct signing is useful when the payment payload needs to travel over non-HTTP transports such as gRPC metadata, MCP tool results, queues, or batch jobs.

Use `signX402Payment(paymentRequired, acceptedIndex)` on any CDP-managed EVM account, EVM smart account, or Solana account. `paymentRequired` is the x402 payment requirement object returned by a resource server. `acceptedIndex` selects which entry in `paymentRequired.accepts` to sign.

```typescript
import { CdpClient } from "@coinbase/cdp-sdk";

const cdp = new CdpClient();
const account = await cdp.evm.getOrCreateAccount({ name: "agent" });

const acceptedIndex = 0;
const payment = await account.signX402Payment(paymentRequired, acceptedIndex);

// gRPC metadata example
metadata.set("x402-payment", Buffer.from(JSON.stringify(payment)).toString("base64"));

// MCP tool result example
return {
  content: [{ type: "text", text: "paid result" }],
  _meta: { x402Payment: payment },
};

// Queue or batch job example
await queue.publish("paid-job", { payment, jobId });
```

For smart accounts (supports the EIP-3009 `exact` flow only — smart accounts sign with an ERC-1271/ERC-6492 contract signature, so the Permit2-based `upto` scheme and `exact` requirements that use the Permit2 transfer method are not supported):

```typescript
const owner = await cdp.evm.getOrCreateAccount({ name: "agent-owner" });
const smartAccount = await cdp.evm.getOrCreateSmartAccount({
  name: "agent-smart-account",
  owner,
});

const acceptedIndex = 0;
const payment = await smartAccount.signX402Payment(paymentRequired, acceptedIndex);
```

For Solana accounts, the same surface produces an exact SVM payment payload:

```typescript
const solanaAccount = await cdp.solana.getOrCreateAccount({ name: "solana-agent" });
const acceptedIndex = 0;
const payment = await solanaAccount.signX402Payment(paymentRequired, acceptedIndex);
```

## Webhooks

You can use the webhooks SDK to subscribe to on-chain and wallet events and receive notifications at a URL of your choice.

### Create Subscription

Create a webhook subscription to receive event notifications:

```typescript
const subscription = await cdp.webhooks.createSubscription({
  description: "Monitor wallet transactions",
  eventTypes: [
    "wallet.transaction.pending",
    "wallet.transaction.confirmed",
    "wallet.transaction.failed",
  ],
  targetUrl: "https://example.com/webhook",
  targetHeaders: { "X-Custom-Header": "custom-value" }, // optional
  isEnabled: true, // optional, defaults to true
  metadata: { env: "production" }, // optional
});

console.log("Subscription ID:", subscription.subscriptionId);
console.log("Secret:", subscription.secret); // use to verify webhook signatures
```

The available wallet event types are:

- `wallet.transaction.created`
- `wallet.transaction.broadcast`
- `wallet.transaction.pending`
- `wallet.transaction.replaced`
- `wallet.transaction.confirmed`
- `wallet.transaction.failed`
- `wallet.transaction.signed`
- `wallet.typed_data.signed`
- `wallet.message.signed`
- `wallet.hash.signed`
- `wallet.delegation.created`
- `wallet.delegation.revoked`

For a complete working example, see [webhooks/createWebhookSubscription.ts](https://github.com/coinbase/cdp-sdk/blob/main/examples/typescript/webhooks/createWebhookSubscription.ts).

## Authentication tools

This SDK also contains simple tools for authenticating REST API requests to the [Coinbase Developer Platform (CDP)](https://docs.cdp.coinbase.com/). See the [Auth README](src/auth/README.md) for more details.

## Error Reporting

This SDK contains error reporting functionality that sends error events to CDP. If you would like to disable this behavior, you can set the `DISABLE_CDP_ERROR_REPORTING` environment variable to `true`.

```bash
DISABLE_CDP_ERROR_REPORTING=true
```

## Usage Tracking

This SDK contains usage tracking functionality that sends usage events to CDP. If you would like to disable this behavior, you can set the `DISABLE_CDP_USAGE_TRACKING` environment variable to `true`.

## License

This project is licensed under the MIT License - see the [LICENSE](https://github.com/coinbase/cdp-sdk/tree/main/LICENSE.md) file for details.

## Support

For feature requests, feedback, or questions, please reach out to us in the **#cdp-sdk** channel of the [Coinbase Developer Platform Discord](https://discord.com/invite/cdp).

- [API Reference](https://docs.cdp.coinbase.com/api-v2/docs/welcome)
- [SDK Docs](https://docs.cdp.coinbase.com/sdks/cdp-sdks-v2/typescript)
- [GitHub Issues](https://github.com/coinbase/cdp-sdk/issues)

## Security

If you discover a security vulnerability within this SDK, please see our [Security Policy](https://github.com/coinbase/cdp-sdk/tree/main/SECURITY.md) for disclosure information.

## FAQ

Common errors and their solutions.

### TypeScript compilation errors with `generateJwt` or `moduleResolution`

If you encounter TypeScript compilation errors when using the CDP SDK, particularly with `generateJwt` or import statements, you may need to update your TypeScript configuration.

**Error symptoms:**

- Type errors with `generateJwt` function
- Module resolution errors
- Import/export type mismatches

**Solution:**

Update your `tsconfig.json` to use a modern module resolution strategy. Change `moduleResolution` from `node` to `node16` or `nodenext`:

```json
{
  "compilerOptions": {
    "moduleResolution": "node16" // or "nodenext"
    // ... other options
  }
}
```

The CDP SDK is built as an ESM package and `moduleResolution: "node16"` or `"nodenext"` should be used for proper type resolution. The legacy `"node"` setting doesn't correctly resolve ESM package exports.

### AggregateError [ETIMEDOUT]

This is an issue in Node.js itself: https://github.com/nodejs/node/issues/54359. While [the fix](https://github.com/nodejs/node/pull/56738) is implemented, the workaround is to set the environment variable:

```bash
export NODE_OPTIONS="--network-family-autoselection-attempt-timeout=500"
```

### Error [ERR_REQUIRE_ESM]: require() of ES modules is not supported.

Use Node v20.19.0 or higher. CDP SDK depends on [jose](https://github.com/panva/jose) v6, which ships only ESM. Jose supports CJS style imports in Node.js versions where the require(esm) feature is enabled by default (^20.19.0 || ^22.12.0 || >= 23.0.0). [See here for more info](https://github.com/panva/jose?tab=readme-ov-file#user-content-fn-cjs-705c79d785ca9bc0f9ec1e8ce0825c74).

### Jest encountered an unexpected token

If you're using Jest and see an error like this:

```
Details:

/Users/.../node_modules/jose/dist/webapi/index.js:1
({"Object.<anonymous>":function(module,exports,require,__dirname,__filename,jest){export { compactDecrypt } from './jwe/compact/decrypt.js';
                                                                                  ^^^^^^

SyntaxError: Unexpected token 'export'
```

Add a file called `jest.setup.ts` next to your `jest.config` file with the following content:

```typescript
jest.mock("jose", () => {});
```

Then, add the following line to your `jest.config` file:

```typescript
setupFilesAfterEnv: ["<rootDir>/jest.setup.ts"],
```
