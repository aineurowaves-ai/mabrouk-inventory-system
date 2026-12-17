import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, ShoppingCart } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { useLanguage } from '../context/LanguageContext';
import type { MessageKey } from '../i18n/translations';
import { PageHeader, EmptyState } from '../components/PageHeader';
import type { DepartmentId } from '../types';
import { groupByCategory } from '../utils/groupByCategory';

export function CatalogPage() {
  const { dept } = useParams<{ dept: string }>();
  const { email, role } = useAuth();
  const { catalogForDept, addToCartRemote, loadingAirtable } = useInventory();
  const { t } = useLanguage();
  const department = (dept ?? 'kitchen') as DepartmentId;
  const items = catalogForDept(department);
  const label = t(`dept.${department}` as MessageKey);
  const [busy, setBusy] = useState<string | null>(null);
  const [flash, setFlash] = useState('');
  const [amounts, setAmounts] = useState<Record<string, number>>({});

  const grouped = useMemo(
    () =>
      groupByCategory(
        items,
        (item) => item.category,
        (item) => item.name,
        t('common.other'),
      ),
    [items, t],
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
      setFlash(t('common.addedCart', { name }));
    } catch (err) {
      setFlash(err instanceof Error ? err.message : t('common.failed'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="page">
      <PageHeader
        title={department === 'kitchen' ? t('nav.Food grid') : t('page.catalogTitle', { dept: label })}
        subtitle={t('page.catalogSub')}
        actions={
          <Link to="/cart" className="btn btn-primary">
            <ShoppingCart size={16} /> {t('common.toCart')}
          </Link>
        }
      />

      {flash && <div className="flash success">{flash}</div>}
      {loadingAirtable && <p className="muted">{t('common.loadingCatalogue')}</p>}

      {items.length === 0 ? (
        <EmptyState message={t('common.noResults')} />
      ) : (
        <div className="catalog-by-category">
          {grouped.map((group) => (
            <section key={group.category} className="catalog-category-section">
              <header className="category-group-heading">
                <h2 className="category-group-label">{group.category}</h2>
                <span className="category-group-count muted">{group.items.length}</span>
              </header>
              <div className="catalog-grid">
                {group.items.map((item) => (
                  <article key={item.id} className="catalog-card">
                    <div
                      className={`catalog-card-media${item.imageUrl ? '' : ' is-empty'}`}
                    >
                      {item.imageUrl ? (
                        <img src={item.imageUrl} alt={item.name} loading="lazy" />
                      ) : (
                        <span>{t('common.noPhoto')}</span>
                      )}
                      {item.category && (
                        <span className="chip catalog-card-tag">{item.category}</span>
                      )}
                    </div>
                    <h3>{item.name}</h3>
                    <p className="muted">
                      {t('common.available', { qty: item.quantity, unit: item.unit })}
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
                      <Plus size={16} />{' '}
                      {busy === item.id ? t('common.adding') : t('common.toCart')}
                    </button>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
