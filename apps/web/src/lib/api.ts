import { healthResponseSchema, type HealthResponse } from "@cl/shared";

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch("/api/health");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return healthResponseSchema.parse(await res.json());
}
