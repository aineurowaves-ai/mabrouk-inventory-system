import { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { PageHeader, EmptyState } from '../components/PageHeader';

/** Bar (and generic) sales — same Sales history flow as Kitchen */
export function SalesInputPage() {
  const { dept } = useParams<{ dept: string }>();
  const { email } = useAuth();
  const {
    recipes,
    sales,
    addSalesDraft,
    updateSalesDraft,
    deleteSalesDraft,
    salesSubmit,
  } = useInventory();
  const [amounts, setAmounts] = useState<Record<string, number>>({});
  const [flash, setFlash] = useState('');
  const [busy, setBusy] = useState(false);
  const warehouseType = dept === 'bar' ? 'Bar' : dept || 'Bar';

  const list = useMemo(() => {
    return recipes
      .filter((r) => {
        const types = (r.warehouseTypes || []).map((t) => t.toLowerCase());
        if (!types.length) return true;
        if (dept === 'bar') {
          // Softr Bar filter: includes Bar AND Kitchen (AND) — show union for usability
          return types.includes('bar') || types.includes('kitchen');
        }
        return types.includes(String(dept).toLowerCase());
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [recipes, dept]);

  const drafts = useMemo(() => sales.filter((s) => s.status === 'Created'), [sales]);

  return (
    <div className="page">
      <PageHeader
        title={`${warehouseType} Sales Input`}
        subtitle="Select recipes → Submit consumption"
        actions={
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !drafts.length}
            onClick={() => {
              setBusy(true);
              void salesSubmit(email || undefined, warehouseType)
                .then(() => setFlash('Submitted'))
                .catch((err) => setFlash(err instanceof Error ? err.message : 'Failed'))
                .finally(() => setBusy(false));
            }}
          >
            Submit ({drafts.length})
          </button>
        }
      />

      {flash && <div className="flash success">{flash}</div>}

      <div className="catalog-grid">
        {list.map((r) => (
          <article key={r.id} className="catalog-card">
            {r.imageUrl && (
              <div className="catalog-card-media">
                <img src={r.imageUrl} alt={r.name} loading="lazy" />
                {r.group && <span className="chip catalog-card-tag">{r.group}</span>}
              </div>
            )}
            {!r.imageUrl && r.group && <span className="chip">{r.group}</span>}
            <h3>{r.name}</h3>
            <div className="qty-row" style={{ marginBottom: 8 }}>
              <input
                className="qty-input"
                type="number"
                min={1}
                value={amounts[r.id] ?? 1}
                onChange={(e) =>
                  setAmounts((p) => ({ ...p, [r.id]: Number(e.target.value) || 1 }))
                }
              />
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void addSalesDraft(r.id, amounts[r.id] || 1, email || undefined)
                  .then(() => setFlash(`${r.name} added to cart successfully`))
                  .catch((err) => setFlash(err instanceof Error ? err.message : 'Failed'))
                  .finally(() => setBusy(false));
              }}
            >
              <Plus size={16} /> To sales input
            </button>
          </article>
        ))}
      </div>

      <h2 className="section-title">Draft sales</h2>
      {drafts.length === 0 ? (
        <EmptyState message="No draft sales." />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Recipe</th>
                <th>Qty</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {drafts.map((s) => (
                <tr key={s.id}>
                  <td>{s.itemName}</td>
                  <td>
                    <input
                      className="qty-input"
                      type="number"
                      defaultValue={s.quantity}
                      onBlur={(e) => {
                        const v = Number(e.target.value);
                        if (v && v !== s.quantity) void updateSalesDraft(s.id, v);
                      }}
                    />
                  </td>
                  <td>
                    <button type="button" className="icon-btn" onClick={() => void deleteSalesDraft(s.id)}>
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
