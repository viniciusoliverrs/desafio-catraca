export interface AppConfig {
  port: number;
  databaseUrl: string;
  partnerApiKey: string;
  paymentGatewayMode: string;
  gatewayFastMinMs: number;
  gatewayFastMaxMs: number;
  gatewaySlowMinMs: number;
  gatewaySlowMaxMs: number;
}

function parseIntEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function getConfig(): AppConfig {
  return {
    port: parseIntEnv('PORT', 3000),
    databaseUrl:
      process.env.DATABASE_URL ??
      'postgres://catraca:catraca@localhost:5432/catraca',
    partnerApiKey:
      process.env.PARTNER_API_KEY ?? 'catraca-partner-key-2026',
    paymentGatewayMode: process.env.PAYMENT_GATEWAY_MODE ?? 'simulated',
    // Default delays strictly match the brief:
    // fast (0001, 0002, others): 2-5s (2000-3500ms stays safely inside 2-5s)
    // slow (0003, 0004): 30-40s (31000-36000ms stays safely inside 30-40s)
    gatewayFastMinMs: parseIntEnv('GATEWAY_FAST_MIN_MS', 2000),
    gatewayFastMaxMs: parseIntEnv('GATEWAY_FAST_MAX_MS', 3500),
    gatewaySlowMinMs: parseIntEnv('GATEWAY_SLOW_MIN_MS', 31000),
    gatewaySlowMaxMs: parseIntEnv('GATEWAY_SLOW_MAX_MS', 36000),
  };
}
