import type { OrderStatus } from '../types';

const LABELS: Record<string, string> = {
  pending: 'New',
  approved: 'To order',
  picking: 'Picking',
  in_transit: 'In transit',
  delivered: 'Delivered',
  shopping: 'Ordered',
  completed: 'Received',
  cancelled: 'Not delivered',
  New: 'New',
  'To order': 'To order',
  Ordered: 'Ordered',
  Received: 'Received',
  'Not delivered': 'Not delivered',
  Delivered: 'Delivered',
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  const key = String(status);
  const label = LABELS[key] || key;
  const cls = key.toLowerCase().replace(/\s+/g, '-');
  return <span className={`badge badge-${cls}`}>{label}</span>;
}

export function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}
