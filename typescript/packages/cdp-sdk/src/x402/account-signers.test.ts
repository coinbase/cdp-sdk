import { getBase58Decoder, getTransactionEncoder } from "@solana/kit";
import { describe, expect, it, vi } from "vitest";

import {
  cdpSolanaAccountToSvmSigner,
  fromCdpEvmAccount,
  fromCdpSmartWallet,
  resolveNetworkFromChainId,
} from "./account-signers.js";

import type { CdpSolanaAccount, CdpSolanaBatchAccount } from "./account-signers.js";

/**
 * Narrows the SVM signer (a `TransactionSigner` union) to the partial-signer
 * shape the CDP adapter actually returns, so tests can call `signTransactions`.
 */
type SvmPartialSigner = {
  signTransactions: (
    transactions: readonly unknown[],
  ) => Promise<readonly Record<string, Uint8Array>[]>;
};

/**
 * Builds the CDP SVM signer and narrows it for assertions.
 *
 * @param account - The CDP Solana account stub.
 * @returns The signer narrowed to its partial-signer shape.
 */
function toSvmPartialSigner(account: CdpSolanaAccount): SvmPartialSigner {
  return cdpSolanaAccountToSvmSigner({
    signMessage: vi.fn(),
    ...account,
  }) as unknown as SvmPartialSigner;
}

type SvmMessageSigner = {
  signMessages: (
    messages: readonly { content: Uint8Array; signatures: Record<string, unknown> }[],
  ) => Promise<readonly Record<string, Uint8Array>[]>;
};

// Valid base58 Solana addresses (so `address()` from @solana/kit accepts them).
const SIGNER_ADDRESS = "So11111111111111111111111111111111111111112";
const OTHER_ADDRESS = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";

const MESSAGE_BYTES = new Uint8Array([1, 2, 3, 4, 5]);

/**
 * Encodes a transaction into the Solana wire format using the same encoder the
 * adapter uses, so tests exercise the real shortvec + signature layout.
 *
 * @param signatures - Ordered map of signer address to signature (or null when unsigned).
 * @returns Base64-encoded signed transaction string, as CDP would return it.
 */
function encodeSignedTransaction(signatures: Record<string, Uint8Array | null>): string {
  const encoded = getTransactionEncoder().encode({
    messageBytes: MESSAGE_BYTES as never,
    signatures: signatures as never,
  });
  return Buffer.from(encoded).toString("base64");
}

describe("resolveNetworkFromChainId", () => {
  it("resolves world mainnet and world sepolia chain IDs", () => {
    expect(resolveNetworkFromChainId(480)).toBe("world");
    expect(resolveNetworkFromChainId(4801)).toBe("world-sepolia");
  });
});

describe("cdpSolanaAccountToSvmSigner", () => {
  it("extracts the signer's signature from a CDP-signed transaction at a non-zero index", async () => {
    const knownSignature = new Uint8Array(64).fill(7);
    const signedTransaction = encodeSignedTransaction({
      [OTHER_ADDRESS]: null,
      [SIGNER_ADDRESS]: knownSignature,
    });
    const signTransaction = vi.fn().mockResolvedValue({ signedTransaction });
    const account = { address: SIGNER_ADDRESS, signTransaction };

    const signer = toSvmPartialSigner(account);
    const [signatureDictionary] = await signer.signTransactions([
      {
        messageBytes: MESSAGE_BYTES as never,
        signatures: { [OTHER_ADDRESS]: null, [SIGNER_ADDRESS]: null } as never,
      },
    ]);

    expect(new Uint8Array(signatureDictionary[SIGNER_ADDRESS])).toEqual(knownSignature);
  });

  it("extracts the signer's signature from a message-first (version 1) signed transaction", async () => {
    // Version-1 messages start with 0x81 followed by the required-signature count; the wire
    // format appends the signatures after the message, without a length prefix.
    const v1MessageBytes = new Uint8Array([0x81, 2, 0, 9, 9, 9, 9]);
    const knownSignature = new Uint8Array(64).fill(5);
    const signedTransaction = Buffer.from(
      getTransactionEncoder().encode({
        messageBytes: v1MessageBytes as never,
        signatures: {
          [OTHER_ADDRESS]: new Uint8Array(64).fill(1),
          [SIGNER_ADDRESS]: knownSignature,
        } as never,
      }),
    ).toString("base64");
    const signTransaction = vi.fn().mockResolvedValue({ signedTransaction });

    const signer = toSvmPartialSigner({ address: SIGNER_ADDRESS, signTransaction });
    const [signatureDictionary] = await signer.signTransactions([
      {
        messageBytes: v1MessageBytes as never,
        signatures: { [OTHER_ADDRESS]: null, [SIGNER_ADDRESS]: null } as never,
      },
    ]);

    expect(new Uint8Array(signatureDictionary[SIGNER_ADDRESS])).toEqual(knownSignature);
  });

  it("throws when a signed version-1 transaction is missing signature bytes", async () => {
    const v1MessageBytes = new Uint8Array([0x81, 1, 0, 9]);
    const signTransaction = vi.fn().mockResolvedValue({
      signedTransaction: Buffer.from(v1MessageBytes).toString("base64"),
    });

    const signer = toSvmPartialSigner({ address: SIGNER_ADDRESS, signTransaction });

    await expect(
      signer.signTransactions([
        { messageBytes: v1MessageBytes as never, signatures: { [SIGNER_ADDRESS]: null } as never },
      ]),
    ).rejects.toThrow("missing signature bytes");
  });

  it("sends the re-encoded unsigned transaction to CDP for signing", async () => {
    const unsignedSignatures = { [OTHER_ADDRESS]: null, [SIGNER_ADDRESS]: null };
    const expectedBase64 = encodeSignedTransaction(unsignedSignatures);
    const signTransaction = vi.fn().mockResolvedValue({
      signedTransaction: encodeSignedTransaction({
        [OTHER_ADDRESS]: null,
        [SIGNER_ADDRESS]: new Uint8Array(64).fill(9),
      }),
    });
    const account = { address: SIGNER_ADDRESS, signTransaction };

    const signer = toSvmPartialSigner(account);
    await signer.signTransactions([
      { messageBytes: MESSAGE_BYTES as never, signatures: unsignedSignatures as never },
    ]);

    expect(signTransaction).toHaveBeenCalledWith({ transaction: expectedBase64 });
  });

  it("throws when the signer is not present in the transaction signatures", async () => {
    const signTransaction = vi.fn();
    const account = { address: SIGNER_ADDRESS, signTransaction };

    const signer = toSvmPartialSigner(account);

    await expect(
      signer.signTransactions([
        { messageBytes: MESSAGE_BYTES as never, signatures: { [OTHER_ADDRESS]: null } as never },
      ]),
    ).rejects.toThrow(`Unable to locate signer "${SIGNER_ADDRESS}"`);
    expect(signTransaction).not.toHaveBeenCalled();
  });

  it("throws when the signed transaction has fewer signatures than the signer index", async () => {
    // Signer is at index 1 in the input, but CDP returns a single-signature transaction.
    const signedTransaction = encodeSignedTransaction({
      [OTHER_ADDRESS]: new Uint8Array(64).fill(1),
    });
    const signTransaction = vi.fn().mockResolvedValue({ signedTransaction });
    const account = { address: SIGNER_ADDRESS, signTransaction };

    const signer = toSvmPartialSigner(account);

    await expect(
      signer.signTransactions([
        {
          messageBytes: MESSAGE_BYTES as never,
          signatures: { [OTHER_ADDRESS]: null, [SIGNER_ADDRESS]: null } as never,
        },
      ]),
    ).rejects.toThrow("is out of bounds for 1 signatures");
  });

  describe("signMessages", () => {
    const signatureBytes = new Uint8Array(64).fill(3);
    const toMessageSigner = (
      account: CdpSolanaAccount & Partial<Pick<CdpSolanaBatchAccount, "signMessage">>,
    ) => cdpSolanaAccountToSvmSigner(account) as unknown as SvmMessageSigner;

    it("sends each message as base64 and returns the base58 signature keyed by the signer address", async () => {
      const content = new Uint8Array([0, 255, 16, 32]);
      const signMessage = vi
        .fn()
        .mockResolvedValue({ signature: getBase58Decoder().decode(signatureBytes) });
      const signer = toMessageSigner({
        address: SIGNER_ADDRESS,
        signTransaction: vi.fn(),
        signMessage,
      });

      const [dictionary] = await signer.signMessages([{ content, signatures: {} }]);

      expect(signMessage).toHaveBeenCalledWith({
        message: Buffer.from(content).toString("base64"),
        encoding: "base64",
      });
      expect(Object.keys(dictionary)).toEqual([SIGNER_ADDRESS]);
      expect(new Uint8Array(dictionary[SIGNER_ADDRESS])).toEqual(signatureBytes);
    });

    it("signs messages in order, one CDP call per message", async () => {
      const signMessage = vi
        .fn()
        .mockResolvedValue({ signature: getBase58Decoder().decode(signatureBytes) });
      const signer = toMessageSigner({
        address: SIGNER_ADDRESS,
        signTransaction: vi.fn(),
        signMessage,
      });

      const results = await signer.signMessages([
        { content: new Uint8Array([1]), signatures: {} },
        { content: new Uint8Array([2]), signatures: {} },
      ]);

      expect(results).toHaveLength(2);
      expect(signMessage.mock.calls.map(([options]) => options.message)).toEqual(["AQ==", "Ag=="]);
    });

    it("rejects without returning a partial result when CDP fails to sign", async () => {
      const signMessage = vi.fn().mockRejectedValue(new Error("signing unavailable"));
      const signer = toMessageSigner({
        address: SIGNER_ADDRESS,
        signTransaction: vi.fn(),
        signMessage,
      });

      await expect(
        signer.signMessages([{ content: new Uint8Array([1]), signatures: {} }]),
      ).rejects.toThrow("signing unavailable");
    });

    it("rejects batch signing when the account lacks signMessage", async () => {
      const signer = toMessageSigner({
        address: SIGNER_ADDRESS,
        signTransaction: vi.fn(),
      });

      await expect(
        signer.signMessages([{ content: new Uint8Array([1]), signatures: {} }]),
      ).rejects.toThrow("Batch-settlement requires an account with signMessage support.");
    });
  });
});

describe("fromCdpEvmAccount", () => {
  it("returns a ClientEvmSigner shape without importing @x402/evm at runtime", async () => {
    const signTypedData = vi.fn(async () => "0xsig" as const);
    const signer = fromCdpEvmAccount({
      address: "0x1111111111111111111111111111111111111111",
      signTypedData,
    });

    expect(signer.address).toBe("0x1111111111111111111111111111111111111111");
    expect(signer.readContract).toBeUndefined();
    expect(signer.signTransaction).toBeUndefined();
    expect(signer.getTransactionCount).toBeUndefined();
    expect(signer.estimateFeesPerGas).toBeUndefined();

    const payload = {
      domain: {},
      types: {},
      primaryType: "Mail",
      message: {},
    };
    await expect(signer.signTypedData(payload)).resolves.toBe("0xsig");
    expect(signTypedData).toHaveBeenCalledWith(payload);
  });

  it("forwards optional signer capabilities with preserved this binding when present", async () => {
    const account = {
      address: "0x1111111111111111111111111111111111111111" as const,
      tag: "bound",
      signTypedData: vi.fn(async () => "0xtyped" as const),
      async readContract(args: {
        address: `0x${string}`;
        abi: readonly unknown[];
        functionName: string;
      }) {
        return `${this.tag}:${args.functionName}`;
      },
      async signTransaction(args: {
        to?: `0x${string}` | null;
        data?: `0x${string}`;
        nonce?: number;
        gas?: bigint;
        maxFeePerGas?: bigint;
        maxPriorityFeePerGas?: bigint;
        chainId?: number;
        type?: string;
      }) {
        return `0x${this.tag}:${args.type}:${args.nonce}` as `0x${string}`;
      },
      async getTransactionCount() {
        return this.tag === "bound" ? 7 : 0;
      },
      async estimateFeesPerGas() {
        return {
          maxFeePerGas: this.tag === "bound" ? 2n : 0n,
          maxPriorityFeePerGas: 1n,
        };
      },
    };

    const signer = fromCdpEvmAccount(account);
    await expect(
      signer.readContract!({
        address: "0x1111111111111111111111111111111111111111",
        abi: [],
        functionName: "balanceOf",
      }),
    ).resolves.toBe("bound:balanceOf");
    await expect(
      signer.signTransaction!({
        to: "0x2222222222222222222222222222222222222222",
        data: "0x",
        nonce: 3,
        gas: 21_000n,
        maxFeePerGas: 2n,
        maxPriorityFeePerGas: 1n,
        chainId: 8453,
      }),
    ).resolves.toBe("0xbound:eip1559:3");
    await expect(signer.getTransactionCount!({ address: account.address })).resolves.toBe(7);
    await expect(signer.estimateFeesPerGas!()).resolves.toEqual({
      maxFeePerGas: 2n,
      maxPriorityFeePerGas: 1n,
    });
  });
});

describe("fromCdpSmartWallet", () => {
  it("derives network from domain.chainId when signing", async () => {
    const signTypedData = vi.fn(async () => "0xsig" as const);
    const signer = fromCdpSmartWallet({
      address: "0x2222222222222222222222222222222222222222",
      signTypedData,
    });

    expect(signer.address).toBe("0x2222222222222222222222222222222222222222");
    await expect(
      signer.signTypedData({
        domain: { chainId: 8453 },
        types: {},
        primaryType: "Mail",
        message: {},
      }),
    ).resolves.toBe("0xsig");
    expect(signTypedData).toHaveBeenCalledWith(expect.objectContaining({ network: "base" }));
  });

  it("throws when domain.chainId is missing", async () => {
    const signer = fromCdpSmartWallet({
      address: "0x2222222222222222222222222222222222222222",
      signTypedData: vi.fn(),
    });

    await expect(
      signer.signTypedData({
        domain: {},
        types: {},
        primaryType: "Mail",
        message: {},
      }),
    ).rejects.toThrow("domain.chainId is missing");
  });
});
