import { Fragment, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { isActiveShopStatus, isHistoryShopStatus } from '../data/airtableMaps';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { useLanguage } from '../context/LanguageContext';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PageHeader, EmptyState } from '../components/PageHeader';
import {
  StatusBadge,
  formatOrderDateTime,
  hasMessage,
} from '../components/StatusBadge';
import type { MessageKey } from '../i18n/translations';
import type { OrderStatus } from '../types';
import { formatMad } from '../utils/formatMoney';
import { groupShopOrders, type OrderGroup } from '../utils/groupOrders';
import { orderedByLabel } from '../utils/orderedBy';

type Mode =
  | 'active-internal'
  | 'active-shop'
  | 'active-warehouse'
  | 'history-shop'
  | 'courier';

const TITLE_KEYS: Record<Mode, { title: MessageKey; subtitle: MessageKey }> = {
  'active-internal': {
    title: 'nav.Active orders (from warehouse)',
    subtitle: 'page.ordersActiveInternal',
  },
  'active-shop': {
    title: 'nav.Active orders (shop)',
    subtitle: 'page.ordersActiveShop',
  },
  'active-warehouse': {
    title: 'nav.Active orders',
    subtitle: 'page.ordersActiveWh',
  },
  'history-shop': {
    title: 'nav.Order history (shop)',
    subtitle: 'page.ordersHistory',
  },
  courier: {
    title: 'nav.Active orders',
    subtitle: 'page.ordersCourier',
  },
};

/** Allow actual arrived qty ≥ 0 (including over-delivery); never negative. */
function clampReceived(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return value;
}

export function OrdersPage({ mode }: { mode: Mode }) {
  const { role, email } = useAuth();
  const {
    orders,
    setOrderStatus,
    receiveCartLines,
    addToShopCart,
  } = useInventory();
  const { t, lang } = useLanguage();
  const meta = TITLE_KEYS[mode];
  const [flash, setFlash] = useState('');
  const [busy, setBusy] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  /** Group id currently in "correct quantities" edit mode */
  const [correctingId, setCorrectingId] = useState<string | null>(null);
  /** Per Airtable order record id → received qty (defaults to ordered) */
  const [receivedByRecord, setReceivedByRecord] = useState<Record<string, number>>({});
  /** Pending delete confirmation for an Active Orders group */
  const [deleteGroup, setDeleteGroup] = useState<OrderGroup | null>(null);

  const list = useMemo(() => {
    if (mode === 'active-internal') {
      return receiveCartLines(email).map((c) => ({
        id: c.id,
        recordId: c.id,
        type: 'internal' as const,
        status: c.orderFromMw || 'Move to requester WH',
        from: 'main' as const,
        to: role?.department || 'kitchen',
        requestedBy: c.emailUser || '',
        createdAt: c.createdAt || '',
        updatedAt: c.createdAt || '',
        lines: [
          {
            itemId: c.ingredientId || c.id,
            name: c.name,
            quantity: c.amount,
            unit: c.unit,
          },
        ],
      }));
    }

    return orders.filter((o) => {
      if (mode === 'active-shop' || mode === 'active-warehouse') {
        return isActiveShopStatus(String(o.status));
      }
      if (mode === 'history-shop') {
        return isHistoryShopStatus(String(o.status));
      }
      if (mode === 'courier') {
        return isActiveShopStatus(String(o.status));
      }
      return false;
    });
  }, [orders, mode, role, email, receiveCartLines]);

  const groups = useMemo(() => groupShopOrders(list), [list]);

  const isHistory = mode === 'history-shop';

  const canEdit =
    !isHistory &&
    mode !== 'courier' &&
    (role?.id === 'manager' ||
      role?.id === 'warehouse' ||
      role?.id === 'stock-control');

  const canCorrectQty =
    canEdit && (mode === 'active-shop' || mode === 'active-warehouse');

  /** toggle + date + positions + orderedBy + price [+ status on history] [+ actions when editable] */
  const tableColCount = 5 + (isHistory ? 1 : 0) + (canEdit ? 1 : 0);

  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    setFlash('');
    try {
      await fn();
      setFlash(ok);
    } catch (err) {
      setFlash(err instanceof Error ? err.message : t('common.failed'));
    } finally {
      setBusy(false);
    }
  };

  const toggleExpand = (groupId: string) => {
    setExpandedId((prev) => (prev === groupId ? null : groupId));
  };

  const initReceivedForGroup = (group: OrderGroup) => {
    setReceivedByRecord((prev) => {
      const next = { ...prev };
      for (const line of group.lines) {
        if (!line.recordId) continue;
        if (next[line.recordId] == null) {
          next[line.recordId] = Number(line.quantity) || 0;
        }
      }
      return next;
    });
  };

  const startCorrectQuantities = (group: OrderGroup) => {
    initReceivedForGroup(group);
    setCorrectingId(group.id);
    setExpandedId(group.id);
  };

  const cancelCorrectQuantities = (group: OrderGroup) => {
    setCorrectingId((prev) => (prev === group.id ? null : prev));
    setReceivedByRecord((prev) => {
      const next = { ...prev };
      for (const line of group.lines) {
        if (line.recordId) delete next[line.recordId];
      }
      return next;
    });
  };

  const setReceivedQty = (recordId: string, value: number) => {
    setReceivedByRecord((prev) => ({
      ...prev,
      [recordId]: clampReceived(value),
    }));
  };

  const getReceivedQty = (recordId: string | undefined, ordered: number) => {
    if (!recordId) return ordered;
    if (receivedByRecord[recordId] != null) return receivedByRecord[recordId];
    return ordered;
  };

  const receiveGroup = (group: OrderGroup) => {
    if (!group.recordIds.length) return;
    const correcting = correctingId === group.id;

    const resolved = group.lines
      .filter((line) => Boolean(line.recordId))
      .map((line) => {
        const ordered = Number(line.quantity) || 0;
        const received = correcting
          ? clampReceived(getReceivedQty(line.recordId, ordered))
          : ordered;
        return { line, ordered, received };
      });

    const lineUpdates = resolved.map(({ line, received }) => ({
      orderId: line.recordId as string,
      amount: received,
    }));

    const shortfalls = correcting
      ? resolved
          .map(({ line, ordered, received }) => {
            const shortfall = ordered - received;
            // Only push when Product link is a real Goods record id
            if (shortfall <= 0 || !line.itemId || !line.itemId.startsWith('rec')) {
              return null;
            }
            return {
              goodsId: line.itemId,
              name: line.name,
              unit: line.unit,
              amount: shortfall,
              price: line.price,
              fromShortfall: true as const,
            };
          })
          .filter((row): row is NonNullable<typeof row> => row != null)
      : [];

    void run(async () => {
      await setOrderStatus(group.recordIds, 'Received', { lineUpdates });
      if (shortfalls.length) {
        addToShopCart(shortfalls);
      }
      setCorrectingId((prev) => (prev === group.id ? null : prev));
      setReceivedByRecord((prev) => {
        const next = { ...prev };
        for (const line of group.lines) {
          if (line.recordId) delete next[line.recordId];
        }
        return next;
      });
    }, shortfalls.length > 0
      ? t('common.receivedWithShortfall', { n: shortfalls.length })
      : t('common.received'));
  };

  const setGroupStatus = (group: OrderGroup, status: string, okKey: MessageKey) => {
    if (!group.recordIds.length) return;
    if (status === 'Received') {
      receiveGroup(group);
      return;
    }
    void run(() => setOrderStatus(group.recordIds, status), t(okKey));
  };

  const requestDeleteGroup = (group: OrderGroup) => {
    if (!group.recordIds.length) return;
    setDeleteGroup(group);
  };

  const confirmDeleteGroup = () => {
    if (!deleteGroup?.recordIds.length) return;
    const group = deleteGroup;
    void run(async () => {
      await setOrderStatus(group.recordIds, 'Deleted');
      setDeleteGroup(null);
    }, t('common.orderDeleted'));
  };

  return (
    <div className="page">
      <PageHeader title={t(meta.title)} subtitle={t(meta.subtitle)} />

      <ConfirmDialog
        open={Boolean(deleteGroup)}
        title={t('common.deleteOrderTitle')}
        message={t('common.deleteOrderConfirm')}
        confirmLabel={t('common.deleteOrder')}
        danger
        busy={busy}
        onCancel={() => {
          if (!busy) setDeleteGroup(null);
        }}
        onConfirm={confirmDeleteGroup}
      />

      {flash && <div className="flash success">{flash}</div>}

      {groups.length === 0 ? (
        <EmptyState message={t('common.noOrders')} />
      ) : (
        <div className="table-wrap">
          <table className="data-table orders-table">
            <thead>
              <tr>
                <th className="orders-col-toggle" aria-hidden />
                <th>{t('common.orderDate')}</th>
                <th>{t('common.positions')}</th>
                <th>{t('common.orderedBy')}</th>
                {isHistory && <th>{t('common.status')}</th>}
                <th>{t('common.price')}</th>
                {canEdit && <th />}
              </tr>
            </thead>
            <tbody>
              {groups.map((group) => {
                const open = expandedId === group.id;
                const correcting = correctingId === group.id;
                const orderedBy = orderedByLabel(
                  {
                    roleFromUser: group.roleFromUser,
                    emailUser: group.emailUser,
                    requestedBy: group.requestedBy,
                  },
                  t,
                  hasMessage,
                );
                return (
                  <Fragment key={group.id}>
                    <tr
                      className={`orders-row${open ? ' is-open' : ''}`}
                      onClick={() => toggleExpand(group.id)}
                    >
                      <td className="orders-col-toggle">
                        <span className="orders-expand-icon" aria-hidden>
                          {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                        </span>
                      </td>
                      <td className="orders-date-cell">
                        {t('common.orderFromDate', {
                          date: formatOrderDateTime(group.createdAt, lang),
                        })}
                      </td>
                      <td className="mono">{group.positionCount}</td>
                      <td>
                        <span className="chip orders-dept-chip">{orderedBy}</span>
                      </td>
                      {isHistory && (
                        <td className="orders-status-cell">
                          {group.statusMixed ? (
                            <span className="badge badge-mixed">
                              {t('common.mixedStatus')}
                            </span>
                          ) : (
                            <StatusBadge status={group.status as OrderStatus} />
                          )}
                        </td>
                      )}
                      <td>
                        {group.totalPrice > 0 ? formatMad(group.totalPrice) : '—'}
                      </td>
                      {canEdit && (
                        <td onClick={(e) => e.stopPropagation()}>
                          {group.recordIds.length > 0 && (
                            <div className="btn-row">
                              {canCorrectQty && (
                                <button
                                  type="button"
                                  className={`btn btn-ghost${correcting ? ' is-active' : ''}`}
                                  disabled={busy}
                                  onClick={() =>
                                    correcting
                                      ? cancelCorrectQuantities(group)
                                      : startCorrectQuantities(group)
                                  }
                                >
                                  {correcting
                                    ? t('common.cancelCorrect')
                                    : t('common.correctQuantities')}
                                </button>
                              )}
                              <button
                                type="button"
                                className="btn btn-ghost"
                                disabled={busy}
                                onClick={() => requestDeleteGroup(group)}
                              >
                                {t('common.deleteOrder')}
                              </button>
                              <button
                                type="button"
                                className="btn btn-primary"
                                disabled={busy}
                                onClick={() =>
                                  setGroupStatus(group, 'Received', 'common.received')
                                }
                              >
                                {correcting
                                  ? t('common.confirmReceived')
                                  : t('common.received')}
                              </button>
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                    {open && (
                      <tr className="orders-detail-row">
                        <td colSpan={tableColCount}>
                          <div className="orders-detail-panel">
                            <div className="orders-detail-meta muted">
                              <span>
                                {t('common.orderedBy')}:{' '}
                                <span className="chip orders-dept-chip">{orderedBy}</span>
                              </span>
                              {isHistory && (
                                <span>
                                  {t('common.status')}:{' '}
                                  {group.statusMixed ? (
                                    t('common.mixedStatus')
                                  ) : (
                                    <StatusBadge
                                      status={group.status as OrderStatus}
                                    />
                                  )}
                                </span>
                              )}
                              <span>
                                {t('common.positions')}: {group.positionCount}
                              </span>
                              {group.courierEmail && (
                                <span>
                                  {t('common.courier')}: {group.courierEmail}
                                </span>
                              )}
                              {correcting && (
                                <span className="orders-correct-hint">
                                  {t('common.correctQuantitiesHint')}
                                </span>
                              )}
                            </div>
                            <table className="data-table orders-detail-table">
                              <thead>
                                <tr>
                                  <th>{t('common.item')}</th>
                                  <th>{t('common.orderedQty')}</th>
                                  {canCorrectQty && (
                                    <th>{t('common.receivedQty')}</th>
                                  )}
                                  <th>{t('common.unit')}</th>
                                  <th>{t('common.price')}</th>
                                </tr>
                              </thead>
                              <tbody>
                                {group.lines.map((line, idx) => {
                                  const ordered = Number(line.quantity) || 0;
                                  const received = getReceivedQty(line.recordId, ordered);
                                  const shortfall =
                                    correcting && received < ordered
                                      ? ordered - received
                                      : 0;
                                  return (
                                    <tr key={`${line.recordId || line.itemId}-${idx}`}>
                                      <td>{line.name}</td>
                                      <td className="mono">{ordered}</td>
                                      {canCorrectQty && (
                                        <td>
                                          {correcting && line.recordId ? (
                                            <div className="orders-received-cell">
                                              <input
                                                className="qty-input"
                                                type="number"
                                                min={0}
                                                step="any"
                                                value={received}
                                                disabled={busy}
                                                onClick={(e) => e.stopPropagation()}
                                                onChange={(e) =>
                                                  setReceivedQty(
                                                    line.recordId!,
                                                    Number(e.target.value),
                                                  )
                                                }
                                              />
                                              {shortfall > 0 && (
                                                <span className="orders-shortfall-hint muted">
                                                  {t('common.shortfallToCart', {
                                                    qty: shortfall,
                                                    unit: line.unit,
                                                  })}
                                                </span>
                                              )}
                                            </div>
                                          ) : (
                                            <span className="mono muted">
                                              {received}
                                            </span>
                                          )}
                                        </td>
                                      )}
                                      <td>{line.unit}</td>
                                      <td>
                                        {line.price != null ? formatMad(line.price) : '—'}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
