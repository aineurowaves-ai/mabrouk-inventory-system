import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { PageHeader, EmptyState } from '../components/PageHeader';

export function ShoppingPage() {
  const { role, email } = useAuth();
  const { inventory, createShopOrder, orders } = useInventory();
  const [amounts, setAmounts] = useState<Record<string, number>>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const title = role?.id === 'manager' ? 'Manager shopping' : 'Warehouse shopping';

  const recent = useMemo(
    () => orders.filter((o) => o.status === 'To order' || o.status === 'New').slice(0, 20),
    [orders],
  );

  const add = async (goodsId: string, name: string, price?: number) => {
    setBusy(goodsId);
    setMessage('');
    try {
      await createShopOrder({
        goodsId,
        amount: amounts[goodsId] || 1,
        email: email || undefined,
        role: role?.id,
        price,
        name,
      });
      setMessage(`${name} added — Status: To order`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="page">
      <PageHeader
        title={title}
        subtitle="External shopping — creates Order rows on Airtable (sandbox)"
      />

      {message && <div className="flash success">{message}</div>}

      <div className="split-panels">
        <section>
          <h2 className="section-title">Catalogue</h2>
          {inventory.length === 0 ? (
            <EmptyState message="No goods loaded." />
          ) : (
            <div className="catalog-grid compact">
              {inventory.map((item) => (
                <article key={item.id} className="catalog-card">
                  <div className={`catalog-card-media${item.imageUrl ? '' : ' is-empty'}`}>
                    {item.imageUrl ? (
                      <img src={item.imageUrl} alt={item.name} loading="lazy" />
                    ) : (
                      <span>No photo</span>
                    )}
                  </div>
                  <h3>{item.name}</h3>
                  <p className="muted">
                    Current storage: {item.quantity} {item.unit}
                  </p>
                  <p className="muted">Max storage: {item.maxStorage ?? '—'}</p>
                  <div className="qty-row" style={{ marginBottom: 8 }}>
                    <input
                      className="qty-input"
                      type="number"
                      min={1}
                      value={amounts[item.id] ?? 1}
                      onChange={(e) =>
                        setAmounts((p) => ({
                          ...p,
                          [item.id]: Number(e.target.value) || 1,
                        }))
                      }
                    />
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={busy === item.id}
                    onClick={() => void add(item.id, item.name, item.unitCost)}
                  >
                    <Plus size={16} /> To cart
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="shopping-list-panel">
          <h2 className="section-title">Open shop orders</h2>
          {recent.length === 0 ? (
            <EmptyState message="No open To order lines yet." />
          ) : (
            <ul className="shopping-list">
              {recent.map((o) => (
                <li key={o.recordId}>
                  <div>
                    <strong>{o.lines[0]?.name}</strong>
                    <div className="muted">
                      × {o.lines[0]?.quantity} · {o.status}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
