import { Fragment, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { useLanguage } from '../context/LanguageContext';
import { PageHeader, EmptyState } from '../components/PageHeader';
import { StatusBadge, formatOrderDateTime } from '../components/StatusBadge';
import type { MessageKey } from '../i18n/translations';
import type { DepartmentId } from '../types';
import {
  groupWhRequests,
  type WhRequestGroup,
} from '../utils/groupWhRequests';

type RequestsTab = 'active' | 'history';

/** Allow issued qty ≥ 0; never negative. */
function clampIssued(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return value;
}

function deptLabel(
  dept: DepartmentId | undefined,
  roleFromUser: string | undefined,
  t: (key: MessageKey) => string,
): string {
  if (dept) return t(`dept.${dept}` as MessageKey);
  if (roleFromUser) return roleFromUser;
  return '—';
}

export function RequestsPage() {
  const { role, email } = useAuth();
  const { t, lang } = useLanguage();
  const {
    requestLines,
    requestHistoryLines,
    inventory,
    aggregateRequests,
    fulfillWhRequests,
    declineRequest,
    addToShopCart,
  } = useInventory();
  const [tab, setTab] = useState<RequestsTab>('active');
  const [flash, setFlash] = useState('');
  const [busy, setBusy] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  /** Group id currently correcting issued quantities */
  const [correctingId, setCorrectingId] = useState<string | null>(null);
  /** Per Cart record id → issued qty (defaults to requested) */
  const [issuedByRecord, setIssuedByRecord] = useState<Record<string, number>>({});

  const isHistory = tab === 'history';
  const isCourier = role?.id === 'courier';

  const activeList = useMemo(
    () => requestLines(role?.id, email),
    [requestLines, role, email],
  );
  const historyList = useMemo(
    () => requestHistoryLines(role?.id, email),
    [requestHistoryLines, role, email],
  );
  const list = isHistory ? historyList : activeList;
  const groups = useMemo(() => groupWhRequests(list), [list]);

  const canAct =
    !isHistory &&
    (role?.id === 'warehouse' || role?.id === 'manager' || role?.id === 'stock-control');
  const canCorrectQty = canAct && !isCourier;

  /** All_goods Inventory (Main WH) by goods id — fallback when Cart "In main WH" is empty. */
  const mainStockByGoodsId = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of inventory) {
      if (item.id) map.set(item.id, Number(item.quantity) || 0);
    }
    return map;
  }, [inventory]);

  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    setFlash('');
    try {
      await fn();
      setFlash(ok);
    } catch (err) {
      setFlash(err instanceof Error ? err.message : t('common.actionFailed'));
    } finally {
      setBusy(false);
    }
  };

  const toggleExpand = (groupId: string) => {
    setExpandedId((prev) => (prev === groupId ? null : groupId));
  };

  const initIssuedForGroup = (group: WhRequestGroup) => {
    setIssuedByRecord((prev) => {
      const next = { ...prev };
      for (const line of group.lines) {
        if (next[line.id] == null) {
          next[line.id] = Number(line.amount) || 0;
        }
      }
      return next;
    });
  };

  const startCorrectQuantities = (group: WhRequestGroup) => {
    initIssuedForGroup(group);
    setCorrectingId(group.id);
    setExpandedId(group.id);
  };

  const cancelCorrectQuantities = (group: WhRequestGroup) => {
    setCorrectingId((prev) => (prev === group.id ? null : prev));
    setIssuedByRecord((prev) => {
      const next = { ...prev };
      for (const line of group.lines) {
        delete next[line.id];
      }
      return next;
    });
  };

  const setIssuedQty = (recordId: string, value: number) => {
    setIssuedByRecord((prev) => ({
      ...prev,
      [recordId]: clampIssued(value),
    }));
  };

  const getIssuedQty = (recordId: string, ordered: number) => {
    if (issuedByRecord[recordId] != null) return issuedByRecord[recordId];
    return ordered;
  };

  /** Main WH on-hand for a Cart line (Cart lookup first, then inventory). */
  const availableForLine = (line: WhRequestGroup['lines'][number]) => {
    if (line.available != null && Number.isFinite(line.available)) {
      return Number(line.available);
    }
    if (line.ingredientId && mainStockByGoodsId.has(line.ingredientId)) {
      return mainStockByGoodsId.get(line.ingredientId)!;
    }
    return null;
  };

  const clearIssuedState = (group: WhRequestGroup) => {
    setCorrectingId((prev) => (prev === group.id ? null : prev));
    setIssuedByRecord((prev) => {
      const next = { ...prev };
      for (const line of group.lines) {
        delete next[line.id];
      }
      return next;
    });
  };

  const fulfillGroup = (group: WhRequestGroup, mode: 'accept' | 'move') => {
    if (!group.recordIds.length) return;
    const correcting = correctingId === group.id;

    const resolved = group.lines.map((line) => {
      const ordered = Number(line.amount) || 0;
      const issued = correcting
        ? clampIssued(getIssuedQty(line.id, ordered))
        : ordered;
      return { line, ordered, issued };
    });

    const lineUpdates = resolved.map(({ line, issued }) => ({
      cartId: line.id,
      amount: issued,
      department: line.department || group.department,
    }));

    // Shortfall (any product) → destination department Pre-Cart
    const deptShortfalls = correcting
      ? resolved
          .map(({ line, ordered, issued }) => {
            const shortfall = ordered - issued;
            if (shortfall <= 0 || !line.ingredientId?.startsWith('rec')) return null;
            return {
              goodsId: line.ingredientId,
              amount: shortfall,
              email: line.emailUser || line.requestedBy || group.emailUser,
              department: line.department || group.department,
              role: line.department || group.department,
            };
          })
          .filter((row): row is NonNullable<typeof row> => row != null)
      : [];

    // After issue, if Main WH stock would hit 0 → Shopping cart (any product).
    const shopRestocks = resolved
      .map(({ line, issued }) => {
        if (issued <= 0 || !line.ingredientId?.startsWith('rec')) return null;
        const available = availableForLine(line);
        if (available == null) return null;
        const after = available - issued;
        if (after > 0) return null;
        return {
          goodsId: line.ingredientId,
          name: line.name,
          unit: line.unit,
          amount: issued,
          fromShortfall: true as const,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row != null);

    void run(async () => {
      await fulfillWhRequests({
        cartIds: group.recordIds,
        lineUpdates,
        deptShortfalls,
        department: group.department,
        mode,
      });
      if (shopRestocks.length) {
        addToShopCart(shopRestocks);
      }
      clearIssuedState(group);
    }, buildFulfillFlash(deptShortfalls.length, shopRestocks.length));
  };

  const buildFulfillFlash = (deptN: number, shopN: number) => {
    if (deptN > 0 && shopN > 0) {
      return t('common.acceptedWithShortfallAndShop', { dept: deptN, shop: shopN });
    }
    if (deptN > 0) {
      return t('common.acceptedWithDeptShortfall', { n: deptN });
    }
    if (shopN > 0) {
      return t('common.acceptedWithShopRestock', { n: shopN });
    }
    return t('common.acceptedMove');
  };

  const acceptAllVisible = () => {
    if (!groups.length) return;
    const allIds = groups.flatMap((g) => g.recordIds);
    const lineUpdates = groups.flatMap((group) =>
      group.lines.map((line) => ({
        cartId: line.id,
        amount: Number(line.amount) || 0,
        department: line.department || group.department,
      })),
    );
    const shopRestocks = groups.flatMap((group) =>
      group.lines
        .map((line) => {
          const issued = Number(line.amount) || 0;
          if (issued <= 0 || !line.ingredientId?.startsWith('rec')) return null;
          const available = availableForLine(line);
          if (available == null) return null;
          if (available - issued > 0) return null;
          return {
            goodsId: line.ingredientId,
            name: line.name,
            unit: line.unit,
            amount: issued,
            fromShortfall: true as const,
          };
        })
        .filter((row): row is NonNullable<typeof row> => row != null),
    );

    void run(async () => {
      await fulfillWhRequests({ cartIds: allIds, lineUpdates, mode: 'accept' });
      if (shopRestocks.length) addToShopCart(shopRestocks);
    }, shopRestocks.length > 0
      ? t('common.acceptedWithShopRestock', { n: shopRestocks.length })
      : t('common.acceptedMove'));
  };

  const switchTab = (next: RequestsTab) => {
    setTab(next);
    setExpandedId(null);
    setCorrectingId(null);
    setIssuedByRecord({});
    setFlash('');
  };

  return (
    <div className="page">
      <PageHeader
        title={t('page.requestsTitle')}
        subtitle={
          isCourier
            ? t('page.requestsCourier')
            : isHistory
              ? t('page.requestsHistorySub')
              : t('page.requestsSub')
        }
        actions={
          !isCourier ? (
            <div className="sales-tabs" role="tablist" aria-label={t('page.requestsTitle')}>
              <button
                type="button"
                role="tab"
                aria-selected={!isHistory}
                className={`sales-tab${!isHistory ? ' active' : ''}`}
                onClick={() => switchTab('active')}
              >
                {t('page.requestsTabActive')}
                {activeList.length > 0 && (
                  <span className="shopping-tab-badge">{activeList.length}</span>
                )}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={isHistory}
                className={`sales-tab${isHistory ? ' active' : ''}`}
                onClick={() => switchTab('history')}
              >
                {t('page.requestsTabHistory')}
              </button>
            </div>
          ) : undefined
        }
      />

      {canAct && (
        <div className="btn-row" style={{ marginBottom: 12 }}>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busy || list.length === 0}
            onClick={() =>
              void run(
                () => aggregateRequests(list.map((l) => l.id)),
                t('common.aggregated'),
              )
            }
          >
            {t('common.aggregate')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || list.length === 0}
            onClick={() => acceptAllVisible()}
          >
            {t('common.acceptAll')}
          </button>
        </div>
      )}

      {flash && <div className="flash success">{flash}</div>}

      {groups.length === 0 ? (
        <EmptyState
          message={isHistory ? t('common.noRequestHistory') : t('common.noRequests')}
        />
      ) : (
        <div className="table-wrap">
          <table className="data-table orders-table">
            <thead>
              <tr>
                <th className="orders-col-toggle" aria-hidden />
                <th>{t('common.orderDate')}</th>
                <th>{t('common.deliverTo')}</th>
                <th>{t('common.status')}</th>
                <th>{t('common.positions')}</th>
                <th>
                  {isHistory ? t('common.issuedQty') : t('common.totalQty')}
                </th>
                <th>{t('common.orderedBy')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {groups.map((group) => {
                const open = expandedId === group.id;
                const correcting = correctingId === group.id;
                const dest = deptLabel(group.department, group.roleFromUser, t);
                const destForStatus = dest !== '—' ? dest : undefined;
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
                        {group.createdAt
                          ? t('common.orderFromDate', {
                              date: formatOrderDateTime(group.createdAt, lang),
                            })
                          : '—'}
                      </td>
                      <td className="orders-dept-cell">
                        <span className="chip orders-dept-chip">{dest}</span>
                      </td>
                      <td className="orders-status-cell">
                        {group.statusMixed ? (
                          <span className="badge badge-mixed">{t('common.mixedStatus')}</span>
                        ) : group.status ? (
                          <StatusBadge
                            status={group.status}
                            destination={destForStatus}
                          />
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="mono">{group.positionCount}</td>
                      <td className="mono">{group.totalQuantity}</td>
                      <td>{group.emailUser || group.requestedBy || '—'}</td>
                      <td
                        className="btn-row"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {canCorrectQty && group.recordIds.length > 0 && (
                          <>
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
                                : t('common.correctIssued')}
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary"
                              disabled={busy}
                              onClick={() => fulfillGroup(group, 'accept')}
                            >
                              {correcting
                                ? t('common.confirmIssue')
                                : t('common.acceptOrder')}
                            </button>
                          </>
                        )}
                        {isCourier && !isHistory && group.recordIds.length > 0 && (
                          <button
                            type="button"
                            className="btn btn-primary"
                            disabled={busy}
                            onClick={() => fulfillGroup(group, 'move')}
                          >
                            {t('common.confirmMove')}
                          </button>
                        )}
                      </td>
                    </tr>
                    {open && (
                      <tr className="orders-detail-row">
                        <td colSpan={8}>
                          <div className="orders-detail-panel">
                            <div className="orders-detail-meta muted">
                              <span className="orders-detail-dept">
                                {t('common.deliverTo')}:{' '}
                                <span className="chip orders-dept-chip">{dest}</span>
                              </span>
                              <span>
                                {t('common.positions')}: {group.positionCount}
                              </span>
                              {group.emailUser && (
                                <span>
                                  {t('common.orderedBy')}: {group.emailUser}
                                </span>
                              )}
                              {correcting && (
                                <span className="orders-correct-hint">
                                  {t('common.correctIssuedHint')}
                                </span>
                              )}
                            </div>
                            <table className="data-table orders-detail-table">
                              <thead>
                                <tr>
                                  <th>{t('common.item')}</th>
                                  <th>{t('common.requestedQty')}</th>
                                  <th>{t('common.issuedQty')}</th>
                                  <th>{t('common.unit')}</th>
                                  {!isHistory && <th>{t('common.availableCol')}</th>}
                                  <th>{t('common.status')}</th>
                                  {canAct && <th />}
                                </tr>
                              </thead>
                              <tbody>
                                {group.lines.map((line) => {
                                  const ordered = Number(line.amount) || 0;
                                  const issued = isHistory
                                    ? ordered
                                    : getIssuedQty(line.id, ordered);
                                  const shortfall =
                                    correcting && issued < ordered
                                      ? ordered - issued
                                      : 0;
                                  const available = availableForLine(line);
                                  const wouldEmpty =
                                    correcting &&
                                    issued > 0 &&
                                    available != null &&
                                    available - issued <= 0;
                                  const lineDest = deptLabel(
                                    line.department || group.department,
                                    line.roleFromUser || group.roleFromUser,
                                    t,
                                  );
                                  return (
                                    <tr key={line.id}>
                                      <td>{line.name}</td>
                                      <td className="mono">{ordered}</td>
                                      <td>
                                        {correcting ? (
                                          <div className="orders-received-cell">
                                            <input
                                              className="qty-input"
                                              type="number"
                                              min={0}
                                              step="any"
                                              value={issued}
                                              disabled={busy}
                                              onClick={(e) => e.stopPropagation()}
                                              onChange={(e) =>
                                                setIssuedQty(
                                                  line.id,
                                                  Number(e.target.value),
                                                )
                                              }
                                            />
                                            {shortfall > 0 && (
                                              <span className="orders-shortfall-hint muted">
                                                {t('common.shortfallToDeptCart', {
                                                  qty: shortfall,
                                                  unit: line.unit,
                                                })}
                                              </span>
                                            )}
                                            {wouldEmpty && (
                                              <span className="orders-shortfall-hint muted">
                                                {t('common.restockToShopCart', {
                                                  qty: issued,
                                                  unit: line.unit,
                                                })}
                                              </span>
                                            )}
                                          </div>
                                        ) : (
                                          <span className="mono">{issued}</span>
                                        )}
                                      </td>
                                      <td>{line.unit}</td>
                                      {!isHistory && (
                                        <td className="mono">
                                          {available != null ? available : '—'}
                                        </td>
                                      )}
                                      <td className="orders-status-cell">
                                        {line.orderFromMw ? (
                                          <StatusBadge
                                            status={line.orderFromMw}
                                            destination={
                                              lineDest !== '—' ? lineDest : undefined
                                            }
                                          />
                                        ) : (
                                          '—'
                                        )}
                                        {line.aggregated && (
                                          <span className="chip">{t('common.aggregated')}</span>
                                        )}
                                        {line.declined && (
                                          <span className="chip">{t('common.declined')}</span>
                                        )}
                                      </td>
                                      {canAct && (
                                        <td
                                          className="btn-row"
                                          onClick={(e) => e.stopPropagation()}
                                        >
                                          <button
                                            type="button"
                                            className="btn btn-ghost"
                                            disabled={busy}
                                            onClick={() =>
                                              void run(
                                                () => declineRequest(line.id),
                                                t('common.declined'),
                                              )
                                            }
                                          >
                                            {t('common.decline')}
                                          </button>
                                        </td>
                                      )}
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                            {canAct && !isCourier && (
                              <div className="btn-row" style={{ marginTop: 12 }}>
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  disabled={busy}
                                  onClick={() => fulfillGroup(group, 'move')}
                                >
                                  {t('common.moveToRequester')}
                                </button>
                              </div>
                            )}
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
