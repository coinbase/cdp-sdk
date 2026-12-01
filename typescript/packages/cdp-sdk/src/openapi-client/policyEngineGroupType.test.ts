import { describe, it, expect, vi, beforeEach } from "vitest";
import type { AxiosRequestConfig, InternalAxiosRequestConfig } from "axios";

import { configure, getAxiosInstance } from "./cdpApiClient.js";
import * as policyEngine from "./generated/policy-engine/policy-engine.js";
import type { PolicyGroupType } from "./generated/coinbaseDeveloperPlatformAPIs.schemas.js";
import type {
  CreatePolicyBody,
  PausePolicyRequest,
  SimulatePoliciesRequest,
  UpdatePolicyBody,
} from "./generated/coinbaseDeveloperPlatformAPIs.schemas.js";

vi.mock("../auth/hooks/axios", () => ({ withAuth: (instance: unknown) => instance }));

const base = "https://api.cdp.coinbase.com/platform";
const policyId = "123e4567-e89b-12d3-a456-426614174000";

type Call = (groupType?: PolicyGroupType) => Promise<unknown>;

const calls: Record<string, { method: string; path: string; call: Call }> = {
  listPolicies: {
    method: "get",
    path: "/v2/policy-engine/policies",
    call: groupType => policyEngine.listPolicies(groupType && { groupType }),
  },
  createPolicy: {
    method: "post",
    path: "/v2/policy-engine/policies",
    call: groupType =>
      policyEngine.createPolicy({} as CreatePolicyBody, groupType && { groupType }),
  },
  getPolicyById: {
    method: "get",
    path: `/v2/policy-engine/policies/${policyId}`,
    call: groupType => policyEngine.getPolicyById(policyId, groupType && { groupType }),
  },
  updatePolicy: {
    method: "put",
    path: `/v2/policy-engine/policies/${policyId}`,
    call: groupType =>
      policyEngine.updatePolicy(policyId, {} as UpdatePolicyBody, groupType && { groupType }),
  },
  deletePolicy: {
    method: "delete",
    path: `/v2/policy-engine/policies/${policyId}`,
    call: groupType => policyEngine.deletePolicy(policyId, groupType && { groupType }),
  },
  pausePolicy: {
    method: "post",
    path: `/v2/policy-engine/policies/${policyId}/pause`,
    call: groupType =>
      policyEngine.pausePolicy(policyId, {} as PausePolicyRequest, groupType && { groupType }),
  },
  resumePolicy: {
    method: "post",
    path: `/v2/policy-engine/policies/${policyId}/resume`,
    call: groupType => policyEngine.resumePolicy(policyId, groupType && { groupType }),
  },
  simulatePolicies: {
    method: "post",
    path: "/v2/policy-engine/simulate",
    call: groupType =>
      policyEngine.simulatePolicies({} as SimulatePoliciesRequest, groupType && { groupType }),
  },
};

describe("policy-engine groupType query parameter", () => {
  let captured: AxiosRequestConfig | undefined;

  beforeEach(() => {
    captured = undefined;
    configure({ apiKeyId: "id", apiKeySecret: "secret" });
    getAxiosInstance().defaults.adapter = async (config: InternalAxiosRequestConfig) => {
      captured = config;
      return { data: {}, status: 200, statusText: "OK", headers: {}, config };
    };
  });

  const requestUri = () => getAxiosInstance().getUri(captured as AxiosRequestConfig);

  for (const [name, { method, path, call }] of Object.entries(calls)) {
    it(`${name} sends no query parameter when groupType is omitted`, async () => {
      await call();
      expect(captured?.method).toBe(method);
      expect(requestUri()).toBe(`${base}${path}`);
    });

    it(`${name} sends ?groupType=entity`, async () => {
      await call("entity");
      expect(requestUri()).toBe(`${base}${path}?groupType=entity`);
    });

    it(`${name} sends ?groupType=project`, async () => {
      await call("project");
      expect(requestUri()).toBe(`${base}${path}?groupType=project`);
    });
  }
});
