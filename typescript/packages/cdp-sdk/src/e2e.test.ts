import { mkdtemp, rm } from "node:fs/promises";
import { createServer as createHttpServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
  type Blockhash,
  type Signature,
} from "@solana/kit";
import { getTransferSolInstruction } from "@solana-program/system";
import { Abi } from "abitype";
import bs58 from "bs58";
import dotenv from "dotenv";
import {
  TransactionReceipt,
  createPublicClient,
  formatEther,
  hashMessage,
  http,
  parseEther,
  recoverAddress,
  serializeTransaction,
  type Address,
  type Chain,
  type Hex,
  type PublicClient,
  type Transport,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { baseSepolia, optimismSepolia } from "viem/chains";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import kitchenSinkAbi from "../fixtures/kitchenSinkAbi.js";
import { SolanaAccount } from "./accounts/solana/types.js";
import type { WaitForUserOperationReturnType } from "./actions/evm/waitForUserOperation.js";
import { CdpClient, CdpClientOptions } from "./client/cdp.js";
import { CdpOpenApiClient } from "./openapi-client/index.js";
import type {
  ServerAccount as Account,
  ImportServerAccountOptions,
  SmartAccount,
} from "./client/evm/evm.types.js";
import type { ImportAccountOptions } from "./client/solana/solana.types.js";
import { TimeoutError } from "./errors.js";
import { APIError } from "./openapi-client/errors.js";
import {
  listX402DiscoveryResources,
  searchX402Resources,
  validateX402Resource,
} from "./openapi-client/index.js";
import { SignEvmTransactionRule } from "./policies/evmSchema.js";
import type { CreatePolicyBody, Policy } from "./policies/types.js";
import { SpendPermission } from "./spend-permissions/types.js";
import { decodePaymentSignatureHeader, HTTPFacilitatorClient } from "@x402/core/http";
import type { PaymentPayload, PaymentRequired, PaymentRequirements } from "@x402/core/types";
import { VerifyError } from "@x402/core/types";
import { FileClientChannelStorage } from "@x402/evm/batch-settlement/client/file-storage";
import { wrapFetchWithPayment } from "@x402/fetch";
import { declareServerBuilderCodeExtension } from "./x402/builder-code.js";
import { CdpX402Client } from "./x402/client.js";
import { createCdpFacilitatorClient } from "./x402/facilitator.js";
import { createX402Server } from "./x402/server.js";
import { SpendControlError } from "./x402/guardrails/types.js";
import { getSpendControlsRegistry } from "./x402/guardrails/apply.js";
import { fromCdpEvmAccount } from "./x402/account-signers.js";
import { getDefaultEvmRpcUrls } from "./x402/constants.js";
import { CoinbaseApiError } from "./_vendor/index.js";

dotenv.config();

const LAMPORTS_PER_SOL = 1_000_000_000;

/**
 * Generates an Ed25519 key pair with extractable private key bytes.
 * Node.js doesn't support exportKey("raw") for Ed25519 private keys;
 * we export as JWK and decode the "d" field (base64url-encoded raw private key).
 */
async function generateExtractableSolanaKeyPair(): Promise<{
  privKeyBytes: Uint8Array;
  pubKeyBytes: Uint8Array;
}> {
  const keyPair = (await crypto.subtle.generateKey("Ed25519", true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey("jwk", keyPair.privateKey);
  const privKeyBytes = Buffer.from(jwk.d!, "base64url");
  const pubKeyBytes = new Uint8Array(await crypto.subtle.exportKey("raw", keyPair.publicKey));
  return { privKeyBytes, pubKeyBytes };
}

const testAccountName = "E2EServerAccount2";

const logger = {
  log: (...args: any[]) => {
    if (process.env.E2E_LOGGING) {
      console.log(...args);
    }
  },
  warn: (...args: any[]) => {
    if (process.env.E2E_LOGGING) {
      console.warn(...args);
    }
  },
  error: (...args: any[]) => {
    if (process.env.E2E_LOGGING) {
      console.error(...args);
    }
  },
};

// Helper function to stringify objects with bigint values
function safeStringify(obj: any) {
  return JSON.stringify(
    obj,
    (_, value) => (typeof value === "bigint" ? value.toString() : value),
    2,
  );
}

async function ensureSufficientEthBalance(cdp: CdpClient, account: Account) {
  const publicClient = createPublicClient<Transport, Chain>({
    chain: baseSepolia,
    transport: http(),
  });

  const ethBalance = await publicClient.getBalance({
    address: account.address,
  });

  const minRequiredBalance = parseEther("0.00001");
  if (ethBalance < minRequiredBalance) {
    logger.log(
      `ETH balance (${formatEther(ethBalance)}) too low for ${account.address}. Requesting funds...`,
    );
    const { transactionHash } = await cdp.evm.requestFaucet({
      address: account.address,
      network: "base-sepolia",
      token: "eth",
    });

    await publicClient.waitForTransactionReceipt({ hash: transactionHash });
    logger.log(
      `Funds requested. New balance: ${await publicClient.getBalance({ address: account.address })}`,
    );
  }
}

async function ensureSufficientBaseSepoliaUsdcBalance(
  cdp: CdpClient,
  account: { address: Address },
  minRequiredBalance = 100_000n,
) {
  const publicClient = createPublicClient<Transport, Chain>({
    chain: baseSepolia,
    transport: http(),
  });

  const readUsdcBalance = () =>
    publicClient.readContract({
      address: X402_BASE_SEPOLIA_USDC as Address,
      abi: x402Erc20DomainAbi,
      functionName: "balanceOf",
      args: [account.address],
    }) as Promise<bigint>;

  let usdcBalance = await readUsdcBalance();
  if (usdcBalance >= minRequiredBalance) {
    return;
  }

  logger.log(`USDC balance (${usdcBalance}) too low for ${account.address}. Requesting funds...`);
  const { transactionHash } = await cdp.evm.requestFaucet({
    address: account.address,
    network: "base-sepolia",
    token: "usdc",
  });

  await publicClient.waitForTransactionReceipt({ hash: transactionHash });

  for (let attempt = 0; attempt < 30; attempt++) {
    usdcBalance = await readUsdcBalance();
    if (usdcBalance >= minRequiredBalance) {
      logger.log(`Funds requested. New USDC balance: ${usdcBalance}`);
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }

  throw new Error(
    `USDC balance (${usdcBalance}) still below required ${minRequiredBalance} for ${account.address}`,
  );
}

async function ensureSufficientSolBalance(cdp: CdpClient, account: SolanaAccount) {
  function sleep(ms: number) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  const rpc = createSolanaRpc(
    process.env.CDP_E2E_SOLANA_RPC_URL ?? "https://api.devnet.solana.com",
  );
  let balance = Number((await rpc.getBalance(solanaAddress(account.address)).send()).value);

  // 1250000 is the amount the faucet gives, and is plenty to cover gas
  // Increase to 12500000 to give us more buffer for testing transfers via sendTransaction.
  if (balance >= 12500000) {
    return;
  }

  console.log("Balance too low, requesting SOL from faucet...");
  await account.requestFaucet({
    token: "sol",
  });

  let attempts = 0;
  const maxAttempts = 30;

  while (balance === 0 && attempts < maxAttempts) {
    balance = Number((await rpc.getBalance(solanaAddress(account.address)).send()).value);
    if (balance === 0) {
      console.log("Waiting for funds...");
      await sleep(1000);
      attempts++;
    }
  }

  if (balance === 0) {
    throw new Error("Account not funded after multiple attempts");
  }
}

async function ensureSufficientSolanaDevnetUsdcBalance(cdp: CdpClient, account: SolanaAccount) {
  const minRequiredBalance = 100_000n;

  const readUsdcBalance = async (): Promise<bigint> => {
    const { balances } = await cdp.solana.listTokenBalances({
      address: account.address,
      network: "solana-devnet",
    });
    const usdc = balances.find(b => b.token.mintAddress === X402_SOLANA_DEVNET_USDC);
    return usdc ? usdc.amount.amount : 0n;
  };

  let usdcBalance = await readUsdcBalance();
  if (usdcBalance >= minRequiredBalance) {
    return;
  }

  logger.log(
    `Solana devnet USDC balance (${usdcBalance}) too low for ${account.address}. Requesting funds...`,
  );
  await account.requestFaucet({ token: "usdc" });

  for (let attempt = 0; attempt < 30; attempt++) {
    usdcBalance = await readUsdcBalance();
    if (usdcBalance >= minRequiredBalance) {
      logger.log(`Funds requested. New Solana devnet USDC balance: ${usdcBalance}`);
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }

  throw new Error(
    `Solana devnet USDC balance (${usdcBalance}) still below required ${minRequiredBalance} for ${account.address}`,
  );
}

describe("CDP Client E2E Tests", () => {
  let cdpOptions: CdpClientOptions;
  let cdp: CdpClient;
  let publicClient: PublicClient<Transport, Chain>;

  let testAccount: Account;
  let testSmartAccount: SmartAccount;
  let testSolanaAccount: SolanaAccount;
  let testPolicyId: string;

  beforeAll(async () => {
    cdpOptions = {};

    if (process.env.E2E_BASE_PATH) {
      cdpOptions.basePath = process.env.E2E_BASE_PATH;
    }

    cdp = new CdpClient(cdpOptions);
    publicClient = createPublicClient<Transport, Chain>({
      chain: baseSepolia,
      transport: http(),
    });

    testAccount = await cdp.evm.getOrCreateAccount({ name: testAccountName });
    testSmartAccount = await (async () => {
      if (process.env.CDP_E2E_SMART_ACCOUNT_ADDRESS) {
        logger.log("CDP_E2E_SMART_ACCOUNT_ADDRESS is set. Using existing smart account.");
        return cdp.evm.getSmartAccount({
          address: process.env.CDP_E2E_SMART_ACCOUNT_ADDRESS as Address,
          owner: testAccount,
        });
      } else {
        logger.log("CDP_E2E_SMART_ACCOUNT_ADDRESS is not set. Creating a new smart account.");
        return cdp.evm.createSmartAccount({
          owner: testAccount,
        });
      }
    })();
    testSolanaAccount = await cdp.solana.getOrCreateAccount({ name: testAccountName });

    if (testAccount.policies?.length || 0 > 0) {
      await cdp.evm.updateAccount({ address: testAccount.address, update: { accountPolicy: "" } });
    }
  });

  beforeEach(async () => {
    await ensureSufficientEthBalance(cdp, testAccount);
    await ensureSufficientSolBalance(cdp, testSolanaAccount);
  });

  it("should create, get, and list accounts", async () => {
    const randomName = generateRandomName();
    const serverAccount = await cdp.evm.createAccount({ name: randomName });
    expect(serverAccount).toBeDefined();

    const accounts = await cdp.evm.listAccounts();
    expect(accounts).toBeDefined();
    expect(accounts.accounts.length).toBeGreaterThan(0);

    let account = await cdp.evm.getAccount({ address: serverAccount.address });
    expect(account).toBeDefined();
    expect(account.address).toBe(serverAccount.address);
    expect(account.name).toBe(serverAccount.name);

    account = await cdp.evm.getAccount({ name: randomName });
    expect(account).toBeDefined();
    expect(account.address).toBe(serverAccount.address);
    expect(account.name).toBe(randomName);
  });

  it("should create an end user with EVM smart account and Solana account", async () => {
    const randomEmail = `test-${Date.now()}@example.com`;

    const endUser = await cdp.endUser.createEndUser({
      authenticationMethods: [{ type: "email", email: randomEmail }],
      evmAccount: { createSmartAccount: true },
      solanaAccount: { createSmartAccount: false },
    });

    expect(endUser).toBeDefined();
    expect(endUser.userId).toBeDefined();
    expect(endUser.authenticationMethods).toHaveLength(1);
    expect(endUser.authenticationMethods[0].type).toBe("email");
    expect(endUser.evmAccounts).toHaveLength(1);
    expect(endUser.evmSmartAccounts).toHaveLength(1);
    expect(endUser.solanaAccounts).toHaveLength(1);
    expect(endUser.createdAt).toBeDefined();

    logger.log("Created end user:", safeStringify(endUser));
  });

  it("should create an end user with smart account and spend permissions enabled", async () => {
    const randomEmail = `test-${Date.now()}@example.com`;

    const endUser = await cdp.endUser.createEndUser({
      authenticationMethods: [{ type: "email", email: randomEmail }],
      evmAccount: { createSmartAccount: true, enableSpendPermissions: true },
    });

    expect(endUser).toBeDefined();
    expect(endUser.userId).toBeDefined();
    expect(endUser.evmSmartAccountObjects).toHaveLength(1);

    const smartAccount = endUser.evmSmartAccountObjects[0];
    expect(smartAccount.ownerAddresses).toBeDefined();
    expect(smartAccount.ownerAddresses).toHaveLength(2);
    expect(smartAccount.ownerAddresses[1]).toBe("0xf85210B21cC50302F477BA56686d2019dC9b67Ad");

    logger.log("Created end user with spend permissions:", safeStringify(endUser));
  });

  it("should import an end user with an EVM private key", async () => {
    const privateKey = generatePrivateKey();
    const randomEmail = `test-${Date.now()}@example.com`;
    const expectedAddress = privateKeyToAccount(privateKey).address;

    const importEndUserOptions: Parameters<typeof cdp.endUser.importEndUser>[0] = {
      authenticationMethods: [{ type: "email", email: randomEmail }],
      privateKey,
      keyType: "evm",
    };

    if (process.env.CDP_E2E_ENCRYPTION_PUBLIC_KEY) {
      importEndUserOptions.encryptionPublicKey = process.env.CDP_E2E_ENCRYPTION_PUBLIC_KEY;
    }

    logger.log("Importing end user with EVM private key");
    const endUser = await cdp.endUser.importEndUser(importEndUserOptions);

    expect(endUser).toBeDefined();
    expect(endUser.userId).toBeDefined();
    expect(endUser.authenticationMethods).toHaveLength(1);
    expect(endUser.authenticationMethods[0].type).toBe("email");
    expect(endUser.evmAccounts).toHaveLength(1);
    expect(endUser.evmAccounts[0].toLowerCase()).toBe(expectedAddress.toLowerCase());
    expect(endUser.createdAt).toBeDefined();

    logger.log("Imported end user with EVM key:", safeStringify(endUser));
  });

  it("should import an end user with a Solana private key (base58)", async () => {
    const { privKeyBytes, pubKeyBytes } = await generateExtractableSolanaKeyPair();
    const privateKey = bs58.encode(Buffer.concat([privKeyBytes, pubKeyBytes])); // 64 bytes
    const randomEmail = `test-${Date.now()}@example.com`;

    const importEndUserOptions: Parameters<typeof cdp.endUser.importEndUser>[0] = {
      authenticationMethods: [{ type: "email", email: randomEmail }],
      privateKey,
      keyType: "solana",
    };

    if (process.env.CDP_E2E_ENCRYPTION_PUBLIC_KEY) {
      importEndUserOptions.encryptionPublicKey = process.env.CDP_E2E_ENCRYPTION_PUBLIC_KEY;
    }

    logger.log("Importing end user with Solana base58 private key");
    const endUser = await cdp.endUser.importEndUser(importEndUserOptions);

    expect(endUser).toBeDefined();
    expect(endUser.userId).toBeDefined();
    expect(endUser.authenticationMethods).toHaveLength(1);
    expect(endUser.authenticationMethods[0].type).toBe("email");
    expect(endUser.solanaAccounts).toHaveLength(1);
    expect(endUser.solanaAccounts[0]).toBe(bs58.encode(pubKeyBytes));
    expect(endUser.createdAt).toBeDefined();

    logger.log("Imported end user with Solana key (base58):", safeStringify(endUser));
  });

  it("should import an end user with a Solana private key (raw bytes)", async () => {
    const { privKeyBytes, pubKeyBytes } = await generateExtractableSolanaKeyPair();
    const privateKeyBytes = Buffer.concat([privKeyBytes, pubKeyBytes]); // 64 bytes
    const randomEmail = `test-${Date.now()}@example.com`;

    const importEndUserOptions: Parameters<typeof cdp.endUser.importEndUser>[0] = {
      authenticationMethods: [{ type: "email", email: randomEmail }],
      privateKey: privateKeyBytes,
      keyType: "solana",
    };

    if (process.env.CDP_E2E_ENCRYPTION_PUBLIC_KEY) {
      importEndUserOptions.encryptionPublicKey = process.env.CDP_E2E_ENCRYPTION_PUBLIC_KEY;
    }

    logger.log("Importing end user with Solana raw bytes private key");
    const endUser = await cdp.endUser.importEndUser(importEndUserOptions);

    expect(endUser).toBeDefined();
    expect(endUser.userId).toBeDefined();
    expect(endUser.authenticationMethods).toHaveLength(1);
    expect(endUser.authenticationMethods[0].type).toBe("email");
    expect(endUser.solanaAccounts).toHaveLength(1);
    expect(endUser.solanaAccounts[0]).toBe(bs58.encode(pubKeyBytes));
    expect(endUser.createdAt).toBeDefined();

    logger.log("Imported end user with Solana key (raw bytes):", safeStringify(endUser));
  });

  it("should create and retrieve an end user", async () => {
    const randomEmail = `test-${Date.now()}@example.com`;

    // Create an end user
    const createdEndUser = await cdp.endUser.createEndUser({
      authenticationMethods: [{ type: "email", email: randomEmail }],
      evmAccount: { createSmartAccount: false },
    });

    expect(createdEndUser).toBeDefined();
    expect(createdEndUser.userId).toBeDefined();

    logger.log("Created end user:", safeStringify(createdEndUser));

    // Retrieve the same end user using getEndUser
    const retrievedEndUser = await cdp.endUser.getEndUser({
      userId: createdEndUser.userId,
    });

    expect(retrievedEndUser).toBeDefined();
    expect(retrievedEndUser.userId).toBe(createdEndUser.userId);

    logger.log("Retrieved end user:", safeStringify(retrievedEndUser));
  });

  it("should add an EVM account to an existing end user", async () => {
    const randomEmail = `test-${Date.now()}@example.com`;

    // Create an end user with an EVM account
    const endUser = await cdp.endUser.createEndUser({
      authenticationMethods: [{ type: "email", email: randomEmail }],
      evmAccount: { createSmartAccount: false },
    });

    expect(endUser).toBeDefined();
    expect(endUser.evmAccounts).toHaveLength(1);

    logger.log("Created end user:", safeStringify(endUser));

    // Add another EVM account to the same end user
    const result = await cdp.endUser.addEndUserEvmAccount({
      userId: endUser.userId,
    });

    expect(result).toBeDefined();
    expect(result.evmAccount).toBeDefined();
    expect(result.evmAccount.address).toBeDefined();
    expect(result.evmAccount.createdAt).toBeDefined();

    logger.log("Added EVM account:", safeStringify(result));

    // Verify the end user now has two EVM accounts
    const updatedEndUser = await cdp.endUser.getEndUser({
      userId: endUser.userId,
    });

    expect(updatedEndUser.evmAccounts).toHaveLength(2);

    logger.log("Updated end user:", safeStringify(updatedEndUser));
  });

  it("should add an EVM smart account to an existing end user", async () => {
    const randomEmail = `test-${Date.now()}@example.com`;

    // Create an end user with an EVM smart account
    const endUser = await cdp.endUser.createEndUser({
      authenticationMethods: [{ type: "email", email: randomEmail }],
      evmAccount: { createSmartAccount: true, enableSpendPermissions: true },
    });

    expect(endUser).toBeDefined();
    expect(endUser.evmSmartAccounts).toHaveLength(1);

    logger.log("Created end user:", safeStringify(endUser));

    // Add another EVM smart account to the same end user
    const result = await cdp.endUser.addEndUserEvmSmartAccount({
      userId: endUser.userId,
      enableSpendPermissions: true,
    });

    expect(result).toBeDefined();
    expect(result.evmSmartAccount).toBeDefined();
    expect(result.evmSmartAccount.address).toBeDefined();
    expect(result.evmSmartAccount.ownerAddresses).toBeDefined();
    expect(result.evmSmartAccount.createdAt).toBeDefined();

    logger.log("Added EVM smart account:", safeStringify(result));

    // Verify the end user now has two EVM smart accounts
    const updatedEndUser = await cdp.endUser.getEndUser({
      userId: endUser.userId,
    });

    expect(updatedEndUser.evmSmartAccounts).toHaveLength(2);

    logger.log("Updated end user:", safeStringify(updatedEndUser));
  });

  it("should add a Solana account to an existing end user", async () => {
    const randomEmail = `test-${Date.now()}@example.com`;

    // Create an end user with a Solana account
    const endUser = await cdp.endUser.createEndUser({
      authenticationMethods: [{ type: "email", email: randomEmail }],
      solanaAccount: { createSmartAccount: false },
    });

    expect(endUser).toBeDefined();
    expect(endUser.solanaAccounts).toHaveLength(1);

    logger.log("Created end user:", safeStringify(endUser));

    // Add another Solana account to the same end user
    const result = await cdp.endUser.addEndUserSolanaAccount({
      userId: endUser.userId,
    });

    expect(result).toBeDefined();
    expect(result.solanaAccount).toBeDefined();
    expect(result.solanaAccount.address).toBeDefined();
    expect(result.solanaAccount.createdAt).toBeDefined();

    logger.log("Added Solana account:", safeStringify(result));

    // Verify the end user now has two Solana accounts
    const updatedEndUser = await cdp.endUser.getEndUser({
      userId: endUser.userId,
    });

    expect(updatedEndUser.solanaAccounts).toHaveLength(2);

    logger.log("Updated end user:", safeStringify(updatedEndUser));
  });

  it("should add accounts using EndUserAccount object methods", async () => {
    const randomEmail = `test-${Date.now()}@example.com`;

    // Create an end user
    const endUser = await cdp.endUser.createEndUser({
      authenticationMethods: [{ type: "email", email: randomEmail }],
    });

    expect(endUser).toBeDefined();
    expect(typeof endUser.addEvmAccount).toBe("function");
    expect(typeof endUser.addEvmSmartAccount).toBe("function");
    expect(typeof endUser.addSolanaAccount).toBe("function");

    logger.log("Created end user with methods:", safeStringify(endUser));

    // Add an EVM EOA account using the object method
    const evmResult = await endUser.addEvmAccount();
    expect(evmResult).toBeDefined();
    expect(evmResult.evmAccount.address).toBeDefined();
    logger.log("Added EVM EOA account via object method:", safeStringify(evmResult));

    // Add an EVM smart account using the object method
    const smartResult = await endUser.addEvmSmartAccount({ enableSpendPermissions: false });
    expect(smartResult).toBeDefined();
    expect(smartResult.evmSmartAccount.address).toBeDefined();
    logger.log("Added EVM smart account via object method:", safeStringify(smartResult));

    // Add a Solana account using the object method
    const solanaResult = await endUser.addSolanaAccount();
    expect(solanaResult).toBeDefined();
    expect(solanaResult.solanaAccount.address).toBeDefined();
    logger.log("Added Solana account via object method:", safeStringify(solanaResult));

    // Verify the end user has all the accounts
    const updatedEndUser = await cdp.endUser.getEndUser({ userId: endUser.userId });
    expect(updatedEndUser.evmAccounts).toHaveLength(2);
    expect(updatedEndUser.evmSmartAccounts).toHaveLength(1);
    expect(updatedEndUser.solanaAccounts).toHaveLength(1);

    logger.log("Updated end user:", safeStringify(updatedEndUser));
  });

  it("should import an evm server account from a private key", async () => {
    const privateKey = generatePrivateKey();
    const randomName = generateRandomName();

    const importAccountOptions: ImportServerAccountOptions = {
      privateKey,
      name: randomName,
    };

    if (process.env.CDP_E2E_ENCRYPTION_PUBLIC_KEY) {
      importAccountOptions.encryptionPublicKey = process.env.CDP_E2E_ENCRYPTION_PUBLIC_KEY;
    }

    logger.log("Importing account with private key");
    const importedAccount = await cdp.evm.importAccount(importAccountOptions);

    expect(importedAccount).toBeDefined();
    expect(importedAccount.address).toBeDefined();
    expect(importedAccount.name).toBe(randomName);
    logger.log(`Imported account with address: ${importedAccount.address}`);

    const accountByAddress = await cdp.evm.getAccount({ address: importedAccount.address });
    expect(accountByAddress).toBeDefined();
    expect(accountByAddress.address).toBe(importedAccount.address);

    const accountByName = await cdp.evm.getAccount({ name: randomName });
    expect(accountByName).toBeDefined();
    expect(accountByName.address).toBe(importedAccount.address);
    expect(accountByName.name).toBe(randomName);

    const signedHash = await importedAccount.sign({
      hash: ("0x" + "1".repeat(64)) as Hex,
    });
    expect(signedHash).toBeDefined();
  });

  it("should import a solana account from a private key", async () => {
    // Test 1: Import from base58 encoded private key
    const { privKeyBytes: kp1PrivBytes, pubKeyBytes: kp1PubBytes } =
      await generateExtractableSolanaKeyPair();
    const privateKey = bs58.encode(Buffer.concat([kp1PrivBytes, kp1PubBytes])); // 64 bytes
    const randomName = generateRandomName();

    const importAccountOptions: ImportAccountOptions = {
      privateKey,
      name: randomName,
    };

    if (process.env.CDP_E2E_ENCRYPTION_PUBLIC_KEY) {
      importAccountOptions.encryptionPublicKey = process.env.CDP_E2E_ENCRYPTION_PUBLIC_KEY;
    }

    logger.log("Importing solana account with base58 private key");
    const importedAccount = await cdp.solana.importAccount(importAccountOptions);

    expect(importedAccount).toBeDefined();
    expect(importedAccount.address).toBeDefined();
    expect(importedAccount.name).toBe(randomName);
    logger.log(`Imported solana account with address: ${importedAccount.address}`);

    const accountByAddress = await cdp.solana.getAccount({ address: importedAccount.address });
    expect(accountByAddress).toBeDefined();
    expect(accountByAddress.address).toBe(importedAccount.address);

    const accountByName = await cdp.solana.getAccount({ name: randomName });
    expect(accountByName).toBeDefined();
    expect(accountByName.address).toBe(importedAccount.address);
    expect(accountByName.name).toBe(randomName);

    // Test signing with the imported account
    const { signature } = await importedAccount.signMessage({
      message: "Hello, imported Solana account!",
    });
    expect(signature).toBeDefined();

    // Test 2: Import from raw bytes directly
    const { privKeyBytes: kp2PrivBytes, pubKeyBytes: kp2PubBytes } =
      await generateExtractableSolanaKeyPair();
    const privateKeyBytes = Buffer.concat([kp2PrivBytes, kp2PubBytes]); // 64 bytes
    const randomName2 = generateRandomName();

    const importAccountOptions2: ImportAccountOptions = {
      privateKey: privateKeyBytes,
      name: randomName2,
    };

    if (process.env.CDP_E2E_ENCRYPTION_PUBLIC_KEY) {
      importAccountOptions2.encryptionPublicKey = process.env.CDP_E2E_ENCRYPTION_PUBLIC_KEY;
    }

    logger.log("Importing solana account with raw bytes private key");
    const importedAccount2 = await cdp.solana.importAccount(importAccountOptions2);

    expect(importedAccount2).toBeDefined();
    expect(importedAccount2.address).toBeDefined();
    expect(importedAccount2.name).toBe(randomName2);
    logger.log(`Imported solana account from bytes with address: ${importedAccount2.address}`);

    // Verify we can retrieve the account imported from bytes
    const accountByAddress2 = await cdp.solana.getAccount({ address: importedAccount2.address });
    expect(accountByAddress2).toBeDefined();
    expect(accountByAddress2.address).toBe(importedAccount2.address);

    const accountByName2 = await cdp.solana.getAccount({ name: randomName2 });
    expect(accountByName2).toBeDefined();
    expect(accountByName2.address).toBe(importedAccount2.address);
    expect(accountByName2.name).toBe(randomName2);

    // Test signing with the account imported from bytes
    const { signature: signature2 } = await importedAccount2.signMessage({
      message: "Hello, imported Solana account from bytes!",
    });
    expect(signature2).toBeDefined();
  });

  it("should export an evm server account", async () => {
    const privateKey = generatePrivateKey();
    const randomName = generateRandomName();
    const importAccountOptions: ImportServerAccountOptions = {
      privateKey,
      name: randomName,
    };

    if (process.env.CDP_E2E_ENCRYPTION_PUBLIC_KEY) {
      importAccountOptions.encryptionPublicKey = process.env.CDP_E2E_ENCRYPTION_PUBLIC_KEY;
    }

    const importedAccount = await cdp.evm.importAccount(importAccountOptions);

    const exportedPrivateKeyByName = await cdp.evm.exportAccount({
      name: randomName,
    });
    const publicKeyByName = privateKeyToAccount(`0x${exportedPrivateKeyByName}`).address;

    expect(exportedPrivateKeyByName).toBeDefined();
    expect(publicKeyByName).toBe(importedAccount.address);

    const exportedPrivateKeyByAddress = await cdp.evm.exportAccount({
      address: importedAccount.address,
    });
    const publicKeyByAddress = privateKeyToAccount(`0x${exportedPrivateKeyByAddress}`).address;

    expect(exportedPrivateKeyByAddress).toBeDefined();
    expect(publicKeyByAddress).toBe(importedAccount.address);
  });

  it("should export a solana account", async () => {
    const randomName = generateRandomName();
    const account = await cdp.solana.createAccount({
      name: randomName,
    });

    const exportedPrivateKeyByName = await cdp.solana.exportAccount({
      name: randomName,
    });
    const keypairByName = bs58.decode(exportedPrivateKeyByName);
    const publicKeyByName = bs58.encode(keypairByName.subarray(32));

    expect(exportedPrivateKeyByName).toBeDefined();
    expect(publicKeyByName).toBe(account.address);

    const exportedPrivateKeyByAddress = await cdp.solana.exportAccount({
      address: account.address,
    });
    const keypairByAddress = bs58.decode(exportedPrivateKeyByAddress);
    const publicKeyByAddress = bs58.encode(keypairByAddress.subarray(32));

    expect(exportedPrivateKeyByAddress).toBeDefined();
    expect(publicKeyByAddress).toBe(account.address);
  });

  it("should create an EVM account with a policy", async () => {
    // Create a new policy
    const policy = await cdp.policies.createPolicy({
      policy: {
        scope: "account",
        description: "Test policy for e2e evm account",
        rules: [
          {
            action: "reject",
            operation: "signEvmTransaction",
            criteria: [
              {
                type: "ethValue",
                ethValue: "1100000000000000000", // 1 ETH
                operator: ">",
              },
            ],
          },
        ],
      },
    });
    expect(policy).toBeDefined();

    // Create a new account with the policy
    const name = generateRandomName();
    const account = await cdp.evm.createAccount({
      name: name,
      accountPolicy: policy.id,
    });
    expect(account).toBeDefined();
    expect(account.name).toBe(name);
    expect(account.policies).toBeDefined();
    expect(account.policies!.some(p => p === policy.id)).toBe(true);
  });

  it("should update an EVM account", async () => {
    // Create a new account to update
    const originalName = generateRandomName();
    const accountToUpdate = await cdp.evm.createAccount({ name: originalName });
    expect(accountToUpdate).toBeDefined();
    expect(accountToUpdate.name).toBe(originalName);

    // Update the account with a new name
    const updatedName = generateRandomName();
    const updatedAccount = await cdp.evm.updateAccount({
      address: accountToUpdate.address,
      update: {
        name: updatedName,
      },
    });

    // Verify the update was successful
    expect(updatedAccount).toBeDefined();
    expect(updatedAccount.address).toBe(accountToUpdate.address);
    expect(updatedAccount.name).toBe(updatedName);

    // Verify we can get the updated account by its new name
    const retrievedAccount = await cdp.evm.getAccount({ name: updatedName });
    expect(retrievedAccount).toBeDefined();
    expect(retrievedAccount.address).toBe(accountToUpdate.address);
    expect(retrievedAccount.name).toBe(updatedName);
  });

  it("should create a Solana account with a policy", async () => {
    // Create a new policy
    const policy = await cdp.policies.createPolicy({
      policy: {
        scope: "account",
        description: "Test policy for e2e solana account",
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
          {
            action: "accept",
            operation: "sendSolTransaction",
            criteria: [
              {
                type: "solValue",
                solValue: "1000000000",
                operator: "<=",
              },
            ],
          },
        ],
      },
    });
    expect(policy).toBeDefined();

    // Create a new account with the policy
    const name = generateRandomName();
    const account = await cdp.solana.createAccount({
      name: name,
      accountPolicy: policy.id,
    });
    expect(account).toBeDefined();
    expect(account.name).toBe(name);
    expect(account.policies).toBeDefined();
    expect(account.policies!.some(p => p === policy.id)).toBe(true);
  });

  it("should update a Solana account", async () => {
    // Create a new account to update
    const originalName = generateRandomName();
    const accountToUpdate = await cdp.solana.createAccount({ name: originalName });
    expect(accountToUpdate).toBeDefined();
    expect(accountToUpdate.name).toBe(originalName);

    // Update the account with a new name
    const updatedName = generateRandomName();
    const updatedAccount = await cdp.solana.updateAccount({
      address: accountToUpdate.address,
      update: {
        name: updatedName,
      },
    });

    // Verify the update was successful
    expect(updatedAccount).toBeDefined();
    expect(updatedAccount.address).toBe(accountToUpdate.address);
    expect(updatedAccount.name).toBe(updatedName);

    // Verify we can get the updated account by its new name
    const retrievedAccount = await cdp.solana.getAccount({ name: updatedName });
    expect(retrievedAccount).toBeDefined();
    expect(retrievedAccount.address).toBe(accountToUpdate.address);
    expect(retrievedAccount.name).toBe(updatedName);
  });

  it("should test evm sign functions", async () => {
    const account = await cdp.evm.createAccount();

    const signedHash = await cdp.evm.signHash({
      address: account.address,
      hash: ("0x" + "1".repeat(64)) as Hex,
    });
    expect(signedHash).toBeDefined();

    const signedMessage = await cdp.evm.signMessage({
      address: account.address,
      message: "0x123",
    });
    expect(signedMessage).toBeDefined();

    // Must be a valid transaction that can be decoded
    const serializedTx = serializeTransaction({
      chainId: baseSepolia.id,
      to: "0x0000000000000000000000000000000000000000",
      value: parseEther("0.00001"),
      type: "eip1559",
      maxFeePerGas: BigInt(20000000000),
      maxPriorityFeePerGas: BigInt(1000000000),
      gas: BigInt(21000),
      nonce: 0,
    });

    const signedTransaction = await cdp.evm.signTransaction({
      address: account.address,
      transaction: serializedTx,
    });
    expect(signedTransaction).toBeDefined();
  });

  it("should create, get, and list smart accounts", async () => {
    const privateKey = generatePrivateKey();
    const owner = privateKeyToAccount(privateKey);

    const smartAccount = await cdp.evm.createSmartAccount({
      owner,
    });
    expect(smartAccount).toBeDefined();

    const smartAccounts = await cdp.evm.listSmartAccounts();
    expect(smartAccounts).toBeDefined();
    expect(smartAccounts.accounts.length).toBeGreaterThan(0);

    const retrievedSmartAccount = await cdp.evm.getSmartAccount({
      address: smartAccount.address,
      owner,
    });
    expect(retrievedSmartAccount).toBeDefined();
  });

  it("should update an EVM smart account", async () => {
    // Create a new smart account to update
    const privateKey = generatePrivateKey();
    const owner = privateKeyToAccount(privateKey);
    const originalName = generateRandomName();

    const smartAccountToUpdate = await cdp.evm.createSmartAccount({
      owner,
      name: originalName,
    });
    expect(smartAccountToUpdate).toBeDefined();
    expect(smartAccountToUpdate.name).toBe(originalName);

    // Update the smart account with a new name
    const updatedName = generateRandomName();
    const updatedSmartAccount = await cdp.evm.updateSmartAccount({
      address: smartAccountToUpdate.address,
      owner,
      update: {
        name: updatedName,
      },
    });

    // Verify the update was successful
    expect(updatedSmartAccount).toBeDefined();
    expect(updatedSmartAccount.address).toBe(smartAccountToUpdate.address);
    expect(updatedSmartAccount.name).toBe(updatedName);

    // Verify we can get the updated smart account by its new name
    const retrievedSmartAccount = await cdp.evm.getSmartAccount({
      name: updatedName,
      owner,
    });
    expect(retrievedSmartAccount).toBeDefined();
    expect(retrievedSmartAccount.address).toBe(smartAccountToUpdate.address);
    expect(retrievedSmartAccount.name).toBe(updatedName);
  });

  it("should prepare user operation", async () => {
    const privateKey = generatePrivateKey();
    const owner = privateKeyToAccount(privateKey);
    const smartAccount = await cdp.evm.createSmartAccount({ owner });
    expect(smartAccount).toBeDefined();

    const userOperation = await cdp.evm.prepareUserOperation({
      smartAccount: smartAccount,
      network: "base-sepolia",
      calls: [
        {
          to: "0x0000000000000000000000000000000000000000",
          data: "0x",
          value: BigInt(0),
        },
      ],
    });
    expect(userOperation).toBeDefined();
  });

  it("should send, wait, and get user operation", async () => {
    const privateKey = generatePrivateKey();
    const owner = privateKeyToAccount(privateKey);

    logger.log("calling cdp.evm.createSmartAccount");
    const smartAccount = await cdp.evm.createSmartAccount({ owner });
    expect(smartAccount).toBeDefined();
    logger.log("Smart Account created. Response:", safeStringify(smartAccount));

    try {
      logger.log("calling cdp.evm.sendUserOperation");
      const userOperation = await cdp.evm.sendUserOperation({
        smartAccount: smartAccount,
        network: "base-sepolia",
        calls: [
          {
            to: "0x0000000000000000000000000000000000000000",
            data: "0x",
            value: BigInt(0),
          },
        ],
      });

      expect(userOperation).toBeDefined();
      expect(userOperation.userOpHash).toBeDefined();
      logger.log("User Operation sent. Response:", safeStringify(userOperation));

      logger.log("calling cdp.evm.waitForUserOperation");
      const userOpResult = await cdp.evm.waitForUserOperation({
        smartAccountAddress: smartAccount.address,
        userOpHash: userOperation.userOpHash,
      });

      expect(userOpResult).toBeDefined();
      expect(userOpResult.status).toBe("complete");
      logger.log("User Operation completed. Response:", safeStringify(userOpResult));

      logger.log("calling cdp.evm.getUserOperation");
      const userOp = await cdp.evm.getUserOperation({
        smartAccount: smartAccount,
        userOpHash: userOperation.userOpHash,
      });
      expect(userOp).toBeDefined();
      expect(userOp.status).toBe("complete");
      expect(userOp.transactionHash).toBeDefined();
      logger.log("User Operation retrieved. Response:", safeStringify(userOp));
    } catch (error) {
      console.log("Error: ", error);
      console.log("Ignoring for now...");
    }
  });

  it("should send user operation with dataSuffix (EIP-8021 transaction attribution)", async () => {
    const privateKey = generatePrivateKey();
    const owner = privateKeyToAccount(privateKey);

    logger.log("calling cdp.evm.createSmartAccount");
    const smartAccount = await cdp.evm.createSmartAccount({ owner });
    expect(smartAccount).toBeDefined();
    logger.log("Smart Account created. Response:", safeStringify(smartAccount));

    try {
      logger.log("calling cdp.evm.sendUserOperation with dataSuffix");
      const userOperation = await cdp.evm.sendUserOperation({
        smartAccount: smartAccount,
        network: "base-sepolia",
        calls: [
          {
            to: "0x0000000000000000000000000000000000000000",
            data: "0x",
            value: BigInt(0),
          },
        ],
        dataSuffix: "0xdddddddd62617365617070070080218021802180218021802180218021",
      });

      expect(userOperation).toBeDefined();
      expect(userOperation.userOpHash).toBeDefined();
      logger.log("User Operation with dataSuffix sent. Response:", safeStringify(userOperation));

      logger.log("calling cdp.evm.waitForUserOperation");
      const userOpResult = await cdp.evm.waitForUserOperation({
        smartAccountAddress: smartAccount.address,
        userOpHash: userOperation.userOpHash,
      });

      expect(userOpResult).toBeDefined();
      expect(userOpResult.status).toBe("complete");
      logger.log("User Operation completed. Response:", safeStringify(userOpResult));
    } catch (error) {
      console.log("Error: ", error);
      console.log("Ignoring for now...");
    }
  });

  it("should send a transaction", async () => {
    async function test() {
      await ensureSufficientEthBalance(cdp, testAccount);
      const txResult = await testAccount.sendTransaction({
        network: "base-sepolia",
        transaction: {
          to: "0x4252e0c9A3da5A2700e7d91cb50aEf522D0C6Fe8",
          value: parseEther("0"),
        },
      });
      logger.log("Transaction sent. Response:", safeStringify(txResult));

      logger.log("Waiting for transaction receipt");
      await publicClient.waitForTransactionReceipt({ hash: txResult.transactionHash });
      logger.log("Transaction receipt received");
    }

    try {
      await Promise.race([test(), timeout(25000)]);
    } catch (error) {
      if (error instanceof TimeoutError) {
        console.log("Error: ", error.message);
        console.log("Ignoring for now...");
      } else {
        throw error;
      }
    }
  });

  it("should create, get, and list solana accounts", async () => {
    const randomName = generateRandomName();
    const solanaAccount = await cdp.solana.createAccount({ name: randomName });
    expect(solanaAccount).toBeDefined();

    const solanaAccounts = await cdp.solana.listAccounts();
    expect(solanaAccounts).toBeDefined();
    expect(solanaAccounts.accounts.length).toBeGreaterThan(0);

    let retrievedSolanaAccount = await cdp.solana.getAccount({
      address: solanaAccount.address,
    });
    expect(retrievedSolanaAccount).toBeDefined();
    expect(retrievedSolanaAccount.address).toBe(solanaAccount.address);
    expect(retrievedSolanaAccount.name).toBe(randomName);

    retrievedSolanaAccount = await cdp.solana.getAccount({
      name: randomName,
    });
    expect(retrievedSolanaAccount).toBeDefined();
    expect(retrievedSolanaAccount.address).toBe(solanaAccount.address);
    expect(retrievedSolanaAccount.name).toBe(randomName);
  });

  it("should test evm sign typed data", async () => {
    const signature = await cdp.evm.signTypedData({
      address: testAccount.address,
      domain: {
        name: "EIP712Domain",
        chainId: 1,
        verifyingContract: "0x0000000000000000000000000000000000000000",
      },
      types: {
        EIP712Domain: [
          { name: "name", type: "string" },
          { name: "chainId", type: "uint256" },
          { name: "verifyingContract", type: "address" },
        ],
      },
      primaryType: "EIP712Domain",
      message: {
        name: "EIP712Domain",
        chainId: 1,
        verifyingContract: "0x0000000000000000000000000000000000000000",
      },
    });
    expect(signature).toBeDefined();
  });

  it("should test solana sign functions", async () => {
    const account = await cdp.solana.createAccount();

    // For sign_message - use base64 encoded message
    const message = "Hello Solana!";
    const encoder = new TextEncoder();
    const encodedMessage = Buffer.from(encoder.encode(message)).toString("base64");

    const signedMessage = await cdp.solana.signMessage({
      address: account.address,
      message: encodedMessage,
    });
    expect(signedMessage).toBeDefined();

    // Create a minimal valid transaction structure for the API
    const unsignedTxBytes = new Uint8Array([
      0, // Number of signatures (0 for unsigned)
      1, // Number of required signatures
      0, // Number of read-only signed accounts
      0, // Number of read-only unsigned accounts
      1, // Number of account keys
      ...bs58.decode(account.address),
      ...new Uint8Array(32).fill(1), // Recent blockhash (32 bytes)
      1, // Number of instructions
      0, // Program ID index
      1, // Number of accounts in instruction
      0, // Account index
      4, // Data length
      1,
      2,
      3,
      4, // Instruction data
    ]);

    const base64Tx = Buffer.from(unsignedTxBytes).toString("base64");

    const signedTransaction = await cdp.solana.signTransaction({
      address: account.address,
      transaction: base64Tx,
    });
    expect(signedTransaction).toBeDefined();
  });

  it("should list evm token balances", async () => {
    if (process.env.CDP_E2E_SKIP_EVM_TOKEN_BALANCES === "true") {
      console.log("Skipping token balances test as per environment variable");
      return;
    }

    const address = "0x5b76f5B8fc9D700624F78208132f91AD4e61a1f0";

    const firstPage = await cdp.evm.listTokenBalances({
      address,
      network: "base-sepolia",
      pageSize: 1,
    });

    expect(firstPage).toBeDefined();
    expect(firstPage.balances.length).toEqual(1);
    expect(firstPage.balances[0].token).toBeDefined();
    expect(firstPage.balances[0].token.contractAddress).toBeDefined();
    expect(firstPage.balances[0].token.network).toEqual("base-sepolia");
    expect(firstPage.balances[0].amount).toBeDefined();
    expect(firstPage.balances[0].amount.amount).toBeDefined();
    expect(firstPage.balances[0].amount.decimals).toBeDefined();

    const secondPage = await cdp.evm.listTokenBalances({
      address,
      network: "base-sepolia",
      pageSize: 1,
      pageToken: firstPage.nextPageToken,
    });

    expect(secondPage).toBeDefined();
    expect(secondPage.balances.length).toEqual(1);
    expect(secondPage.balances[0].token).toBeDefined();
    expect(secondPage.balances[0].token.contractAddress).toBeDefined();
    expect(secondPage.balances[0].token.network).toEqual("base-sepolia");
    expect(secondPage.balances[0].amount).toBeDefined();
    expect(secondPage.balances[0].amount.amount).toBeDefined();
    expect(secondPage.balances[0].amount.decimals).toBeDefined();
  });

  it("should list solana token balances", async () => {
    const address = "4PkiqJkUvxr9P8C1UsMqGN8NJsUcep9GahDRLfmeu8UK";

    const firstPage = await cdp.solana.listTokenBalances({
      address,
      network: "solana-devnet",
      pageSize: 1,
    });

    expect(firstPage).toBeDefined();
    expect(firstPage.balances.length).toEqual(1);
    expect(firstPage.balances[0].token).toBeDefined();
    expect(firstPage.balances[0].token.mintAddress).toBeDefined();
    expect(firstPage.balances[0].token.name).toBeDefined();
    expect(firstPage.balances[0].token.symbol).toBeDefined();
    expect(firstPage.balances[0].amount).toBeDefined();
    expect(firstPage.balances[0].amount.amount).toBeDefined();
    expect(firstPage.balances[0].amount.decimals).toBeDefined();

    const secondPage = await cdp.solana.listTokenBalances({
      address,
      network: "solana-devnet",
      pageSize: 1,
      pageToken: firstPage.nextPageToken,
    });

    expect(secondPage).toBeDefined();
    expect(secondPage.balances.length).toEqual(1);
    expect(secondPage.balances[0].token).toBeDefined();
    expect(secondPage.balances[0].token.mintAddress).toBeDefined();
    expect(secondPage.balances[0].amount).toBeDefined();
    expect(secondPage.balances[0].amount.amount).toBeDefined();
    expect(secondPage.balances[0].amount.decimals).toBeDefined();
  });

  describe("eoa sign message", () => {
    it("should handle plain string message", async () => {
      const message = "Hello World";
      const signature = await testAccount.signMessage({ message });
      const expectedHash = hashMessage(message);
      const recoveredAddress = await recoverAddress({
        hash: expectedHash,
        signature: signature as Hex,
      });

      expect(signature).toBeDefined();
      expect(recoveredAddress).toBe(testAccount.address);
    });

    it("should handle hex-encoded string message", async () => {
      const hexMessage = "0x48656c6c6f20576f726c64" as Hex; // "Hello World" in hex
      const signature = await testAccount.signMessage({ message: { raw: hexMessage } });
      const expectedHash = hashMessage({ raw: hexMessage });
      const recoveredAddress = await recoverAddress({
        hash: expectedHash,
        signature: signature as Hex,
      });
      expect(signature).toBeDefined();
      expect(recoveredAddress).toBe(testAccount.address);
    });

    it("should handle { raw: hex } format with UTF-8 text", async () => {
      const hexMessage = "0x48656c6c6f20576f726c64" as Hex; // "Hello World" in hex
      const signature = await testAccount.signMessage({ message: { raw: hexMessage } });
      const expectedHash = hashMessage({ raw: hexMessage });
      const recoveredAddress = await recoverAddress({
        hash: expectedHash,
        signature: signature as Hex,
      });
      expect(signature).toBeDefined();
      expect(recoveredAddress).toBe(testAccount.address);
    });

    it("should handle { raw: hex } binary data (32-byte hash)", async () => {
      const binaryDataHex =
        "0x69e540c217c8af830886c5a81e5c617f71fa7ab913488233406b9bfbc12b31be" as Hex;
      const signature = await testAccount.signMessage({
        message: { raw: binaryDataHex },
      });
      const expectedHash = hashMessage({ raw: binaryDataHex });
      const recoveredAddress = await recoverAddress({
        hash: expectedHash,
        signature: signature as Hex,
      });

      expect(signature).toBeDefined();
      expect(recoveredAddress).toBe(testAccount.address);
    });

    it("should handle pre-hashed message", async () => {
      const originalMessage = "Hello";
      const preHashedMessage = hashMessage(originalMessage);
      const signature = await testAccount.signMessage({
        message: { raw: preHashedMessage },
      });
      // Note: This will have EIP-191 applied twice
      const expectedHash = hashMessage({ raw: preHashedMessage });
      const recoveredAddress = await recoverAddress({
        hash: expectedHash,
        signature: signature as Hex,
      });

      expect(signature).toBeDefined();
      expect(recoveredAddress).toBe(testAccount.address);
    });

    it("should handle object format with Uint8Array", async () => {
      const byteArray = new Uint8Array([72, 101, 108, 108, 111]); // "Hello" in bytes
      const signature = await testAccount.signMessage({ message: { raw: byteArray } });
      const expectedHash = hashMessage({ raw: byteArray });
      const recoveredAddress = await recoverAddress({
        hash: expectedHash,
        signature: signature as Hex,
      });

      expect(signature).toBeDefined();
      expect(recoveredAddress).toBe(testAccount.address);
    });
  });

  describe("get or create account", () => {
    it("should get or create an evm account", async () => {
      const randomName = generateRandomName();
      const account = await cdp.evm.getOrCreateAccount({ name: randomName });
      expect(account.name).toBe(randomName);
      const account2 = await cdp.evm.getOrCreateAccount({ name: randomName });
      expect(account2.name).toBe(randomName);
      expect(account.address).toBe(account2.address);
    });

    it("should get or create a solana account", async () => {
      const randomName = generateRandomName();
      const account = await cdp.solana.getOrCreateAccount({ name: randomName });
      expect(account.name).toBe(randomName);
      const account2 = await cdp.solana.getOrCreateAccount({ name: randomName });
      expect(account2.name).toBe(randomName);
      expect(account.address).toBe(account2.address);
    });

    it("should handle race condition", async () => {
      const randomName = generateRandomName();
      const accountPromise1 = cdp.evm.getOrCreateAccount({ name: randomName });
      const accountPromise2 = cdp.evm.getOrCreateAccount({ name: randomName });
      const [account1, account2] = await Promise.all([accountPromise1, accountPromise2]);
      expect(account1.address).toBe(account2.address);
    });
  });

  describe("get or create smart account", () => {
    it("should get or create a smart account", async () => {
      const randomName = generateRandomName();
      const owner = await cdp.evm.createAccount();
      const account = await cdp.evm.getOrCreateSmartAccount({ name: randomName, owner });
      expect(account.name).toBe(randomName);
      expect(account.owners[0].address).toBe(owner.address);

      const account2 = await cdp.evm.getOrCreateSmartAccount({ name: randomName, owner });
      expect(account2.name).toBe(randomName);
      expect(account.address).toBe(account2.address);
      expect(account2.owners[0].address).toBe(owner.address);
    });
  });

  describe("server account actions", () => {
    describe("transfer", () => {
      it("should transfer eth", async () => {
        async function test() {
          const { transactionHash } = await testAccount.transfer({
            to: "0x9F663335Cd6Ad02a37B633602E98866CF944124d",
            amount: parseEther("0"),
            token: "eth",
            network: "base-sepolia",
          });

          return await publicClient.waitForTransactionReceipt({
            hash: transactionHash,
          });
        }

        try {
          const receipt = await Promise.race([test(), timeout(25000)]);
          expect(receipt).toBeDefined();
          expect((receipt as TransactionReceipt).status).toBe("success");
        } catch (error) {
          if (error instanceof TimeoutError) {
            console.log("Error: ", error.message);
            console.log("Ignoring for now...");
          } else {
            throw error;
          }
        }
      });

      it("should transfer usdc", async () => {
        async function test() {
          const { transactionHash } = await testAccount.transfer({
            to: "0x9F663335Cd6Ad02a37B633602E98866CF944124d",
            amount: 0n,
            token: "usdc",
            network: "base-sepolia",
          });

          return await publicClient.waitForTransactionReceipt({
            hash: transactionHash,
          });
        }

        try {
          const receipt = await Promise.race([test(), timeout(25000)]);
          expect(receipt).toBeDefined();
          expect((receipt as TransactionReceipt).status).toBe("success");
        } catch (error) {
          if (error instanceof TimeoutError) {
            console.log("Error: ", error.message);
            console.log("Ignoring for now...");
          } else {
            throw error;
          }
        }
      });
    });

    describe("list token balances", () => {
      it("should list token balances", async () => {
        if (process.env.CDP_E2E_SKIP_EVM_TOKEN_BALANCES === "true") {
          console.log("Skipping token balances test as per environment variable");
          return;
        }

        const balances = await testAccount.listTokenBalances({
          network: "base-sepolia",
        });

        expect(balances).toBeDefined();
        expect(balances.balances.length).toBeGreaterThan(0);
      });
    });

    describe.skip("request faucet", () => {
      it("should request faucet", async () => {
        const { transactionHash } = await testAccount.requestFaucet({
          network: "base-sepolia",
          token: "eth",
        });

        expect(transactionHash).toBeDefined();
      });
    });

    describe("send transaction", () => {
      it("should send a transaction", async () => {
        async function test() {
          const { transactionHash } = await testAccount.sendTransaction({
            network: "base-sepolia",
            transaction: {
              to: "0x4252e0c9A3da5A2700e7d91cb50aEf522D0C6Fe8",
              value: parseEther("0"),
            },
          });
          return transactionHash;
        }

        try {
          const transactionHash = await Promise.race([test(), timeout(25000)]);
          expect(transactionHash).toBeDefined();
        } catch (error) {
          if (error instanceof TimeoutError) {
            console.log("Error: ", error.message);
            console.log("Ignoring for now...");
          } else {
            throw error;
          }
        }
      });
    });

    describe("sign typed data", () => {
      it("should sign typed data", async () => {
        const signature = await testAccount.signTypedData({
          domain: {
            name: "EIP712Domain",
            chainId: 1,
            verifyingContract: "0x0000000000000000000000000000000000000000",
          },
          types: {
            EIP712Domain: [
              { name: "name", type: "string" },
              { name: "chainId", type: "uint256" },
              { name: "verifyingContract", type: "address" },
            ],
          },
          primaryType: "EIP712Domain",
          message: {
            name: "EIP712Domain",
            chainId: 1,
            verifyingContract: "0x0000000000000000000000000000000000000000",
          },
        });
        expect(signature).toBeDefined();
      });
    });
  });

  describe("smart account actions", () => {
    describe("transfer", () => {
      it("should transfer eth", async () => {
        async function test() {
          const { userOpHash } = await testSmartAccount.transfer({
            to: "0x9F663335Cd6Ad02a37B633602E98866CF944124d",
            amount: parseEther("0"),
            token: "eth",
            network: "base-sepolia",
          });

          return await testSmartAccount.waitForUserOperation({
            userOpHash,
          });
        }

        try {
          const receipt = await Promise.race([test(), timeout(25000)]);
          expect(receipt).toBeDefined();
          expect((receipt as WaitForUserOperationReturnType).status).toBe("complete");
        } catch (error) {
          console.log("Error: ", error.message);
          console.log("Ignoring for now...");
        }
      });

      it("should transfer usdc", async () => {
        async function test() {
          const { userOpHash } = await testSmartAccount.transfer({
            to: "0x9F663335Cd6Ad02a37B633602E98866CF944124d",
            amount: 0n,
            token: "usdc",
            network: "base-sepolia",
          });

          return await testSmartAccount.waitForUserOperation({
            userOpHash,
          });
        }

        try {
          const receipt = await Promise.race([test(), timeout(25000)]);
          expect(receipt).toBeDefined();
          expect((receipt as WaitForUserOperationReturnType).status).toBe("complete");
        } catch (error) {
          console.log("Error: ", error.message);
          console.log("Ignoring for now...");
        }
      });
    });

    describe("list token balances", () => {
      it("should list token balances", async () => {
        if (process.env.CDP_E2E_SKIP_EVM_TOKEN_BALANCES === "true") {
          console.log("Skipping token balances test as per environment variable");
          return;
        }

        const balances = await testSmartAccount.listTokenBalances({
          network: "base-sepolia",
        });

        expect(balances).toBeDefined();
        expect(balances.balances.length).toBeGreaterThan(0);
      });
    });

    describe("wait for user operation", () => {
      it("should wait for a user operation", async () => {
        try {
          const { userOpHash } = await testSmartAccount.sendUserOperation({
            network: "base-sepolia",
            calls: [
              {
                to: "0x4252e0c9A3da5A2700e7d91cb50aEf522D0C6Fe8",
                value: parseEther("0"),
              },
            ],
          });

          const userOpResult = await testSmartAccount.waitForUserOperation({
            userOpHash,
          });

          expect(userOpResult).toBeDefined();
          expect(userOpResult.status).toBe("complete");
        } catch (error) {
          console.log("Error: ", error);
          console.log("Ignoring for now...");
        }
      });
    });

    describe("get user operation", () => {
      it("should get a user operation", async () => {
        try {
          const { userOpHash } = await testSmartAccount.sendUserOperation({
            network: "base-sepolia",
            calls: [
              {
                to: "0x4252e0c9A3da5A2700e7d91cb50aEf522D0C6Fe8",
                value: parseEther("0"),
              },
            ],
          });

          await testSmartAccount.waitForUserOperation({
            userOpHash,
          });

          const userOpResult = await testSmartAccount.getUserOperation({
            userOpHash,
          });

          expect(userOpResult).toBeDefined();
          expect(userOpResult.status).toBe("complete");
        } catch (error) {
          console.log("Error: ", error);
          console.log("Ignoring for now...");
        }
      });
    });
    describe.skip("create spend permission", () => {
      it("should create a spend permission", async () => {
        const owner = await cdp.evm.getOrCreateAccount({
          name: "Spend-Permission-Owner",
        });

        const smartAccount = await cdp.evm.getOrCreateSmartAccount({
          name: "Spend-Permission-Smart-Account",
          owner,
          enableSpendPermissions: true,
        });

        const spender = await cdp.evm.getOrCreateAccount({
          name: "Spend-Permission-Spender",
        });

        const spendPermission: SpendPermission = {
          account: smartAccount.address,
          spender: spender.address,
          token: "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE",
          allowance: parseEther("0.00001"),
          period: 86400,
          start: 0,
          end: 281474976710655,
          salt: BigInt(0),
          extraData: "0x",
        };

        const { userOpHash } = await cdp.evm.createSpendPermission({
          spendPermission,
          network: "base-sepolia",
        });

        const userOperationResult = await cdp.evm.waitForUserOperation({
          smartAccountAddress: smartAccount.address,
          userOpHash,
        });

        expect(userOperationResult).toBeDefined();
        expect(userOperationResult.status).toBe("complete");
      });

      it("should list spend permissions", async () => {
        const owner = await cdp.evm.getOrCreateAccount({
          name: "Spend-Permission-Owner",
        });

        const smartAccount = await cdp.evm.getOrCreateSmartAccount({
          name: "Spend-Permission-Smart-Account",
          owner,
          enableSpendPermissions: true,
        });

        const permissions = await cdp.evm.listSpendPermissions({
          address: smartAccount.address,
        });

        expect(permissions.spendPermissions.length).toBeGreaterThan(0);
      });

      it("should revoke a spend permission", async () => {
        const owner = await cdp.evm.getOrCreateAccount({
          name: "Spend-Permission-Owner",
        });

        const smartAccount = await cdp.evm.getOrCreateSmartAccount({
          name: "Spend-Permission-Smart-Account",
          owner,
          enableSpendPermissions: true,
        });

        const spender = await cdp.evm.getOrCreateAccount({
          name: "Spend-Permission-Spender",
        });

        const spendPermission: SpendPermission = {
          account: smartAccount.address,
          spender: spender.address,
          token: "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE",
          allowance: parseEther("0.00001"),
          period: 86400,
          start: 0,
          end: 281474976710655,
          salt: BigInt(0),
          extraData: "0x",
        };

        const { userOpHash } = await cdp.evm.createSpendPermission({
          spendPermission,
          network: "base-sepolia",
        });

        const userOperationResult = await cdp.evm.waitForUserOperation({
          smartAccountAddress: smartAccount.address,
          userOpHash,
        });

        expect(userOperationResult).toBeDefined();
        expect(userOperationResult.status).toBe("complete");

        const permissions = await cdp.evm.listSpendPermissions({
          address: smartAccount.address,
        });

        const latestPermission = permissions.spendPermissions.length - 1;

        const permissionHash = permissions.spendPermissions[latestPermission].permissionHash;

        const { userOpHash: revokeUserOpHash } = await cdp.evm.revokeSpendPermission({
          address: smartAccount.address,
          permissionHash: permissionHash as `0x${string}`,
          network: "base-sepolia",
        });

        const revokeUserOperationResult = await cdp.evm.waitForUserOperation({
          smartAccountAddress: smartAccount.address,
          userOpHash: revokeUserOpHash,
        });

        expect(revokeUserOperationResult).toBeDefined();
        expect(revokeUserOperationResult.status).toBe("complete");
      });
    });
  });

  describe("solana account actions", () => {
    describe.skip("request faucet", () => {
      it("should request faucet", async () => {
        const { signature } = await testSolanaAccount.requestFaucet({
          token: "sol",
        });

        expect(signature).toBeDefined();
      });
    });

    describe("sign message", () => {
      it("should sign a message", async () => {
        const { signature } = await testSolanaAccount.signMessage({
          message: "Hello, world!",
        });

        expect(signature).toBeDefined();
      });
    });

    describe("sign transaction", () => {
      it("should sign a transaction", async () => {
        const { signature } = await testSolanaAccount.signTransaction({
          transaction: createAndEncodeTransaction(testSolanaAccount.address),
        });

        expect(signature).toBeDefined();
      });
    });

    describe("send transaction", () => {
      it("should send a transaction", async () => {
        const rpc = createSolanaRpc(
          process.env.CDP_E2E_SOLANA_RPC_URL ?? "https://api.devnet.solana.com",
        );

        const { signature } = await cdp.solana.sendTransaction({
          network: "solana-devnet",
          transaction: createAndEncodeTransaction(
            testSolanaAccount.address,
            "EeVPcnRE1mhcY85wAh3uPJG1uFiTNya9dCJjNUPABXzo",
            10,
          ),
        });

        expect(signature).toBeDefined();

        await confirmTransaction(rpc, signature as Signature);
      });

      it("should send a fee-sponsored transaction", async () => {
        const rpc = createSolanaRpc(
          process.env.CDP_E2E_SOLANA_RPC_URL ?? "https://api.devnet.solana.com",
        );

        let signature: string | undefined;
        try {
          ({ signature } = await cdp.solana.sendTransaction({
            network: "solana-devnet",
            transaction: createAndEncodeTransaction(
              testSolanaAccount.address,
              "EeVPcnRE1mhcY85wAh3uPJG1uFiTNya9dCJjNUPABXzo",
              10,
            ),
            useCdpSponsor: true,
          }));
        } catch (e) {
          if (e instanceof APIError && e.statusCode === 429) {
            return;
          }
          throw e;
        }

        expect(signature).toBeDefined();

        await confirmTransaction(rpc, signature as Signature);
      });
    });

    describe("transfer", () => {
      const rpc = createSolanaRpc(
        process.env.CDP_E2E_SOLANA_RPC_URL ?? "https://api.devnet.solana.com",
      );

      it("should transfer native SOL and wait for confirmation", async () => {
        const { signature } = await testSolanaAccount.transfer({
          to: "3KzDtddx4i53FBkvCzuDmRbaMozTZoJBb1TToWhz3JfE",
          amount: 0n,
          token: "sol",
          network: "devnet",
        });

        expect(signature).toBeDefined();

        await confirmTransaction(rpc, signature as Signature);
      });

      it("should transfer USDC and wait for confirmation", async () => {
        await retryOnFailure(async () => {
          const { signature } = await testSolanaAccount.transfer({
            to: "3KzDtddx4i53FBkvCzuDmRbaMozTZoJBb1TToWhz3JfE",
            amount: 0n,
            token: "usdc",
            network: "devnet",
          });

          expect(signature).toBeDefined();

          await confirmTransaction(rpc, signature as Signature);
        });
      });
    });
  });

  describe("Policies API", () => {
    describe("EVM Policies", () => {
      let createdPolicy: Policy;

      it("should create a policy", async () => {
        createdPolicy = await cdp.policies.createPolicy({
          policy: {
            scope: "account",
            description: "Test policy for e2e tests",
            rules: [
              {
                action: "reject",
                operation: "signEvmTransaction",
                criteria: [
                  {
                    type: "ethValue",
                    ethValue: "1000000000000000000", // 1 ETH
                    operator: ">",
                  },
                  {
                    type: "evmData",
                    abi: "erc20",
                    conditions: [
                      { function: "balanceOf" },
                      {
                        function: "approve",
                        params: [
                          {
                            name: "spender",
                            operator: "in",
                            values: ["0x742d35Cc6634C0532925a3b844Bc454e4438f44e"],
                          },
                        ],
                      },
                      {
                        function: "transfer",
                        params: [{ name: "value", operator: "<=", value: "1000" }],
                      },
                    ],
                  },
                  {
                    type: "evmData",
                    abi: kitchenSinkAbi as Abi,
                    conditions: [
                      { function: "boolfn" },
                      {
                        function: "addressfn",
                        params: [
                          {
                            name: "addr",
                            operator: "in",
                            values: ["0x742d35Cc6634C0532925a3b844Bc454e4438f44e"],
                          },
                        ],
                      },
                      {
                        function: "boolfn",
                        params: [{ name: "boolean", operator: "==", value: "true" }],
                      },
                    ],
                  },
                ],
              },
              {
                action: "reject",
                operation: "sendEvmTransaction",
                criteria: [
                  {
                    type: "evmNetwork",
                    networks: ["base"],
                    operator: "in",
                  },
                  {
                    type: "evmData",
                    abi: "erc20",
                    conditions: [
                      { function: "balanceOf" },
                      {
                        function: "approve",
                        params: [
                          {
                            name: "spender",
                            operator: "in",
                            values: ["0x742d35Cc6634C0532925a3b844Bc454e4438f44e"],
                          },
                        ],
                      },
                      {
                        function: "transfer",
                        params: [{ name: "value", operator: "<=", value: "1000" }],
                      },
                    ],
                  },
                  {
                    type: "evmData",
                    abi: kitchenSinkAbi as Abi,
                    conditions: [
                      { function: "boolfn" },
                      {
                        function: "addressfn",
                        params: [
                          {
                            name: "addr",
                            operator: "in",
                            values: ["0x742d35Cc6634C0532925a3b844Bc454e4438f44e"],
                          },
                        ],
                      },
                      {
                        function: "boolfn",
                        params: [{ name: "boolean", operator: "==", value: "true" }],
                      },
                    ],
                  },
                ],
              },
              {
                action: "accept",
                operation: "signEvmHash",
              },
              {
                action: "accept",
                operation: "signEvmMessage",
                criteria: [
                  {
                    type: "evmMessage",
                    match: ".*",
                  },
                ],
              },
            ],
          },
        });

        expect(createdPolicy).toBeDefined();
        expect(createdPolicy.id).toBeDefined();
        expect(createdPolicy.scope).toBe("account");
        expect(createdPolicy.description).toBe("Test policy for e2e tests");
        expect(createdPolicy.createdAt).toBeDefined();
        expect(createdPolicy.updatedAt).toBeDefined();
        expect(createdPolicy.rules).toHaveLength(4);
        expect(createdPolicy.rules[0].action).toBe("reject");
        expect(createdPolicy.rules[0].operation).toBe("signEvmTransaction");
        expect(createdPolicy.rules[1].action).toBe("reject");
        expect(createdPolicy.rules[1].operation).toBe("sendEvmTransaction");
        expect(createdPolicy.rules[2].action).toBe("accept");
        expect(createdPolicy.rules[2].operation).toBe("signEvmHash");
        expect(createdPolicy.rules[3].action).toBe("accept");
        expect(createdPolicy.rules[3].operation).toBe("signEvmMessage");

        // Save the policy ID for other tests
        testPolicyId = createdPolicy.id;
      });

      it("should get a policy by ID", async () => {
        const policy = await cdp.policies.getPolicyById({
          id: testPolicyId,
        });

        expect(policy).toBeDefined();
        expect(policy.id).toBe(testPolicyId);
        expect(policy.scope).toBe("account");
        expect(policy.description).toBe("Test policy for e2e tests");
        expect(policy.rules).toHaveLength(4);
      });

      it("should list policies", async () => {
        const policies: Policy[] = [];
        let result = await cdp.policies.listPolicies({
          pageSize: 100,
        });
        policies.push(...result.policies);

        expect(result).toBeDefined();
        expect(policies).toBeDefined();
        expect(Array.isArray(policies)).toBe(true);
      });

      it("should list policies with scope filter", async () => {
        const result = await cdp.policies.listPolicies({
          scope: "account",
          pageSize: 100,
        });

        expect(result).toBeDefined();
        expect(result.policies).toBeDefined();
        expect(Array.isArray(result.policies)).toBe(true);

        // All policies should have account scope
        const allHaveAccountScope = result.policies.every(p => p.scope === "account");
        expect(allHaveAccountScope).toBe(true);
      });

      it("should list policies with pagination", async () => {
        const firstPage = await cdp.policies.listPolicies({
          pageSize: 1,
        });

        expect(firstPage).toBeDefined();
        expect(firstPage.policies).toBeDefined();
        expect(Array.isArray(firstPage.policies)).toBe(true);
        expect(firstPage.policies.length).toBeLessThanOrEqual(1);

        // Check if we have more policies
        if (firstPage.nextPageToken) {
          const secondPage = await cdp.policies.listPolicies({
            pageSize: 1,
            pageToken: firstPage.nextPageToken,
          });

          expect(secondPage).toBeDefined();
          expect(secondPage.policies).toBeDefined();
          expect(Array.isArray(secondPage.policies)).toBe(true);

          // Verify first and second page have different policies
          if (secondPage.policies.length > 0 && firstPage.policies.length > 0) {
            expect(secondPage.policies[0].id).not.toBe(firstPage.policies[0].id);
          }
        }
      });

      it("should update a policy", async () => {
        const updatedPolicy = await cdp.policies.updatePolicy({
          id: testPolicyId,
          policy: {
            description: "Updated test policy description",
            rules: [
              {
                action: "reject",
                operation: "signEvmTransaction",
                criteria: [
                  {
                    type: "ethValue",
                    ethValue: "2000000000000000000", // 2 ETH
                    operator: ">",
                  },
                  {
                    type: "evmAddress",
                    addresses: ["0x0000000000000000000000000000000000000000"],
                    operator: "in",
                  },
                ],
              },
            ],
          },
        });

        expect(updatedPolicy).toBeDefined();
        expect(updatedPolicy.id).toBe(testPolicyId);
        expect(updatedPolicy.description).toBe("Updated test policy description");
        expect(updatedPolicy.rules).toHaveLength(1);
        expect("criteria" in updatedPolicy.rules[0]).toBe(true);
        expect((updatedPolicy.rules[0] as SignEvmTransactionRule).criteria).toHaveLength(2);
      });

      it("should delete a policy", async () => {
        await cdp.policies.deletePolicy({
          id: testPolicyId,
        });

        // Verify the policy was deleted by attempting to get it
        try {
          await cdp.policies.getPolicyById({
            id: testPolicyId,
          });
          // If we get here, the policy wasn't deleted
          expect(true).toBe(false);
        } catch (error) {
          // Expected error
          expect(error).toBeDefined();
        }
      });
    });

    describe("Solana Policies", () => {
      let createdSolanaPolicy: Policy;
      let testSolanaPolicyId: string;

      it("should create a Solana policy", async () => {
        createdSolanaPolicy = await cdp.policies.createPolicy({
          policy: {
            scope: "account",
            description: "Test Solana policy for e2e tests",
            rules: [
              {
                action: "reject",
                operation: "signSolTransaction",
                criteria: [
                  {
                    type: "solValue",
                    solValue: "1000000000", // 1 SOL in lamports
                    operator: ">",
                  },
                  {
                    type: "solAddress",
                    addresses: ["EeVPcnRE1mhcY85wAh3uPJG1uFiTNya9dCJjNUPABXzo"],
                    operator: "in",
                  },
                ],
              },
              {
                action: "reject",
                operation: "sendSolTransaction",
                criteria: [
                  {
                    type: "splValue",
                    splValue: "1000000", // 1 USDC (6 decimals)
                    operator: ">",
                  },
                  {
                    type: "mintAddress",
                    addresses: ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"], // USDC mint
                    operator: "in",
                  },
                ],
              },
              {
                action: "accept",
                operation: "signSolMessage",
                criteria: [
                  {
                    type: "solMessage",
                    match: "^CDP:.*",
                  },
                ],
              },
            ],
          },
        });

        expect(createdSolanaPolicy).toBeDefined();
        expect(createdSolanaPolicy.id).toBeDefined();
        expect(createdSolanaPolicy.scope).toBe("account");
        expect(createdSolanaPolicy.description).toBe("Test Solana policy for e2e tests");
        expect(createdSolanaPolicy.createdAt).toBeDefined();
        expect(createdSolanaPolicy.updatedAt).toBeDefined();
        expect(createdSolanaPolicy.rules).toHaveLength(3);
        expect(createdSolanaPolicy.rules[0].action).toBe("reject");
        expect(createdSolanaPolicy.rules[0].operation).toBe("signSolTransaction");
        expect(createdSolanaPolicy.rules[1].action).toBe("reject");
        expect(createdSolanaPolicy.rules[1].operation).toBe("sendSolTransaction");
        expect(createdSolanaPolicy.rules[2].action).toBe("accept");
        expect(createdSolanaPolicy.rules[2].operation).toBe("signSolMessage");

        // Save the policy ID for other tests
        testSolanaPolicyId = createdSolanaPolicy.id;
      });

      it("should get a Solana policy by ID", async () => {
        const policy = await cdp.policies.getPolicyById({
          id: testSolanaPolicyId,
        });

        expect(policy).toBeDefined();
        expect(policy.id).toBe(testSolanaPolicyId);
        expect(policy.scope).toBe("account");
        expect(policy.description).toBe("Test Solana policy for e2e tests");
        expect(policy.rules).toHaveLength(3);
      });

      it("should update a Solana policy", async () => {
        const updatedPolicy = await cdp.policies.updatePolicy({
          id: testSolanaPolicyId,
          policy: {
            description: "Updated Solana policy with new criteria",
            rules: [
              {
                action: "reject",
                operation: "signSolTransaction",
                criteria: [
                  {
                    type: "solValue",
                    solValue: "2000000000", // 2 SOL in lamports
                    operator: ">",
                  },
                  {
                    type: "solAddress",
                    addresses: ["DtdSSG8ZJRZVv5Jx7K1MeWp7Zxcu19GD5wQRGRpQ9uMF"],
                    operator: "not in",
                  },
                ],
              },
              {
                action: "reject",
                operation: "sendSolTransaction",
                criteria: [
                  {
                    type: "splValue",
                    splValue: "500000", // 0.5 USDC (6 decimals)
                    operator: ">",
                  },
                  {
                    type: "mintAddress",
                    addresses: ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"], // USDC mint
                    operator: "in",
                  },
                ],
              },
              {
                action: "accept",
                operation: "signSolMessage",
                criteria: [
                  {
                    type: "solMessage",
                    match: "^UPDATED:.*",
                  },
                ],
              },
              {
                action: "reject",
                operation: "signSolTransaction",
                criteria: [
                  {
                    type: "programId",
                    programIds: [
                      "11111111111111111111111111111111",
                      "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
                    ],
                    operator: "in",
                  },
                ],
              },
              {
                action: "accept",
                operation: "sendSolTransaction",
                criteria: [
                  {
                    type: "solNetwork",
                    networks: ["solana-devnet"],
                    operator: "in",
                  },
                ],
              },
            ],
          },
        });

        expect(updatedPolicy).toBeDefined();
        expect(updatedPolicy.id).toBe(testSolanaPolicyId);
        expect(updatedPolicy.description).toBe("Updated Solana policy with new criteria");
        expect(updatedPolicy.rules).toHaveLength(5);
        expect(updatedPolicy.rules[0].action).toBe("reject");
        expect(updatedPolicy.rules[0].operation).toBe("signSolTransaction");
        expect(updatedPolicy.rules[1].action).toBe("reject");
        expect(updatedPolicy.rules[1].operation).toBe("sendSolTransaction");
        expect(updatedPolicy.rules[2].action).toBe("accept");
        expect(updatedPolicy.rules[2].operation).toBe("signSolMessage");
        expect(updatedPolicy.rules[3].action).toBe("reject");
        expect(updatedPolicy.rules[3].operation).toBe("signSolTransaction");
        expect(updatedPolicy.rules[4].action).toBe("accept");
        expect(updatedPolicy.rules[4].operation).toBe("sendSolTransaction");
      });

      it("should delete a Solana policy", async () => {
        await cdp.policies.deletePolicy({
          id: testSolanaPolicyId,
        });

        // Verify the policy was deleted by attempting to get it
        try {
          await cdp.policies.getPolicyById({
            id: testSolanaPolicyId,
          });
          // If we get here, the policy wasn't deleted
          expect(true).toBe(false);
        } catch (error) {
          // Expected error
          expect(error).toBeDefined();
        }
      });
    });

    describe("EVM Policies", () => {
      let createdEvmPolicy: Policy;
      let testEvmPolicyId: string;

      afterEach(async () => {
        await cdp.policies.deletePolicy({
          id: testEvmPolicyId,
        });
      });

      it("should create a netUSDChange policy", async () => {
        const policyBody = {
          scope: "account",
          description: "Test EVM policy netUSDChange",
          rules: [
            {
              action: "reject",
              operation: "signEvmTransaction",
              criteria: [
                {
                  type: "netUSDChange",
                  changeCents: 10000,
                  operator: ">",
                },
              ],
            },
            {
              action: "reject",
              operation: "sendEvmTransaction",
              criteria: [
                {
                  type: "netUSDChange",
                  changeCents: 10000,
                  operator: ">",
                },
              ],
            },
            {
              action: "reject",
              operation: "prepareUserOperation",
              criteria: [
                {
                  type: "netUSDChange",
                  changeCents: 10000,
                  operator: ">",
                },
              ],
            },
            {
              action: "reject",
              operation: "sendUserOperation",
              criteria: [
                {
                  type: "netUSDChange",
                  changeCents: 10000,
                  operator: ">",
                },
              ],
            },
          ],
        };
        createdEvmPolicy = await cdp.policies.createPolicy({
          policy: policyBody as CreatePolicyBody,
        });

        expect(createdEvmPolicy).toMatchObject(policyBody);

        // Save the policy ID for other tests
        testEvmPolicyId = createdEvmPolicy.id;
      });
    });
  });

  describe("Policy Evaluation", () => {
    const policyViolation = {
      statusCode: 403,
      errorType: "policy_violation",
    };
    let policy: Policy;

    // Use a pool of accounts to prevent linear account growth
    const testEvmAccountNames = Array.from({ length: 10 }, (_, i) => `EVME2EAccount${i + 1}`);
    const testSolAccountNames = Array.from({ length: 10 }, (_, i) => `SOLE2EAccount${i + 1}`);

    let policyTestAccount: typeof testAccount;
    let policySolanaTestAccount: typeof testSolanaAccount;

    beforeAll(async () => {
      policyTestAccount = await cdp.evm.getOrCreateAccount({
        name: testEvmAccountNames[Math.floor(Math.random() * testEvmAccountNames.length)],
      });
      policySolanaTestAccount = await cdp.solana.getOrCreateAccount({
        name: testSolAccountNames[Math.floor(Math.random() * testSolAccountNames.length)],
      });
      policy = await cdp.policies.createPolicy({
        policy: {
          description: Date.now().toString(),
          scope: "account",
          rules: [
            {
              action: "accept",
              operation: "signEvmMessage",
              criteria: [{ match: "^$", type: "evmMessage" }],
            },
          ],
        },
      });
    });

    async function cleanup() {
      await cdp.evm.updateAccount({
        address: policyTestAccount.address,
        update: {
          accountPolicy: "",
        },
      });
      await cdp.solana.updateAccount({
        address: policySolanaTestAccount.address,
        update: {
          accountPolicy: "",
        },
      });
      if (policy) {
        await cdp.policies.deletePolicy({
          id: policy.id,
        });
      } else {
        logger.warn("unable to delete policy, upstream likely unreliable");
      }
    }

    afterAll(cleanup);

    describe("signEvmTransaction", () => {
      it.each(["accept first", "reject first"])("reject overrides accept with %s", async order => {
        const deniedAddress = generateRandomAddress();
        const acceptRule: SignEvmTransactionRule = {
          operation: "signEvmTransaction",
          action: "accept",
          criteria: [{ type: "ethValue", operator: "<=", ethValue: parseEther("1").toString() }],
        };
        const rejectRule: SignEvmTransactionRule = {
          operation: "signEvmTransaction",
          action: "reject",
          criteria: [{ type: "evmAddress", operator: "in", addresses: [deniedAddress] }],
        };

        await cdp.policies.updatePolicy({
          id: policy.id,
          policy: {
            rules: order === "accept first" ? [acceptRule, rejectRule] : [rejectRule, acceptRule],
          },
        });
        await cdp.evm.updateAccount({
          address: policyTestAccount.address,
          update: { accountPolicy: policy.id },
        });

        await expect(() =>
          cdp.evm.signTransaction({
            address: policyTestAccount.address,
            transaction: serializeTransaction({
              chainId: baseSepolia.id,
              to: deniedAddress,
              value: parseEther("0.1"),
              type: "eip1559",
              maxFeePerGas: 20000000000n,
              maxPriorityFeePerGas: 1000000000n,
              gas: 21000n,
              nonce: 0,
            }),
          }),
        ).rejects.toThrowError(expect.objectContaining(policyViolation));
      });

      describe("ethValue", () => {
        it(">=", async () => {
          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "signEvmTransaction",
                  action: "reject",
                  criteria: [
                    { type: "ethValue", operator: ">=", ethValue: parseEther("200").toString() },
                  ],
                },
              ],
            },
          });
          await cdp.evm.updateAccount({
            address: policyTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          await expect(() =>
            cdp.evm.signTransaction({
              address: policyTestAccount.address,
              transaction: serializeTransaction({
                chainId: baseSepolia.id,
                to: "0x0000000000000000000000000000000000000000",
                value: parseEther("201"),
                type: "eip1559",
                maxFeePerGas: BigInt(20000000000),
                maxPriorityFeePerGas: BigInt(1000000000),
                gas: BigInt(21000),
                nonce: 0,
              }),
            }),
          ).rejects.toThrowError(expect.objectContaining(policyViolation));
        });

        it(">", async () => {
          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "signEvmTransaction",
                  action: "reject",
                  criteria: [
                    { type: "ethValue", operator: ">", ethValue: parseEther("200").toString() },
                  ],
                },
              ],
            },
          });
          await cdp.evm.updateAccount({
            address: policyTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          await expect(() =>
            cdp.evm.signTransaction({
              address: policyTestAccount.address,
              transaction: serializeTransaction({
                chainId: baseSepolia.id,
                to: "0x0000000000000000000000000000000000000000",
                value: parseEther("201"),
                type: "eip1559",
                maxFeePerGas: BigInt(20000000000),
                maxPriorityFeePerGas: BigInt(1000000000),
                gas: BigInt(21000),
                nonce: 0,
              }),
            }),
          ).rejects.toThrowError(expect.objectContaining(policyViolation));
        });

        it("==", async () => {
          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "signEvmTransaction",
                  action: "reject",
                  criteria: [
                    { type: "ethValue", operator: "==", ethValue: parseEther("200").toString() },
                  ],
                },
              ],
            },
          });
          await cdp.evm.updateAccount({
            address: policyTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          await expect(() =>
            cdp.evm.signTransaction({
              address: policyTestAccount.address,
              transaction: serializeTransaction({
                chainId: baseSepolia.id,
                to: "0x0000000000000000000000000000000000000000",
                value: parseEther("200"),
                type: "eip1559",
                maxFeePerGas: BigInt(20000000000),
                maxPriorityFeePerGas: BigInt(1000000000),
                gas: BigInt(21000),
                nonce: 0,
              }),
            }),
          ).rejects.toThrowError(expect.objectContaining(policyViolation));
        });
      });

      describe("evmAddress", () => {
        it("in", async () => {
          const testAddress = generateRandomAddress();
          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "signEvmTransaction",
                  action: "reject",
                  criteria: [
                    {
                      type: "evmAddress",
                      operator: "in",
                      addresses: [testAddress],
                    },
                  ],
                },
              ],
            },
          });
          await cdp.evm.updateAccount({
            address: policyTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          await expect(() =>
            cdp.evm.signTransaction({
              address: policyTestAccount.address,
              transaction: serializeTransaction({
                chainId: baseSepolia.id,
                to: testAddress,
                value: parseEther("0.1"),
                type: "eip1559",
                maxFeePerGas: BigInt(20000000000),
                maxPriorityFeePerGas: BigInt(1000000000),
                gas: BigInt(21000),
                nonce: 0,
              }),
            }),
          ).rejects.toThrowError(expect.objectContaining(policyViolation));
        });

        it("not in", async () => {
          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "signEvmTransaction",
                  action: "reject",
                  criteria: [
                    {
                      type: "evmAddress",
                      operator: "not in",
                      addresses: [generateRandomAddress()],
                    },
                  ],
                },
              ],
            },
          });
          await cdp.evm.updateAccount({
            address: policyTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          await expect(() =>
            cdp.evm.signTransaction({
              address: policyTestAccount.address,
              transaction: serializeTransaction({
                chainId: baseSepolia.id,
                to: generateRandomAddress(),
                value: parseEther("0.1"),
                type: "eip1559",
                maxFeePerGas: BigInt(20000000000),
                maxPriorityFeePerGas: BigInt(1000000000),
                gas: BigInt(21000),
                nonce: 0,
              }),
            }),
          ).rejects.toThrowError(expect.objectContaining(policyViolation));
        });
      });

      describe("evmData", () => {
        it("erc20 transfer value constraint", async () => {
          const erc20Abi = [
            {
              type: "function",
              name: "transfer",
              inputs: [
                {
                  name: "to",
                  type: "address",
                  internalType: "address",
                },
                {
                  name: "value",
                  type: "uint256",
                  internalType: "uint256",
                },
              ],
              outputs: [
                {
                  name: "",
                  type: "bool",
                  internalType: "bool",
                },
              ],
              stateMutability: "nonpayable",
            },
          ] as const;

          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "signEvmTransaction",
                  action: "reject",
                  criteria: [
                    {
                      type: "evmData",
                      abi: erc20Abi,
                      conditions: [
                        {
                          function: "transfer",
                          params: [{ name: "value", operator: ">", value: "1000000" }],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          });
          await cdp.evm.updateAccount({
            address: policyTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          const transferData =
            "0xa9059cbb00000000000000000000000000000000000000000000000000000000000000010000000000000000000000000000000000000000000000000000000000200000"; // transfer 2M tokens to 0x01 (burn address)

          await expect(() =>
            cdp.evm.signTransaction({
              address: policyTestAccount.address,
              transaction: serializeTransaction({
                chainId: baseSepolia.id,
                to: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984", // UNI token contract
                data: transferData,
                type: "eip1559",
                maxFeePerGas: BigInt(20000000000),
                maxPriorityFeePerGas: BigInt(1000000000),
                gas: BigInt(100000),
                nonce: 0,
              }),
            }),
          ).rejects.toThrowError(expect.objectContaining(policyViolation));
        });
      });
    });

    describe("sendEvmTransaction", () => {
      describe("ethValue", () => {
        it("<=", async () => {
          const testAddress = generateRandomAddress();
          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "sendEvmTransaction",
                  action: "reject",
                  criteria: [
                    { type: "ethValue", operator: ">", ethValue: parseEther("0.5").toString() },
                    { type: "evmAddress", operator: "in", addresses: [testAddress] },
                  ],
                },
              ],
            },
          });
          await cdp.evm.updateAccount({
            address: policyTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          await expect(() =>
            cdp.evm.sendTransaction({
              network: "base-sepolia",
              address: policyTestAccount.address,
              transaction: serializeTransaction({
                chainId: baseSepolia.id,
                to: testAddress,
                value: parseEther("0.51"),
                type: "eip1559",
                maxFeePerGas: BigInt(20000000000),
                maxPriorityFeePerGas: BigInt(1000000000),
                gas: BigInt(21000),
                nonce: 0,
              }),
            }),
          ).rejects.toThrowError(expect.objectContaining(policyViolation));
        });
      });

      describe("evmAddress", () => {
        it("in", async () => {
          const address = generateRandomAddress();
          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "sendEvmTransaction",
                  action: "reject",
                  criteria: [
                    {
                      type: "evmAddress",
                      operator: "in",
                      addresses: [address],
                    },
                  ],
                },
              ],
            },
          });
          await cdp.evm.updateAccount({
            address: policyTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          await expect(() =>
            cdp.evm.sendTransaction({
              address: policyTestAccount.address,
              network: "base-sepolia",
              transaction: serializeTransaction({
                chainId: baseSepolia.id,
                to: address,
                value: parseEther("0.1"),
                type: "eip1559",
                maxFeePerGas: BigInt(20000000000),
                maxPriorityFeePerGas: BigInt(1000000000),
                // Explicitly specify gas so that we don't fail on insufficient balance
                // when estimating gas.
                gas: BigInt(21000),
                nonce: 0,
              }),
            }),
          ).rejects.toThrowError(expect.objectContaining(policyViolation));
        });
      });

      describe("evmNetwork", () => {
        it("in", async () => {
          const address = generateRandomAddress();
          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "sendEvmTransaction",
                  action: "reject",
                  criteria: [
                    { type: "evmNetwork", operator: "in", networks: ["base-sepolia"] },
                    { type: "evmAddress", operator: "in", addresses: [address] },
                  ],
                },
              ],
            },
          });
          await cdp.evm.updateAccount({
            address: policyTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          await expect(() =>
            cdp.evm.sendTransaction({
              address: policyTestAccount.address,
              network: "base-sepolia",
              transaction: serializeTransaction({
                chainId: baseSepolia.id,
                to: address,
                value: parseEther("0.1"),
                type: "eip1559",
                maxFeePerGas: BigInt(20000000000),
                maxPriorityFeePerGas: BigInt(1000000000),
                // Explicitly specify gas so that we don't fail on insufficient balance
                // when estimating gas.
                gas: BigInt(21000),
                nonce: 0,
              }),
            }),
          ).rejects.toThrowError(expect.objectContaining(policyViolation));
        });

        it("not in", async () => {
          const address = generateRandomAddress();
          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "sendEvmTransaction",
                  action: "reject",
                  criteria: [
                    { type: "evmNetwork", operator: "not in", networks: ["base"] },
                    { type: "evmAddress", operator: "in", addresses: [address] },
                  ],
                },
              ],
            },
          });
          await cdp.evm.updateAccount({
            address: policyTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          await expect(() =>
            cdp.evm.sendTransaction({
              address: policyTestAccount.address,
              network: "base-sepolia",
              transaction: serializeTransaction({
                chainId: baseSepolia.id,
                to: address,
                value: parseEther("0.1"),
                type: "eip1559",
                maxFeePerGas: BigInt(20000000000),
                maxPriorityFeePerGas: BigInt(1000000000),
                // Explicitly specify gas so that we don't fail on insufficient balance
                // when estimating gas.
                gas: BigInt(21000),
                nonce: 0,
              }),
            }),
          ).rejects.toThrowError(expect.objectContaining(policyViolation));
        });
      });

      describe("evmData", () => {
        it("erc20 transfer value constraint", async () => {
          const address = generateRandomAddress();
          const erc20Abi = [
            {
              type: "function",
              name: "transfer",
              inputs: [
                {
                  name: "to",
                  type: "address",
                  internalType: "address",
                },
                {
                  name: "value",
                  type: "uint256",
                  internalType: "uint256",
                },
              ],
              outputs: [
                {
                  name: "",
                  type: "bool",
                  internalType: "bool",
                },
              ],
              stateMutability: "nonpayable",
            },
          ] as const;

          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "sendEvmTransaction",
                  action: "reject",
                  criteria: [
                    {
                      type: "evmData",
                      abi: erc20Abi,
                      conditions: [
                        {
                          function: "transfer",
                          params: [{ name: "value", operator: ">", value: "1000000" }],
                        },
                      ],
                    },
                    { type: "evmAddress", operator: "in", addresses: [address] },
                  ],
                },
              ],
            },
          });
          await cdp.evm.updateAccount({
            address: policyTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          const transferData =
            "0xa9059cbb00000000000000000000000000000000000000000000000000000000000000010000000000000000000000000000000000000000000000000000000000200000"; // transfer 2M tokens to 0x01 (burn address)

          await expect(() =>
            cdp.evm.sendTransaction({
              network: "base-sepolia",
              address: policyTestAccount.address,
              transaction: serializeTransaction({
                chainId: baseSepolia.id,
                to: address,
                data: transferData,
                type: "eip1559",
                maxFeePerGas: BigInt(20000000000),
                maxPriorityFeePerGas: BigInt(1000000000),
                gas: BigInt(100000),
                nonce: 0,
              }),
            }),
          ).rejects.toThrowError(expect.objectContaining(policyViolation));
        });
      });
    });

    describe("signEvmMessage", () => {
      describe("evmMessage", () => {
        it("regex match", async () => {
          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "signEvmMessage",
                  action: "reject",
                  criteria: [{ type: "evmMessage", match: "^forbidden" }],
                },
              ],
            },
          });
          await cdp.evm.updateAccount({
            address: policyTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          await expect(() =>
            cdp.evm.signMessage({
              address: policyTestAccount.address,
              message: "forbidden message content",
            }),
          ).rejects.toThrowError(expect.objectContaining(policyViolation));
        });

        it("complex regex pattern", async () => {
          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "signEvmMessage",
                  action: "reject",
                  criteria: [{ type: "evmMessage", match: "transfer\\s+[0-9]+\\s+tokens" }],
                },
              ],
            },
          });
          await cdp.evm.updateAccount({
            address: policyTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          await expect(() =>
            cdp.evm.signMessage({
              address: policyTestAccount.address,
              message: "I want to transfer 1000 tokens to my friend",
            }),
          ).rejects.toThrowError(expect.objectContaining(policyViolation));
        });
      });
    });

    describe("signEvmHash", () => {
      it("should handle operations without criteria", async () => {
        await cdp.policies.updatePolicy({
          id: policy.id,
          policy: {
            rules: [{ operation: "signEvmHash", action: "reject" }],
          },
        });
        await cdp.evm.updateAccount({
          address: policyTestAccount.address,
          update: { accountPolicy: policy.id },
        });
        await expect(() =>
          cdp.evm.signHash({
            address: policyTestAccount.address,
            hash: "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef",
          }),
        ).rejects.toThrowError(
          expect.objectContaining({ statusCode: 403, errorType: "policy_violation" }),
        );
      });
    });

    describe("signEvmTypedData", () => {
      describe("evmTypedDataField", () => {
        it("numerical field constraint", async () => {
          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "signEvmTypedData",
                  action: "reject",
                  criteria: [
                    {
                      type: "evmTypedDataField",
                      types: {
                        primaryType: "Permit",
                        types: {
                          Permit: [
                            { name: "owner", type: "address" },
                            { name: "spender", type: "address" },
                            { name: "value", type: "uint256" },
                            { name: "nonce", type: "uint256" },
                            { name: "deadline", type: "uint256" },
                          ],
                        },
                      },
                      conditions: [
                        {
                          path: "value",
                          operator: ">",
                          value: "1000000000000000000000",
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          });
          await cdp.evm.updateAccount({
            address: policyTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          await expect(() =>
            cdp.evm.signTypedData({
              address: policyTestAccount.address,
              types: {
                Permit: [
                  { name: "owner", type: "address" },
                  { name: "spender", type: "address" },
                  { name: "value", type: "uint256" },
                  { name: "nonce", type: "uint256" },
                  { name: "deadline", type: "uint256" },
                ],
              },
              primaryType: "Permit",
              domain: {
                name: "Test Token",
                version: "1",
                chainId: baseSepolia.id,
                verifyingContract: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984",
              },
              message: {
                owner: policyTestAccount.address,
                spender: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
                value: "2000000000000000000000", // 2000 tokens - exceeds limit
                nonce: 0,
                deadline: Math.floor(Date.now() / 1000) + 3600,
              },
            }),
          ).rejects.toThrowError(expect.objectContaining(policyViolation));
        });

        it("address field constraint", async () => {
          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "signEvmTypedData",
                  action: "reject",
                  criteria: [
                    {
                      type: "evmTypedDataField",
                      types: {
                        primaryType: "Permit",
                        types: {
                          Permit: [
                            { name: "owner", type: "address" },
                            { name: "spender", type: "address" },
                            { name: "value", type: "uint256" },
                            { name: "nonce", type: "uint256" },
                            { name: "deadline", type: "uint256" },
                          ],
                        },
                      },
                      conditions: [
                        {
                          path: "spender",
                          operator: "in",
                          addresses: ["0x0000000000000000000000000000000000000000"],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          });
          await cdp.evm.updateAccount({
            address: policyTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          await expect(() =>
            cdp.evm.signTypedData({
              address: policyTestAccount.address,
              types: {
                Permit: [
                  { name: "owner", type: "address" },
                  { name: "spender", type: "address" },
                  { name: "value", type: "uint256" },
                  { name: "nonce", type: "uint256" },
                  { name: "deadline", type: "uint256" },
                ],
              },
              primaryType: "Permit",
              domain: {
                name: "Test Token",
                version: "1",
                chainId: baseSepolia.id,
                verifyingContract: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984",
              },
              message: {
                owner: policyTestAccount.address,
                spender: "0x0000000000000000000000000000000000000000", // Forbidden spender
                value: "1000000000000000000",
                nonce: 0,
                deadline: Math.floor(Date.now() / 1000) + 3600,
              },
            }),
          ).rejects.toThrowError(expect.objectContaining(policyViolation));
        });
      });

      describe("evmTypedDataVerifyingContract", () => {
        it("in", async () => {
          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "signEvmTypedData",
                  action: "reject",
                  criteria: [
                    {
                      type: "evmTypedDataVerifyingContract",
                      operator: "in",
                      addresses: ["0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984"],
                    },
                  ],
                },
              ],
            },
          });
          await cdp.evm.updateAccount({
            address: policyTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          await expect(() =>
            cdp.evm.signTypedData({
              address: policyTestAccount.address,
              types: {
                Permit: [
                  { name: "owner", type: "address" },
                  { name: "spender", type: "address" },
                  { name: "value", type: "uint256" },
                  { name: "nonce", type: "uint256" },
                  { name: "deadline", type: "uint256" },
                ],
              },
              primaryType: "Permit",
              domain: {
                name: "Test Token",
                version: "1",
                chainId: baseSepolia.id,
                verifyingContract: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984", // This is in the forbidden list
              },
              message: {
                owner: policyTestAccount.address,
                spender: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
                value: "1000000000000000000",
                nonce: 0,
                deadline: Math.floor(Date.now() / 1000) + 3600,
              },
            }),
          ).rejects.toThrowError(expect.objectContaining(policyViolation));
        });

        it("not in", async () => {
          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "signEvmTypedData",
                  action: "reject",
                  criteria: [
                    {
                      type: "evmTypedDataVerifyingContract",
                      operator: "not in",
                      addresses: ["0x742d35Cc6634C0532925a3b844Bc454e4438f44e"],
                    },
                  ],
                },
              ],
            },
          });
          await cdp.evm.updateAccount({
            address: policyTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          await expect(() =>
            cdp.evm.signTypedData({
              address: policyTestAccount.address,
              types: {
                Permit: [
                  { name: "owner", type: "address" },
                  { name: "spender", type: "address" },
                  { name: "value", type: "uint256" },
                  { name: "nonce", type: "uint256" },
                  { name: "deadline", type: "uint256" },
                ],
              },
              primaryType: "Permit",
              domain: {
                name: "Test Token",
                version: "1",
                chainId: baseSepolia.id,
                verifyingContract: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984", // This is not in the allowed list
              },
              message: {
                owner: policyTestAccount.address,
                spender: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
                value: "1000000000000000000",
                nonce: 0,
                deadline: Math.floor(Date.now() / 1000) + 3600,
              },
            }),
          ).rejects.toThrowError(expect.objectContaining(policyViolation));
        });
      });
    });

    describe("signSolTransaction", () => {
      describe("solValue", () => {
        it(">=", async () => {
          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "signSolTransaction",
                  action: "reject",
                  criteria: [
                    { type: "solValue", operator: ">=", solValue: "1000000000" }, // 1 SOL in lamports
                  ],
                },
              ],
            },
          });
          await cdp.solana.updateAccount({
            address: policySolanaTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          await expect(() =>
            cdp.solana.signTransaction({
              address: policySolanaTestAccount.address,
              transaction: createAndEncodeTransaction(
                policySolanaTestAccount.address,
                "EeVPcnRE1mhcY85wAh3uPJG1uFiTNya9dCJjNUPABXzo",
                1.5 * LAMPORTS_PER_SOL,
              ),
            }),
          ).rejects.toThrowError(expect.objectContaining(policyViolation));
        });

        it("<=", async () => {
          await retryOnFailure(async () => {
            await cdp.policies.updatePolicy({
              id: policy.id,
              policy: {
                rules: [
                  {
                    operation: "signSolTransaction",
                    action: "reject",
                    criteria: [
                      { type: "solValue", operator: "<=", solValue: "500000000" }, // 0.5 SOL in lamports
                    ],
                  },
                ],
              },
            });
            await cdp.solana.updateAccount({
              address: policySolanaTestAccount.address,
              update: { accountPolicy: policy.id },
            });
            await expect(() =>
              cdp.solana.signTransaction({
                address: policySolanaTestAccount.address,
                transaction: createAndEncodeTransaction(
                  policySolanaTestAccount.address,
                  "EeVPcnRE1mhcY85wAh3uPJG1uFiTNya9dCJjNUPABXzo",
                  0.3 * LAMPORTS_PER_SOL,
                ),
              }),
            ).rejects.toThrowError(expect.objectContaining(policyViolation));
          });
        });

        it(">", async () => {
          await retryOnFailure(async () => {
            await cdp.policies.updatePolicy({
              id: policy.id,
              policy: {
                rules: [
                  {
                    operation: "signSolTransaction",
                    action: "reject",
                    criteria: [
                      { type: "solValue", operator: ">", solValue: "750000000" }, // 0.75 SOL in lamports
                    ],
                  },
                ],
              },
            });
            await cdp.solana.updateAccount({
              address: policySolanaTestAccount.address,
              update: { accountPolicy: policy.id },
            });
            await expect(() =>
              cdp.solana.signTransaction({
                address: policySolanaTestAccount.address,
                transaction: createAndEncodeTransaction(
                  policySolanaTestAccount.address,
                  "EeVPcnRE1mhcY85wAh3uPJG1uFiTNya9dCJjNUPABXzo",
                  1 * LAMPORTS_PER_SOL,
                ),
              }),
            ).rejects.toThrowError(expect.objectContaining(policyViolation));
          });
        });

        it("<", async () => {
          await retryOnFailure(async () => {
            await cdp.policies.updatePolicy({
              id: policy.id,
              policy: {
                rules: [
                  {
                    operation: "signSolTransaction",
                    action: "reject",
                    criteria: [
                      { type: "solValue", operator: "<", solValue: "2000000000" }, // 2 SOL in lamports
                    ],
                  },
                ],
              },
            });
            await cdp.solana.updateAccount({
              address: policySolanaTestAccount.address,
              update: { accountPolicy: policy.id },
            });
            await expect(() =>
              cdp.solana.signTransaction({
                address: policySolanaTestAccount.address,
                transaction: createAndEncodeTransaction(
                  policySolanaTestAccount.address,
                  "EeVPcnRE1mhcY85wAh3uPJG1uFiTNya9dCJjNUPABXzo",
                  1 * LAMPORTS_PER_SOL,
                ),
              }),
            ).rejects.toThrowError(expect.objectContaining(policyViolation));
          });
        });

        it("==", async () => {
          await retryOnFailure(async () => {
            await cdp.policies.updatePolicy({
              id: policy.id,
              policy: {
                rules: [
                  {
                    operation: "signSolTransaction",
                    action: "reject",
                    criteria: [
                      { type: "solValue", operator: "==", solValue: "1000000000" }, // 1 SOL in lamports
                    ],
                  },
                ],
              },
            });
            await cdp.solana.updateAccount({
              address: policySolanaTestAccount.address,
              update: { accountPolicy: policy.id },
            });
            await expect(() =>
              cdp.solana.signTransaction({
                address: policySolanaTestAccount.address,
                transaction: createAndEncodeTransaction(
                  policySolanaTestAccount.address,
                  "EeVPcnRE1mhcY85wAh3uPJG1uFiTNya9dCJjNUPABXzo",
                  1 * LAMPORTS_PER_SOL,
                ),
              }),
            ).rejects.toThrowError(expect.objectContaining(policyViolation));
          });
        });
      });

      describe("solAddress", () => {
        it("in", async () => {
          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "signSolTransaction",
                  action: "reject",
                  criteria: [
                    {
                      type: "solAddress",
                      operator: "in",
                      addresses: ["EeVPcnRE1mhcY85wAh3uPJG1uFiTNya9dCJjNUPABXzo"],
                    },
                  ],
                },
              ],
            },
          });
          await cdp.solana.updateAccount({
            address: policySolanaTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          await expect(() =>
            cdp.solana.signTransaction({
              address: policySolanaTestAccount.address,
              transaction: createAndEncodeTransaction(
                policySolanaTestAccount.address,
                "EeVPcnRE1mhcY85wAh3uPJG1uFiTNya9dCJjNUPABXzo",
                0.1 * LAMPORTS_PER_SOL,
              ),
            }),
          ).rejects.toThrowError(expect.objectContaining(policyViolation));
        });

        it("not in", async () => {
          await retryOnFailure(async () => {
            await cdp.policies.updatePolicy({
              id: policy.id,
              policy: {
                rules: [
                  {
                    operation: "signSolTransaction",
                    action: "reject",
                    criteria: [
                      {
                        type: "solAddress",
                        operator: "not in",
                        addresses: ["DtdSSG8ZJRZVv5Jx7K1MeWp7Zxcu19GD5wQRGRpQ9uMF"],
                      },
                    ],
                  },
                ],
              },
            });
            await cdp.solana.updateAccount({
              address: policySolanaTestAccount.address,
              update: { accountPolicy: policy.id },
            });
            await expect(() =>
              cdp.solana.signTransaction({
                address: policySolanaTestAccount.address,
                transaction: createAndEncodeTransaction(
                  policySolanaTestAccount.address,
                  "EeVPcnRE1mhcY85wAh3uPJG1uFiTNya9dCJjNUPABXzo",
                  0.1 * LAMPORTS_PER_SOL,
                ),
              }),
            ).rejects.toThrowError(expect.objectContaining(policyViolation));
          });
        });
      });
    });

    describe("sendSolTransaction", () => {
      describe("solValue", () => {
        it(">=", async () => {
          await retryOnFailure(async () => {
            await cdp.policies.updatePolicy({
              id: policy.id,
              policy: {
                rules: [
                  {
                    operation: "sendSolTransaction",
                    action: "reject",
                    criteria: [
                      { type: "solValue", operator: ">=", solValue: "1" }, // 1 lamport
                    ],
                  },
                ],
              },
            });
            await cdp.solana.updateAccount({
              address: policySolanaTestAccount.address,
              update: { accountPolicy: policy.id },
            });
            await expect(() =>
              cdp.solana.sendTransaction({
                network: "solana-devnet",
                transaction: createAndEncodeTransaction(
                  policySolanaTestAccount.address,
                  "EeVPcnRE1mhcY85wAh3uPJG1uFiTNya9dCJjNUPABXzo",
                  2,
                ),
              }),
            ).rejects.toThrowError(expect.objectContaining(policyViolation));
          });
        });

        it("<=", async () => {
          await retryOnFailure(async () => {
            await cdp.policies.updatePolicy({
              id: policy.id,
              policy: {
                rules: [
                  {
                    operation: "sendSolTransaction",
                    action: "reject",
                    criteria: [
                      { type: "solValue", operator: "<=", solValue: "2" }, // 2 lamports
                    ],
                  },
                ],
              },
            });
            await cdp.solana.updateAccount({
              address: policySolanaTestAccount.address,
              update: { accountPolicy: policy.id },
            });
            await expect(() =>
              cdp.solana.sendTransaction({
                network: "solana-devnet",
                transaction: createAndEncodeTransaction(
                  policySolanaTestAccount.address,
                  "EeVPcnRE1mhcY85wAh3uPJG1uFiTNya9dCJjNUPABXzo",
                  1,
                ),
              }),
            ).rejects.toThrowError(expect.objectContaining(policyViolation));
          });
        });

        it(">", async () => {
          await retryOnFailure(async () => {
            await cdp.policies.updatePolicy({
              id: policy.id,
              policy: {
                rules: [
                  {
                    operation: "sendSolTransaction",
                    action: "reject",
                    criteria: [
                      { type: "solValue", operator: ">", solValue: "1" }, // 1 lamport
                    ],
                  },
                ],
              },
            });
            await cdp.solana.updateAccount({
              address: policySolanaTestAccount.address,
              update: { accountPolicy: policy.id },
            });
            await expect(() =>
              cdp.solana.sendTransaction({
                network: "solana-devnet",
                transaction: createAndEncodeTransaction(
                  policySolanaTestAccount.address,
                  "EeVPcnRE1mhcY85wAh3uPJG1uFiTNya9dCJjNUPABXzo",
                  2,
                ),
              }),
            ).rejects.toThrowError(expect.objectContaining(policyViolation));
          });
        });

        it("<", async () => {
          await retryOnFailure(async () => {
            await cdp.policies.updatePolicy({
              id: policy.id,
              policy: {
                rules: [
                  {
                    operation: "sendSolTransaction",
                    action: "reject",
                    criteria: [
                      { type: "solValue", operator: "<", solValue: "2" }, // 2 lamports
                    ],
                  },
                ],
              },
            });
            await cdp.solana.updateAccount({
              address: policySolanaTestAccount.address,
              update: { accountPolicy: policy.id },
            });
            await expect(() =>
              cdp.solana.sendTransaction({
                network: "solana-devnet",
                transaction: createAndEncodeTransaction(
                  policySolanaTestAccount.address,
                  "EeVPcnRE1mhcY85wAh3uPJG1uFiTNya9dCJjNUPABXzo",
                  1,
                ),
              }),
            ).rejects.toThrowError(expect.objectContaining(policyViolation));
          });
        });

        it("==", async () => {
          await retryOnFailure(async () => {
            await cdp.policies.updatePolicy({
              id: policy.id,
              policy: {
                rules: [
                  {
                    operation: "sendSolTransaction",
                    action: "reject",
                    criteria: [
                      { type: "solValue", operator: "==", solValue: "1" }, // 1 lamport
                    ],
                  },
                ],
              },
            });
            await cdp.solana.updateAccount({
              address: policySolanaTestAccount.address,
              update: { accountPolicy: policy.id },
            });
            await expect(() =>
              cdp.solana.sendTransaction({
                network: "solana-devnet",
                transaction: createAndEncodeTransaction(
                  policySolanaTestAccount.address,
                  "EeVPcnRE1mhcY85wAh3uPJG1uFiTNya9dCJjNUPABXzo",
                  1,
                ),
              }),
            ).rejects.toThrowError(expect.objectContaining(policyViolation));
          });
        });
      });

      describe("solAddress", () => {
        it("in", async () => {
          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "sendSolTransaction",
                  action: "reject",
                  criteria: [
                    {
                      type: "solAddress",
                      operator: "in",
                      addresses: ["EeVPcnRE1mhcY85wAh3uPJG1uFiTNya9dCJjNUPABXzo"],
                    },
                  ],
                },
              ],
            },
          });
          await cdp.solana.updateAccount({
            address: policySolanaTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          await expect(() =>
            cdp.solana.sendTransaction({
              network: "solana-devnet",
              transaction: createAndEncodeTransaction(
                policySolanaTestAccount.address,
                "EeVPcnRE1mhcY85wAh3uPJG1uFiTNya9dCJjNUPABXzo",
                1,
              ),
            }),
          ).rejects.toThrowError(expect.objectContaining(policyViolation));
        });

        it("not in", async () => {
          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "sendSolTransaction",
                  action: "reject",
                  criteria: [
                    {
                      type: "solAddress",
                      operator: "not in",
                      addresses: ["DtdSSG8ZJRZVv5Jx7K1MeWp7Zxcu19GD5wQRGRpQ9uMF"],
                    },
                  ],
                },
              ],
            },
          });
          await cdp.solana.updateAccount({
            address: policySolanaTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          await expect(() =>
            cdp.solana.sendTransaction({
              network: "solana-devnet",
              transaction: createAndEncodeTransaction(
                policySolanaTestAccount.address,
                "EeVPcnRE1mhcY85wAh3uPJG1uFiTNya9dCJjNUPABXzo",
                1,
              ),
            }),
          ).rejects.toThrowError(expect.objectContaining(policyViolation));
        });
      });

      describe("solNetwork", () => {
        it("in", async () => {
          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "sendSolTransaction",
                  action: "reject",
                  criteria: [{ type: "solNetwork", operator: "in", networks: ["solana-devnet"] }],
                },
              ],
            },
          });
          await cdp.solana.updateAccount({
            address: policySolanaTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          await expect(() =>
            cdp.solana.sendTransaction({
              network: "solana-devnet",
              transaction: createAndEncodeTransaction(
                policySolanaTestAccount.address,
                "EeVPcnRE1mhcY85wAh3uPJG1uFiTNya9dCJjNUPABXzo",
                1,
              ),
            }),
          ).rejects.toThrowError(expect.objectContaining(policyViolation));
        });

        it("not in", async () => {
          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "sendSolTransaction",
                  action: "reject",
                  criteria: [{ type: "solNetwork", operator: "not in", networks: ["solana"] }],
                },
              ],
            },
          });
          await cdp.solana.updateAccount({
            address: policySolanaTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          await expect(() =>
            cdp.solana.sendTransaction({
              network: "solana-devnet",
              transaction: createAndEncodeTransaction(
                policySolanaTestAccount.address,
                "EeVPcnRE1mhcY85wAh3uPJG1uFiTNya9dCJjNUPABXzo",
                1,
              ),
            }),
          ).rejects.toThrowError(expect.objectContaining(policyViolation));
        });
      });

      describe("programId", () => {
        it("in", async () => {
          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "sendSolTransaction",
                  action: "reject",
                  criteria: [
                    {
                      type: "programId",
                      operator: "in",
                      programIds: ["11111111111111111111111111111111"],
                    },
                  ],
                },
              ],
            },
          });
          await cdp.solana.updateAccount({
            address: policySolanaTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          await expect(() =>
            cdp.solana.sendTransaction({
              network: "solana-devnet",
              transaction: createAndEncodeTransaction(
                policySolanaTestAccount.address,
                "EeVPcnRE1mhcY85wAh3uPJG1uFiTNya9dCJjNUPABXzo",
                1,
              ),
            }),
          ).rejects.toThrowError(expect.objectContaining(policyViolation));
        });

        it("not in", async () => {
          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "sendSolTransaction",
                  action: "reject",
                  criteria: [
                    {
                      type: "programId",
                      operator: "not in",
                      programIds: ["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"],
                    },
                  ],
                },
              ],
            },
          });
          await cdp.solana.updateAccount({
            address: policySolanaTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          await expect(() =>
            cdp.solana.sendTransaction({
              network: "solana-devnet",
              transaction: createAndEncodeTransaction(
                policySolanaTestAccount.address,
                "EeVPcnRE1mhcY85wAh3uPJG1uFiTNya9dCJjNUPABXzo",
                1,
              ),
            }),
          ).rejects.toThrowError(expect.objectContaining(policyViolation));
        });
      });
    });

    describe("signSolMessage", () => {
      describe("solMessage", () => {
        it("should reject messages that don't match pattern", async () => {
          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "signSolMessage",
                  action: "reject",
                  criteria: [
                    {
                      type: "solMessage",
                      match: "^CDP:.*",
                    },
                  ],
                },
              ],
            },
          });
          await cdp.solana.updateAccount({
            address: policySolanaTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          await expect(() =>
            cdp.solana.signMessage({
              address: policySolanaTestAccount.address,
              message: "Hello World",
            }),
          ).rejects.toThrowError(expect.objectContaining(policyViolation));
        });

        it("should accept messages that match pattern", async () => {
          await cdp.policies.updatePolicy({
            id: policy.id,
            policy: {
              rules: [
                {
                  operation: "signSolMessage",
                  action: "accept",
                  criteria: [
                    {
                      type: "solMessage",
                      match: "^CDP:.*",
                    },
                  ],
                },
              ],
            },
          });
          await cdp.solana.updateAccount({
            address: policySolanaTestAccount.address,
            update: { accountPolicy: policy.id },
          });
          const result = await cdp.solana.signMessage({
            address: policySolanaTestAccount.address,
            message: "CDP: Hello World",
          });
          expect(result).toBeDefined();
          expect(result.signature).toBeDefined();
        });
      });
    });

    describe("simulate", () => {
      const simulateTransaction = (value: bigint) =>
        cdp.policies.simulate({
          operation: "signEvmTransaction",
          address: policyTestAccount.address,
          transaction: serializeTransaction({
            chainId: baseSepolia.id,
            to: "0x0000000000000000000000000000000000000000",
            value,
            type: "eip1559",
            maxFeePerGas: BigInt(20000000000),
            maxPriorityFeePerGas: BigInt(1000000000),
            gas: BigInt(21000),
            nonce: 0,
          }),
        });

      beforeAll(async () => {
        await cdp.policies.updatePolicy({
          id: policy.id,
          policy: {
            rules: [
              {
                operation: "signEvmTransaction",
                action: "accept",
                criteria: [
                  { type: "ethValue", operator: "<=", ethValue: parseEther("1").toString() },
                ],
              },
            ],
          },
        });
        await cdp.evm.updateAccount({
          address: policyTestAccount.address,
          update: { accountPolicy: policy.id },
        });
      });

      it("should simulate a rejected signEvmTransaction over the ethValue limit", async () => {
        const result = await simulateTransaction(parseEther("2"));
        expect(result.action).toBe("reject");
        expect(result.reason).toBe("no_rule_matched");
        expect(result.matchedRule).toBeUndefined();
        expect(result.unmatchedRules).toContainEqual(
          expect.objectContaining({
            policy: expect.objectContaining({ id: policy.id }),
            criterion: expect.objectContaining({ type: "ethValue" }),
          }),
        );
      });

      it("should simulate an accepted signEvmTransaction within the ethValue limit", async () => {
        const result = await simulateTransaction(parseEther("0.5"));
        expect(result.action).toBe("accept");
        expect(result.reason).toBe("rule_accepted");
        expect(result.matchedRule?.policy.id).toBe(policy.id);
      });
    });
  });

  describe("network-scoped evm server accounts", () => {
    describe("transfer", () => {
      it("should use the provided RPC URL when sending a transaction on a non-CDP supported network", async () => {
        // Spy on global fetch to capture HTTP calls
        const fetchSpy = vi.spyOn(globalThis, "fetch");

        try {
          const account = await cdp.evm.getOrCreateAccount({ name: testAccountName });

          const opAccount = await account.useNetwork("https://sepolia.optimism.io");

          await expect(
            opAccount.transfer({
              amount: parseEther("0"),
              to: "0x4252e0c9A3da5A2700e7d91cb50aEf522D0C6Fe8",
              token: "eth",
            }),
          ).rejects.toThrow(); // expected error because sending tx on op without funds

          // Find the RPC calls made during the transaction
          const rpcCalls = fetchSpy.mock.calls.filter(call => {
            const url = call[0] as string;
            const body = call[1]?.body;
            return (
              url.startsWith("https://sepolia.optimism.io") &&
              body &&
              body.toString().includes("eth_sendTransaction")
            );
          });

          expect(rpcCalls.length).toBeGreaterThan(0);

          const rpcUrl = rpcCalls[0][0] as string;
          expect(rpcUrl).toMatch(/https:\/\/sepolia\.optimism\.io/);

          logger.log(`Optimism RPC URL used: ${rpcUrl}`);
        } finally {
          fetchSpy.mockRestore();
        }
      });

      it("should use the CDP RPC URL when sending a transaction on a CDP supported network", async () => {
        if (!process.env.CDP_E2E_BASE_SEPOLIA_RPC_URL) {
          logger.log("BASE_SEPOLIA_RPC_URL is not set, skipping test");
          return;
        }

        // Spy on global fetch to capture HTTP calls
        const fetchSpy = vi.spyOn(globalThis, "fetch");

        try {
          const account = await cdp.evm.getOrCreateAccount({ name: testAccountName });

          const baseAccount = await account.useNetwork(process.env.CDP_E2E_BASE_SEPOLIA_RPC_URL);

          const transfer = await baseAccount.transfer({
            amount: parseEther("0"),
            to: "0x4252e0c9A3da5A2700e7d91cb50aEf522D0C6Fe8",
            token: "eth",
          });

          await baseAccount.waitForTransactionReceipt(transfer);

          const sendTransactionCalls = fetchSpy.mock.calls.filter(call => {
            const url = call[0] as string;
            const body = call[1]?.body;
            return (
              url.includes(process.env.CDP_E2E_BASE_SEPOLIA_RPC_URL!) &&
              body &&
              body.toString().includes("eth_sendTransaction")
            );
          });

          // Find the RPC calls made during the transaction
          const getTransactionReceiptCalls = fetchSpy.mock.calls.filter(call => {
            const url = call[0] as string;
            const body = call[1]?.body;
            return (
              url.includes(process.env.CDP_E2E_BASE_SEPOLIA_RPC_URL!) &&
              body &&
              body.toString().includes("eth_getTransactionReceipt")
            );
          });

          // This should be 0 because the transfer should use the CDP API
          expect(sendTransactionCalls.length).toBe(0);

          // This should be 1 because the wait should use the provided RPC URL
          expect(getTransactionReceiptCalls.length).toBe(1);

          const rpcUrl = getTransactionReceiptCalls[0][0] as string;
          expect(rpcUrl).toMatch(process.env.CDP_E2E_BASE_SEPOLIA_RPC_URL!);

          logger.log(`Base Sepolia RPC URL used: ${rpcUrl}`);
        } finally {
          fetchSpy.mockRestore();
        }
      });
    });

    it("should use provided node when waiting for transaction receipt", async () => {
      if (!process.env.CDP_E2E_BASE_SEPOLIA_RPC_URL) {
        logger.log("BASE_SEPOLIA_RPC_URL is not set, skipping test");
        return;
      }

      // Spy on global fetch to capture HTTP calls
      const fetchSpy = vi.spyOn(globalThis, "fetch");

      try {
        const scopedAccount = await testAccount.useNetwork(
          process.env.CDP_E2E_BASE_SEPOLIA_RPC_URL,
        );

        const { transactionHash } = await scopedAccount.sendTransaction({
          transaction: {
            to: "0x4252e0c9A3da5A2700e7d91cb50aEf522D0C6Fe8",
            value: parseEther("0"),
          },
        });

        const receipt = await scopedAccount.waitForTransactionReceipt({
          hash: transactionHash,
        });

        expect(receipt).toBeDefined();

        // Find the RPC calls made during the transaction
        const rpcCalls = fetchSpy.mock.calls.filter(call => {
          const url = call[0] as string;
          const body = call[1]?.body;
          return (
            url.includes(process.env.CDP_E2E_BASE_SEPOLIA_RPC_URL!) &&
            body &&
            body.toString().includes("eth_getTransactionReceipt")
          );
        });

        // Assert that at least one RPC call was made to the Base Node URL
        expect(rpcCalls.length).toBeGreaterThan(0);

        // Verify the URL pattern matches the expected Base Node RPC format
        const rpcUrl = rpcCalls[0][0] as string;
        expect(rpcUrl).toBe(process.env.CDP_E2E_BASE_SEPOLIA_RPC_URL);

        logger.log(`Custom Base Node RPC URL used: ${rpcUrl}`);
      } finally {
        fetchSpy.mockRestore();
      }
    });
  });

  it("should use default RPC URL when using managed mode with non-Base network identifiers", async () => {
    // Spy on global fetch to capture HTTP calls
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    try {
      const account = await cdp.evm.getOrCreateAccount({ name: testAccountName });

      const opAccount = await account.useNetwork("optimism-sepolia");

      // Wait for transaction receipt - this should use the Optimism Sepolia Node RPC
      await opAccount.waitForTransactionReceipt({
        hash: "0xe0f31e8abb03a68f4ee9868c22c311d4914fade28ae512cc02c1443edd90718f",
      });

      // Find the RPC calls made during the transaction
      const rpcCalls = fetchSpy.mock.calls.filter(call => {
        const url = call[0] as string;
        const body = call[1]?.body;
        return (
          url.includes(optimismSepolia.rpcUrls.default.http[0]) &&
          body &&
          body.toString().includes("eth_getTransactionReceipt")
        );
      });

      expect(rpcCalls.length).toBeGreaterThan(0);

      const rpcUrl = rpcCalls[0][0] as string;
      expect(rpcUrl.replace(/\/$/, "")).toBe(
        optimismSepolia.rpcUrls.default.http[0].replace(/\/$/, ""),
      );

      logger.log(`Optimism Sepolia RPC URL used: ${rpcUrl}`);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("should use Base Node RPC URL when using managed mode with network identifiers", async () => {
    await retryOnFailure(async () => {
      if (process.env.E2E_BASE_PATH?.includes("localhost")) {
        logger.log("Skipping test in local environment");
        return;
      }

      // Spy on global fetch to capture HTTP calls
      const fetchSpy = vi.spyOn(globalThis, "fetch");

      try {
        const account = await cdp.evm.getOrCreateAccount({ name: testAccountName });

        const baseAccount = await account.useNetwork("base-sepolia");

        const txResult = await baseAccount.sendTransaction({
          transaction: {
            to: "0x4252e0c9A3da5A2700e7d91cb50aEf522D0C6Fe8",
            value: parseEther("0.000001"),
          },
        });

        // Wait for transaction receipt - this should use the Base Node RPC
        await baseAccount.waitForTransactionReceipt({
          hash: txResult.transactionHash,
        });

        // Find the RPC calls made during the transaction
        const rpcCalls = fetchSpy.mock.calls.filter(call => {
          const url = call[0] as string;
          const body = call[1]?.body;
          return (
            url.includes("/rpc/v1/base-sepolia/") &&
            body &&
            body.toString().includes("eth_getTransactionReceipt")
          );
        });

        expect(rpcCalls.length).toBeGreaterThan(0);

        const rpcUrl = rpcCalls[0][0] as string;
        expect(rpcUrl).toMatch(/\/rpc\/v1\/base-sepolia\/[a-zA-Z0-9-]+$/);

        logger.log(`Base Node RPC URL used: ${rpcUrl}`);

        // Also verify that the initial getBaseNodeRpcUrl call was made
        const tokenCalls = fetchSpy.mock.calls.filter(call => {
          const url = call[0] as string;
          return url.includes("/apikeys/v1/tokens/active");
        });

        expect(tokenCalls.length).toBeGreaterThan(0);
        logger.log(`Token endpoint called ${tokenCalls.length} times`);
      } finally {
        fetchSpy.mockRestore();
      }
    });
  });

  describe("x402 facilitator", () => {
    it("gets supported payment kinds from the CDP hosted facilitator", async () => {
      const facilitator = createCdpFacilitatorClient();
      const supported = await facilitator.getSupported();

      expect(supported).toBeDefined();
      expect(Array.isArray(supported.kinds)).toBe(true);
      expect(supported.kinds.length).toBeGreaterThan(0);

      // Every kind must have the required fields.
      for (const kind of supported.kinds) {
        expect(typeof kind.x402Version).toBe("number");
        expect(typeof kind.scheme).toBe("string");
        expect(typeof kind.network).toBe("string");
      }

      logger.log("Supported x402 payment kinds:", JSON.stringify(supported, null, 2));
    });

    it("rejects an invalid payment payload when verifying", async () => {
      const facilitator = createCdpFacilitatorClient();

      // Construct a minimal but invalid payment — zero signature, zero address.
      // The facilitator should reject this as invalid rather than erroring with
      // an auth failure, confirming that CDP JWT authentication is working.
      const paymentRequirements: PaymentRequirements = {
        scheme: "exact",
        network: "eip155:84532",
        asset: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
        amount: "100",
        payTo: "0x0000000000000000000000000000000000000000",
        maxTimeoutSeconds: 300,
        extra: {},
      };

      const paymentPayload: PaymentPayload = {
        x402Version: 1,
        accepted: paymentRequirements,
        payload: {
          signature:
            "0x0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000",
          from: "0x0000000000000000000000000000000000000000",
        },
      };

      // The facilitator rejects the invalid payment (rather than returning an auth
      // error), confirming that CDP JWT authentication is working. The rejection
      // may come as a successful 2xx with isValid:false, a VerifyError (non-2xx
      // with an isValid body), or a generic Error with a non-401/403 status —
      // all of which confirm auth was accepted.
      try {
        const result = await facilitator.verify(paymentPayload, paymentRequirements);
        expect(result.isValid).toBe(false);
      } catch (err) {
        if (err instanceof VerifyError) {
          expect(err.response.isValid).toBe(false);
        } else {
          // Generic Error from the facilitator (non-2xx without an isValid body).
          // Confirm it is a payment rejection, not an auth failure.
          expect(err).toBeInstanceOf(Error);
          const message = (err as Error).message;
          expect(message).toMatch(/Facilitator verify failed \(4/);
          expect(message).not.toMatch(/Facilitator verify failed \(401/);
          expect(message).not.toMatch(/Facilitator verify failed \(403/);
        }
      }
    });
  });
});

const X402_BASE_SEPOLIA_CAIP2 = "eip155:84532";
const X402_BASE_SEPOLIA_USDC = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";
const X402_SOLANA_DEVNET_CAIP2 = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1";
const X402_SOLANA_DEVNET_USDC = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";

// Payment recipient (payTo) for the x402 facilitator tests. Must differ from the payer — the
// CDP facilitator rejects self-sends. Override via env; the EVM default is a burn address, which
// is a valid transferWithAuthorization recipient. The Solana default reuses the same devnet address
// used for Solana transfer tests, which already has a USDC token account on devnet.
const X402_EVM_PAY_TO = (process.env.CDP_E2E_X402_EVM_PAY_TO ??
  "0x000000000000000000000000000000000000dEaD") as Address;
const X402_SOLANA_PAY_TO =
  process.env.CDP_E2E_X402_SOLANA_PAY_TO ?? "3KzDtddx4i53FBkvCzuDmRbaMozTZoJBb1TToWhz3JfE";

const x402Erc20DomainAbi = [
  {
    type: "function",
    name: "name",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "string" }],
  },
  {
    type: "function",
    name: "version",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "string" }],
  },
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
] as const;

// Reads the EIP-712 domain (name, version) for an EIP-3009 token directly from chain so the
// signed authorization matches what the facilitator recovers on-chain.
async function readEvmTokenDomain(
  publicClient: PublicClient,
  asset: Address,
): Promise<{ name: string; version: string }> {
  const name = (await publicClient.readContract({
    address: asset,
    abi: x402Erc20DomainAbi,
    functionName: "name",
  })) as string;
  let version = "2";
  try {
    version = (await publicClient.readContract({
      address: asset,
      abi: x402Erc20DomainAbi,
      functionName: "version",
    })) as string;
  } catch {
    // Some tokens omit version(); default to "2" (USDC).
  }
  return { name, version };
}

// Resolves the CDP facilitator's Solana fee payer from the /supported signers map.
async function getCdpSolanaFeePayer(
  facilitator: HTTPFacilitatorClient,
  network: string,
): Promise<string> {
  const supported = await facilitator.getSupported();
  const signers = supported.signers ?? {};
  for (const [pattern, addresses] of Object.entries(signers)) {
    const matchesNetwork =
      pattern === network ||
      (pattern.endsWith(":*") && network.startsWith(pattern.slice(0, -1))) ||
      pattern.startsWith("solana");
    if (matchesNetwork && addresses && addresses.length > 0) {
      return addresses[0];
    }
  }
  throw new Error(`CDP facilitator did not advertise a Solana fee payer for ${network}.`);
}

// Mirrors DEFAULT_ACCOUNT_NAME in src/x402/client.ts — the EVM EOA wallet that
// CdpX402Client provisions and pays from by default. x402 verify/settle exercises
// real on-chain USDC, so the shared payer must be topped up before these tests.
const X402_CLIENT_DEFAULT_ACCOUNT_NAME = "x402-client-wallet-1";

// Ensures the default CdpX402Client payer wallet holds enough Base Sepolia USDC to
// verify and settle the small x402 payments these tests make (and drain over time).
async function ensureX402DefaultEvmPayerFunded(): Promise<void> {
  const cdp = new CdpClient(
    process.env.E2E_BASE_PATH ? { basePath: process.env.E2E_BASE_PATH } : {},
  );
  const payer = await cdp.evm.getOrCreateAccount({ name: X402_CLIENT_DEFAULT_ACCOUNT_NAME });
  await ensureSufficientBaseSepoliaUsdcBalance(cdp, payer);
}

async function ensureX402DefaultSvmPayerFunded(): Promise<void> {
  const cdp = new CdpClient(
    process.env.E2E_BASE_PATH ? { basePath: process.env.E2E_BASE_PATH } : {},
  );
  const payer = await cdp.solana.getOrCreateAccount({ name: X402_CLIENT_DEFAULT_ACCOUNT_NAME });
  await ensureSufficientSolanaDevnetUsdcBalance(cdp, payer);
}

describe("x402 signing E2E Tests", () => {
  it("EVM EOA account signs an x402 payment the CDP facilitator verifies", async () => {
    const cdp = new CdpClient(
      process.env.E2E_BASE_PATH ? { basePath: process.env.E2E_BASE_PATH } : {},
    );
    const account = await cdp.evm.getOrCreateAccount({ name: "X402-E2E-EVM-Account" });
    await ensureSufficientBaseSepoliaUsdcBalance(cdp, account);
    const publicClient = createPublicClient({ chain: baseSepolia, transport: http() });

    const { name, version } = await readEvmTokenDomain(
      publicClient,
      X402_BASE_SEPOLIA_USDC as Address,
    );

    const paymentRequired: PaymentRequired = {
      x402Version: 2,
      resource: { url: "https://example.com/report", mimeType: "application/json" },
      accepts: [
        {
          scheme: "exact",
          network: X402_BASE_SEPOLIA_CAIP2,
          asset: X402_BASE_SEPOLIA_USDC,
          amount: "10000",
          payTo: X402_EVM_PAY_TO,
          maxTimeoutSeconds: 300,
          extra: { name, version },
        },
      ],
    };

    const payment = await account.signX402Payment(paymentRequired, 0);
    const facilitator = createCdpFacilitatorClient();
    const result = await facilitator.verify(payment as PaymentPayload, payment.accepted);

    expect(result.isValid).toBe(true);
  }, 180_000);

  it("EVM smart account signs an x402 payment the CDP facilitator verifies", async () => {
    const cdp = new CdpClient(
      process.env.E2E_BASE_PATH ? { basePath: process.env.E2E_BASE_PATH } : {},
    );
    const owner = await cdp.evm.getOrCreateAccount({ name: "X402-E2E-Smart-Account-Owner" });
    const smartAccount = await cdp.evm.getOrCreateSmartAccount({
      name: "X402-E2E-Smart-Account",
      owner,
    });
    await ensureSufficientBaseSepoliaUsdcBalance(cdp, smartAccount);
    const publicClient = createPublicClient({ chain: baseSepolia, transport: http() });

    const { name, version } = await readEvmTokenDomain(
      publicClient,
      X402_BASE_SEPOLIA_USDC as Address,
    );

    const paymentRequired: PaymentRequired = {
      x402Version: 2,
      resource: { url: "https://example.com/report", mimeType: "application/json" },
      accepts: [
        {
          scheme: "exact",
          network: X402_BASE_SEPOLIA_CAIP2,
          asset: X402_BASE_SEPOLIA_USDC,
          amount: "10000",
          payTo: X402_EVM_PAY_TO,
          maxTimeoutSeconds: 300,
          extra: { name, version },
        },
      ],
    };

    const payment = await smartAccount.signX402Payment(paymentRequired, 0);
    const facilitator = createCdpFacilitatorClient();
    const result = await facilitator.verify(payment as PaymentPayload, payment.accepted);

    expect(result.isValid).toBe(true);
  }, 180_000);

  it("Solana account signs an x402 payment the CDP facilitator verifies", async () => {
    const cdp = new CdpClient(
      process.env.E2E_BASE_PATH ? { basePath: process.env.E2E_BASE_PATH } : {},
    );
    const account = await cdp.solana.getOrCreateAccount({ name: "X402-E2E-Solana-Account" });
    await ensureSufficientSolanaDevnetUsdcBalance(cdp, account);

    const facilitator = createCdpFacilitatorClient();
    const feePayer = await getCdpSolanaFeePayer(facilitator, X402_SOLANA_DEVNET_CAIP2);

    const paymentRequired: PaymentRequired = {
      x402Version: 2,
      resource: { url: "https://example.com/report", mimeType: "application/json" },
      accepts: [
        {
          scheme: "exact",
          network: X402_SOLANA_DEVNET_CAIP2,
          asset: X402_SOLANA_DEVNET_USDC,
          amount: "10000",
          payTo: X402_SOLANA_PAY_TO,
          maxTimeoutSeconds: 300,
          extra: { feePayer },
        },
      ],
    };

    const payment = await account.signX402Payment(paymentRequired, 0);
    const result = await facilitator.verify(payment as PaymentPayload, payment.accepted);

    expect(result.isValid).toBe(true);
  }, 180_000);
});

describe("CdpX402Client E2E Tests", () => {
  it("CdpX402Client creates a payment payload with builder-code attribution that the CDP facilitator verifies", async () => {
    await ensureX402DefaultEvmPayerFunded();
    const client = new CdpX402Client({
      environment: "development",
      builderCode: "cdp_sdk_e2e_client",
    });
    const facilitator = createCdpFacilitatorClient();

    const publicClient = createPublicClient({ chain: baseSepolia, transport: http() });
    const { name, version } = await readEvmTokenDomain(
      publicClient,
      X402_BASE_SEPOLIA_USDC as Address,
    );

    const paymentRequired: PaymentRequired = {
      x402Version: 2,
      resource: { url: "https://example.com/report", mimeType: "application/json" },
      accepts: [
        {
          scheme: "exact",
          network: X402_BASE_SEPOLIA_CAIP2,
          asset: X402_BASE_SEPOLIA_USDC,
          amount: "10000",
          payTo: X402_EVM_PAY_TO,
          maxTimeoutSeconds: 300,
          extra: { name, version },
        },
      ],
      // Mirrors what createX402Server actually advertises when `builderCode` is
      // set: the app's own code (`a`) alongside the SDK's own service code (`s`).
      extensions: { "builder-code": declareServerBuilderCodeExtension("cdp_sdk_e2e_app") },
    };

    const payment = await client.createPaymentPayload(paymentRequired);
    const result = await facilitator.verify(payment, payment.accepted);

    // The app code is echoed from the server declaration. `s` combines the
    // server's own service code with the client's configured + auto-attached
    // codes through the x402 extension merge.
    expect(payment.extensions?.["builder-code"]).toMatchObject({
      info: { a: "cdp_sdk_e2e_app" },
    });
    expect((payment.extensions?.["builder-code"] as { info: { s: string[] } }).info.s).toEqual(
      expect.arrayContaining(["cdp_sdk_server", "cdp_sdk_e2e_client", "cdp_sdk_client"]),
    );
    expect(result.isValid).toBe(true);
  }, 180_000);

  it("CdpX402Client with spend controls creates a payment payload the CDP facilitator verifies", async () => {
    await ensureX402DefaultEvmPayerFunded();
    const USDC_BASE_SEPOLIA = X402_BASE_SEPOLIA_USDC.toLowerCase();
    const client = new CdpX402Client({
      environment: "development",
      spendControls: {
        maxAmountPerPayment: { atomic: 100_000n, asset: USDC_BASE_SEPOLIA },
        maxCumulativeSpend: { atomic: 1_000_000n, asset: USDC_BASE_SEPOLIA },
        maxCumulativeSpendWindow: "24h",
        allowedNetworks: [X402_BASE_SEPOLIA_CAIP2],
      },
    });
    const facilitator = createCdpFacilitatorClient();

    const publicClient = createPublicClient({ chain: baseSepolia, transport: http() });
    const { name, version } = await readEvmTokenDomain(
      publicClient,
      X402_BASE_SEPOLIA_USDC as Address,
    );

    const paymentRequired: PaymentRequired = {
      x402Version: 2,
      resource: { url: "https://example.com/report", mimeType: "application/json" },
      accepts: [
        {
          scheme: "exact",
          network: X402_BASE_SEPOLIA_CAIP2,
          asset: X402_BASE_SEPOLIA_USDC,
          amount: "10000",
          payTo: X402_EVM_PAY_TO,
          maxTimeoutSeconds: 300,
          extra: { name, version },
        },
      ],
    };

    const payment = await client.createPaymentPayload(paymentRequired);
    const result = await facilitator.verify(payment, payment.accepted);

    expect(result.isValid).toBe(true);
  }, 180_000);
});

// ─── Full HTTP payment flow ───────────────────────────────────────────────────

// These tests pay a real x402-protected resource. Instead of depending on a
// public third-party endpoint, they stand up a local X402Server (introduced by
// this PR) that provisions a CDP receiver wallet and settles through the CDP
// facilitator — see `withLocalX402PaidResource` below.

describe("CdpX402Client full payment flow E2E Tests", () => {
  it("wrapFetchWithPayment from @x402/fetch works identically with CdpX402Client", async () => {
    await ensureX402DefaultEvmPayerFunded();
    await withLocalX402PaidResource(async url => {
      const client = new CdpX402Client({ environment: "development" });
      const fetchWithPayment = wrapFetchWithPayment(globalThis.fetch, client);
      const response = await fetchWithPayment(url);
      expect(response.status).toBe(200);
    });
  }, 300_000);
});

// ─── Spend control enforcement ────────────────────────────────────────────────

// Helpers that build a minimal PaymentRequired for Base Sepolia USDC without
// needing a real server — the guardrail checks fire before any signing attempt.
async function buildSepoliaPaymentRequired(amount: string): Promise<PaymentRequired> {
  const publicClient = createPublicClient({ chain: baseSepolia, transport: http() });
  const { name, version } = await readEvmTokenDomain(
    publicClient,
    X402_BASE_SEPOLIA_USDC as Address,
  );
  return {
    x402Version: 2,
    resource: { url: "https://example.com/report", mimeType: "application/json" },
    accepts: [
      {
        scheme: "exact",
        network: X402_BASE_SEPOLIA_CAIP2,
        asset: X402_BASE_SEPOLIA_USDC,
        amount,
        payTo: X402_EVM_PAY_TO,
        maxTimeoutSeconds: 300,
        extra: { name, version },
      },
    ],
  };
}

describe("CdpX402Client spend control enforcement E2E Tests", () => {
  it("per-payment cap blocks a payment whose amount exceeds the limit", async () => {
    const USDC = X402_BASE_SEPOLIA_USDC.toLowerCase();
    const client = new CdpX402Client({
      environment: "development",
      spendControls: {
        // cap of 1 atomic unit — any real payment will exceed it
        maxAmountPerPayment: { atomic: 1n, asset: USDC },
      },
    });

    const paymentRequired = await buildSepoliaPaymentRequired("10000");

    await expect(client.createPaymentPayload(paymentRequired)).rejects.toSatisfy(
      (e: unknown) => e instanceof SpendControlError && e.code === "per_payment_cap",
    );
  }, 60_000);

  it("allowedNetworks blocks a payment whose network is not in the allowlist", async () => {
    const client = new CdpX402Client({
      environment: "development",
      spendControls: {
        // Base mainnet only — the payment targets Base Sepolia
        allowedNetworks: ["eip155:8453"],
      },
    });

    const paymentRequired = await buildSepoliaPaymentRequired("10000");

    await expect(client.createPaymentPayload(paymentRequired)).rejects.toSatisfy(
      (e: unknown) => e instanceof SpendControlError && e.code === "network_not_allowed",
    );
  }, 60_000);

  it("allowedAssets blocks a payment whose asset is not in the allowlist", async () => {
    const MAINNET_USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
    const client = new CdpX402Client({
      environment: "development",
      spendControls: {
        // mainnet USDC only — the payment targets sepolia USDC
        allowedAssets: [MAINNET_USDC],
      },
    });

    const paymentRequired = await buildSepoliaPaymentRequired("10000");

    await expect(client.createPaymentPayload(paymentRequired)).rejects.toSatisfy(
      (e: unknown) => e instanceof SpendControlError && e.code === "asset_not_allowed",
    );
  }, 60_000);

  it("allowedPayees blocks a payment whose payTo is not in the allowlist", async () => {
    const client = new CdpX402Client({
      environment: "development",
      spendControls: {
        // Allow only a specific address that is not X402_EVM_PAY_TO
        allowedPayees: ["0x1111111111111111111111111111111111111111"],
      },
    });

    const paymentRequired = await buildSepoliaPaymentRequired("10000");

    await expect(client.createPaymentPayload(paymentRequired)).rejects.toSatisfy(
      (e: unknown) => e instanceof SpendControlError && e.code === "payee_not_allowed",
    );
  }, 60_000);

  it("cumulative cap blocks a second payment that would push spend over the limit", async () => {
    const USDC = X402_BASE_SEPOLIA_USDC.toLowerCase();
    // Cap: 15_000. First payment: 10_000 (allowed). Second payment: 10_000 (blocked: 20_000 > 15_000).
    const client = new CdpX402Client({
      environment: "development",
      spendControls: {
        maxCumulativeSpend: { atomic: 15_000n, asset: USDC },
      },
    });

    const paymentRequired = await buildSepoliaPaymentRequired("10000");

    // First payment creates a provisional entry of 10_000 — succeeds.
    await client.createPaymentPayload(paymentRequired);

    // Second payment would push total to 20_000 > 15_000 — must be blocked.
    await expect(client.createPaymentPayload(paymentRequired)).rejects.toSatisfy(
      (e: unknown) => e instanceof SpendControlError && e.code === "cumulative_cap",
    );
  }, 60_000);

  it("onApproachingLimit fires when spend crosses configured thresholds", async () => {
    await ensureX402DefaultEvmPayerFunded();
    const USDC = X402_BASE_SEPOLIA_USDC.toLowerCase();
    const notifications: Array<{ spent: bigint; limit: bigint }> = [];

    // Cap: 20_000 atomic. Threshold: 50% (10_000). The local route charges $0.015
    // (15_000 atomic USDC), so a single confirmed payment crosses the threshold.
    const client = new CdpX402Client({
      environment: "development",
      spendControls: {
        maxCumulativeSpend: { atomic: 20_000n, asset: USDC },
        approachingLimitThresholds: [0.5],
        onApproachingLimit: (spent, limit) => {
          notifications.push({ spent: BigInt(spent.atomic), limit: BigInt(limit.atomic) });
        },
      },
    });

    // Make a real payment so the onPaymentResponse hook fires and confirms spend.
    await withLocalX402PaidResource(
      async url => {
        const fetchWithPayment = wrapFetchWithPayment(globalThis.fetch, client);
        const response = await fetchWithPayment(url);
        expect(response.status).toBe(200);
      },
      { price: "$0.015" },
    );

    // onApproachingLimit fires on confirmation (onPaymentResponse hook). The
    // $0.015 payment (15_000) crosses the 50% threshold (10_000) of the cap.
    expect(notifications.length).toBeGreaterThan(0);
    const [first] = notifications;
    expect(first.limit).toBe(20_000n);
    expect(first.spent).toBeGreaterThan(0n);
  }, 300_000);
});

// ─── Settlement-aware spend tracking ─────────────────────────────────────────

describe("CdpX402Client settlement-aware spend tracking E2E Tests", () => {
  it("spend tracker records confirmed spend after a successful payment", async () => {
    await ensureX402DefaultEvmPayerFunded();
    const USDC = X402_BASE_SEPOLIA_USDC.toLowerCase();
    const client = new CdpX402Client({
      environment: "development",
      spendControls: {
        maxCumulativeSpend: { atomic: 10_000_000n, asset: USDC },
      },
    });

    await withLocalX402PaidResource(async url => {
      const fetchWithPayment = wrapFetchWithPayment(globalThis.fetch, client);
      const response = await fetchWithPayment(url);
      expect(response.status).toBe(200);
    });

    // After the onPaymentResponse hook fires, the registry confirms the spend
    // and the tracker should have at least one entry.
    const registry = getSpendControlsRegistry(client);
    expect(registry).toBeDefined();
  }, 300_000);

  it("a payment blocked by a guardrail does not permanently consume cumulative budget", async () => {
    const USDC = X402_BASE_SEPOLIA_USDC.toLowerCase();
    // Set a per-payment cap that blocks the payment — cumulative budget must remain at zero.
    const client = new CdpX402Client({
      environment: "development",
      spendControls: {
        maxAmountPerPayment: { atomic: 1n, asset: USDC },
        maxCumulativeSpend: { atomic: 100_000n, asset: USDC },
      },
    });

    const paymentRequired = await buildSepoliaPaymentRequired("10000");

    // This should be blocked by per_payment_cap before any provisional entry is recorded.
    await expect(client.createPaymentPayload(paymentRequired)).rejects.toSatisfy(
      (e: unknown) => e instanceof SpendControlError && e.code === "per_payment_cap",
    );

    // Now remove the per-payment cap by creating a fresh client with only the cumulative cap.
    // The point is that the previous blocked attempt must not have consumed budget.
    // We verify by checking that a 99_999-unit payment is allowed (it would be blocked if
    // the failed attempt had erroneously committed 10_000 to the tracker).
    const client2 = new CdpX402Client({
      environment: "development",
      spendControls: {
        maxCumulativeSpend: { atomic: 100_000n, asset: USDC },
      },
    });

    // 99_999 is under the cap of 100_000 — should succeed in reaching the signing step.
    // We expect it to fail at signing (e.g. an on-chain/balance error or a real
    // network error), not at the cumulative_cap guardrail.
    const bigPayment = await buildSepoliaPaymentRequired("99999");
    const error = await client2.createPaymentPayload(bigPayment).then(
      () => null,
      (e: unknown) => e,
    );
    if (error !== null) {
      expect(error).not.toSatisfy(
        (e: unknown) => e instanceof SpendControlError && e.code === "cumulative_cap",
      );
    }
  }, 60_000);
});

/*
 * These tests construct their own CdpClient instances (rather than reusing `cdp` from the
 * describe block above) because they need explicit control over whether CDP API credentials
 * are configured. Since CdpClient configures a process-wide HTTP client singleton, each test
 * (re-)configures it as needed, and the suite restores an authenticated configuration at the
 * end so it doesn't leak into any other test file sharing the same worker process.
 */
// Skip these tests when running against localhost or the dev host, where the
// public (unauthenticated) x402 endpoints aren't available or behave differently.
// Parse the URL and match on the exact hostname rather than a substring so that
// hosts like `cloud-api-dev.cbhq.net.evil.com` don't spuriously match.
const shouldSkipUnauthenticatedTests = (() => {
  const basePath = process.env.E2E_BASE_PATH;
  if (!basePath) return false;
  let hostname: string;
  try {
    hostname = new URL(basePath).hostname;
  } catch {
    return false;
  }
  return hostname === "localhost" || hostname === "cloud-api-dev.cbhq.net";
})();

describe.skipIf(shouldSkipUnauthenticatedTests)("Unauthenticated (public) endpoint access", () => {
  const basePathOptions: CdpClientOptions = process.env.E2E_BASE_PATH
    ? { basePath: process.env.E2E_BASE_PATH }
    : {};
  const authenticatedOptions: CdpClientOptions = { ...basePathOptions };
  // Explicit empty strings (rather than omitting the fields) prevent falling back to
  // CDP_API_KEY_ID / CDP_API_KEY_SECRET environment variables that may be set for other e2e tests.
  const unauthenticatedOptions: CdpClientOptions = {
    ...basePathOptions,
    apiKeyId: "",
    apiKeySecret: "",
  };

  afterAll(() => {
    new CdpClient(authenticatedOptions);
  });

  it("should call public x402 discovery endpoints (GET) with no CDP API credentials configured", async () => {
    new CdpClient(unauthenticatedOptions);

    const listResult = await listX402DiscoveryResources();
    expect(listResult).toBeDefined();
    expect(Array.isArray(listResult.items)).toBe(true);
    expect(listResult.pagination).toBeDefined();

    const searchResult = await searchX402Resources();
    expect(searchResult).toBeDefined();
    expect(Array.isArray(searchResult.resources)).toBe(true);
  });

  it("should call the public x402 validate endpoint (POST) with no CDP API credentials configured", async () => {
    new CdpClient(unauthenticatedOptions);

    const result = await validateX402Resource({ resource: "https://example.com" });

    expect(result).toBeDefined();
    expect(typeof result.valid).toBe("boolean");
    expect(Array.isArray(result.preflight)).toBe(true);
  });

  it("should continue to allow public endpoint calls when CDP API credentials are configured", async () => {
    new CdpClient(authenticatedOptions);

    const listResult = await listX402DiscoveryResources();
    expect(listResult).toBeDefined();
    expect(Array.isArray(listResult.items)).toBe(true);
  });

  it("should raise a clear, actionable error when calling an authenticated endpoint with no CDP API credentials configured", async () => {
    const unauthenticatedClient = new CdpClient(unauthenticatedOptions);

    await expect(unauthenticatedClient.evm.listAccounts()).rejects.toThrowError(
      expect.objectContaining({
        name: "UserInputValidationError",
        message: expect.stringContaining("Missing required CDP API Key configuration"),
      }),
    );
  });
});

describe("Flexible Custody E2E Tests", () => {
  let cdp: CdpClient;
  let foundationAccountId: string;

  beforeAll(async () => {
    const opts: CdpClientOptions = {};
    if (process.env.E2E_BASE_PATH) opts.basePath = process.env.E2E_BASE_PATH;
    cdp = new CdpClient(opts);

    if (process.env.CDP_E2E_FOUNDATION_ACCOUNT_ID) {
      // Reuse a pre-provisioned foundation account for balance/transfer/deposit ops.
      // Freshly-created accounts are not immediately provisioned for these sub-resources
      // and the backend returns 5xx until provisioning completes.
      logger.log("CDP_E2E_FOUNDATION_ACCOUNT_ID is set. Using existing foundation account.");
      foundationAccountId = process.env.CDP_E2E_FOUNDATION_ACCOUNT_ID;
    } else {
      logger.log("CDP_E2E_FOUNDATION_ACCOUNT_ID is not set. Creating a new foundation account.");
      const account = await cdp.accounts.createAccount({
        idempotencyKey: crypto.randomUUID(),
        name: generateRandomName(),
      });
      foundationAccountId = account.accountId;
    }
  });

  describe("accounts", () => {
    it("creates, gets, and lists foundation accounts", async () => {
      const name = generateRandomName();
      const idempotencyKey = crypto.randomUUID();
      const reqSpy = vi.spyOn(CdpOpenApiClient.getAxiosInstance(), "request");
      const created = await (async () => {
        try {
          const result = await cdp.accounts.createAccount({
            idempotencyKey,
            name,
          });

          // Verify the idempotencyKey was sent as the X-Idempotency-Key header.
          const call = reqSpy.mock.calls.find(
            ([cfg]) =>
              typeof cfg?.url === "string" &&
              cfg.url.includes("/v2/accounts") &&
              cfg.method?.toUpperCase() === "POST",
          );
          expect(call?.[0]?.headers?.["x-idempotency-key"]).toBe(idempotencyKey);

          return result;
        } finally {
          reqSpy.mockRestore();
        }
      })();

      expect(created.accountId).toMatch(/^account_/);
      expect(created.name).toBe(name);
      expect(typeof created.owner).toBe("string");
      expect(created.owner.length).toBeGreaterThan(0);

      const fetched = await cdp.accounts.getAccountById({ accountId: created.accountId });
      expect(fetched.accountId).toBe(created.accountId);
      expect(fetched.name).toBe(name);

      const list = await cdp.accounts.listAccounts({ pageSize: 100 });
      expect(Array.isArray(list.accounts)).toBe(true);
      expect(list.accounts.length).toBeGreaterThan(0);
    });

    it("lists balances and gets a balance by asset", async () => {
      const balances = await cdp.accounts.listBalances({
        accountId: foundationAccountId,
        pageSize: 50,
      });
      expect(Array.isArray(balances.balances)).toBe(true);

      // New foundation accounts start empty; only assert get-by-asset when a balance exists.
      if (balances.balances.length > 0) {
        const symbol = balances.balances[0].asset.symbol;
        const balance = await cdp.accounts.getBalanceByAsset({
          accountId: foundationAccountId,
          asset: symbol,
        });
        expect(balance.asset.symbol).toBe(symbol);
        expect(balance.amount[symbol]).toBeDefined();
      }
    });
  });

  describe("transfers", () => {
    it("lists transfers and gets one by id", async () => {
      const list = await cdp.transfers.listTransfers({ pageSize: 50 });
      expect(Array.isArray(list.transfers)).toBe(true);

      const first = list.transfers[0];
      if (first?.transferId) {
        const fetched = await cdp.transfers.getTransferById({ transferId: first.transferId });
        expect(fetched.transferId).toBe(first.transferId);
      }
    });

    it("creates a transfer quote with execute:false (no funds move)", async () => {
      // execute:false yields a fee quote without moving funds. A new account has no balance,
      // so accept either a quoted Transfer or a well-formed 4xx CoinbaseApiError — both prove
      // the mount routes + signs the request end-to-end.
      const idempotencyKey = crypto.randomUUID();
      const reqSpy = vi.spyOn(CdpOpenApiClient.getAxiosInstance(), "request");
      try {
        try {
          const transfer = await cdp.transfers.createTransfer({
            idempotencyKey,
            source: { accountId: foundationAccountId, asset: "usd" },
            target: {
              address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
              network: "base",
              asset: "usdc",
            },
            amount: "1.00",
            asset: "usd",
            execute: false,
          });
          expect(transfer.source).toBeDefined();
          expect(transfer.target).toBeDefined();
        } catch (error) {
          expect(error).toBeInstanceOf(CoinbaseApiError);
          expect((error as CoinbaseApiError).statusCode).toBeGreaterThanOrEqual(400);
          expect((error as CoinbaseApiError).statusCode).toBeLessThan(500);
        }

        // The request is dispatched whether the API returns a quote or a 4xx, so verify
        // the idempotencyKey was sent as the X-Idempotency-Key header on the captured call.
        const call = reqSpy.mock.calls.find(
          ([cfg]) =>
            typeof cfg?.url === "string" &&
            cfg.url.includes("/v2/transfers") &&
            cfg.method?.toUpperCase() === "POST",
        );
        expect(call?.[0]?.headers?.["x-idempotency-key"]).toBe(idempotencyKey);
      } finally {
        reqSpy.mockRestore();
      }
    });
  });

  describe("deposit destinations", () => {
    it("creates, gets, and lists deposit destinations", async () => {
      const idempotencyKey = crypto.randomUUID();
      const reqSpy = vi.spyOn(CdpOpenApiClient.getAxiosInstance(), "request");
      const created = await (async () => {
        try {
          const result = await cdp.depositDestinations.createDepositDestination({
            idempotencyKey,
            type: "crypto",
            accountId: foundationAccountId,
            target: { accountId: foundationAccountId, asset: "usdc" },
            crypto: { network: "base" },
          });

          // Verify the idempotencyKey was sent as the X-Idempotency-Key header.
          const call = reqSpy.mock.calls.find(
            ([cfg]) =>
              typeof cfg?.url === "string" &&
              cfg.url.includes("/v2/deposit-destinations") &&
              cfg.method?.toUpperCase() === "POST",
          );
          expect(call?.[0]?.headers?.["x-idempotency-key"]).toBe(idempotencyKey);

          return result;
        } finally {
          reqSpy.mockRestore();
        }
      })();
      expect(created.depositDestinationId).toMatch(/^depositDestination_/);
      expect(created.type).toBe("crypto");
      expect(created.crypto.network).toBe("base");
      expect(created.crypto.address).toBeDefined();

      const fetched = await cdp.depositDestinations.getDepositDestinationById({
        depositDestinationId: created.depositDestinationId,
      });
      expect(fetched.depositDestinationId).toBe(created.depositDestinationId);

      const list = await cdp.depositDestinations.listDepositDestinations({
        accountId: foundationAccountId,
      });
      expect(Array.isArray(list.depositDestinations)).toBe(true);
      expect(
        list.depositDestinations.some(d => d.depositDestinationId === created.depositDestinationId),
      ).toBe(true);
    });
  });

  describe("payment methods", () => {
    it("lists payment methods and gets one by id", async () => {
      const list = await cdp.paymentMethods.listPaymentMethods({ pageSize: 50 });
      expect(Array.isArray(list.paymentMethods)).toBe(true);

      const first = list.paymentMethods[0];
      if (first) {
        const fetched = await cdp.paymentMethods.getPaymentMethod({
          paymentMethodId: first.paymentMethodId,
        });
        expect(fetched.paymentMethodId).toBe(first.paymentMethodId);
        expect(fetched.paymentRail).toBeDefined();
      }
    });
  });
});

function timeout(ms: number) {
  return new Promise((_, reject) =>
    setTimeout(() => reject(new TimeoutError(`Test took too long (${ms}ms)`)), ms),
  );
}

// Helper function to generate random name matching the required pattern ^[A-Za-z0-9][A-Za-z0-9-]{0,34}[A-Za-z0-9]$
function generateRandomName(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const charsWithHyphen = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-";
  const minLength = 5;

  const firstChar = chars.charAt(Math.floor(Math.random() * chars.length));

  const middleLength = Math.max(Math.floor(Math.random() * 34), minLength);
  let middlePart = "";
  for (let i = 0; i < middleLength; i++) {
    middlePart += charsWithHyphen.charAt(Math.floor(Math.random() * charsWithHyphen.length));
  }

  const lastChar = chars.charAt(Math.floor(Math.random() * chars.length));
  return firstChar + middlePart + lastChar;
}

// Helper to poll for transaction confirmation
async function confirmTransaction(
  rpc: ReturnType<typeof createSolanaRpc>,
  signature: Signature,
): Promise<void> {
  const maxAttempts = 30;
  for (let i = 0; i < maxAttempts; i++) {
    const result = await rpc.getSignatureStatuses([signature]).send();
    const status = result.value[0];
    if (
      status !== null &&
      (status.confirmationStatus === "confirmed" || status.confirmationStatus === "finalized")
    ) {
      if (status.err !== null) {
        throw new Error(`Transaction failed: ${JSON.stringify(status.err)}`);
      }
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error(`Transaction ${signature} not confirmed after ${maxAttempts} attempts`);
}

// Helper function to create and encode a Solana transaction
function createAndEncodeTransaction(address: string, to?: string, amount?: number) {
  // Use a hardcoded fallback recipient if none provided
  const recipientAddress = to ?? "EeVPcnRE1mhcY85wAh3uPJG1uFiTNya9dCJjNUPABXzo";

  // Covers the minimum amount of rent for a system account (0.00089088 SOL)
  const transferAmount = BigInt(
    Math.round(amount !== undefined ? amount : 0.001 * LAMPORTS_PER_SOL),
  );

  const instruction = getTransferSolInstruction({
    source: createNoopSigner(solanaAddress(address)),
    destination: solanaAddress(recipientAddress),
    amount: transferAmount,
  });

  // Use a fake placeholder blockhash (same value web3.js v1 used via SYSVAR_RECENT_BLOCKHASHES_PUBKEY.toBase58())
  const fakeBlockhash = "SysvarRecentB1ockHashes11111111111111111111" as Blockhash;

  const txMsg = pipe(
    createTransactionMessage({ version: 0 }),
    tx => setTransactionMessageFeePayer(solanaAddress(address), tx),
    tx =>
      setTransactionMessageLifetimeUsingBlockhash(
        { blockhash: fakeBlockhash, lastValidBlockHeight: 9999999n },
        tx,
      ),
    tx => appendTransactionMessageInstructions([instruction], tx),
  );

  return getBase64EncodedWireTransaction(compileTransaction(txMsg));
}

/**
 * Retry flaky tests with configurable attempts and delays.
 *
 * @param testFn - The test function to retry
 * @param maxRetries - Maximum number of retry attempts (default: 3)
 * @param delay - Delay between retries in milliseconds (default: 1000)
 * @returns Function that will retry on failure
 */
async function retryOnFailure<T>(
  testFn: () => Promise<T>,
  maxRetries: number = 3,
  delay: number = 1000,
): Promise<T> {
  let lastException: Error | undefined;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await testFn();
    } catch (error) {
      lastException = error as Error;
      if (attempt < maxRetries) {
        console.log(
          `Test failed on attempt ${attempt + 1}/${maxRetries + 1}. Retrying in ${delay}ms...`,
        );
        await new Promise(resolve => setTimeout(resolve, delay));
      } else {
        console.log(`Test failed after ${maxRetries + 1} attempts.`);
        throw lastException;
      }
    }
  }

  // This should never be reached, but TypeScript requires it
  throw lastException;
}

function generateRandomAddress() {
  return ("0x" +
    [...Array(40)].map(() => Math.floor(Math.random() * 16).toString(16)).join("")) as Address;
}

// ─── createX402Server E2E Tests ────────────────────────────────────────────

/**
 * Minimal Node.js HTTP server adapter over `x402HTTPResourceServer`.
 *
 * Implements the x402 payment flow without a framework:
 *   no-payment-required → serve resource directly
 *   payment-error       → return 402 with PAYMENT-REQUIRED header
 *   payment-verified    → serve resource + processSettlement → 200 with PAYMENT-RESPONSE header
 *
 * Used only in e2e tests so we avoid adding express/hono as dev-dependencies
 * of the cdp-sdk package itself.
 */
function createX402HttpTestServer(
  x402Server: import("./x402/server.js").X402Server,
  handler: (
    req: IncomingMessage,
  ) => Promise<{ status: number; body: unknown; headers?: Record<string, string> }>,
): Server {
  return createHttpServer(async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const path = url.pathname;
    const method = req.method ?? "GET";

    const adapter = {
      getHeader: (name: string) => req.headers[name.toLowerCase()] as string | undefined,
      getMethod: () => method,
      getPath: () => path,
      getUrl: () => req.url ?? "/",
      getAcceptHeader: () => (req.headers.accept as string) ?? "",
      getUserAgent: () => (req.headers["user-agent"] as string) ?? "",
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const context: any = { adapter, path, method };

    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const result: any = await (x402Server as any).processHTTPRequest(context);

      if (result.type === "no-payment-required") {
        const { status, body, headers: extraHeaders } = await handler(req);
        res.writeHead(status, {
          "Content-Type": "application/json",
          ...extraHeaders,
        });
        res.end(JSON.stringify(body));
        return;
      }

      if (result.type === "payment-error") {
        const { status, headers, body } = result.response;
        res.writeHead(status, headers);
        res.end(JSON.stringify(body ?? {}));
        return;
      }

      // payment-verified: run the handler, then settle.
      const { paymentPayload, paymentRequirements, declaredExtensions, cancellationDispatcher } =
        result;
      const transportContext = { request: context };

      let handlerResult: { status: number; body: unknown; headers?: Record<string, string> };
      try {
        handlerResult = await handler(req);
      } catch (err) {
        await cancellationDispatcher.cancel({ reason: "handler_threw", error: err });
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Handler error" }));
        return;
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const settle: any = await (x402Server as any).processSettlement(
        paymentPayload,
        paymentRequirements,
        declaredExtensions,
        transportContext,
      );

      if (!settle.success) {
        const failureResponse = settle.response;
        res.writeHead(failureResponse.status, failureResponse.headers);
        res.end(JSON.stringify(failureResponse.body ?? {}));
        return;
      }

      res.writeHead(handlerResult.status, {
        "Content-Type": "application/json",
        ...(handlerResult.headers ?? {}),
        ...settle.headers,
      });
      res.end(JSON.stringify(handlerResult.body));
    } catch (err) {
      console.error("x402 test server request failed:", err);
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Internal server error" }));
    }
  });
}

/**
 * Binds `httpServer` to an ephemeral port, invokes `run` with the resulting
 * resource URL, and always closes the server afterward.
 *
 * @param httpServer - An unbound HTTP server.
 * @param path - Path to append to the origin, e.g. `"/ping"`.
 * @param run - Callback invoked with the resource URL.
 * @returns The value returned by `run`.
 */
async function withServedUrl<T>(
  httpServer: Server,
  path: string,
  run: (url: string) => Promise<T>,
): Promise<T> {
  try {
    const url = await new Promise<string>((resolve, reject) => {
      httpServer.on("error", reject);
      httpServer.listen(0, () => {
        const addr = httpServer.address() as { port: number } | null;
        if (addr) {
          resolve(`http://localhost:${addr.port}${path}`);
        } else {
          reject(new Error("failed to bind local X402 test server"));
        }
      });
    });
    return await run(url);
  } finally {
    httpServer.close();
  }
}

/**
 * Spins up a local `X402Server`-backed HTTP resource on an ephemeral port,
 * invokes `run` with its URL, and always tears the server down afterward.
 *
 * The server provisions a CDP receiver wallet and settles through the CDP
 * facilitator, so this exercises the full pay → verify → settle round-trip on
 * Base Sepolia without depending on any third-party endpoint.
 *
 * @param run - Callback invoked with the paid resource URL.
 * @param options - Optional overrides.
 * @param options.price - Route price, defaults to `"$0.001"`.
 * @returns The value returned by `run`.
 */
async function withLocalX402PaidResource<T>(
  run: (url: string) => Promise<T>,
  options?: { price?: string },
): Promise<T> {
  const x402Server = await createX402Server({
    routes: {
      "GET /ping": {
        price: options?.price ?? "$0.001",
        description: "Local e2e paid resource",
        networks: [X402_BASE_SEPOLIA_CAIP2],
        // Suppress the auto-injected Bazaar extension: local test servers use
        // http://localhost URLs which fail the extension's https:// requirement,
        // causing a noisy-but-harmless "rejected" log from the facilitator.
        extensions: { bazaar: null },
      },
    },
  });

  const httpServer = createX402HttpTestServer(x402Server, async () => ({
    status: 200,
    body: { pong: true },
  }));

  return withServedUrl(httpServer, "/ping", run);
}

describe("createX402Server + CdpX402Client round-trip E2E Tests", () => {
  it("CdpX402Client pays X402Server, server verifies+settles via CDP facilitator, client gets 200 + PAYMENT-RESPONSE", async () => {
    await ensureX402DefaultEvmPayerFunded();
    const x402Server = await createX402Server({
      routes: {
        "GET /ping": {
          price: "$0.001",
          description: "Round-trip e2e test",
          networks: [X402_BASE_SEPOLIA_CAIP2],
          extensions: { bazaar: null },
        },
      },
    });

    expect(x402Server.payToEvmAddress).toMatch(/^0x[0-9a-fA-F]{40}$/);

    const httpServer = createX402HttpTestServer(x402Server, async () => ({
      status: 200,
      body: { pong: true },
    }));

    await withServedUrl(httpServer, "/ping", async url => {
      const client = new CdpX402Client({ environment: "development" });
      const fetchWithPayment = wrapFetchWithPayment(globalThis.fetch, client);
      const response = await fetchWithPayment(url);

      expect(response.status).toBe(200);
      expect(response.headers.get("payment-response")).toBeTruthy();
      const body = (await response.json()) as { pong: boolean };
      expect(body.pong).toBe(true);
    });
  }, 300_000);
});

describe("createX402Server batch-settlement + CdpX402Client round-trip E2E Tests", () => {
  it("recovers on-chain channel state after refund in a fresh client", async () => {
    await ensureX402DefaultEvmPayerFunded();

    const storageDirectories: string[] = [];
    try {
      const firstStorageDirectory = await mkdtemp(join(tmpdir(), "cdp-x402-batch-e2e-"));
      storageDirectories.push(firstStorageDirectory);
      const x402Server = await createX402Server({
        environment: "development",
        routes: {
          "GET /batch": {
            price: "$0.001",
            scheme: "batch-settlement",
            description: "Batch settlement cold-start E2E test",
            networks: [X402_BASE_SEPOLIA_CAIP2],
            extensions: { bazaar: null },
          },
        },
      });

      const httpServer = createX402HttpTestServer(x402Server, async () => ({
        status: 200,
        body: { pong: true },
      }));

      await withServedUrl(httpServer, "/batch", async url => {
        // Reuse the salt across separate stores so the fresh client must recover on-chain state.
        const createClient = (storageDirectory: string) =>
          new CdpX402Client({
            environment: "development",
            networkSchemes: [
              {
                network: "base-sepolia",
                scheme: {
                  batchSettlement: true,
                  batchSettlementOptions: {
                    evm: {
                      storage: new FileClientChannelStorage({ directory: storageDirectory }),
                      salt: 0,
                    },
                  },
                },
              },
            ],
          });

        const firstClient = createClient(firstStorageDirectory);
        let clientToRefund: CdpX402Client | undefined = firstClient;
        try {
          const firstFetch = wrapFetchWithPayment(globalThis.fetch, firstClient);
          for (let payment = 0; payment < 2; payment++) {
            const response = await firstFetch(url);
            expect(response.status).toBe(200);
            expect(response.headers.get("payment-response")).toBeTruthy();
          }

          const firstRefund = await firstClient.refund(url);
          expect(firstRefund.success).toBe(true);
          clientToRefund = undefined;

          const freshStorageDirectory = await mkdtemp(join(tmpdir(), "cdp-x402-batch-e2e-fresh-"));
          storageDirectories.push(freshStorageDirectory);
          const freshClient = createClient(freshStorageDirectory);
          clientToRefund = freshClient;
          const response = await wrapFetchWithPayment(globalThis.fetch, freshClient)(url);
          expect(response.status).toBe(200);
          expect(response.headers.get("payment-response")).toBeTruthy();

          const freshRefund = await freshClient.refund(url);
          expect(freshRefund.success).toBe(true);
          clientToRefund = undefined;
        } finally {
          if (clientToRefund) {
            try {
              await clientToRefund.refund(url);
            } catch {
              // Preserve the original failure if best-effort cleanup is not possible.
            }
          }
        }
      });
    } finally {
      await Promise.all(
        storageDirectories.map(directory => rm(directory, { recursive: true, force: true })),
      );
    }
  }, 300_000);
});

describe("createX402Server E2E Tests", () => {
  it("provisions a receiver wallet and exposes EVM and Solana addresses", async () => {
    const server = await createX402Server({
      routes: {
        "GET /report": { price: "$0.001", description: "test route" },
      },
    });

    expect(server.payToEvmAddress).toMatch(/^0x[0-9a-fA-F]{40}$/);
    expect(server.payToSvmAddress).toBeTruthy();
    expect(typeof server.payToSvmAddress).toBe("string");
    expect(server.payToSvmAddress?.length).toBeGreaterThan(0);
  }, 180_000);

  it("accepts payToConfig: { type: 'address' } without wallet provisioning", async () => {
    const EVM_ADDR = "0x0000000000000000000000000000000000000001" as `0x${string}`;
    const SOL_ADDR = "3KzDtddx4i53FBkvCzuDmRbaMozTZoJBb1TToWhz3JfE";

    const server = await createX402Server({
      routes: { "GET /report": { price: "$0.001", networks: ["eip155:8453"] } },
      payToConfig: { type: "address", evm: EVM_ADDR, solana: SOL_ADDR },
    });

    expect(server.payToEvmAddress).toBe(EVM_ADDR);
    expect(server.payToSvmAddress).toBe(SOL_ADDR);
  }, 60_000);

  it("routes are populated with payTo addresses and CDP extensions after create()", async () => {
    const server = await createX402Server({
      routes: {
        "GET /report": {
          price: "$0.001",
          description: "E2E route",
          networks: [X402_BASE_SEPOLIA_CAIP2],
        },
      },
    });

    const routes = server.routes as Record<
      string,
      {
        accepts:
          | Array<{ payTo: string; network: string; scheme: string }>
          | { payTo: string; network: string; scheme: string };
        extensions?: Record<string, unknown>;
      }
    >;

    const routeConfig = routes["GET /report"];
    expect(routeConfig).toBeDefined();

    const accepts = Array.isArray(routeConfig.accepts)
      ? routeConfig.accepts
      : [routeConfig.accepts];
    const evmAccept = accepts.find(a => a.network.startsWith("eip155:"));
    expect(evmAccept).toBeDefined();
    expect(evmAccept!.payTo).toBe(server.payToEvmAddress);
    expect(evmAccept!.scheme).toBe("exact");

    expect(routeConfig.extensions).toBeDefined();
    expect(routeConfig.extensions!["eip2612GasSponsoring"]).toBeDefined();
    expect(routeConfig.extensions!["bazaar"]).toBeDefined();
  }, 180_000);
});

// ─── upto round-trip E2E Tests ─────────────────────────────────────────────

async function expectSvmUptoRoundTrip(): Promise<void> {
  await ensureX402DefaultSvmPayerFunded();

  const x402Server = await createX402Server({
    routes: {
      "GET /ping": {
        price: "$0.001",
        scheme: "upto",
        description: "Solana upto round-trip e2e test",
        networks: [X402_SOLANA_DEVNET_CAIP2],
        extensions: { bazaar: null },
      },
    },
  });

  expect(x402Server.payToSvmAddress).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
  expect(x402Server.payToEvmAddress).toBeUndefined();

  const httpServer = createX402HttpTestServer(x402Server, async () => ({
    status: 200,
    body: { pong: true },
  }));

  await withServedUrl(httpServer, "/ping", async url => {
    const client = new CdpX402Client({
      environment: "development",
      networkSchemes: [{ network: "solana-devnet", scheme: { upto: true } }],
    });
    const fetchWithPayment = wrapFetchWithPayment(globalThis.fetch, client);
    const response = await fetchWithPayment(url);

    expect(response.status).toBe(200);
    expect(response.headers.get("payment-response")).toBeTruthy();
    const body = (await response.json()) as { pong: boolean };
    expect(body.pong).toBe(true);
  });
}

describe("createX402Server upto + CdpX402Client round-trip E2E Tests", () => {
  it("CdpX402Client pays X402Server (upto), server verifies+settles via CDP facilitator, client gets 200 + PAYMENT-RESPONSE", async () => {
    await ensureX402DefaultEvmPayerFunded();
    // Server: X402Server with a upto route (max $0.001, settle full amount).
    const x402Server = await createX402Server({
      routes: {
        "GET /ping": {
          price: "$0.001",
          scheme: "upto",
          description: "upto round-trip e2e test",
          networks: [X402_BASE_SEPOLIA_CAIP2],
          extensions: { bazaar: null },
        },
      },
    });

    expect(x402Server.payToEvmAddress).toMatch(/^0x[0-9a-fA-F]{40}$/);

    const httpServer = createX402HttpTestServer(x402Server, async () => ({
      status: 200,
      body: { pong: true },
    }));

    await withServedUrl(httpServer, "/ping", async url => {
      const client = new CdpX402Client({ environment: "development" });
      const fetchWithPayment = wrapFetchWithPayment(globalThis.fetch, client);
      const response = await fetchWithPayment(url);

      expect(response.status).toBe(200);
      expect(response.headers.get("payment-response")).toBeTruthy();
      const body = (await response.json()) as { pong: boolean };
      expect(body.pong).toBe(true);
    });
  }, 300_000);

  it("CDP facilitator advertises a delegated receiverAuthorizer for upto on Solana devnet", async () => {
    const facilitator = createCdpFacilitatorClient();
    const supported = await facilitator.getSupported();

    const uptoSolanaKind = supported.kinds.find(
      kind => kind.scheme === "upto" && String(kind.network) === X402_SOLANA_DEVNET_CAIP2,
    );
    expect(uptoSolanaKind).toBeDefined();

    const receiverAuthorizer = uptoSolanaKind!.extra?.receiverAuthorizer;
    expect(typeof receiverAuthorizer).toBe("string");
    expect(receiverAuthorizer).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
  }, 60_000);

  it("serves a 402 on a default-network upto route covering both Base Sepolia and Solana devnet", async () => {
    const server = await createX402Server({
      routes: {
        "GET /ping": { price: "$0.001", scheme: "upto", extensions: { bazaar: null } },
      },
      environment: "development",
    });

    const httpServer = createX402HttpTestServer(server, async () => ({
      status: 200,
      body: { pong: true },
    }));

    await withServedUrl(httpServer, "/ping", async url => {
      const response = await fetch(url);
      expect(response.status).toBe(402);

      const header = response.headers.get("payment-required");
      expect(header).toBeTruthy();
      const challenge = JSON.parse(Buffer.from(header!, "base64").toString("utf8")) as {
        accepts: Array<{ network: string; extra?: Record<string, unknown> }>;
      };

      const networks = challenge.accepts.map(a => a.network);
      expect(networks).toContain(X402_BASE_SEPOLIA_CAIP2);
      expect(networks).toContain(X402_SOLANA_DEVNET_CAIP2);

      const svmAccept = challenge.accepts.find(a => a.network === X402_SOLANA_DEVNET_CAIP2)!;
      expect(typeof svmAccept.extra?.receiverAuthorizer).toBe("string");
    });
  }, 120_000);

  it("settles Solana devnet upto through the delegated facilitator authorizer", async () => {
    await expectSvmUptoRoundTrip();
  }, 300_000);
});

/**
 * Spins up a bare HTTP server that hand-builds an auth-capture `PaymentRequired`,
 * mirroring the Express example's `/auth-capture-mock` route. No facilitator or
 * resource server settles `auth-capture` yet, so this only proves `CdpX402Client`
 * can sign and send a valid payload — the mock decodes the `PAYMENT-SIGNATURE`
 * header and responds 501 instead of settling.
 *
 * @param run - Callback invoked with the mock resource's URL.
 * @returns The value returned by `run`, alongside the decoded payload the mock received.
 */
async function withLocalAuthCaptureMockResource<T>(
  run: (url: string) => Promise<T>,
): Promise<{ result: T; paymentPayload: PaymentPayload }> {
  let paymentPayload: PaymentPayload | undefined;

  const httpServer = createHttpServer((req: IncomingMessage, res: ServerResponse) => {
    const header = req.headers["payment-signature"];
    if (typeof header === "string" && header.length > 0) {
      paymentPayload = decodePaymentSignatureHeader(header) as PaymentPayload;
      res.writeHead(501, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "auth-capture has no server/facilitator support yet." }));
      return;
    }

    const nowSeconds = Math.floor(Date.now() / 1000);
    const paymentRequired = {
      x402Version: 2,
      resource: { url: "http://localhost/auth-capture-mock", mimeType: "application/json" },
      accepts: [
        {
          scheme: "auth-capture",
          network: X402_BASE_SEPOLIA_CAIP2,
          asset: X402_BASE_SEPOLIA_USDC,
          amount: "10000",
          payTo: X402_EVM_PAY_TO,
          maxTimeoutSeconds: 300,
          extra: {
            captureAuthorizer: X402_EVM_PAY_TO,
            feeRecipient: X402_EVM_PAY_TO,
            captureDeadline: nowSeconds + 3600,
            refundDeadline: nowSeconds + 7200,
            minFeeBps: 0,
            maxFeeBps: 0,
            name: "USDC",
            version: "2",
          },
        },
      ],
    };

    res.writeHead(402, {
      "Content-Type": "application/json",
      "PAYMENT-REQUIRED": Buffer.from(JSON.stringify(paymentRequired)).toString("base64"),
    });
    res.end(JSON.stringify(paymentRequired));
  });

  try {
    const url = await new Promise<string>((resolve, reject) => {
      httpServer.on("error", reject);
      httpServer.listen(0, () => {
        const addr = httpServer.address() as { port: number } | null;
        if (!addr) {
          reject(new Error("failed to bind local auth-capture mock server"));
          return;
        }
        resolve(`http://localhost:${addr.port}/auth-capture-mock`);
      });
    });
    const result = await run(url);
    return { result, paymentPayload: paymentPayload! };
  } finally {
    httpServer.close();
  }
}

describe("CdpX402Client auth-capture signing E2E Tests", () => {
  it("signs and sends an auth-capture payload a mock resource server accepts (no facilitator settlement yet)", async () => {
    await ensureX402DefaultEvmPayerFunded();
    const client = new CdpX402Client({ environment: "development" });
    const { result: response, paymentPayload } = await withLocalAuthCaptureMockResource(url => {
      const fetchWithPayment = wrapFetchWithPayment(globalThis.fetch, client);
      return fetchWithPayment(url);
    });

    expect(response.status).toBe(501);

    // Decode and validate the payload itself, not just that some header arrived.
    expect(paymentPayload.accepted.scheme).toBe("auth-capture");
    const { evmAddress } = await client.getAddresses();
    const payload = paymentPayload.payload as {
      authorization: { from: string; to: string; value: string; nonce: string };
      signature: string;
    };
    expect(payload.authorization.from.toLowerCase()).toBe(evmAddress.toLowerCase());
    expect(payload.authorization.value).toBe("10000");
    expect(payload.signature).toMatch(/^0x[0-9a-fA-F]{130}$/);
  }, 60_000);
});
