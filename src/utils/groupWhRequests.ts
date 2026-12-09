import type { CartRecord, DepartmentId } from '../types';

/** Same window as Shopping Active Orders — sequential Cart creates per dept submit. */
const CLUSTER_WINDOW_MS = 90_000;

const DEPT_IDS: DepartmentId[] = ['kitchen', 'bar', 'office', 'hotel', 'cafe', 'spa'];

export type WhRequestLine = CartRecord & {
  department?: DepartmentId;
};

export type WhRequestGroup = {
  id: string;
  createdAt: string;
  requestedBy: string;
  emailUser?: string;
  department?: DepartmentId;
  /** Raw Airtable Role (from User) for display fallback */
  roleFromUser?: string;
  status: string;
  statusMixed: boolean;
  lines: WhRequestLine[];
  recordIds: string[];
  positionCount: number;
  totalQuantity: number;
};

function requesterKey(line: CartRecord): string {
  return String(line.emailUser || line.requestedBy || '')
    .trim()
    .toLowerCase();
}

function timeMs(iso?: string): number {
  if (!iso) return 0;
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? t : 0;
}

/**
 * Map Cart "Role (from User)" / role labels → destination department.
 * Applies to all 6 ordering departments (kitchen, bar, office, hotel, cafe, spa).
 */
export function departmentFromRoleLabel(roleLabel?: string | null): DepartmentId | undefined {
  if (!roleLabel) return undefined;
  const raw = roleLabel.toLowerCase();
  for (const dept of DEPT_IDS) {
    if (raw.includes(dept)) return dept;
  }
  return undefined;
}

export function destinationDepartment(line: CartRecord): DepartmentId | undefined {
  return departmentFromRoleLabel(line.roleFromUser);
}

function clusterLines(lines: CartRecord[]): CartRecord[][] {
  const asc = [...lines].sort((a, b) => {
    const dt = timeMs(a.createdAt) - timeMs(b.createdAt);
    if (dt !== 0) return dt;
    return String(a.id).localeCompare(String(b.id));
  });

  const clusters: CartRecord[][] = [];
  for (const line of asc) {
    const last = clusters[clusters.length - 1];
    if (last) {
      const prev = last[last.length - 1];
      const sameUser = requesterKey(line) === requesterKey(prev);
      const sameDept =
        destinationDepartment(line) === destinationDepartment(prev) ||
        (!destinationDepartment(line) && !destinationDepartment(prev));
      const closeInTime =
        Math.abs(timeMs(line.createdAt) - timeMs(prev.createdAt)) <= CLUSTER_WINDOW_MS;
      if (sameUser && sameDept && closeInTime) {
        last.push(line);
        continue;
      }
    }
    clusters.push([line]);
  }
  return clusters;
}

function toGroup(cluster: CartRecord[]): WhRequestGroup {
  const first = cluster[0];
  const statuses = [
    ...new Set(cluster.map((c) => String(c.orderFromMw || '')).filter(Boolean)),
  ];
  const department =
    destinationDepartment(first) ||
    cluster.map(destinationDepartment).find(Boolean);

  let createdAt = first.createdAt || '';
  for (const line of cluster) {
    if (line.createdAt && timeMs(line.createdAt) < timeMs(createdAt)) {
      createdAt = line.createdAt;
    }
  }

  const lines: WhRequestLine[] = cluster.map((c) => ({
    ...c,
    department: destinationDepartment(c) || department,
  }));

  const recordIds = cluster.map((c) => c.id).filter(Boolean);

  return {
    id: `wh-${recordIds[0] || first.id}-${cluster.length}`,
    createdAt,
    requestedBy: first.requestedBy || first.emailUser || '',
    emailUser: first.emailUser || first.requestedBy || '',
    department,
    roleFromUser: first.roleFromUser,
    status: statuses[0] || String(first.orderFromMw || ''),
    statusMixed: statuses.length > 1,
    lines,
    recordIds,
    positionCount: lines.length,
    totalQuantity: lines.reduce((sum, line) => sum + (Number(line.amount) || 0), 0),
  };
}

/**
 * Group flat Cart WH request lines into department order batches.
 * Key: same requester email + same destination dept + createdAt within 90s.
 */
export function groupWhRequests(lines: CartRecord[]): WhRequestGroup[] {
  return clusterLines(lines)
    .map(toGroup)
    .sort((a, b) => timeMs(b.createdAt) - timeMs(a.createdAt));
}
