import { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { PageHeader, EmptyState } from '../components/PageHeader';
import { formatDate } from '../components/StatusBadge';

/** Softr Pre-Cart: Order from WH is empty */
export function CartPage() {
  const { role, email } = useAuth();
  const {
    preCartLines,
    updateCartAmount,
    deleteCartLines,
    orderFromWh,
    loadingAirtable,
  } = useInventory();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const lines = useMemo(
    () => preCartLines(email, role?.id),
    [preCartLines, email, role],
  );

  const submitAll = async () => {
    if (!lines.length) return;
    setBusy(true);
    setMessage('');
    try {
      await orderFromWh(
        lines.map((l) => l.id),
        email || undefined,
      );
      setMessage('Ordered from WH successfully');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Order failed');
    } finally {
      setBusy(false);
    }
  };

  const orderOne = async (id: string) => {
    setBusy(true);
    try {
      await orderFromWh([id], email || undefined);
      setMessage('Ordered successfully');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Order failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        title="Cart"
        subtitle="Pre-Cart — staging before Order from WH"
        actions={
          lines.length > 0 ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => void submitAll()}
            >
              🛒 Order from WH
            </button>
          ) : undefined
        }
      />

      {message && <div className="flash success">{message}</div>}
      {loadingAirtable && <p className="muted">Loading cart…</p>}

      {lines.length === 0 ? (
        <EmptyState message="Cart is empty. Add items from the catalogue." />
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
              {lines.map((line) => (
                <tr key={line.id}>
                  <td>{line.name}</td>
                  <td>
                    <input
                      className="qty-input"
                      type="number"
                      min={0.01}
                      step="any"
                      defaultValue={line.amount}
                      onBlur={(e) => {
                        const v = Number(e.target.value);
                        if (v && v !== line.amount) void updateCartAmount(line.id, v);
                      }}
                    />
                  </td>
                  <td>{line.unit}</td>
                  <td>{line.maxStorage || '—'}</td>
                  <td>{line.emailUser || '—'}</td>
                  <td>{line.createdAt ? formatDate(line.createdAt) : '—'}</td>
                  <td className="btn-row">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={busy}
                      onClick={() => void orderOne(line.id)}
                    >
                      Order
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Delete"
                      onClick={() => void deleteCartLines([line.id])}
                    >
                      <Trash2 size={16} />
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
