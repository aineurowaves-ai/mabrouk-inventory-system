import { DEFAULT_ROLE_EMAILS } from '../context/AuthContext';
import { AIRTABLE_ROLE_MAP } from '../data/airtableMaps';
import type { MessageKey } from '../i18n/translations';
import type { RoleId } from '../types';
import { departmentFromRoleLabel } from './groupWhRequests';

function looksLikeEmail(value: string): boolean {
  return value.includes('@');
}

/** Map Airtable "Kitchen User" / "Manager" → RoleId */
export function roleIdFromAirtableLabel(raw?: string | null): RoleId | undefined {
  const label = raw?.trim();
  if (!label || looksLikeEmail(label)) return undefined;

  const exact = AIRTABLE_ROLE_MAP[label] as RoleId | undefined;
  if (exact) return exact;

  const fuzzy = Object.entries(AIRTABLE_ROLE_MAP).find(([name]) =>
    label.toLowerCase().includes(name.toLowerCase()),
  )?.[1] as RoleId | undefined;
  if (fuzzy) return fuzzy;

  const lower = label.toLowerCase();
  if (lower.includes('stock')) return 'stock-control';
  if (lower.includes('manager')) return 'manager';
  if (lower.includes('warehouse')) return 'warehouse';
  if (lower.includes('courier')) return 'courier';
  return undefined;
}

/** Map requester email → RoleId using known Softr/test users */
export function roleIdFromEmail(email?: string | null): RoleId | undefined {
  const em = email?.trim().toLowerCase();
  if (!em) return undefined;
  for (const [roleId, known] of Object.entries(DEFAULT_ROLE_EMAILS)) {
    if (known.toLowerCase() === em) return roleId as RoleId;
  }
  return undefined;
}

type TranslateFn = (key: MessageKey, vars?: Record<string, string | number>) => string;

/**
 * Human label for who placed a shop order: Manager / Warehouse / Stock Control / Kitchen…
 * Never returns a raw email.
 */
export function orderedByLabel(
  opts: {
    roleFromUser?: string | null;
    emailUser?: string | null;
    requestedBy?: string | null;
  },
  t: TranslateFn,
  hasMessage: (key: string) => key is MessageKey,
): string {
  const roleId =
    roleIdFromAirtableLabel(opts.roleFromUser) ||
    roleIdFromEmail(opts.emailUser) ||
    roleIdFromEmail(opts.requestedBy);

  if (roleId) {
    const key = `role.${roleId}` as MessageKey;
    if (hasMessage(key)) return t(key);
  }

  const dept = departmentFromRoleLabel(opts.roleFromUser || undefined);
  if (dept) return t(`dept.${dept}` as MessageKey);

  const raw = opts.roleFromUser?.trim();
  if (raw && !looksLikeEmail(raw)) {
    return raw.replace(/\s*user$/i, '').trim() || raw;
  }

  return '—';
}
