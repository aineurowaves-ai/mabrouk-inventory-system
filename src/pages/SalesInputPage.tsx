import { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { useLanguage } from '../context/LanguageContext';
import type { MessageKey } from '../i18n/translations';
import { FilterDropdown } from '../components/FilterDropdown';
import { PageHeader, EmptyState } from '../components/PageHeader';
import type { Recipe } from '../types';
import { groupByCategory } from '../utils/groupByCategory';

type Tab = 'grid' | 'cart';

function recipeMatchesDept(recipe: Recipe | undefined, dept: string): boolean {
  if (!recipe) return true;
  const types = (recipe.warehouseTypes || []).map((t) => t.toLowerCase());
  const group = String(recipe.group || '').trim().toLowerCase();
  const d = String(dept || '').toLowerCase();

  // Cafe / Hotel menus are tagged by Recipe group from the Fiche Technique import.
  if (d === 'cafe') {
    return group === 'cafe' || types.includes('cafe');
  }
  if (d === 'hotel') {
    return group === 'hotel' || types.includes('hotel');
  }
  if (d === 'bar') {
    if (group === 'hotel') return false;
    // Cafe-tagged drinks (espresso etc.) still sellable at Bar when goods are Bar/Kitchen.
    if (group === 'cafe') return types.includes('bar') || types.includes('kitchen');
    if (!types.length) {
      return group === 'alcohol drinks' || group === 'wine' || group === 'drinks';
    }
    return types.includes('bar') || types.includes('kitchen');
  }
  if (d === 'kitchen') {
    if (group === 'cafe' || group === 'hotel') return false;
    if (!types.length) return group !== 'alcohol drinks' && group !== 'wine';
    return types.includes('kitchen');
  }
  if (!types.length) return true;
  return types.includes(d);
}

function warehouseLabel(dept: string): string {
  if (dept === 'bar') return 'Bar';
  if (dept === 'kitchen') return 'Kitchen';
  if (dept === 'cafe') return 'Cafe';
  if (dept === 'hotel') return 'Hotel';
  return dept ? dept.charAt(0).toUpperCase() + dept.slice(1) : 'Kitchen';
}

/** Shared sales input for Kitchen, Bar, and any selling department. */
export function SalesInputPage() {
  const { dept: deptParam } = useParams<{ dept: string }>();
  const dept = deptParam || 'kitchen';
  const { email } = useAuth();
  const { t } = useLanguage();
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
  const [flashOk, setFlashOk] = useState(true);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  const deptLabel = t(`dept.${dept}` as MessageKey);
  const warehouseType = warehouseLabel(dept);
  const recipeById = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);

  const deptRecipes = useMemo(
    () => recipes.filter((r) => recipeMatchesDept(r, dept)),
    [recipes, dept],
  );

  const categoryOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of deptRecipes) {
      const group = r.group?.trim();
      if (group) set.add(group);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [deptRecipes]);

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    return deptRecipes.filter((r) => {
      if (
        categoryFilter &&
        (r.group || '').trim().toLowerCase() !== categoryFilter.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) || (r.group || '').toLowerCase().includes(q)
      );
    });
  }, [deptRecipes, search, categoryFilter]);

  const groupedList = useMemo(
    () =>
      groupByCategory(
        list,
        (r) => r.group,
        (r) => r.name,
        t('common.other'),
      ),
    [list, t],
  );

  const drafts = useMemo(
    () =>
      sales.filter((s) => {
        if (s.status !== 'Created') return false;
        if (!s.recipeId) return true;
        return recipeMatchesDept(recipeById.get(s.recipeId), dept);
      }),
    [sales, recipeById, dept],
  );

  const add = async (recipeId: string, name: string) => {
    setBusy(true);
    setFlash('');
    try {
      await addSalesDraft(recipeId, amounts[recipeId] || 1, email || undefined);
      setFlashOk(true);
      setFlash(t('common.addedSales', { name }));
      // Stay on product grid — user opens cart when ready
    } catch (err) {
      setFlashOk(false);
      setFlash(err instanceof Error ? err.message : t('common.failed'));
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!drafts.length) return;
    setBusy(true);
    setFlash('');
    try {
      await salesSubmit(
        email || undefined,
        warehouseType,
        drafts.map((d) => d.id),
      );
      setFlashOk(true);
      setFlash(t('common.salesSubmitted'));
      setTab('grid');
    } catch (err) {
      setFlashOk(false);
      setFlash(err instanceof Error ? err.message : t('common.failed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        title={t('page.salesTitle', { dept: deptLabel })}
        subtitle={t('page.salesSub')}
        actions={
          <div className="sales-tabs shopping-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'grid'}
              className={`sales-tab${tab === 'grid' ? ' active' : ''}`}
              onClick={() => setTab('grid')}
            >
              {t('common.productGrid')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'cart'}
              className={`sales-tab${tab === 'cart' ? ' active' : ''}`}
              onClick={() => setTab('cart')}
            >
              {t('nav.Cart')}
              {drafts.length > 0 && (
                <span className="shopping-tab-badge">{drafts.length}</span>
              )}
            </button>
          </div>
        }
      />

      {flash && <div className={`flash${flashOk ? ' success' : ''}`}>{flash}</div>}

      {tab === 'grid' ? (
        <section>
          <div className="shopping-catalogue-controls">
            <div className="shopping-catalogue-filters">
              <label className="field shopping-search">
                <span>{t('common.search')}</span>
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('common.searchPh')}
                />
              </label>
              <FilterDropdown
                label={t('common.category')}
                options={categoryOptions}
                value={categoryFilter}
                onChange={setCategoryFilter}
                allLabel={t('common.allCategories')}
              />
            </div>
            <button
              type="button"
              className="btn btn-primary shopping-go-cart"
              onClick={() => setTab('cart')}
            >
              {t('common.goToCart')}
              {drafts.length > 0 && (
                <span className="shopping-tab-badge">{drafts.length}</span>
              )}
            </button>
          </div>

          {list.length === 0 ? (
            <EmptyState message={t('common.noResults')} />
          ) : (
            <div className="catalog-by-category">
              {groupedList.map((group) => (
                <section key={group.category} className="catalog-category-section">
                  <header className="category-group-heading">
                    <h2 className="category-group-label">{group.category}</h2>
                    <span className="category-group-count muted">
                      {group.items.length}
                    </span>
                  </header>
                  <div className="catalog-grid">
                    {group.items.map((r) => (
                      <article key={r.id} className="catalog-card">
                        <div
                          className={`catalog-card-media${r.imageUrl ? '' : ' is-empty'}`}
                        >
                          {r.imageUrl ? (
                            <img src={r.imageUrl} alt={r.name} loading="lazy" />
                          ) : (
                            <span>{t('common.noPhoto')}</span>
                          )}
                        </div>
                        <h3>{r.name}</h3>
                        {r.group && <span className="chip">{r.group}</span>}
                        {r.yield && <p className="muted">{r.yield}</p>}
                        <div className="qty-row" style={{ marginBottom: 8 }}>
                          <input
                            className="qty-input"
                            type="number"
                            min={1}
                            value={amounts[r.id] ?? 1}
                            onChange={(e) =>
                              setAmounts((p) => ({
                                ...p,
                                [r.id]: Number(e.target.value) || 1,
                              }))
                            }
                          />
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={busy}
                          onClick={() => void add(r.id, r.name)}
                        >
                          <Plus size={16} /> {t('common.toSales')}
                        </button>
                      </article>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className="shopping-cart-panel">
          <div className="btn-row shopping-cart-actions">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => setTab('grid')}
            >
              {t('common.backToGrid')}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !drafts.length}
              onClick={() => void submit()}
            >
              {t('common.confirmSale', { n: drafts.length })}
            </button>
            <Link className="btn btn-ghost" to={`/sales-history/${dept}`}>
              {t('common.viewSalesHistory')}
            </Link>
          </div>

          {drafts.length === 0 ? (
            <EmptyState message={t('common.noDraftSales')} />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('common.recipe')}</th>
                    <th>{t('common.qty')}</th>
                    <th>{t('common.unit')}</th>
                    <th>{t('common.status')}</th>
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
        </section>
      )}
    </div>
  );
}
