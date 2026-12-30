import type { AuthUser } from '../auth/service.js';
import type { EventWithAvailability } from './service.js';

export interface ManagementPageHooks {
  renderDashboard?: (event: EventWithAvailability) => Promise<string>;
  renderCheckin?: (
    event: EventWithAvailability,
    opts?: { checkinMessage?: string; checkinOk?: boolean },
  ) => string;
  renderCancellation?: (event: EventWithAvailability) => string;
}

export interface StorefrontHooks {
  renderEventAction?: (
    event: EventWithAvailability,
    user?: AuthUser,
  ) => string;
}

const managementHooks: ManagementPageHooks = {};
const storefrontHooks: StorefrontHooks = {};

export function registerManagementHooks(hooks: ManagementPageHooks): void {
  Object.assign(managementHooks, hooks);
}

export function getManagementHooks(): ManagementPageHooks {
  return managementHooks;
}

export function registerStorefrontHooks(hooks: StorefrontHooks): void {
  Object.assign(storefrontHooks, hooks);
}

export function getStorefrontHooks(): StorefrontHooks {
  return storefrontHooks;
}
