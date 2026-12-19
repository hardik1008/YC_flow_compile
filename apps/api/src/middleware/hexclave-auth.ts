import type { NextFunction, Request, Response } from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";
import type { Config } from "../config";

export const ACCESS_TOKEN_HEADER = "x-stack-access-token";

export type TokenVerifier = (token: string) => Promise<string>;

/**
 * Local JWT verification against the project JWKS (ES256). Preferred over the
 * `/users/me` REST check because it adds no per-request round trip to Hexclave
 * on the compile path.
 *
 * `createRemoteJWKSet` caches and rotates the key set itself, so this is built
 * once per process.
 */
export const createJwksVerifier = (config: Config): TokenVerifier => {
  const projectId = config.hexclaveProjectId;
  if (!projectId) {
    throw new Error("ENABLE_HEXCLAVE is true but HEXCLAVE_PROJECT_ID is missing.");
  }

  const jwks = createRemoteJWKSet(
    new URL(
      `https://api.hexclave.com/api/v1/projects/${projectId}/.well-known/jwks.json`
    )
  );

  return async (token: string) => {
    const { payload } = await jwtVerify(token, jwks, { audience: projectId });
    if (!payload.sub) throw new Error("Token has no subject claim.");
    return payload.sub;
  };
};

/**
 * Requires a valid Hexclave access token and pins the authenticated user id to
 * `response.locals.userId`.
 *
 * Registered only when ENABLE_HEXCLAVE is true (PRD §5.5), so the standalone
 * demo path stays unauthenticated and fully functional.
 */
export const hexclaveAuth =
  (verify: TokenVerifier) =>
  async (request: Request, response: Response, next: NextFunction) => {
    const header = request.header(ACCESS_TOKEN_HEADER);
    const bearer = request.header("authorization")?.replace(/^Bearer\s+/i, "");
    const token = header ?? bearer;

    if (!token) {
      response.status(401).json({
        error: {
          code: "unauthenticated",
          message: `Missing ${ACCESS_TOKEN_HEADER} header.`
        }
      });
      return;
    }

    try {
      response.locals.userId = await verify(token);
      next();
    } catch (error) {
      // The reason is logged but not returned: a verification failure should
      // not tell a caller which part of the token was wrong.
      console.warn("Hexclave token verification failed", {
        requestId: response.locals.requestId,
        message: error instanceof Error ? error.message : String(error)
      });
      response.status(401).json({
        error: { code: "unauthenticated", message: "Invalid access token." }
      });
    }
  };
