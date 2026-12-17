import type { Order, OrderLine } from '../types';

/** Airtable Order rows are one product each — group lines that belong to one Shopping submit. */
const CLUSTER_WINDOW_MS = 90_000;

export type GroupedOrderLine = OrderLine & {
  recordId?: string;
  price?: number;
  status: string;
};

export type OrderGroup = {
  id: string;
  createdAt: string;
  requestedBy: string;
  emailUser?: string;
  /** Raw Airtable Role (from User) for Ordered-by display */
  roleFromUser?: string;
  courierEmail?: string;
  status: string;
  statusMixed: boolean;
  lines: GroupedOrderLine[];
  recordIds: string[];
  positionCount: number;
  totalQuantity: number;
  totalPrice: number;
};

function requesterKey(order: Order): string {
  return String(order.emailUser || order.requestedBy || '')
    .trim()
    .toLowerCase();
}

function timeMs(iso: string): number {
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? t : 0;
}

function clusterOrders(orders: Order[]): Order[][] {
  const asc = [...orders].sort((a, b) => {
    const dt = timeMs(a.createdAt) - timeMs(b.createdAt);
    if (dt !== 0) return dt;
    return String(a.recordId || a.id).localeCompare(String(b.recordId || b.id));
  });

  const clusters: Order[][] = [];
  for (const order of asc) {
    const last = clusters[clusters.length - 1];
    if (last) {
      const prev = last[last.length - 1];
      const sameUser = requesterKey(order) === requesterKey(prev);
      const closeInTime =
        Math.abs(timeMs(order.createdAt) - timeMs(prev.createdAt)) <= CLUSTER_WINDOW_MS;
      if (sameUser && closeInTime) {
        last.push(order);
        continue;
      }
    }
    clusters.push([order]);
  }
  return clusters;
}

/** Prefer Airtable record id; never use display ORD-* ids for mutations. */
function airtableRecordId(order: Order): string | undefined {
  if (order.recordId && order.recordId.startsWith('rec')) return order.recordId;
  if (order.id && order.id.startsWith('rec')) return order.id;
  return order.recordId || undefined;
}

function toGroup(cluster: Order[]): OrderGroup {
  const first = cluster[0];
  const statuses = [...new Set(cluster.map((o) => String(o.status)))];
  const lines: GroupedOrderLine[] = cluster.flatMap((order) => {
    const recordId = airtableRecordId(order);
    return order.lines.map((line) => ({
      ...line,
      recordId,
      price: order.price,
      status: String(order.status),
    }));
  });
  const recordIds = cluster
    .map((o) => airtableRecordId(o))
    .filter((id): id is string => Boolean(id));

  let createdAt = first.createdAt;
  for (const order of cluster) {
    if (timeMs(order.createdAt) < timeMs(createdAt)) createdAt = order.createdAt;
  }

  const roleFromUser =
    cluster.map((o) => o.roleFromUser).find((r) => Boolean(r?.trim())) ||
    undefined;

  return {
    id: `grp-${recordIds[0] || first.id}-${cluster.length}`,
    createdAt,
    requestedBy: first.requestedBy,
    emailUser: first.emailUser || String(first.requestedBy || ''),
    roleFromUser,
    courierEmail: first.courierEmail,
    status: statuses[0] || String(first.status),
    statusMixed: statuses.length > 1,
    lines,
    recordIds,
    positionCount: lines.length,
    totalQuantity: lines.reduce((sum, line) => sum + (Number(line.quantity) || 0), 0),
    totalPrice: cluster.reduce((sum, order) => {
      if (order.sumTotal != null) return sum + Number(order.sumTotal);
      if (order.price != null) {
        const qty = order.lines.reduce((q, l) => q + (Number(l.quantity) || 0), 0);
        return sum + Number(order.price) * (qty || 1);
      }
      return sum;
    }, 0),
  };
}

/**
 * Group flat Airtable Order line-items into Shopping batches.
 * Key: same requester email + createdAt within 90s of the previous line in the cluster
 * (covers sequential createShopOrder submits with no parent Order id in Airtable).
 */
export function groupShopOrders(orders: Order[]): OrderGroup[] {
  return clusterOrders(orders)
    .map(toGroup)
    .sort((a, b) => timeMs(b.createdAt) - timeMs(a.createdAt));
}
