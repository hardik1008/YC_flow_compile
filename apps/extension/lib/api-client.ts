import {
  CompileSessionResponseSchema,
  type CompileSessionRequest,
  type CompileSessionResponse
} from "@compile/shared";

const API_BASE =
  import.meta.env.WXT_PUBLIC_API_BASE_URL || "http://localhost:8787";

export const compileSession = async (
  body: CompileSessionRequest
): Promise<CompileSessionResponse> => {
  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => controller.abort(), 90_000);
  try {
    const response = await fetch(`${API_BASE}/v1/compile-session`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-request-id": crypto.randomUUID()
      },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    const json: unknown = await response.json();
    if (!response.ok) {
      const message =
        typeof json === "object" &&
        json !== null &&
        "message" in json &&
        typeof json.message === "string"
          ? json.message
          : `Compiler returned ${response.status}.`;
      throw new Error(message);
    }
    return CompileSessionResponseSchema.parse(json);
  } finally {
    globalThis.clearTimeout(timeout);
  }
};
