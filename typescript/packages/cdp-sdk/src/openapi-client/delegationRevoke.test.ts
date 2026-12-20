import { beforeEach, describe, expect, it, vi } from "vitest";
import type { InternalAxiosRequestConfig } from "axios";

import { configure, getAxiosInstance } from "./cdpApiClient.js";
import {
  revokeDelegationForEndUser,
  revokeDelegationForEndUserAccount,
  revokeDelegationForEndUserAccountDeprecated,
  revokeDelegationForEndUserDeprecated,
} from "./generated/end-user-accounts/end-user-accounts.js";
import type { RevokeDelegationRequest } from "./generated/coinbaseDeveloperPlatformAPIs.schemas.js";

// Exercise generated requests and the real Axios serialization, without signing or sending them.
vi.mock("../auth/hooks/axios", () => ({ withAuth: (instance: unknown) => instance }));

const base = "https://api.cdp.coinbase.com/platform";
const userId = "test-user";
const address = "0x0000000000000000000000000000000000000001";
const userPath = `/v2/embedded-wallet-api/end-users/${userId}/delegation`;
const accountPath = `/v2/embedded-wallet-api/end-users/${userId}/address/${address}/delegation`;

type RevokeCall = (body: RevokeDelegationRequest, idempotencyKey?: string) => Promise<void>;

const operations: { name: string; method: string; path: string; call: RevokeCall }[] = [
  {
    name: "user revocation",
    method: "post",
    path: `${userPath}/revoke`,
    call: (body, key) => revokeDelegationForEndUser(userId, body, undefined, key),
  },
  {
    name: "account revocation",
    method: "post",
    path: `${accountPath}/revoke`,
    call: (body, key) => revokeDelegationForEndUserAccount(userId, address, body, undefined, key),
  },
  {
    name: "deprecated user revocation",
    method: "delete",
    path: userPath,
    call: (body, key) => revokeDelegationForEndUserDeprecated(userId, body, undefined, key),
  },
  {
    name: "deprecated account revocation",
    method: "delete",
    path: accountPath,
    call: (body, key) =>
      revokeDelegationForEndUserAccountDeprecated(userId, address, body, undefined, key),
  },
];

describe("delegation revoke HTTP requests", () => {
  let requests: InternalAxiosRequestConfig[];

  beforeEach(() => {
    requests = [];
    configure({ apiKeyId: "test-id", apiKeySecret: "test-secret" });
    getAxiosInstance().defaults.adapter = async config => {
      requests.push(config);
      return { data: "", status: 204, statusText: "No Content", headers: {}, config };
    };
  });

  for (const { name, method, path, call } of operations) {
    it(`${name} preserves its method, route, body, and idempotency key`, async () => {
      const body = { walletSecretId: "test-wallet-secret-id" };
      await expect(call(body, "revoke-test-key")).resolves.toBe("");

      expect(requests).toHaveLength(1);
      const request = requests[0];
      expect(request.method).toBe(method);
      expect(getAxiosInstance().getUri(request)).toBe(`${base}${path}`);
      expect(request.headers.get("Content-Type")).toBe("application/json");
      expect(request.headers.get("X-Idempotency-Key")).toBe("revoke-test-key");
      expect(JSON.parse(request.data)).toEqual(body);
    });

    it(`${name} sends an empty body without inventing an idempotency key`, async () => {
      await expect(call({})).resolves.toBe("");

      expect(requests).toHaveLength(1);
      expect(JSON.parse(requests[0].data)).toEqual({});
      expect(requests[0].headers.has("X-Idempotency-Key")).toBe(false);
    });
  }
});
