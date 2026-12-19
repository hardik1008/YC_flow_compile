/** Mirrors lib/api-client.ts so error states can name the backend URL (§25.2). */
export const API_BASE_URL =
  import.meta.env.WXT_PUBLIC_API_BASE_URL || "http://localhost:8787";
