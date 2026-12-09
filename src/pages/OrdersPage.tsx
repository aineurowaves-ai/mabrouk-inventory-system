import { useMemo, useState } from 'react';
import { isActiveShopStatus, isHistoryShopStatus } from '../data/airtableMaps';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { PageHeader, EmptyState } from '../components/PageHeader';
import { StatusBadge, formatDate } from '../components/StatusBadge';

type Mode =
  | 'active-internal'
  | 'active-shop'
  | 'active-warehouse'
  | 'history-shop'
  | 'courier';

const TITLES: Record<Mode, { title: string; subtitle: string }> = {
  'active-internal': {
    title: 'Active orders (from warehouse)',
    subtitle: 'Open Cart lines moving from Main Warehouse — use From warehouse page for Receive',
  },
  'active-shop': {
    title: 'Active orders (shop)',
    subtitle: 'External shopping runs currently in progress',
  },
  'active-warehouse': {
    title: 'Active orders',
    subtitle: 'Warehouse fulfillment & shopping in progress',
  },
  'history-shop': {
    title: 'Order history (shop)',
    subtitle: 'Editing is not allowed here',
  },
  courier: {
    title: 'Active orders',
    subtitle: 'External orders visible to courier',
  },
};

export function OrdersPage({ mode }: { mode: Mode }) {
  const { role, email } = useAuth();
  const { orders, setOrderStatus, receiveAllOrders, receiveCartLines } = useInventory();
  const meta = TITLES[mode];
  const [flash, setFlash] = useState('');
  const [busy, setBusy] = useState(false);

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

  const canEdit =
    mode !== 'history-shop' &&
    mode !== 'courier' &&
    (role?.id === 'manager' ||
      role?.id === 'warehouse' ||
      role?.id === 'stock-control');

  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    setFlash('');
    try {
      await fn();
      setFlash(ok);
    } catch (err) {
      setFlash(err instanceof Error ? err.message : 'Failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        title={meta.title}
        subtitle={meta.subtitle}
        actions={
          canEdit ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() =>
                void run(
                  () =>
                    receiveAllOrders({
                      email: email || undefined,
                      role: role?.id,
                    }),
                  'Receive all completed',
                )
              }
            >
              Receive all
            </button>
          ) : undefined
        }
      />

      {flash && <div className="flash success">{flash}</div>}

      {list.length === 0 ? (
        <EmptyState message="No orders to show." />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Amount</th>
                <th>Unit</th>
                <th>Price</th>
                <th>Status</th>
                <th>Created</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.map((order) => (
                <tr key={order.recordId || order.id}>
                  <td>{order.lines.map((l) => l.name).join(', ')}</td>
                  <td>{order.lines[0]?.quantity}</td>
                  <td>{order.lines[0]?.unit}</td>
                  <td>{'price' in order && order.price != null ? order.price : '—'}</td>
                  <td>
                    <StatusBadge status={order.status} />
                  </td>
                  <td>{order.createdAt ? formatDate(order.createdAt) : '—'}</td>
                  <td className="btn-row">
                    {canEdit && order.recordId && (
                      <>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={busy}
                          onClick={() =>
                            void run(
                              () => setOrderStatus(order.recordId!, 'Delivered'),
                              'Delivered',
                            )
                          }
                        >
                          Delivered
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          disabled={busy}
                          onClick={() =>
                            void run(
                              () => setOrderStatus(order.recordId!, 'Not delivered'),
                              'Not delivered',
                            )
                          }
                        >
                          Not delivered
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={busy}
                          onClick={() =>
                            void run(
                              () => setOrderStatus(order.recordId!, 'Received'),
                              'Received',
                            )
                          }
                        >
                          Received
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
