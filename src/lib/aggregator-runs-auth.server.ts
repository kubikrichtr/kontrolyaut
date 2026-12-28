import { createHash, timingSafeEqual } from "node:crypto";

/** Constant-time bearer check for the CARS-EU server; an unset secret keeps the endpoint closed. */
export function isAggregatorRunsAuthorized(request: Request, secret: string | undefined): boolean {
  const match = /^Bearer ([^\s,]+)$/.exec(request.headers.get("authorization") ?? "");
  const token = match?.[1];
  if (!secret || !token) return false;

  const digest = (value: string) => createHash("sha256").update(value, "utf8").digest();
  return timingSafeEqual(digest(token), digest(secret));
}
