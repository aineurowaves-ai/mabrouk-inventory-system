import { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { PageHeader, EmptyState } from '../components/PageHeader';

type Tab = 'grid' | 'submit';

export function KitchenSalesInputPage() {
  const { email } = useAuth();
  const {
    recipes,
    sales,
    addSalesDraft,
    updateSalesDraft,
    deleteSalesDraft,
    salesSubmit,
  } = useInventory();
  const [tab, setTab] = useState<Tab>('grid');
  const [amounts, setAmounts] = useState<Record<string, number>>({});
  const [flash, setFlash] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');

  const kitchenRecipes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recipes
      .filter((r) => {
        const types = (r.warehouseTypes || []).map((t) => t.toLowerCase());
        return !types.length || types.includes('kitchen');
      })
      .filter((r) => !q || r.name.toLowerCase().includes(q) || (r.group || '').toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [recipes, search]);

  const drafts = useMemo(
    () =>
      sales.filter(
        (s) =>
          s.status === 'Created' &&
          (!email || true), // Email filter applied server-side on submit
      ),
    [sales, email],
  );

  const add = async (recipeId: string, name: string) => {
    setBusy(true);
    setFlash('');
    try {
      await addSalesDraft(recipeId, amounts[recipeId] || 1, email || undefined);
      setFlash(`${name} added to cart successfully`);
      setTab('submit');
    } catch (err) {
      setFlash(err instanceof Error ? err.message : 'Failed');
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    setBusy(true);
    setFlash('');
    try {
      await salesSubmit(email || undefined, 'Kitchen');
      setFlash('Sales submitted — consumption lines created');
    } catch (err) {
      setFlash(err instanceof Error ? err.message : 'Submit failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        title="Kitchen Sales Input"
        subtitle="Product grid → Submit (Sales history Status=Created)"
        actions={
          <div className="btn-row">
            <button
              type="button"
              className={`btn ${tab === 'grid' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setTab('grid')}
            >
              Product grid
            </button>
            <button
              type="button"
              className={`btn ${tab === 'submit' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setTab('submit')}
            >
              Submit ({drafts.length})
            </button>
          </div>
        }
      />

      {flash && <div className="flash success">{flash}</div>}

      {tab === 'grid' ? (
        <>
          <label className="field">
            <span>Search</span>
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name / group" />
          </label>
          {kitchenRecipes.length === 0 ? (
            <EmptyState message="No results found. Please add a sold item." />
          ) : (
            <div className="catalog-grid">
              {kitchenRecipes.map((r) => (
                <article key={r.id} className="catalog-card">
                  {r.imageUrl && (
                    <div className="catalog-card-media">
                      <img src={r.imageUrl} alt={r.name} loading="lazy" />
                      {r.group && <span className="chip catalog-card-tag">{r.group}</span>}
                    </div>
                  )}
                  {!r.imageUrl && r.group && <span className="chip">{r.group}</span>}
                  <h3>{r.name}</h3>
                  <p className="muted">{r.yield}</p>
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
                    onClick={() => void add(r.id, r.name)}
                  >
                    <Plus size={16} /> To sales input
                  </button>
                </article>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="btn-row" style={{ marginBottom: 12 }}>
            <button type="button" className="btn btn-primary" disabled={busy || !drafts.length} onClick={() => void submit()}>
              Submit
            </button>
          </div>
          {drafts.length === 0 ? (
            <EmptyState message="No results found. Please add a sold item." />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Recipe</th>
                    <th>Qty</th>
                    <th>Unit</th>
                    <th>Status</th>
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
                      <td>{s.unit}</td>
                      <td>{s.status}</td>
                      <td>
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => void deleteSalesDraft(s.id)}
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
        </>
      )}
    </div>
  );
}
