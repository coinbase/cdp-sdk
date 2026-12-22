import { beforeEach, describe, expect, it, vi } from "vitest";

import { configure, getAxiosInstance } from "./cdpApiClient.js";
import { searchX402Resources } from "./generated/x402-facilitator/x402-facilitator.js";

vi.mock("../auth/hooks/axios", () => ({ withAuth: (instance: unknown) => instance }));

describe("searchX402Resources query parameters", () => {
  let params: URLSearchParams;

  beforeEach(() => {
    configure({});
    const client = getAxiosInstance();
    client.defaults.adapter = async config => {
      params = new URL(client.getUri(config)).searchParams;
      return { data: { resources: [] }, status: 200, statusText: "OK", headers: {}, config };
    };
  });

  it("sends a single tag under the plain tags key", async () => {
    await searchX402Resources({ tags: ["read web page"], limit: 20 });

    expect(params.getAll("tags")).toEqual(["read web page"]);
    expect(params.has("tags[]")).toBe(false);
    expect(params.get("limit")).toBe("20");
  });

  it("repeats filter keys and preserves each value", async () => {
    const tags = ["A&B", "C++"];
    const extensions = ["bazaar", "payment-identifier"];
    const bundleSlugs = ["research", "news"];
    await searchX402Resources({ tags, extensions, bundleSlugs });

    expect(params.getAll("tags")).toEqual(tags);
    expect(params.getAll("extensions")).toEqual(extensions);
    expect(params.getAll("bundleSlugs")).toEqual(bundleSlugs);
  });
});
