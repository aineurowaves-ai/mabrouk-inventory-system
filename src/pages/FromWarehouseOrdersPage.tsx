import { useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { PageHeader, EmptyState } from '../components/PageHeader';
import { formatDate } from '../components/StatusBadge';

/** Softr cart-order-wh — receive lines moved to requester WH */
export function FromWarehouseOrdersPage() {
  const { email, role } = useAuth();
  const { receiveCartLines, receiveFromWh } = useInventory();
  const [flash, setFlash] = useState('');
  const [busy, setBusy] = useState(false);

  const list = useMemo(() => receiveCartLines(email), [receiveCartLines, email]);

  const receive = async (ids: string[]) => {
    setBusy(true);
    setFlash('');
    try {
      await receiveFromWh(ids, role?.department);
      setFlash('Ordered successfully');
    } catch (err) {
      setFlash(err instanceof Error ? err.message : 'Receive failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        title="Active orders"
        subtitle="Confirm receipt of stock moving from Main Warehouse"
      />
      {flash && <div className="flash success">{flash}</div>}

      {list.length === 0 ? (
        <EmptyState message="No orders waiting for receipt." />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Ingredient</th>
                <th>Amount</th>
                <th>Unit</th>
                <th>Max storage</th>
                <th>User</th>
                <th>Created</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.map((line) => (
                <tr key={line.id}>
                  <td>{line.name}</td>
                  <td>{line.amount}</td>
                  <td>{line.unit}</td>
                  <td>{line.maxStorage || '—'}</td>
                  <td>{line.emailUser || '—'}</td>
                  <td>{line.createdAt ? formatDate(line.createdAt) : '—'}</td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busy}
                      onClick={() => void receive([line.id])}
                    >
                      Received
                    </button>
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
