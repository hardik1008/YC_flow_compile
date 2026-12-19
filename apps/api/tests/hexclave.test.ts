import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { loadConfig } from "../src/config";
import { hexclaveAuth, ACCESS_TOKEN_HEADER } from "../src/middleware/hexclave-auth";

const config = (env: NodeJS.ProcessEnv = {}) =>
  loadConfig({ NODE_ENV: "test", ...env });

const guarded = (verify: (token: string) => Promise<string>) => {
  const app = express();
  app.use(hexclaveAuth(verify));
  app.get("/protected", (_req, res) => res.json({ userId: res.locals.userId }));
  return app;
};

describe("hexclaveAuth", () => {
  it("rejects a request with no access token", async () => {
    const verify = vi.fn();
    const response = await request(guarded(verify)).get("/protected");

    expect(response.status).toBe(401);
    expect(verify).not.toHaveBeenCalled();
  });

  it("rejects an invalid token without leaking the reason", async () => {
    const verify = vi.fn().mockRejectedValue(new Error("signature mismatch"));
    const response = await request(guarded(verify))
      .get("/protected")
      .set(ACCESS_TOKEN_HEADER, "bad-token");

    expect(response.status).toBe(401);
    expect(JSON.stringify(response.body)).not.toContain("signature mismatch");
  });

  it("pins the verified subject to res.locals.userId", async () => {
    const verify = vi.fn().mockResolvedValue("user_123");
    const response = await request(guarded(verify))
      .get("/protected")
      .set(ACCESS_TOKEN_HEADER, "good-token");

    expect(response.status).toBe(200);
    expect(response.body.userId).toBe("user_123");
  });

  it("accepts a bearer authorization header", async () => {
    const response = await request(guarded(async () => "user_123"))
      .get("/protected")
      .set("authorization", "Bearer good-token");

    expect(response.status).toBe(200);
  });
});

describe("app wiring", () => {
  it("leaves the standalone path unauthenticated when the flag is off", async () => {
    const app = createApp({ config: config() });

    const health = await request(app).get("/health");
    expect(health.body.auth).toBe("none");

    const compile = await request(app)
      .post("/v1/predict")
      .send({ sessionId: "s1", destination: "other", activity: [] });
    expect(compile.status).not.toBe(401);
  });

  it("guards the compile surface but not /health when the flag is on", async () => {
    const app = createApp({
      config: config({ ENABLE_HEXCLAVE: "true" }),
      verifyAccessToken: async () => "user_123"
    });

    const health = await request(app).get("/health");
    expect(health.status).toBe(200);
    expect(health.body.auth).toBe("hexclave");

    const unauthenticated = await request(app)
      .post("/v1/predict")
      .send({ sessionId: "s1", destination: "other", activity: [] });
    expect(unauthenticated.status).toBe(401);

    const authenticated = await request(app)
      .post("/v1/predict")
      .set(ACCESS_TOKEN_HEADER, "good-token")
      .send({ sessionId: "s1", destination: "other", activity: [] });
    expect(authenticated.status).not.toBe(401);
  });
});
