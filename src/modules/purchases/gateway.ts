import { getConfig } from '../../config.js';
import { getPool } from '../../db/pool.js';

export type GatewayOutcome = 'confirmed' | 'declined';

const activeTimers = new Set<NodeJS.Timeout>();

export function isValidCardNumber(cardNumber: string): boolean {
  return /^\d{16}$/.test(cardNumber);
}

function randomBetween(min: number, max: number): number {
  const low = Math.min(min, max);
  const high = Math.max(min, max);
  return low + Math.floor(Math.random() * (high - low + 1));
}

export function evaluateSimulatedCard(cardNumber: string): {
  outcome: GatewayOutcome;
  delayMs: number;
} {
  const config = getConfig();
  const suffix = cardNumber.slice(-4);

  switch (suffix) {
    case '0001':
      return {
        outcome: 'confirmed',
        delayMs: randomBetween(
          config.gatewayFastMinMs,
          config.gatewayFastMaxMs,
        ),
      };
    case '0002':
      return {
        outcome: 'declined',
        delayMs: randomBetween(
          config.gatewayFastMinMs,
          config.gatewayFastMaxMs,
        ),
      };
    case '0003':
      return {
        outcome: 'confirmed',
        delayMs: randomBetween(
          config.gatewaySlowMinMs,
          config.gatewaySlowMaxMs,
        ),
      };
    case '0004':
      return {
        outcome: 'declined',
        delayMs: randomBetween(
          config.gatewaySlowMinMs,
          config.gatewaySlowMaxMs,
        ),
      };
    default:
      return {
        outcome: 'declined',
        delayMs: randomBetween(
          config.gatewayFastMinMs,
          config.gatewayFastMaxMs,
        ),
      };
  }
}

export async function applyGatewayResult(
  ticketId: string,
  outcome: GatewayOutcome,
): Promise<boolean> {
  // Conditional update guarantees R11: never overwrites cancelled or refunded tickets.
  const result = await getPool().query(
    `UPDATE tickets
     SET status = $2, updated_at = NOW()
     WHERE id = $1 AND status = 'pending'`,
    [ticketId, outcome],
  );
  return (result.rowCount ?? 0) > 0;
}

export function scheduleGatewayProcessing(
  ticketId: string,
  cardNumber: string,
): void {
  const { outcome, delayMs } = evaluateSimulatedCard(cardNumber);

  const timer = setTimeout(async () => {
    activeTimers.delete(timer);
    try {
      await applyGatewayResult(ticketId, outcome);
    } catch (err) {
      // Ignore errors if pool was intentionally closed during test teardown
      const message = err instanceof Error ? err.message : String(err);
      if (!message.includes('Cannot use a pool after calling end')) {
        console.error(`Gateway callback failed for ticket ${ticketId}:`, err);
      }
    }
  }, delayMs);

  timer.unref();
  activeTimers.add(timer);
}

export function clearPendingGatewayTimers(): void {
  for (const timer of activeTimers) {
    clearTimeout(timer);
  }
  activeTimers.clear();
}
