import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

import { baseMainnetCaip2, baseSepoliaCaip2, solanaMainnetCaip2 } from "./constants.js";
import { createX402Server } from "./server.js";
import { planBatchSettlementRegistrations } from "./server-batch-settlement.js";
import { getCdpBatchSettlementSchemes } from "./server-extensions.js";

import type { CdpX402ServerConfig } from "./server.js";
import type { RouteConfig } from "@x402/core/server";

const {
  mockResourceServer,
  mockHttpInitialize,
  mockFacilitatorClient,
  MOCK_EVM_ADDRESS,
  MOCK_SVM_ADDRESS,
} = vi.hoisted(() => ({
  mockResourceServer: {
    register: vi.fn().mockReturnThis(),
    registerExtension: vi.fn().mockReturnThis(),
  },
  mockHttpInitialize: vi.fn(),
  mockFacilitatorClient: {},
  MOCK_EVM_ADDRESS: "0xabcdef1234567890abcdef1234567890abcdef12" as `0x${string}`,
  MOCK_SVM_ADDRESS: "7nYT1Dv9QfMsQHcZJbNyA9JkHqoVrpLmkCFfBjDqkbu",
}));

vi.mock("@x402/core/server", () => {
  const x402HTTPResourceServer = vi.fn().mockImplementation(function (
    this: Record<string, unknown>,
    resourceServer: unknown,
    routes: unknown,
  ) {
    this.server = resourceServer;
    this.routes = routes;
  });
  x402HTTPResourceServer.prototype.initialize = mockHttpInitialize;
  return {
    x402ResourceServer: vi.fn().mockImplementation(() => mockResourceServer),
    x402HTTPResourceServer,
  };
});

vi.mock("@x402/evm/exact/server", () => ({
  ExactEvmScheme: vi.fn().mockImplementation(() => ({ scheme: "exact", network: "eip155:*" })),
}));
vi.mock("@x402/evm/upto/server", () => ({
  UptoEvmScheme: vi.fn().mockImplementation(() => ({ scheme: "upto", network: "eip155:*" })),
}));
vi.mock("@x402/svm/exact/server", () => ({
  ExactSvmScheme: vi.fn().mockImplementation(() => ({ scheme: "exact", network: "solana:*" })),
}));
vi.mock("@x402/svm/upto/server", () => ({
  UptoSvmScheme: vi.fn().mockImplementation(() => ({ scheme: "upto", network: "solana:*" })),
}));

vi.mock("@x402/evm/batch-settlement/server", () => ({
  BatchSettlementEvmScheme: vi.fn().mockImplementation(() => ({ scheme: "batch-settlement" })),
}));
vi.mock("@x402/svm/batch-settlement/server", () => ({
  BatchSvmScheme: vi.fn().mockImplementation(() => ({ scheme: "batch-settlement" })),
}));

vi.mock("./facilitator.js", () => ({
  createCdpFacilitatorClient: vi.fn().mockReturnValue(mockFacilitatorClient),
}));

vi.mock("../client/cdp.js", () => ({
  CdpClient: vi.fn().mockImplementation(() => ({
    evm: {
      getOrCreateAccount: vi.fn().mockResolvedValue({ address: MOCK_EVM_ADDRESS }),
    },
    solana: {
      getOrCreateAccount: vi.fn().mockResolvedValue({ address: MOCK_SVM_ADDRESS }),
    },
  })),
}));

const BASE = baseMainnetCaip2;
const BASE_SEPOLIA = baseSepoliaCaip2;
const SOLANA = solanaMainnetCaip2;

type Accept = { scheme: string; network: string; payTo: string; extra?: unknown };

/**
 * Reads the accepts the HTTP server was constructed with for a route.
 *
 * @param route - Route key, e.g. `"GET /report"`.
 * @returns The route's accepts, always as an array.
 */
async function acceptsFor(route: string): Promise<Accept[]> {
  const { x402HTTPResourceServer } = await import("@x402/core/server");
  const [, routes] = vi.mocked(x402HTTPResourceServer).mock.calls[0] as [
    unknown,
    Record<string, { accepts: Accept | Accept[] }>,
  ];
  const { accepts } = routes[route];
  return Array.isArray(accepts) ? accepts : [accepts];
}

async function evmBatchCtor() {
  const { BatchSettlementEvmScheme } = await import("@x402/evm/batch-settlement/server");
  return vi.mocked(BatchSettlementEvmScheme);
}

async function svmBatchCtor() {
  const { BatchSvmScheme } = await import("@x402/svm/batch-settlement/server");
  return vi.mocked(BatchSvmScheme);
}

const batchRoute = (extra: Record<string, unknown> = {}): CdpX402ServerConfig["routes"] => ({
  "GET /report": { price: "$0.01", scheme: "batch-settlement", ...extra },
});

describe("planBatchSettlementRegistrations", () => {
  const accept = (overrides: Record<string, unknown>) => ({
    scheme: "batch-settlement",
    price: "$0.01",
    network: BASE,
    payTo: MOCK_EVM_ADDRESS,
    ...overrides,
  });
  const routes = (...accepts: unknown[]) =>
    ({ "GET /a": { accepts } }) as unknown as Record<string, RouteConfig>;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("registers one entry per batch network and ignores non-batch accepts", () => {
    const registrations = planBatchSettlementRegistrations(
      routes(
        accept({}),
        accept({ scheme: "exact", network: BASE_SEPOLIA }),
        accept({ scheme: "upto", network: SOLANA, payTo: MOCK_SVM_ADDRESS }),
      ),
    );
    expect(registrations.map(r => r.network)).toEqual([BASE]);
  });

  it("shares one scheme between networks with the same receiver", () => {
    const registrations = planBatchSettlementRegistrations(
      routes(accept({}), accept({ network: BASE_SEPOLIA })),
    );
    expect(registrations.map(r => r.network)).toEqual([BASE, BASE_SEPOLIA]);
    expect(new Set(registrations.map(r => r.server)).size).toBe(1);
  });

  it("merges repeated accepts for the same network and receiver", () => {
    expect(planBatchSettlementRegistrations(routes(accept({}), accept({})))).toHaveLength(1);
  });

  it("rejects two receivers on one network", () => {
    expect(() =>
      planBatchSettlementRegistrations(
        routes(accept({}), accept({ payTo: "0x" + "1".repeat(40) })),
      ),
    ).toThrow(/different `payTo` addresses/);
  });

  it("treats payTo addresses that differ only in case as one receiver", () => {
    const checksummed = "0xAbCdEf0123456789aBcDeF0123456789AbCdEf01";
    expect(
      planBatchSettlementRegistrations(
        routes(accept({ payTo: checksummed }), accept({ payTo: checksummed.toLowerCase() })),
      ),
    ).toHaveLength(1);
    const registrations = planBatchSettlementRegistrations(
      routes(
        accept({ payTo: checksummed }),
        accept({ network: BASE_SEPOLIA, payTo: checksummed.toLowerCase() }),
      ),
    );
    expect(new Set(registrations.map(r => r.server)).size).toBe(1);
  });

  it("rejects a dynamic payTo", () => {
    expect(() => planBatchSettlementRegistrations(routes(accept({ payTo: () => "0x1" })))).toThrow(
      /needs a fixed `payTo` address/,
    );
  });

  it("rejects Solana and unsupported network families", () => {
    expect(() =>
      planBatchSettlementRegistrations(
        routes(accept({ network: SOLANA, payTo: MOCK_SVM_ADDRESS })),
      ),
    ).toThrow(/not supported by createX402Server/);
    expect(() =>
      planBatchSettlementRegistrations(routes(accept({ network: "cosmos:hub" }))),
    ).toThrow(/not supported by createX402Server/);
  });
});

describe("getCdpBatchSettlementSchemes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("registers one shared EVM scheme per exact network, defaulting to the facilitator store", async () => {
    const result = getCdpBatchSettlementSchemes({
      evm: { payTo: MOCK_EVM_ADDRESS, networks: [BASE, BASE_SEPOLIA] },
    });

    expect((await evmBatchCtor()).mock.calls[0]).toEqual([
      MOCK_EVM_ADDRESS,
      { voucherStoreMode: "facilitator" },
    ]);
    expect(result.registrations.map(r => r.network)).toEqual([BASE, BASE_SEPOLIA]);
    expect(new Set(result.registrations.map(r => r.server)).size).toBe(1);
    expect(result.svm).toBeUndefined();
  });

  it("defaults to Base mainnet and Solana mainnet, never a wildcard", () => {
    const result = getCdpBatchSettlementSchemes({
      evm: { payTo: MOCK_EVM_ADDRESS },
      svm: {},
    });
    expect(result.registrations.map(r => r.network)).toEqual([
      BASE,
      "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
    ]);
  });

  it("returns nothing when neither side is requested", () => {
    expect(getCdpBatchSettlementSchemes({}).registrations).toEqual([]);
  });
});

describe("createX402Server — batch-settlement", () => {
  const savedEnv = { ...process.env };
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockHttpInitialize.mockReset().mockResolvedValue(undefined);
    process.env.CDP_API_KEY_ID = "env-key-id";
    process.env.CDP_API_KEY_SECRET = "env-key-secret";
    process.env.CDP_WALLET_SECRET = "env-wallet-secret";
    warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  afterEach(() => {
    process.env = { ...savedEnv };
    warn.mockRestore();
  });

  describe("route expansion", () => {
    it("defaults a batch route to the EVM network only", async () => {
      await createX402Server({ routes: batchRoute() });

      const accepts = await acceptsFor("GET /report");
      expect(accepts.map(a => [a.scheme, a.network])).toEqual([["batch-settlement", BASE]]);
    });

    it("advertises accepts in scheme order so the first listed is preferred", async () => {
      await createX402Server({ routes: batchRoute({ scheme: ["batch-settlement", "exact"] }) });

      const accepts = await acceptsFor("GET /report");
      expect(accepts.map(a => [a.scheme, a.network])).toEqual([
        ["batch-settlement", BASE],
        ["exact", BASE],
        ["exact", "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp"],
      ]);
    });

    it("scopes batch-settlement to EVM networks when explicit multi-family networks are paired with another scheme", async () => {
      await createX402Server({
        routes: batchRoute({ scheme: ["batch-settlement", "exact"], networks: [BASE, SOLANA] }),
      });

      const accepts = await acceptsFor("GET /report");
      expect(accepts.map(a => [a.scheme, a.network])).toEqual([
        ["batch-settlement", BASE],
        ["exact", BASE],
        ["exact", SOLANA],
      ]);
    });

    it("rejects a multi-scheme route with batch-settlement when explicit networks include no EVM network", async () => {
      await expect(
        createX402Server({
          routes: batchRoute({ scheme: ["batch-settlement", "exact"], networks: [SOLANA] }),
        }),
      ).rejects.toThrow(/not supported by createX402Server/);
    });

    it("keeps `exact` first when it is listed first", async () => {
      await createX402Server({
        routes: batchRoute({ scheme: ["exact", "batch-settlement"], networks: [BASE] }),
      });

      const accepts = await acceptsFor("GET /report");
      expect(accepts.map(a => a.scheme)).toEqual(["exact", "batch-settlement"]);
    });

    it("stamps paymentFlow onto the exact accepts only", async () => {
      await createX402Server({
        routes: batchRoute({
          scheme: ["batch-settlement", "exact"],
          networks: [BASE],
          paymentFlow: "upfront",
        }),
      });

      const [batch, exact] = await acceptsFor("GET /report");
      expect(batch.extra).toBeUndefined();
      expect(exact.extra).toEqual({ paymentFlow: "upfront" });
    });

    it("rejects paymentFlow on a route with no exact scheme", async () => {
      await expect(
        createX402Server({ routes: batchRoute({ paymentFlow: "upfront" }) }),
      ).rejects.toThrow(/"exact"/);
    });

    it("rejects an empty scheme list and duplicate schemes", async () => {
      await expect(createX402Server({ routes: batchRoute({ scheme: [] }) })).rejects.toThrow(
        /must not be an empty array/,
      );
      await expect(
        createX402Server({ routes: batchRoute({ scheme: ["exact", "exact"] }) }),
      ).rejects.toThrow(/lists a scheme twice/);
    });

    it("rejects a Solana batch accept", async () => {
      await expect(
        createX402Server({ routes: batchRoute({ networks: [SOLANA] }) }),
      ).rejects.toThrow(/not supported by createX402Server/);
    });

    it("rejects a full-format Solana batch accept", async () => {
      await expect(
        createX402Server({
          routes: {
            "GET /report": {
              accepts: { scheme: "batch-settlement", price: "$0.01", network: SOLANA, payTo: "" },
            },
          } as unknown as CdpX402ServerConfig["routes"],
        }),
      ).rejects.toThrow(/not supported by createX402Server/);
    });
  });

  describe("scheme registration", () => {
    it("registers batch on the exact route networks and never on a wildcard", async () => {
      await createX402Server({ routes: batchRoute({ networks: [BASE, BASE_SEPOLIA] }) });

      const batchRegistrations = mockResourceServer.register.mock.calls.filter(
        ([, server]) => (server as { scheme: string }).scheme === "batch-settlement",
      );
      expect(batchRegistrations.map(([network]) => network)).toEqual([BASE, BASE_SEPOLIA]);
      expect(new Set(batchRegistrations.map(([, server]) => server)).size).toBe(1);
    });

    it("builds the EVM scheme for the route receiver, facilitator-managed by default", async () => {
      await createX402Server({ routes: batchRoute() });

      expect((await evmBatchCtor()).mock.calls).toEqual([
        [MOCK_EVM_ADDRESS, { voucherStoreMode: "facilitator" }],
      ]);
    });

    it("registers no batch scheme when no route offers it", async () => {
      await createX402Server({ routes: { "GET /report": { price: "$0.01" } } });

      expect(await evmBatchCtor()).not.toHaveBeenCalled();
      expect(await svmBatchCtor()).not.toHaveBeenCalled();
    });

    it("registers batch only for the networks a route uses", async () => {
      await createX402Server({
        routes: {
          "GET /report": { price: "$0.01", scheme: "batch-settlement", networks: [BASE] },
          "GET /other": { price: "$0.01", networks: [BASE_SEPOLIA] },
        },
      });

      const batchNetworks = mockResourceServer.register.mock.calls
        .filter(([, server]) => (server as { scheme: string }).scheme === "batch-settlement")
        .map(([network]) => network);
      expect(batchNetworks).toEqual([BASE]);
    });

    it("propagates a facilitator capability error", async () => {
      const failure = new Error("Facilitator does not support batch-settlement on eip155:8453");
      mockHttpInitialize.mockRejectedValueOnce(failure);

      await expect(createX402Server({ routes: batchRoute() })).rejects.toBe(failure);
    });
  });
});
