import { useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { PageHeader, EmptyState } from '../components/PageHeader';
import { formatDate } from '../components/StatusBadge';

export function RequestsPage() {
  const { role, email } = useAuth();
  const {
    requestLines,
    aggregateRequests,
    acceptAllRequests,
    declineRequest,
    moveToRequester,
    updateCartAmount,
  } = useInventory();
  const [flash, setFlash] = useState('');
  const [busy, setBusy] = useState(false);

  const list = useMemo(
    () => requestLines(role?.id, email),
    [requestLines, role, email],
  );

  const isCourier = role?.id === 'courier';
  const canAct = role?.id === 'warehouse' || role?.id === 'manager' || role?.id === 'stock-control';

  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    setFlash('');
    try {
      await fn();
      setFlash(ok);
    } catch (err) {
      setFlash(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        title="Active requests from WH"
        subtitle={
          isCourier
            ? 'Lines ready to move to requester warehouse'
            : 'Cart lines awaiting warehouse / stock-control action'
        }
        actions={
          canAct ? (
            <div className="btn-row">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy}
                onClick={() =>
                  void run(
                    () => aggregateRequests(list.map((l) => l.id)),
                    'Aggregated',
                  )
                }
              >
                Aggregate
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() =>
                  void run(
                    () => acceptAllRequests(list.map((l) => l.id)),
                    'Accepted — Move to requester WH',
                  )
                }
              >
                Accept all
              </button>
            </div>
          ) : undefined
        }
      />

      {flash && <div className="flash success">{flash}</div>}

      {list.length === 0 ? (
        <EmptyState message="No open requests right now." />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Unit</th>
                <th># Requested</th>
                <th>Available</th>
                <th>Status</th>
                <th>Requested by</th>
                <th>Created</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.map((line) => (
                <tr key={line.id}>
                  <td>{line.name}</td>
                  <td>{line.unit}</td>
                  <td>
                    {canAct ? (
                      <input
                        className="qty-input"
                        type="number"
                        defaultValue={line.amount}
                        onBlur={(e) => {
                          const v = Number(e.target.value);
                          if (v && v !== line.amount) void updateCartAmount(line.id, v);
                        }}
                      />
                    ) : (
                      line.amount
                    )}
                  </td>
                  <td>{line.available ?? '—'}</td>
                  <td>
                    <span className="badge">{line.orderFromMw || '—'}</span>
                    {line.aggregated && <span className="chip">Aggregated</span>}
                    {line.declined && <span className="chip">Declined</span>}
                  </td>
                  <td>{line.requestedBy || line.emailUser || '—'}</td>
                  <td>{line.createdAt ? formatDate(line.createdAt) : '—'}</td>
                  <td className="btn-row">
                    {canAct && (
                      <>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={busy}
                          onClick={() =>
                            void run(
                              () => moveToRequester([line.id]),
                              'Move to requester WH',
                            )
                          }
                        >
                          Move to requester WH
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          disabled={busy}
                          onClick={() =>
                            void run(() => declineRequest(line.id), 'Declined')
                          }
                        >
                          Decline
                        </button>
                      </>
                    )}
                    {isCourier && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={busy}
                        onClick={() =>
                          void run(
                            () => moveToRequester([line.id]),
                            'Confirmed for delivery',
                          )
                        }
                      >
                        Confirm move
                      </button>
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
