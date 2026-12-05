import { describe, expect, it } from "vitest";
import api, { config } from "../../netlify/functions/api.mts";

describe("função Netlify api.mts", () => {
  it("publica em /api/*", () => {
    expect(config.path).toBe("/api/*");
  });

  it("GET /api/saude responde 200", async () => {
    const r = await api(new Request("https://exemplo.netlify.app/api/saude"));
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("application/json");
  });
});
