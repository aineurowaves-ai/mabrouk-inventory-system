import type { OrderStatus } from '../types';
import { useLanguage } from '../context/LanguageContext';
import type { MessageKey } from '../i18n/translations';
import { messages } from '../i18n/translations';

const STATUS_KEY: Record<string, MessageKey> = {
  pending: 'status.New',
  approved: 'status.To order',
  picking: 'status.Picking',
  in_transit: 'status.In transit',
  delivered: 'status.Delivered',
  shopping: 'status.Ordered',
  completed: 'status.Received',
  cancelled: 'status.Not delivered',
  New: 'status.New',
  'To order': 'status.To order',
  Ordered: 'status.Ordered',
  Received: 'status.Received',
  'Not delivered': 'status.Not delivered',
  Deleted: 'status.Deleted',
  Delivered: 'status.Delivered',
  Created: 'status.Created',
  'Ordered from WH': 'status.Ordered from WH',
  'Move to requester WH': 'status.Move to requester WH',
  'Accept to receive from main WH': 'status.Accept to receive from main WH',
  'Received from main WH (confirmed)': 'status.Received from main WH (confirmed)',
  'Main WH shopped': 'status.Main WH shopped',
  Declined: 'status.Declined',
  Aggregated: 'status.Aggregated',
  Ingredient: 'status.Ingredient',
  'Sub recipe': 'status.Sub recipe',
};

/** Cart statuses that read clearer with destination dept in the label. */
const DEPT_AWARE_STATUS = new Set([
  'Move to requester WH',
  'Accept to receive from main WH',
  'Received from main WH (confirmed)',
]);

type TranslateFn = (
  key: MessageKey,
  vars?: Record<string, string | number>,
) => string;

export function statusLabel(
  status: string,
  t: TranslateFn,
  opts?: { destination?: string },
) {
  const key = STATUS_KEY[status];
  if (!key) return status;

  const dept = opts?.destination?.trim();
  if (dept && DEPT_AWARE_STATUS.has(status)) {
    const withDept = `${key}.toDept` as MessageKey;
    if (hasMessage(withDept)) {
      return t(withDept, { dept });
    }
  }

  return t(key);
}

export function StatusBadge({
  status,
  destination,
}: {
  status: OrderStatus;
  /** Destination department display name (Kitchen, Bar, …) for Cart labels. */
  destination?: string;
}) {
  const { t } = useLanguage();
  const key = String(status);
  const label = statusLabel(key, t, { destination });
  const cls = key
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return <span className={`badge badge-${cls}`}>{label}</span>;
}

export { formatDate, formatOrderDateTime } from '../utils/dates';

export function hasMessage(key: string): key is MessageKey {
  return key in messages.en;
}
