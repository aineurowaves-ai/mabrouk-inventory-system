import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, ShoppingCart } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { DEPARTMENT_LABELS } from '../data/mockData';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { PageHeader, EmptyState } from '../components/PageHeader';
import type { DepartmentId } from '../types';

export function CatalogPage() {
  const { dept } = useParams<{ dept: string }>();
  const { email, role } = useAuth();
  const { catalogForDept, addToCartRemote, loadingAirtable } = useInventory();
  const department = (dept ?? 'kitchen') as DepartmentId;
  const items = catalogForDept(department);
  const label = DEPARTMENT_LABELS[department] ?? department;
  const [busy, setBusy] = useState<string | null>(null);
  const [flash, setFlash] = useState('');
  const [amounts, setAmounts] = useState<Record<string, number>>({});

  const sorted = useMemo(
    () => [...items].sort((a, b) => a.name.localeCompare(b.name)),
    [items],
  );

  const add = async (id: string, name: string) => {
    setBusy(id);
    setFlash('');
    try {
      await addToCartRemote({
        goodsId: id,
        amount: amounts[id] || 1,
        email: email || undefined,
        role: role?.id,
        department,
      });
      setFlash(`${name} added to cart successfully`);
    } catch (err) {
      setFlash(err instanceof Error ? err.message : 'Failed to add');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="page">
      <PageHeader
        title={department === 'kitchen' ? 'Food grid' : `Grid catalogue ${label}`}
        subtitle="Order items from the main warehouse into your Pre-Cart"
        actions={
          <Link to="/cart" className="btn btn-primary">
            <ShoppingCart size={16} /> To cart
          </Link>
        }
      />

      {flash && <div className="flash success">{flash}</div>}
      {loadingAirtable && <p className="muted">Loading catalogue…</p>}

      {sorted.length === 0 ? (
        <EmptyState message="No results found. Please add a sold item." />
      ) : (
        <div className="catalog-grid">
          {sorted.map((item) => (
            <article key={item.id} className="catalog-card">
              <div className={`catalog-card-media${item.imageUrl ? '' : ' is-empty'}`}>
                {item.imageUrl ? (
                  <img src={item.imageUrl} alt={item.name} loading="lazy" />
                ) : (
                  <span>No photo</span>
                )}
                <span className="chip catalog-card-tag">{item.category}</span>
              </div>
              <h3>{item.name}</h3>
              <p className="muted">
                Available: {item.quantity} {item.unit}
              </p>
              <div className="qty-row" style={{ marginBottom: 8 }}>
                <input
                  className="qty-input"
                  type="number"
                  min={1}
                  value={amounts[item.id] ?? 1}
                  onChange={(e) =>
                    setAmounts((prev) => ({
                      ...prev,
                      [item.id]: Number(e.target.value) || 1,
                    }))
                  }
                />
                <span className="muted">{item.unit}</span>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy === item.id}
                onClick={() => void add(item.id, item.name)}
              >
                <Plus size={16} /> {busy === item.id ? 'Adding…' : 'To cart'}
              </button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
