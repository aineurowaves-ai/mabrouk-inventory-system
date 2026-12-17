/**
 * Softr/Airtable status maps — single source of truth for UI labels.
 */

export const ORDER_STATUSES = [
  'New',
  'To order',
  'Ordered',
  'Received',
  'Not delivered',
  'Deleted',
  'Delivered',
] as const;

export type AirtableOrderStatus = (typeof ORDER_STATUSES)[number];

export const CART_ORDER_FROM_MW = [
  'Ordered from WH',
  'Move to requester WH',
  'Accept to receive from main WH',
  'Received from main WH (confirmed)',
  'Main WH shopped',
  'Declined',
] as const;

export type CartOrderFromMw = (typeof CART_ORDER_FROM_MW)[number];

export const LOG_REASONS = [
  'Order',
  'Consumption',
  'Writeoff',
  'Manual update',
  'Moved to Bar',
  'Moved to Kitchen',
  'Moved to Hotel',
  'Moved to Office',
  'Moved to Cafe',
  'Moved to Spa',
] as const;

/** Airtable User.Role → app RoleId */
export const AIRTABLE_ROLE_MAP: Record<string, string> = {
  Manager: 'manager',
  'Warehouse User': 'warehouse',
  'Stock Control User': 'stock-control',
  'Courier User': 'courier',
  'Kitchen User': 'kitchen',
  'Bar User': 'bar',
  'Hotel User': 'hotel',
  'Office User': 'office',
  'Cafe User': 'cafe',
  'Spa user': 'spa',
};

export const AIRTABLE_ROLE_LABEL: Record<string, string> = {
  manager: 'Manager',
  warehouse: 'Warehouse User',
  'stock-control': 'Stock Control User',
  courier: 'Courier User',
  kitchen: 'Kitchen User',
  bar: 'Bar User',
  hotel: 'Hotel User',
  office: 'Office User',
  cafe: 'Cafe User',
  spa: 'Spa user',
};

/**
 * Shop Order.Status → app model:
 * - New (active) — formed order on Active Orders
 * - Received / Not delivered / Deleted — Order history
 * Legacy Softr "To order" / "Ordered" still count as active New.
 */
export function mapOrderStatus(raw: string): string {
  const s = raw.trim();
  if (!s) return 'New';
  const lower = s.toLowerCase();
  if (lower === 'pending' || lower === 'approved' || lower === 'to order') return 'New';
  if (
    lower === 'shopping' ||
    lower === 'picking' ||
    lower === 'in_transit' ||
    lower === 'ordered'
  ) {
    return 'New';
  }
  if (lower === 'completed' || lower === 'delivered' || lower === 'received') {
    return 'Received';
  }
  if (lower === 'cancelled' || lower === 'not delivered') return 'Not delivered';
  if (lower === 'deleted') return 'Deleted';
  return s;
}

/** Legacy internal statuses still used by some pages */
export function mapOrderStatusToLegacy(raw: string): string {
  const s = mapOrderStatus(raw);
  if (s === 'New') return 'pending';
  if (s === 'Received' || s === 'Delivered') return 'completed';
  if (s === 'Not delivered' || s === 'Deleted') return 'cancelled';
  return 'pending';
}

/** Closed / history statuses (no longer actionable on Active Orders). */
export function isClosedShopStatus(status: string) {
  return (
    status === 'Received' ||
    status === 'Not delivered' ||
    status === 'Deleted'
  );
}

export function isActiveShopStatus(status: string) {
  return !isClosedShopStatus(status);
}

export function isHistoryShopStatus(status: string) {
  return isClosedShopStatus(status);
}
