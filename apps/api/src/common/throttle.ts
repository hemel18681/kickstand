/**
 * Limits are set once from config at start-up and read by the throttler per request,
 * so tests can raise them without touching decorators.
 */
let authLimit = 5;
let defaultLimit = 120;

export function setRateLimits(limits: { perMinute: number; authPerMinute: number }) {
  defaultLimit = limits.perMinute;
  authLimit = limits.authPerMinute;
}

export const authRateLimit = () => authLimit;
export const defaultRateLimit = () => defaultLimit;
