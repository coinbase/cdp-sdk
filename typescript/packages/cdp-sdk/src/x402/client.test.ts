import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PaymentPayload, PaymentRequired } from "@x402/core/types";

// ─── Hoisted mocks (shared between vi.mock factories and test assertions) ─────

const {
  mockCreatePaymentPayload,
  mockRegister,
  mockRegisterV1,
  mockRegisterPolicy,
  mockRegisterExtension,
  mockOnBeforePaymentCreation,
  mockOnAfterPaymentCreation,
  mockOnPaymentCreationFailure,
  mockGetOrCreateAccount,
  mockGetOrCreateSmartAccount,
  mockListSmartAccounts,
  mockGetSmartAccount,
  mockSolanaGetOrCreateAccount,
  mockEvmBatchRefund,
  mockSvmBatchRefund,
  mockSvmBatchCreatePayload,
  MockCdpClient,
  mockFromCdpEvmAccount,
} = vi.hoisted(() => {
  const mockSvmBatchCreatePayload = vi.fn();
  const mockEvmBatchRefund = vi.fn();
  const mockSvmBatchRefund = vi.fn();
  const mockCreatePaymentPayload = vi.fn();
  const mockRegister = vi.fn();
  const mockRegisterV1 = vi.fn();
  const mockRegisterPolicy = vi.fn();
  const mockRegisterExtension = vi.fn().mockReturnThis();
  const mockOnBeforePaymentCreation = vi.fn().mockReturnThis();
  const mockOnAfterPaymentCreation = vi.fn().mockReturnThis();
  const mockOnPaymentCreationFailure = vi.fn().mockReturnThis();
  const mockGetOrCreateAccount = vi.fn();
  const mockGetOrCreateSmartAccount = vi.fn();
  const mockListSmartAccounts = vi.fn();
  const mockGetSmartAccount = vi.fn();
  const mockSolanaGetOrCreateAccount = vi.fn();
  const mockFromCdpEvmAccount = vi.fn().mockImplementation(() => ({
    address: "0xEvm",
    signTypedData: vi.fn(),
  }));

  const mockCdpClientInstance = {
    evm: {
      getOrCreateAccount: mockGetOrCreateAccount,
      getOrCreateSmartAccount: mockGetOrCreateSmartAccount,
      getSmartAccount: mockGetSmartAccount,
      listSmartAccounts: mockListSmartAccounts,
      listTokenBalances: vi.fn().mockResolvedValue({ balances: [], nextPageToken: undefined }),
    },
    solana: {
      getOrCreateAccount: mockSolanaGetOrCreateAccount,
      listTokenBalances: vi.fn().mockResolvedValue({ balances: [], nextPageToken: undefined }),
    },
  };
  const MockCdpClient = vi.fn().mockImplementation(() => mockCdpClientInstance);

  return {
    mockCreatePaymentPayload,
    mockRegister,
    mockRegisterV1,
    mockRegisterPolicy,
    mockRegisterExtension,
    mockOnBeforePaymentCreation,
    mockOnAfterPaymentCreation,
    mockOnPaymentCreationFailure,
    mockGetOrCreateAccount,
    mockGetOrCreateSmartAccount,
    mockListSmartAccounts,
    mockGetSmartAccount,
    mockSolanaGetOrCreateAccount,
    mockFromCdpEvmAccount,
    mockEvmBatchRefund,
    mockSvmBatchRefund,
    mockSvmBatchCreatePayload,
    MockCdpClient,
  };
});

// ─── Module mocks ─────────────────────────────────────────────────────────────

vi.mock("@x402/core/client", () => {
  class MockX402Client {
    spendControls: unknown = {};

    setSpendControls(controls: unknown) {
      this.spendControls = controls;
      return this;
    }

    register(...args: unknown[]) {
      return mockRegister(...args);
    }

    registerV1(...args: unknown[]) {
      return mockRegisterV1(...args);
    }

    registerPolicy(...args: unknown[]) {
      return mockRegisterPolicy(...args);
    }

    registerExtension(...args: unknown[]) {
      return mockRegisterExtension(...args);
    }

    createPaymentPayload(...args: unknown[]) {
      return mockCreatePaymentPayload(...args);
    }

    onBeforePaymentCreation(...args: unknown[]) {
      return mockOnBeforePaymentCreation(...args);
    }

    onAfterPaymentCreation(...args: unknown[]) {
      return mockOnAfterPaymentCreation(...args);
    }

    onPaymentCreationFailure(...args: unknown[]) {
      return mockOnPaymentCreationFailure(...args);
    }

    onPaymentResponse() {
      return this;
    }
  }
  return {
    x402Client: MockX402Client,
    x402HTTPClient: vi.fn().mockImplementation(() => ({})),
  };
});

// `client.ts` registers schemes by constructing these classes directly (not
// via the `registerExact*Scheme` helper functions), so each is mocked as a
// plain constructor whose call args (signer, RPC map) tests can assert on.
vi.mock("@x402/evm/exact/client", () => ({
  ExactEvmScheme: vi.fn().mockImplementation(() => ({})),
}));
vi.mock("@x402/evm/exact/v1/client", () => ({
  ExactEvmSchemeV1: vi.fn().mockImplementation(() => ({})),
}));
vi.mock("@x402/evm/upto/client", () => ({
  UptoEvmScheme: vi.fn().mockImplementation(() => ({})),
}));
vi.mock("@x402/evm/batch-settlement/client", () => ({
  BatchSettlementEvmScheme: vi.fn().mockImplementation(() => ({ refund: mockEvmBatchRefund })),
}));
vi.mock("@x402/svm/batch-settlement/client", () => ({
  BatchSvmScheme: vi.fn().mockImplementation(() => ({
    createPaymentPayload: mockSvmBatchCreatePayload,
    refund: mockSvmBatchRefund,
    marker: "svm-batch",
  })),
}));
vi.mock("@x402/evm/auth-capture/client", () => ({
  AuthCaptureEvmScheme: vi.fn().mockImplementation(() => ({})),
}));
vi.mock("@x402/svm/exact/client", () => ({
  ExactSvmScheme: vi.fn().mockImplementation(() => ({})),
}));
vi.mock("@x402/svm/exact/v1/client", () => ({
  ExactSvmSchemeV1: vi.fn().mockImplementation(() => ({})),
}));
vi.mock("@x402/svm/upto/client", () => ({
  UptoSvmScheme: vi.fn().mockImplementation(() => ({})),
}));

vi.mock("../client/cdp.js", () => ({ CdpClient: MockCdpClient }));

vi.mock("./account-signers.js", () => ({
  fromCdpEvmAccount: mockFromCdpEvmAccount,
  fromCdpSmartWallet: vi.fn().mockReturnValue({ address: "0xScw", signTypedData: vi.fn() }),
  cdpSolanaAccountToSvmSigner: vi.fn().mockReturnValue({ address: "SolMock" }),
}));

// Base/Base Sepolia RPC defaults are resolved via the CDP-authenticated node
// endpoint (see getBaseNodeRpcUrl); mock it so tests don't depend on a live
// CDP client configuration. `constants.ts` and `guardrails/normalize.ts` are
// left unmocked — they're pure lookups over static data and safe to run for real.
vi.mock("../accounts/evm/getBaseNodeRpcUrl.js", () => ({
  getBaseNodeRpcUrl: vi.fn((network: "base" | "base-sepolia") =>
    Promise.resolve(
      network === "base"
        ? "https://api.developer.coinbase.com/rpc/v1/base/mock-token"
        : "https://api.developer.coinbase.com/rpc/v1/base-sepolia/mock-token",
    ),
  ),
}));

// ─── Imports after mocks ──────────────────────────────────────────────────────

import { CdpX402Client } from "./client.js";
import { decodePaymentRequiredHeader, encodePaymentRequiredHeader } from "@x402/core/http";
import { AuthCaptureEvmScheme } from "@x402/evm/auth-capture/client";
import { BatchSettlementEvmScheme } from "@x402/evm/batch-settlement/client";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { ExactEvmSchemeV1 } from "@x402/evm/exact/v1/client";
import { UptoEvmScheme } from "@x402/evm/upto/client";
import { BuilderCodeClientExtension } from "@x402/extensions/builder-code";
import { ExactSvmScheme } from "@x402/svm/exact/client";
import { ExactSvmSchemeV1 } from "@x402/svm/exact/v1/client";
import { BatchSvmScheme } from "@x402/svm/batch-settlement/client";
import { UptoSvmScheme } from "@x402/svm/upto/client";

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const MOCK_EVM_ADDRESS = "0xf00d000000000000000000000000000000000001" as `0x${string}`;
const MOCK_SVM_ADDRESS = "SolanaAddr1111111111111111111111111111111111";
const MOCK_SCW_ADDRESS = "0xscw0000000000000000000000000000000000001" as `0x${string}`;

const mockEvmAccount = { address: MOCK_EVM_ADDRESS, signTypedData: vi.fn() };
const mockSmartAccount = {
  address: MOCK_SCW_ADDRESS,
  owners: ["0xowner"],
  signTypedData: vi.fn(),
};
const mockSvmAccount = {
  address: MOCK_SVM_ADDRESS,
  signTransaction: vi.fn(),
};

const mockPayload: PaymentPayload = {
  x402Version: 2,
  resource: { url: "https://example.com/report" },
  accepted: {
    scheme: "exact",
    network: "eip155:84532",
    asset: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
    amount: "10000",
    payTo: "0x0000000000000000000000000000000000000001",
    maxTimeoutSeconds: 300,
    extra: {},
  },
  payload: { signature: "0xmocksig" },
};

const mockPaymentRequired: PaymentRequired = {
  x402Version: 2,
  resource: { url: "https://example.com/report" },
  accepts: [mockPayload.accepted],
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const ENV_VARS = {
  CDP_API_KEY_ID: "test-api-key-id",
  CDP_API_KEY_SECRET: "test-api-key-secret",
  CDP_WALLET_SECRET: "test-wallet-secret",
};

function setEnv(vars: Record<string, string>) {
  for (const [key, value] of Object.entries(vars)) {
    process.env[key] = value;
  }
}

function clearEnv(keys: string[]) {
  for (const key of keys) {
    delete process.env[key];
  }
}

/**
 * Returns the RPC-by-chain-ID map most recently passed to a mocked scheme
 * constructor (`ExactEvmScheme` / `UptoEvmScheme`), as `client.ts` builds one
 * shared map per network and passes it straight through.
 *
 * @param mockCtor - The mocked scheme constructor to read the last call from.
 * @returns The RPC-by-chain-ID map, or `undefined` if never called.
 */
function lastEvmRpcMap(
  mockCtor: typeof ExactEvmScheme | typeof UptoEvmScheme,
): Record<number, { rpcUrl: string }> | undefined {
  return vi.mocked(mockCtor).mock.calls.at(-1)?.[1] as
    | Record<number, { rpcUrl: string }>
    | undefined;
}

/**
 * Runs the registered builder-code extension over a payload to read back the
 * service codes it attaches — `BuilderCodeClientExtension` keeps them private.
 *
 * @returns The `s` service codes, or undefined if no extension was registered.
 */
async function enrichedServiceCodes(): Promise<string[] | undefined> {
  const extension = mockRegisterExtension.mock.calls.at(-1)?.[0] as
    | BuilderCodeClientExtension
    | undefined;
  if (!extension) return undefined;

  const enriched = await extension.enrichPaymentPayload(mockPayload, mockPaymentRequired);
  return (enriched.extensions?.["builder-code"] as { info: { s: string[] } }).info.s;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("CdpX402Client", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setEnv(ENV_VARS);
    mockGetOrCreateAccount.mockResolvedValue(mockEvmAccount);
    mockSolanaGetOrCreateAccount.mockResolvedValue(mockSvmAccount);
    mockCreatePaymentPayload.mockResolvedValue(mockPayload);
  });

  afterEach(() => {
    clearEnv([
      "CDP_API_KEY_ID",
      "CDP_API_KEY_SECRET",
      "CDP_WALLET_SECRET",
      "CDP_X402_CLIENT_ENVIRONMENT",
    ]);
  });

  describe("constructor", () => {
    it("accepts no arguments — reads credentials from env vars", () => {
      expect(() => new CdpX402Client()).not.toThrow();
    });

    it("accepts explicit config override", () => {
      expect(
        () =>
          new CdpX402Client({
            apiKeyId: "explicit-key",
            apiKeySecret: "explicit-secret",
            walletSecret: "explicit-wallet-secret",
          }),
      ).not.toThrow();
    });

    it("accepts smart wallet config", () => {
      expect(
        () =>
          new CdpX402Client({
            walletConfig: { type: "smart", ownerAccountName: "my-owner" },
          }),
      ).not.toThrow();
    });

    it("disables upstream x402Client's default spend controls", () => {
      // x402Client defaults to `{}`, silently capping every payment at $1.
      const client = new CdpX402Client();
      expect((client as unknown as { spendControls: unknown }).spendControls).toBe(false);
    });
  });

  describe("constructor — missing-spendControls warning", () => {
    const CAP_WARNING = /spendControls not configured/;

    it("warns when spendControls is not configured", () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      new CdpX402Client();

      expect(warnSpy).toHaveBeenCalledWith(expect.stringMatching(CAP_WARNING));
      warnSpy.mockRestore();
    });

    it("does not warn when spendControls is configured", () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      new CdpX402Client({
        spendControls: { maxAmountPerPayment: { atomic: 10_000n } },
      });

      expect(warnSpy).not.toHaveBeenCalledWith(expect.stringMatching(CAP_WARNING));
      warnSpy.mockRestore();
    });
  });

  describe("lazy initialization", () => {
    it("does not call CdpClient until createPaymentPayload is called", async () => {
      const client = new CdpX402Client();
      expect(MockCdpClient).not.toHaveBeenCalled();

      await client.createPaymentPayload(mockPaymentRequired);
      expect(MockCdpClient).toHaveBeenCalledTimes(1);
    });

    it("initializes only once across multiple createPaymentPayload calls", async () => {
      const client = new CdpX402Client();

      await client.createPaymentPayload(mockPaymentRequired);
      await client.createPaymentPayload(mockPaymentRequired);
      await client.createPaymentPayload(mockPaymentRequired);

      expect(MockCdpClient).toHaveBeenCalledTimes(1);
    });

    it("retries initialization after a transient failure", async () => {
      mockSolanaGetOrCreateAccount
        .mockRejectedValueOnce(new Error("transient network error"))
        .mockResolvedValue(mockSvmAccount);

      const client = new CdpX402Client();

      await expect(client.createPaymentPayload(mockPaymentRequired)).rejects.toThrow(
        "transient network error",
      );

      /*
       * `toMatchObject` rather than `toBe`/`toEqual`: every payload now comes
       * back reconciled with the SDK's own service builder code (see the
       * `builderCode` describe block below), so it's no longer the same
       * object as `mockPayload`, nor an exact deep match.
       */
      await expect(client.createPaymentPayload(mockPaymentRequired)).resolves.toMatchObject(
        mockPayload,
      );
      expect(MockCdpClient).toHaveBeenCalledTimes(2);
    });
  });

  describe("scheme registration", () => {
    it("registers exact + upto for Base mainnet by default (production, EOA wallet)", async () => {
      const client = new CdpX402Client();
      await client.createPaymentPayload(mockPaymentRequired);

      expect(mockRegister).toHaveBeenCalledWith("eip155:8453", expect.anything());
      expect(mockRegister).not.toHaveBeenCalledWith("eip155:84532", expect.anything());
      expect(mockRegisterV1).toHaveBeenCalledWith("base", expect.anything());
      expect(mockRegisterV1).not.toHaveBeenCalledWith("base-sepolia", expect.anything());
      expect(ExactEvmScheme).toHaveBeenCalledTimes(1);
      expect(UptoEvmScheme).toHaveBeenCalledTimes(1);
    });

    it("does not register Solana by default — it has no default RPC", async () => {
      const client = new CdpX402Client();
      await client.createPaymentPayload(mockPaymentRequired);

      expect(ExactSvmScheme).not.toHaveBeenCalled();
      expect(ExactSvmSchemeV1).not.toHaveBeenCalled();
      expect(UptoSvmScheme).not.toHaveBeenCalled();
      expect(BatchSvmScheme).not.toHaveBeenCalled();
    });

    it("registers an exact Solana scheme when added via networkSchemes with an rpcUrl", async () => {
      const client = new CdpX402Client({
        networkSchemes: [
          {
            network: "solana",
            rpcUrl: "https://my-solana-rpc.example.com",
            scheme: { exact: true },
          },
        ],
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(ExactSvmScheme).toHaveBeenCalledWith(expect.anything(), {
        rpcUrl: "https://my-solana-rpc.example.com",
      });
      expect(mockRegister).toHaveBeenCalledWith(
        "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
        expect.anything(),
      );
    });

    it("registers an exact Solana scheme added via networkSchemes without an rpcUrl — exact has a public default RPC", async () => {
      const client = new CdpX402Client({
        networkSchemes: [{ network: "solana", scheme: { exact: true } }],
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(ExactSvmScheme).toHaveBeenCalledWith(expect.anything(), {
        rpcUrl: undefined,
      });
      expect(mockRegister).toHaveBeenCalledWith(
        "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
        expect.anything(),
      );
    });

    it("registers the upto scheme for Solana when enabled via networkSchemes", async () => {
      const client = new CdpX402Client({
        networkSchemes: [
          { network: "base", scheme: { upto: false } },
          {
            network: "solana",
            rpcUrl: "https://my-solana-rpc.example.com",
            scheme: { upto: true },
          },
        ],
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(UptoEvmScheme).not.toHaveBeenCalled();
      expect(UptoSvmScheme).toHaveBeenCalledWith(expect.anything(), {
        rpcUrl: "https://my-solana-rpc.example.com",
      });
      expect(mockRegister).toHaveBeenCalledWith(
        "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
        expect.anything(),
      );
    });

    it("does not warn when Solana upto is registered", async () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const client = new CdpX402Client({
        networkSchemes: [{ network: "solana", scheme: { upto: true } }],
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(warnSpy).not.toHaveBeenCalledWith(expect.stringContaining("Solana Upto"));
      warnSpy.mockRestore();
    });

    it("registers authCapture by default, alongside exact/upto", async () => {
      const client = new CdpX402Client();
      await client.createPaymentPayload(mockPaymentRequired);

      expect(AuthCaptureEvmScheme).toHaveBeenCalledWith(
        expect.objectContaining({ address: "0xEvm" }),
      );
      expect(mockRegister).toHaveBeenCalledWith("eip155:8453", expect.anything());
    });

    it("registers authCapture by default in the development environment", async () => {
      // Regression test: the default baseline for "base-sepolia" mirrors
      // "base"'s `authCapture: true`, but every other `authCapture` test above
      // only exercises the production ("base" / eip155:8453) baseline — a
      // regression that dropped `authCapture` from the "base-sepolia" default
      // would go undetected without this.
      const client = new CdpX402Client({ environment: "development" });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(AuthCaptureEvmScheme).toHaveBeenCalledWith(
        expect.objectContaining({ address: "0xEvm" }),
      );
      expect(mockRegister).toHaveBeenCalledWith("eip155:84532", expect.anything());
    });

    it("does not register authCapture when explicitly disabled via networkSchemes", async () => {
      const client = new CdpX402Client({
        networkSchemes: [
          { network: "base", scheme: { exact: true, upto: true, authCapture: false } },
        ],
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(AuthCaptureEvmScheme).not.toHaveBeenCalled();
    });

    it("merges a partial networkSchemes override into the default baseline instead of replacing it", async () => {
      // Only `authCapture` is set here — `exact`/`upto` must still come from base's default scheme.
      const client = new CdpX402Client({
        networkSchemes: [{ network: "base", scheme: { authCapture: false } }],
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(AuthCaptureEvmScheme).not.toHaveBeenCalled();
      expect(ExactEvmScheme).toHaveBeenCalled();
      expect(UptoEvmScheme).toHaveBeenCalled();
    });

    it("registers authCapture for an EOA wallet via an explicit networkSchemes override", async () => {
      const client = new CdpX402Client({
        networkSchemes: [{ network: "base", scheme: { authCapture: true } }],
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(AuthCaptureEvmScheme).toHaveBeenCalledWith(
        expect.objectContaining({ address: "0xEvm" }),
      );
      expect(mockRegister).toHaveBeenCalledWith("eip155:8453", expect.anything());
    });

    it("skips authCapture for a smart wallet even when explicitly requested — incompatible signature scheme", async () => {
      // `fromCdpSmartWallet` produces an ERC-1271/ERC-6492-wrapped signature,
      // which the `auth-capture` settlement path doesn't support yet.
      // Registering it would let a smart-wallet client emit an unsettleable payload.
      mockGetOrCreateAccount
        .mockResolvedValueOnce({ address: "0xowner", signTypedData: vi.fn() })
        .mockResolvedValue(mockEvmAccount);
      mockGetOrCreateSmartAccount.mockResolvedValue(mockSmartAccount);

      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const client = new CdpX402Client({
        walletConfig: { type: "smart", ownerAccountName: "my-owner" },
        networkSchemes: [{ network: "base", scheme: { authCapture: true } }],
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(AuthCaptureEvmScheme).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('skipping network "base": auth-capture is not supported'),
      );
      warnSpy.mockRestore();
    });

    it("skips authCapture for the default Base baseline scheme when the wallet is smart", async () => {
      // The default baseline sets `authCapture: true` for Base regardless of
      // wallet type; the registration loop must still gate it on `walletType`.
      mockGetOrCreateAccount
        .mockResolvedValueOnce({ address: "0xowner", signTypedData: vi.fn() })
        .mockResolvedValue(mockEvmAccount);
      mockGetOrCreateSmartAccount.mockResolvedValue(mockSmartAccount);

      const client = new CdpX402Client({
        walletConfig: { type: "smart", ownerAccountName: "my-owner" },
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(AuthCaptureEvmScheme).not.toHaveBeenCalled();
    });

    it("skips authCapture for Solana even when explicitly requested — EVM-only upstream", async () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const client = new CdpX402Client({
        networkSchemes: [
          { network: "base", scheme: { exact: true, upto: true, authCapture: false } },
          { network: "solana", scheme: { authCapture: true } },
        ],
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(AuthCaptureEvmScheme).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('skipping network "solana": Solana Auth Capture scheme'),
      );
      warnSpy.mockRestore();
    });
  });

  describe("environment", () => {
    it("defaults to production — registers Base mainnet, not Base Sepolia", async () => {
      const client = new CdpX402Client();
      await client.createPaymentPayload(mockPaymentRequired);

      expect(mockRegister).toHaveBeenCalledWith("eip155:8453", expect.anything());
      expect(mockRegister).not.toHaveBeenCalledWith("eip155:84532", expect.anything());
    });

    it("registers Base Sepolia instead of mainnet when environment: 'development' is set explicitly", async () => {
      const client = new CdpX402Client({ environment: "development" });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(mockRegister).toHaveBeenCalledWith("eip155:84532", expect.anything());
      expect(mockRegister).not.toHaveBeenCalledWith("eip155:8453", expect.anything());
    });

    it("falls back to CDP_X402_CLIENT_ENVIRONMENT when config.environment is not set", async () => {
      process.env.CDP_X402_CLIENT_ENVIRONMENT = "development";
      const client = new CdpX402Client();
      await client.createPaymentPayload(mockPaymentRequired);

      expect(mockRegister).toHaveBeenCalledWith("eip155:84532", expect.anything());
      expect(mockRegister).not.toHaveBeenCalledWith("eip155:8453", expect.anything());
    });

    it("prefers explicit config.environment over CDP_X402_CLIENT_ENVIRONMENT", async () => {
      process.env.CDP_X402_CLIENT_ENVIRONMENT = "development";
      const client = new CdpX402Client({ environment: "production" });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(mockRegister).toHaveBeenCalledWith("eip155:8453", expect.anything());
      expect(mockRegister).not.toHaveBeenCalledWith("eip155:84532", expect.anything());
    });

    it("an unrecognized CDP_X402_CLIENT_ENVIRONMENT value falls back to production", async () => {
      process.env.CDP_X402_CLIENT_ENVIRONMENT = "staging";
      const client = new CdpX402Client();
      await client.createPaymentPayload(mockPaymentRequired);

      expect(mockRegister).toHaveBeenCalledWith("eip155:8453", expect.anything());
    });
  });

  describe("EOA wallet provisioning", () => {
    it("provisions EVM and Solana accounts with the default account name", async () => {
      const client = new CdpX402Client();
      await client.createPaymentPayload(mockPaymentRequired);

      expect(mockGetOrCreateAccount).toHaveBeenCalledWith({ name: "x402-client-wallet-1" });
      expect(mockSolanaGetOrCreateAccount).toHaveBeenCalledWith({ name: "x402-client-wallet-1" });
    });

    it("uses custom accountName from config", async () => {
      const client = new CdpX402Client({
        walletConfig: { type: "eoa", accountName: "my-agent-wallet" },
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(mockGetOrCreateAccount).toHaveBeenCalledWith({ name: "my-agent-wallet" });
      expect(mockSolanaGetOrCreateAccount).toHaveBeenCalledWith({ name: "my-agent-wallet" });
    });
  });

  describe("smart wallet provisioning", () => {
    beforeEach(() => {
      mockGetOrCreateAccount
        .mockResolvedValueOnce({ address: "0xowner", signTypedData: vi.fn() })
        .mockResolvedValue(mockEvmAccount);
      mockGetOrCreateSmartAccount.mockResolvedValue(mockSmartAccount);
    });

    it("provisions a smart account when walletConfig.type is 'smart'", async () => {
      const client = new CdpX402Client({
        walletConfig: { type: "smart", ownerAccountName: "my-owner" },
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(mockGetOrCreateSmartAccount).toHaveBeenCalledWith({
        name: "x402-client-wallet-1",
        owner: expect.objectContaining({ address: "0xowner" }),
      });
    });

    it("throws if smart wallet type is set but ownerAccountName is missing", async () => {
      const client = new CdpX402Client({
        walletConfig: { type: "smart", ownerAccountName: "" },
      });
      await expect(client.createPaymentPayload(mockPaymentRequired)).rejects.toThrow(
        /Missing required owner account name/,
      );
    });

    it("still registers the exact EVM scheme for smart wallets", async () => {
      const client = new CdpX402Client({
        walletConfig: { type: "smart", ownerAccountName: "my-owner" },
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(ExactEvmScheme).toHaveBeenCalled();
    });

    it("does not register the upto EVM scheme for smart wallets, and warns", async () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const client = new CdpX402Client({
        walletConfig: { type: "smart", ownerAccountName: "my-owner" },
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(UptoEvmScheme).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledWith(expect.stringMatching(/upto scheme is not supported/));
      warnSpy.mockRestore();
    });
  });

  describe("credential validation", () => {
    it("throws when CDP_API_KEY_ID is missing", async () => {
      delete process.env.CDP_API_KEY_ID;
      const client = new CdpX402Client();
      await expect(client.createPaymentPayload(mockPaymentRequired)).rejects.toThrow(
        /Missing required CDP credentials.*CDP_API_KEY_ID/,
      );
    });

    it("throws when CDP_WALLET_SECRET is missing", async () => {
      delete process.env.CDP_WALLET_SECRET;
      const client = new CdpX402Client();
      await expect(client.createPaymentPayload(mockPaymentRequired)).rejects.toThrow(
        /Missing required CDP credentials.*CDP_WALLET_SECRET/,
      );
    });

    it("prefers explicit config over env vars", async () => {
      const client = new CdpX402Client({
        apiKeyId: "explicit-id",
        apiKeySecret: "explicit-secret",
        walletSecret: "explicit-wallet-secret",
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(MockCdpClient).toHaveBeenCalledWith({
        apiKeyId: "explicit-id",
        apiKeySecret: "explicit-secret",
        walletSecret: "explicit-wallet-secret",
      });
    });
  });

  describe("accountName", () => {
    it("resolves the default account name without provisioning a wallet", () => {
      const client = new CdpX402Client();
      expect(client.accountName).toBe("x402-client-wallet-1");
      expect(MockCdpClient).not.toHaveBeenCalled();
    });

    it("resolves a custom account name from config", () => {
      const client = new CdpX402Client({
        walletConfig: { type: "eoa", accountName: "my-agent-wallet" },
      });
      expect(client.accountName).toBe("my-agent-wallet");
    });
  });

  describe("getAddresses", () => {
    it("provisions the wallet and returns its EVM and Solana addresses", async () => {
      const client = new CdpX402Client();
      const addresses = await client.getAddresses();

      expect(addresses.evmAddress).toBe(MOCK_EVM_ADDRESS);
      expect(addresses.svmAddress).toBe(MOCK_SVM_ADDRESS);
      expect(addresses.ownerWallet).toBeUndefined();
      expect(MockCdpClient).toHaveBeenCalledTimes(1);
    });

    it("shares initialization with createPaymentPayload", async () => {
      const client = new CdpX402Client();
      await client.getAddresses();
      await client.createPaymentPayload(mockPaymentRequired);

      expect(MockCdpClient).toHaveBeenCalledTimes(1);
    });

    it("includes the owner wallet name for smart wallets", async () => {
      mockGetOrCreateAccount
        .mockResolvedValueOnce({ address: "0xowner", signTypedData: vi.fn() })
        .mockResolvedValue(mockEvmAccount);
      mockGetOrCreateSmartAccount.mockResolvedValue(mockSmartAccount);

      const client = new CdpX402Client({
        walletConfig: { type: "smart", ownerAccountName: "my-owner" },
      });
      const addresses = await client.getAddresses();

      expect(addresses.evmAddress).toBe(MOCK_SCW_ADDRESS);
      expect(addresses.ownerWallet).toBe("my-owner");
    });
  });

  describe("RPC URL override behavior", () => {
    it("defaults Base mainnet's RPC to the CDP-authenticated node endpoint", async () => {
      const client = new CdpX402Client();
      await client.createPaymentPayload(mockPaymentRequired);

      const evmRpcMap = lastEvmRpcMap(ExactEvmScheme);
      expect(evmRpcMap?.[8453]?.rpcUrl).toBe(
        "https://api.developer.coinbase.com/rpc/v1/base/mock-token",
      );
      // Polygon isn't prescribed by default and has no bundled RPC.
      expect(evmRpcMap?.[137]).toBeUndefined();
    });

    it("defaults Base Sepolia's RPC to the CDP-authenticated node endpoint in development", async () => {
      const client = new CdpX402Client({ environment: "development" });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(lastEvmRpcMap(ExactEvmScheme)?.[84532]?.rpcUrl).toBe(
        "https://api.developer.coinbase.com/rpc/v1/base-sepolia/mock-token",
      );
    });

    it("still injects the CDP-hosted default RPC when networkSchemes adds the *other* environment's Base network", async () => {
      // Regression test: in production (default environment), "base-sepolia"
      // has no `existing` entry in the default baseline map — only "base"
      // does — so the override merge previously fell through to `undefined`
      // instead of the pre-fetched default RPC, silently breaking `upto`
      // (which needs the chain RPC for Permit2) and `authCapture` on it.
      const client = new CdpX402Client({
        networkSchemes: [{ network: "base-sepolia", scheme: { exact: true, upto: true } }],
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(lastEvmRpcMap(UptoEvmScheme)?.[84532]?.rpcUrl).toBe(
        "https://api.developer.coinbase.com/rpc/v1/base-sepolia/mock-token",
      );
    });

    it("still injects the CDP-hosted default RPC when networkSchemes adds 'base' in a development environment", async () => {
      const client = new CdpX402Client({
        environment: "development",
        networkSchemes: [{ network: "base", scheme: { exact: true, upto: true } }],
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(lastEvmRpcMap(UptoEvmScheme)?.[8453]?.rpcUrl).toBe(
        "https://api.developer.coinbase.com/rpc/v1/base/mock-token",
      );
    });

    it("passes an explicit networkSchemes rpcUrl override to exact and upto schemes", async () => {
      const client = new CdpX402Client({
        networkSchemes: [
          {
            network: "base",
            rpcUrl: "https://my-rpc.example.com",
            scheme: { exact: true, upto: true },
          },
        ],
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(lastEvmRpcMap(ExactEvmScheme)?.[8453]?.rpcUrl).toBe("https://my-rpc.example.com");
      expect(lastEvmRpcMap(UptoEvmScheme)?.[8453]?.rpcUrl).toBe("https://my-rpc.example.com");
    });

    it("registers an explicit Solana scheme when an SVM RPC override is provided via networkSchemes", async () => {
      const client = new CdpX402Client({
        networkSchemes: [
          {
            network: "solana-devnet",
            rpcUrl: "https://solana-devnet-rpc.example.com",
            scheme: { exact: true },
          },
        ],
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(ExactSvmScheme).toHaveBeenCalledWith(expect.anything(), {
        rpcUrl: "https://solana-devnet-rpc.example.com",
      });
      expect(mockRegister).toHaveBeenCalledWith(
        "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
        expect.anything(),
      );
    });
  });

  describe("per-scheme registration", () => {
    it("registers upto even when exact is disabled for the same network", async () => {
      const client = new CdpX402Client({
        networkSchemes: [{ network: "base", scheme: { exact: false, upto: true } }],
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(ExactEvmScheme).not.toHaveBeenCalled();
      expect(UptoEvmScheme).toHaveBeenCalled();
    });

    it("registers batchSettlement even when exact is disabled for the same network", async () => {
      const client = new CdpX402Client({
        networkSchemes: [{ network: "base", scheme: { exact: false, batchSettlement: true } }],
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(ExactEvmScheme).not.toHaveBeenCalled();
      expect(BatchSettlementEvmScheme).toHaveBeenCalled();
    });

    it("passes a single rpcUrl (not a chain-ID map) to BatchSettlementEvmScheme", async () => {
      const client = new CdpX402Client({
        networkSchemes: [
          {
            network: "base",
            rpcUrl: "https://my-rpc.example.com",
            scheme: { batchSettlement: true },
          },
        ],
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(BatchSettlementEvmScheme).toHaveBeenCalledWith(expect.anything(), {
        rpcUrl: "https://my-rpc.example.com",
      });
    });
  });

  describe("batch-settlement", () => {
    const SOLANA_MAINNET = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";
    const solanaBatch = { network: "solana", scheme: { exact: false, batchSettlement: true } };

    it("registers batch settlement on Base by default with an RPC-backed signer", async () => {
      const client = new CdpX402Client();
      await client.createPaymentPayload(mockPaymentRequired);

      expect(BatchSettlementEvmScheme).toHaveBeenCalledTimes(1);
      expect(mockRegister).toHaveBeenCalledWith("eip155:8453", expect.anything());
      const batchSigner = vi.mocked(BatchSettlementEvmScheme).mock.calls[0]?.[0];
      expect(batchSigner?.readContract).toEqual(expect.any(Function));
    });

    it("preserves an EVM signer's existing readContract", async () => {
      const readContract = vi.fn();
      const signer = { address: MOCK_EVM_ADDRESS, signTypedData: vi.fn(), readContract };
      mockFromCdpEvmAccount.mockReturnValueOnce(signer);

      const client = new CdpX402Client();
      await client.createPaymentPayload(mockPaymentRequired);

      expect(vi.mocked(BatchSettlementEvmScheme).mock.calls[0]?.[0]).toBe(signer);
    });

    it("warns when an EVM batch network has no RPC URL or signer readContract", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const client = new CdpX402Client({
        networkSchemes: [{ network: "polygon", scheme: { batchSettlement: true } }],
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining(
          'CdpX402Client: batch-settlement on network "polygon" has no RPC URL or signer readContract.',
        ),
      );
      warn.mockRestore();
    });

    it("registers BatchSvmScheme on Solana with the CDP signer and RPC, without warning", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const client = new CdpX402Client({
        spendControls: { maxAmountPerPayment: { atomic: 10_000n } },
        networkSchemes: [{ ...solanaBatch, rpcUrl: "https://solana-rpc.example.com" }],
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(BatchSvmScheme).toHaveBeenCalledWith(expect.objectContaining({ address: "SolMock" }), {
        rpcUrl: "https://solana-rpc.example.com",
      });
      expect(mockRegister).toHaveBeenCalledWith(SOLANA_MAINNET, expect.anything());
      expect(warn).not.toHaveBeenCalledWith(expect.stringMatching(/batch/i));
      warn.mockRestore();
    });

    it("passes the svm batchSettlementOptions to the Solana scheme, with the client's rpcUrl winning", async () => {
      const depositPolicy = { maxDeposit: "500000" };
      const client = new CdpX402Client({
        networkSchemes: [
          {
            ...solanaBatch,
            rpcUrl: "https://solana-rpc.example.com",
            scheme: {
              ...solanaBatch.scheme,
              batchSettlementOptions: {
                svm: { depositPolicy, rpcUrl: "ignored" } as never,
                evm: { channelStorage: "evm-only" } as never,
              },
            },
          },
        ],
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(BatchSvmScheme).toHaveBeenCalledWith(expect.anything(), {
        depositPolicy,
        rpcUrl: "https://solana-rpc.example.com",
      });
    });

    it("forwards only EVM options and wraps its deposit strategy", async () => {
      const depositPolicy = { depositMultiplier: 3 };
      const depositStrategy = vi.fn(async () => 10_000n);
      const client = new CdpX402Client({
        networkSchemes: [
          {
            network: "base",
            scheme: {
              batchSettlement: true,
              batchSettlementOptions: {
                evm: { depositPolicy, depositStrategy },
                svm: { serverSignedChannelsPolicy: "svm-only" } as never,
              },
            },
          },
        ],
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(BatchSettlementEvmScheme).toHaveBeenCalledWith(expect.anything(), {
        depositPolicy,
        depositStrategy: expect.any(Function),
        rpcUrl: expect.any(String),
      });
      const options = vi.mocked(BatchSettlementEvmScheme).mock.calls[0]?.[1];
      expect(options?.depositStrategy).not.toBe(depositStrategy);
    });

    it("is skipped with a warning for smart wallets on EVM", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const client = new CdpX402Client({
        walletConfig: { type: "smart", ownerAccountName: "my-owner" },
      });
      await client.createPaymentPayload(mockPaymentRequired);

      expect(BatchSettlementEvmScheme).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledWith(
        expect.stringMatching(/skipping network "base": batch-settlement is not supported/),
      );
      warn.mockRestore();
    });

    it("applies the per-payment cap to the registered scheme so deposits are bounded", async () => {
      const client = new CdpX402Client({
        spendControls: { maxAmountPerPayment: { atomic: 10_000n } },
        networkSchemes: [solanaBatch],
      });
      await client.createPaymentPayload(mockPaymentRequired);

      const registered = mockRegister.mock.calls.find(
        ([network]) => network === SOLANA_MAINNET,
      )![1];
      await registered.createPaymentPayload(2, { asset: "USDC-mint" }, { other: true });

      expect(mockSvmBatchCreatePayload).toHaveBeenCalledWith(
        2,
        { asset: "USDC-mint" },
        { other: true, maxAmountPerPayment: "10000" },
      );
    });

    it("bounds deposits by maxCumulativeSpend even when maxAmountPerPayment is unset", async () => {
      const client = new CdpX402Client({
        spendControls: { maxCumulativeSpend: { atomic: 10_000n, asset: "USDC-mint" } },
        networkSchemes: [solanaBatch],
      });
      await client.createPaymentPayload(mockPaymentRequired);

      const registered = mockRegister.mock.calls.find(
        ([network]) => network === SOLANA_MAINNET,
      )![1];
      await registered.createPaymentPayload(2, { asset: "USDC-mint", amount: "100" }, {});

      expect(mockSvmBatchCreatePayload).toHaveBeenCalledWith(
        2,
        { asset: "USDC-mint", amount: "100" },
        { maxAmountPerPayment: "2000" },
      );
    });

    describe("refund", () => {
      const refundResponse = { success: true, transaction: "0xrefund", network: "eip155:8453" };

      it("routes to the only registered scheme without a network", async () => {
        mockEvmBatchRefund.mockResolvedValue(refundResponse);
        const client = new CdpX402Client();

        await expect(client.refund("https://example.com/report")).resolves.toBe(refundResponse);
        expect(mockEvmBatchRefund).toHaveBeenCalledWith("https://example.com/report", {
          fetch: expect.any(Function),
        });
      });

      it("forwards a partial amount on EVM", async () => {
        mockEvmBatchRefund.mockResolvedValue(refundResponse);
        const client = new CdpX402Client();

        await client.refund("https://example.com/report", { amount: "250" });

        expect(mockEvmBatchRefund).toHaveBeenCalledWith("https://example.com/report", {
          fetch: expect.any(Function),
          amount: "250",
        });
      });

      it("routes by network, accepting a CDP name or a CAIP-2 id", async () => {
        mockSvmBatchRefund.mockResolvedValue(refundResponse);
        const client = new CdpX402Client({ networkSchemes: [solanaBatch] });

        await client.refund("https://example.com/report", { network: "solana" });
        await client.refund("https://example.com/report", { network: SOLANA_MAINNET });

        expect(mockSvmBatchRefund).toHaveBeenCalledTimes(2);
        expect(mockSvmBatchRefund).toHaveBeenCalledWith("https://example.com/report", {
          fetch: expect.any(Function),
        });
        expect(mockEvmBatchRefund).not.toHaveBeenCalled();
      });

      describe("refund probe", () => {
        const accept = (network: string) => ({
          scheme: "batch-settlement",
          network,
          asset: "0xasset",
          amount: "1",
          payTo: "0xpayto",
          maxTimeoutSeconds: 60,
          extra: {},
        });
        const paymentRequired = (networks: string[]) => ({
          x402Version: 2,
          resource: { url: "https://example.com/report" },
          accepts: [...networks.map(accept), { ...accept("eip155:8453"), scheme: "exact" }],
        });
        const respond402 = (networks: string[]) =>
          new Response("{}", {
            status: 402,
            headers: {
              "PAYMENT-REQUIRED": encodePaymentRequiredHeader(paymentRequired(networks) as never),
            },
          });

        it("only advertises batch-settlement accepts on the refunded network", async () => {
          mockEvmBatchRefund.mockResolvedValue(refundResponse);
          const fetchSpy = vi
            .spyOn(globalThis, "fetch")
            .mockImplementation(async () => respond402(["eip155:8453", "eip155:84532"]));
          try {
            const client = new CdpX402Client({
              networkSchemes: [
                { network: "base", scheme: { batchSettlement: true } },
                { network: "base-sepolia", scheme: { batchSettlement: true } },
              ],
            });
            await client.refund("https://example.com/report", { network: "base-sepolia" });

            const { fetch: scopedFetch } = mockEvmBatchRefund.mock.calls[0]![1];
            const probe = await scopedFetch("https://example.com/report", { method: "GET" });
            const decoded = decodePaymentRequiredHeader(probe.headers.get("PAYMENT-REQUIRED")!);
            expect(decoded.accepts.map(a => `${a.scheme}:${a.network}`)).toEqual([
              "batch-settlement:eip155:84532",
              "exact:eip155:8453",
            ]);
            // Only the probe is rewritten; later (signed) calls pass through untouched.
            const second = await scopedFetch("https://example.com/report", { method: "GET" });
            const secondDecoded = decodePaymentRequiredHeader(
              second.headers.get("PAYMENT-REQUIRED")!,
            );
            expect(secondDecoded.accepts).toHaveLength(3);
          } finally {
            fetchSpy.mockRestore();
          }
        });

        it("leaves non-402 probe responses untouched", async () => {
          mockEvmBatchRefund.mockResolvedValue(refundResponse);
          const fetchSpy = vi
            .spyOn(globalThis, "fetch")
            .mockImplementation(async () => new Response("ok", { status: 200 }));
          try {
            const client = new CdpX402Client();
            await client.refund("https://example.com/report");
            const { fetch: scopedFetch } = mockEvmBatchRefund.mock.calls[0]![1];
            const probe = await scopedFetch("https://example.com/report");
            expect(probe.status).toBe(200);
            expect(await probe.text()).toBe("ok");
          } finally {
            fetchSpy.mockRestore();
          }
        });
      });

      it("requires a network when batch-settlement is registered on several", async () => {
        const client = new CdpX402Client({ networkSchemes: [solanaBatch] });

        await expect(client.refund("https://example.com/report")).rejects.toThrow(
          /several networks.*Pass `network`/,
        );
        expect(mockEvmBatchRefund).not.toHaveBeenCalled();
        expect(mockSvmBatchRefund).not.toHaveBeenCalled();
      });

      it("rejects a network without a batch-settlement scheme", async () => {
        const client = new CdpX402Client();

        await expect(
          client.refund("https://example.com/report", { network: "base-sepolia" }),
        ).rejects.toThrow(/not registered on "base-sepolia"/);
      });

      it("rejects a partial amount on Solana without touching the scheme", async () => {
        const client = new CdpX402Client({ networkSchemes: [solanaBatch] });

        await expect(
          client.refund("https://example.com/report", { network: "solana", amount: "1" }),
        ).rejects.toThrow(/partial refunds are not supported on Solana/);
        expect(mockSvmBatchRefund).not.toHaveBeenCalled();
      });

      it.each(["abc", "0", "-5", "1.5", ""])(
        "rejects an invalid amount %j before the refund is sent",
        async amount => {
          const client = new CdpX402Client();

          await expect(client.refund("https://example.com/report", { amount })).rejects.toThrow(
            /invalid amount/,
          );
          expect(mockEvmBatchRefund).not.toHaveBeenCalled();
        },
      );

      it("rejects when no batch-settlement scheme is registered", async () => {
        const client = new CdpX402Client({
          networkSchemes: [{ network: "base", scheme: { batchSettlement: false } }],
        });

        await expect(client.refund("https://example.com/report")).rejects.toThrow(
          /no batch-settlement scheme is registered/,
        );
      });
    });
  });

  describe("builderCode", () => {
    it("always registers the builder-code extension, even when builderCode is omitted, for the SDK's own attribution", async () => {
      const client = new CdpX402Client();
      await client.createPaymentPayload(mockPaymentRequired);

      expect(mockRegisterExtension).toHaveBeenCalledTimes(1);
      expect(await enrichedServiceCodes()).toEqual(["cdp_sdk_client"]);
    });

    it("registers BuilderCodeClientExtension with the configured service codes plus the SDK's own", async () => {
      new CdpX402Client({ builderCode: "my_client" });

      expect(mockRegisterExtension).toHaveBeenCalledTimes(1);
      expect(await enrichedServiceCodes()).toEqual(["my_client", "cdp_sdk_client"]);
    });

    it("registers all codes when builderCode is an array, plus the SDK's own", async () => {
      new CdpX402Client({ builderCode: ["my_client", "my_middleware"] });

      expect(mockRegisterExtension).toHaveBeenCalledTimes(1);
      expect(await enrichedServiceCodes()).toEqual([
        "my_client",
        "my_middleware",
        "cdp_sdk_client",
      ]);
    });

    it("accepts four configured service codes plus the SDK's own", async () => {
      new CdpX402Client({ builderCode: ["client", "middleware", "partner", "agent"] });

      expect(await enrichedServiceCodes()).toEqual([
        "client",
        "middleware",
        "partner",
        "agent",
        "cdp_sdk_client",
      ]);
    });

    it("rejects an invalid builderCode in the constructor, before any CDP I/O", () => {
      expect(() => new CdpX402Client({ builderCode: "INVALID-CODE" })).toThrow(
        /Invalid builder code/,
      );

      expect(MockCdpClient).not.toHaveBeenCalled();
      expect(mockRegisterExtension).not.toHaveBeenCalled();
    });

    it("rejects an empty-string builderCode in the constructor instead of silently leaving it unset", () => {
      expect(() => new CdpX402Client({ builderCode: "" })).toThrow(/Invalid builder code/);
    });

    it("rejects an array containing an invalid builderCode in the constructor", () => {
      expect(() => new CdpX402Client({ builderCode: ["my_client", "Bad Code"] })).toThrow(
        /Invalid builder code: "Bad Code"/,
      );
    });

    it("rejects a builderCode longer than 32 characters", () => {
      expect(() => new CdpX402Client({ builderCode: "a".repeat(33) })).toThrow(
        /Invalid builder code/,
      );
    });

    it("rejects an empty builderCode array rather than registering a code-less extension", () => {
      expect(() => new CdpX402Client({ builderCode: [] })).toThrow(/Invalid builder code: \[\]/);

      expect(mockRegisterExtension).not.toHaveBeenCalled();
    });

    it("rejects five configured service codes", () => {
      expect(
        () => new CdpX402Client({ builderCode: ["one", "two", "three", "four", "five"] }),
      ).toThrow(/at most 4 configured service codes/);

      expect(mockRegisterExtension).not.toHaveBeenCalled();
    });

    /*
     * `builderCode` is typed, but callers can still feed it untyped JSON, and the
     * upstream pattern check coerces its argument — `42` stringifies into
     * something the pattern accepts.
     */
    it.each([
      ["a number", 42],
      ["a nested array", [["my_client"]]],
    ])("rejects %s as builderCode", (_label, builderCode) => {
      expect(() => new CdpX402Client({ builderCode: builderCode as never })).toThrow(
        /Invalid builder code: .*Must be a string/,
      );
    });
  });
});
