/*
 * Pure CDP-account-to-x402-signer adapters.
 */

import {
  address as toSolanaAddress,
  getBase58Encoder,
  getTransactionEncoder,
  getTransactionVersionDecoder,
} from "@solana/kit";

import { CHAIN_ID_TO_CDP_NETWORK } from "./constants.js";

import type { EvmAccount } from "../accounts/evm/types.js";
import type { SignTypedDataOptions } from "../client/evm/evm.types.js";
import type { SignMessageOptions } from "../client/solana/solana.types.js";
import type { SignatureBytes, SignatureDictionary } from "@solana/kit";
import type { ClientEvmSigner } from "@x402/evm";
import type { BatchClientSigner } from "@x402/svm/batch-settlement/client";
import type { Address, Hex } from "viem";

/**
 * The subset of a CDP EVM server account (EOA) required to sign x402 payments.
 * Derived from the SDK's {@link EvmAccount} type so the adapter stays in sync
 * with the real account surface.
 */
export type CdpEvmAccount = Pick<EvmAccount, "address" | "signTypedData"> & {
  signTransaction?: EvmAccount["signTransaction"] | NonNullable<ClientEvmSigner["signTransaction"]>;
} & Partial<Pick<ClientEvmSigner, "readContract" | "getTransactionCount" | "estimateFeesPerGas">>;

/**
 * Converts a CDP EVM server account (EOA) into an x402-compatible signer.
 *
 * @param account - A CDP EVM account from `cdpClient.evm.getOrCreateAccount()`
 * @returns A `ClientEvmSigner` compatible with `@x402/evm`'s `registerExactEvmScheme`
 */
export function fromCdpEvmAccount(account: CdpEvmAccount): ClientEvmSigner {
  /*
   * Inline the `@x402/evm` `toClientEvmSigner` shape so this module has no
   * static value import from the optional peer. Bundlers follow the dynamic
   * import of this file from `signX402Payment` and fail when `@x402/evm` is
   * not installed.
   */
  const signer: ClientEvmSigner = {
    address: account.address,
    signTypedData: msg => account.signTypedData(msg),
  };
  if (typeof account.readContract === "function") {
    const readContract = account.readContract.bind(account);
    signer.readContract = args => readContract(args);
  }
  if (typeof account.signTransaction === "function") {
    const signTransaction = account.signTransaction.bind(account);
    signer.signTransaction = args => signTransaction({ ...args, type: "eip1559" as const });
  }
  if (typeof account.getTransactionCount === "function") {
    const getTransactionCount = account.getTransactionCount.bind(account);
    signer.getTransactionCount = args => getTransactionCount(args);
  }
  if (typeof account.estimateFeesPerGas === "function") {
    const estimateFeesPerGas = account.estimateFeesPerGas.bind(account);
    signer.estimateFeesPerGas = () => estimateFeesPerGas();
  }
  return signer;
}

// ─── Smart Contract Wallet Adapter ────────────────────────────────────────────

/**
 * The subset of a CDP Smart Account (EvmSmartAccount) required to sign x402
 * payments. Its `signTypedData` mirrors the SDK smart-account signature, which
 * requires a `network` derived from the EIP-712 domain's `chainId`.
 */
export interface CdpSmartAccount {
  address: Address;
  signTypedData(options: Omit<SignTypedDataOptions, "address"> & { network: string }): Promise<Hex>;
}

/**
 * Resolves a CDP SDK network name from an EIP-712 domain chain ID.
 *
 * @param chainId - The EIP-712 domain chain ID to resolve.
 * @throws {Error} If the chain ID is undefined or not supported.
 * @returns The CDP SDK network name (e.g. `"base-sepolia"`).
 */
export function resolveNetworkFromChainId(chainId: number | undefined): string {
  if (chainId === undefined) {
    throw new Error(
      "Cannot derive CDP network: domain.chainId is missing from the typed data. " +
        "EIP-712 domain must include chainId when using a Smart Contract Wallet.",
    );
  }
  const network = CHAIN_ID_TO_CDP_NETWORK[chainId];
  if (!network) {
    throw new Error(
      `Unsupported chainId ${chainId} for CDP Smart Contract Wallet. ` +
        `Supported networks: ${Object.values(CHAIN_ID_TO_CDP_NETWORK).join(", ")}`,
    );
  }
  return network;
}

/**
 * Converts a CDP Smart Account (EvmSmartAccount) into an x402-compatible signer.
 *
 * CDP Smart Accounts differ from EOAs in that their `signTypedData` requires a
 * `network` parameter. This adapter derives the network automatically from the
 * EIP-712 domain's `chainId`.
 *
 * @param account - A CDP Smart Account from `cdpClient.evm.getOrCreateSmartAccount()`
 * @returns A `ClientEvmSigner` compatible with `@x402/evm`'s `registerExactEvmScheme`
 */
export function fromCdpSmartWallet(account: CdpSmartAccount): ClientEvmSigner {
  return {
    address: account.address,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async signTypedData({ domain, types, primaryType, message }: any): Promise<Hex> {
      const chainId = domain?.chainId as number | undefined;
      const network = resolveNetworkFromChainId(chainId);
      return account.signTypedData({ domain, types, primaryType, message, network });
    },
  };
}

// ─── Solana Account Adapter ───────────────────────────────────────────────────

/**
 * Minimal interface for a CDP Solana account.
 * Matches the relevant methods from CdpClient's SolanaAccount.
 */
export interface CdpSolanaAccount {
  address: string;
  signTransaction(options: { transaction: string }): Promise<{ signedTransaction: string }>;
}

/** A CDP Solana account with message signing, required for batch-settlement vouchers. */
export type CdpSolanaBatchAccount = CdpSolanaAccount & {
  signMessage(options: Pick<SignMessageOptions, "message" | "encoding">): Promise<{
    /** Base58-encoded Ed25519 signature. */
    signature: string;
  }>;
};

/** A Solana signer that signs both transactions and arbitrary messages. */
export type CdpSvmSigner = BatchClientSigner;

type ShortVecLength = {
  value: number;
  bytesRead: number;
};

/**
 * Decodes a Solana short-vector length prefix from the start of a byte array.
 *
 * @param bytes - Raw transaction bytes to decode.
 * @returns Decoded length value and number of bytes consumed.
 */
function decodeShortVecLength(bytes: Uint8Array): ShortVecLength {
  let value = 0;
  let shift = 0;
  let bytesRead = 0;
  while (bytesRead < bytes.length) {
    const byte = bytes[bytesRead]!;
    value |= (byte & 0x7f) << shift;
    bytesRead += 1;
    if ((byte & 0x80) === 0) {
      return { value, bytesRead };
    }
    shift += 7;
  }
  throw new Error("Invalid Solana transaction wire format: truncated shortvec length.");
}

/**
 * Finds the index of a signer in a compiled Solana transaction's signatures map.
 *
 * @param transaction - Compiled Solana transaction object.
 * @param signerAddress - Base58 signer address to locate.
 * @returns The zero-based index of the signer in the signatures array.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function resolveSignerIndex(transaction: any, signerAddress: string): number {
  const signatures = transaction?.signatures;
  if (signatures && typeof signatures === "object") {
    const signerOrder = Object.keys(signatures);
    const index = signerOrder.indexOf(signerAddress);
    if (index >= 0) return index;
  }
  throw new Error(
    `Unable to locate signer "${signerAddress}" in transaction signatures. ` +
      "Expected transaction.signatures to contain the signer address.",
  );
}

/**
 * Locates a signer's 64-byte signature in a signed Solana transaction's wire bytes.
 *
 * Legacy and version-0 transactions put a shortvec-prefixed signature list before the message.
 * Version-1 transactions put the message first and append exactly one signature per required
 * signer, with no length prefix.
 *
 * @param signedBytes - Wire bytes of the signed transaction.
 * @param messageBytes - Message bytes of the transaction that was sent for signing.
 * @param signerIndex - Zero-based index of the signer among the required signers.
 * @param signerCount - Number of required signers.
 * @returns The signer's signature bytes.
 */
function extractSignature(
  signedBytes: Uint8Array,
  messageBytes: Uint8Array,
  signerIndex: number,
  signerCount: number,
): Uint8Array {
  let signatureOffset: number;
  if (messageBytes.length > 0 && getTransactionVersionDecoder().decode(messageBytes) === 1) {
    signatureOffset = signedBytes.length - (signerCount - signerIndex) * 64;
    if (signedBytes.length < messageBytes.length + signerCount * 64 || signatureOffset < 0) {
      throw new Error(
        "Invalid Solana transaction wire format: signed transaction is missing signature bytes.",
      );
    }
  } else {
    const { value: signatureCount, bytesRead: signatureSectionOffset } =
      decodeShortVecLength(signedBytes);
    if (signerIndex >= signatureCount) {
      throw new Error(
        `Signer index ${signerIndex} is out of bounds for ${signatureCount} signatures.`,
      );
    }
    signatureOffset = signatureSectionOffset + signerIndex * 64;
  }
  const signatureEnd = signatureOffset + 64;
  if (signatureEnd > signedBytes.length) {
    throw new Error(
      "Invalid Solana transaction wire format: signed transaction is missing signature bytes.",
    );
  }
  return new Uint8Array(signedBytes.slice(signatureOffset, signatureEnd));
}

/**
 * Converts a CDP Solana account into an x402-compatible `TransactionSigner`.
 *
 * Handles the translation between CDP's base64-encoded transaction strings and
 * `@solana/kit`'s compiled transaction objects. Message signing sends the raw
 * bytes as base64 and decodes CDP's base58 signature, which is what
 * `batch-settlement` needs to sign vouchers.
 *
 * @param account - A CDP Solana account from `cdpClient.solana.getOrCreateAccount()`
 * @returns A signer compatible with `@x402/svm`'s `registerExactSvmScheme` and `BatchSvmScheme`
 */
export function cdpSolanaAccountToSvmSigner(account: CdpSolanaAccount): CdpSvmSigner {
  const signerAddress = toSolanaAddress(account.address);
  const signerAddressKey = signerAddress as string;
  const encoder = getTransactionEncoder();
  const base58Encoder = getBase58Encoder();

  return {
    address: signerAddress,
    async signMessages(messages) {
      const accountWithMessageSigning = account as Partial<CdpSolanaBatchAccount>;
      const signMessage = accountWithMessageSigning.signMessage;
      if (typeof signMessage !== "function") {
        throw new Error("Batch-settlement requires an account with signMessage support.");
      }
      return Promise.all(
        messages.map(async message => {
          const { signature } = await signMessage.call(account, {
            message: Buffer.from(message.content).toString("base64"),
            encoding: "base64",
          });
          return Object.freeze({
            [signerAddressKey]: base58Encoder.encode(signature) as SignatureBytes,
          }) as SignatureDictionary;
        }),
      );
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async signTransactions(transactions: readonly any[]): Promise<readonly any[]> {
      const results = [];
      for (const transaction of transactions) {
        const signerIndex = resolveSignerIndex(transaction, signerAddressKey);
        const encodedBytes = encoder.encode(transaction);
        const base64Transaction = Buffer.from(encodedBytes).toString("base64");
        const { signedTransaction } = await account.signTransaction({
          transaction: base64Transaction,
        });
        const signedBytes = new Uint8Array(Buffer.from(signedTransaction, "base64"));
        const signature = extractSignature(
          signedBytes,
          new Uint8Array(transaction.messageBytes),
          signerIndex,
          Object.keys(transaction.signatures).length,
        );
        results.push({ [signerAddressKey]: signature });
      }
      return results;
    },
  } as CdpSvmSigner;
}
