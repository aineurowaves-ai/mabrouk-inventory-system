import { Fragment, useMemo, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { useLanguage } from '../context/LanguageContext';
import { FilterDropdown } from '../components/FilterDropdown';
import { PageHeader, EmptyState } from '../components/PageHeader';
import { groupByCategory } from '../utils/groupByCategory';

type ShopTab = 'catalogue' | 'cart';

const SHOP_CATALOGUE_COLS = 6;

export function ShoppingPage() {
  const { role, email } = useAuth();
  const { t } = useLanguage();
  const {
    inventory,
    createShopOrders,
    shopCart,
    addToShopCart,
    updateShopCartAmount,
    removeFromShopCart,
    clearShopCart,
  } = useInventory();
  const [tab, setTab] = useState<ShopTab>('catalogue');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [amounts, setAmounts] = useState<Record<string, number>>({});
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const categoryOptions = useMemo(() => {
    const set = new Set<string>();
    for (const item of inventory) {
      const cat = item.category?.trim();
      if (cat) set.add(cat);
    }
    return [...set].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  }, [inventory]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inventory.filter((item) => {
      if (
        categoryFilter &&
        (item.category || '').trim().toLowerCase() !== categoryFilter.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.category?.toLowerCase().includes(q) ||
        item.sku?.toLowerCase().includes(q) ||
        (item.warehouseTypes || []).some((type) => type.toLowerCase().includes(q))
      );
    });
  }, [inventory, search, categoryFilter]);

  const grouped = useMemo(
    () =>
      groupByCategory(
        filtered,
        (item) => item.category,
        (item) => item.name,
        t('common.other'),
      ),
    [filtered, t],
  );

  const cartCount = shopCart.length;
  const shortfallCount = shopCart.filter((line) => line.fromShortfall).length;

  const addToCart = (item: (typeof inventory)[number]) => {
    const amount = amounts[item.id] || 1;
    addToShopCart([
      {
        goodsId: item.id,
        name: item.name,
        unit: item.unit,
        amount,
        price: item.unitCost,
      },
    ]);
    setMessage(t('common.addedCart', { name: item.name }));
  };

  const submitOrder = async () => {
    if (!shopCart.length) return;
    setSubmitting(true);
    setMessage('');
    try {
      await createShopOrders({
        lines: shopCart.map((line) => ({
          goodsId: line.goodsId,
          amount: line.amount,
          price: line.price,
          name: line.name,
        })),
        email: email || undefined,
        role: role?.id,
      });
      clearShopCart();
      setMessage(t('common.shopOrderSubmitted'));
      setTab('catalogue');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : t('common.orderFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        title={t('nav.Shopping')}
        subtitle={t('page.shoppingSub')}
        actions={
          <div className="sales-tabs shopping-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'catalogue'}
              className={`sales-tab${tab === 'catalogue' ? ' active' : ''}`}
              onClick={() => setTab('catalogue')}
            >
              {t('common.catalogue')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'cart'}
              className={`sales-tab${tab === 'cart' ? ' active' : ''}`}
              onClick={() => setTab('cart')}
            >
              {t('nav.Cart')}
              {cartCount > 0 && <span className="shopping-tab-badge">{cartCount}</span>}
            </button>
          </div>
        }
      />

      {message && <div className="flash success">{message}</div>}

      {tab === 'catalogue' ? (
        <section>
          {inventory.length > 0 && (
            <div className="stock-toolbar shopping-toolbar">
              <label className="stock-search">
                <Search size={16} aria-hidden />
                <span className="sr-only">{t('common.search')}</span>
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('common.stockSearchPh')}
                  autoComplete="off"
                />
              </label>
              <div className="stock-filters">
                <FilterDropdown
                  label={t('common.category')}
                  options={categoryOptions}
                  value={categoryFilter}
                  onChange={setCategoryFilter}
                  allLabel={t('common.allCategories')}
                />
              </div>
              <span className="stock-count muted">
                {t('common.showingCount', {
                  shown: String(filtered.length),
                  total: String(inventory.length),
                })}
              </span>
              <button
                type="button"
                className="btn btn-primary shopping-go-cart"
                onClick={() => setTab('cart')}
              >
                {t('common.goToCart')}
                {cartCount > 0 && (
                  <span className="shopping-tab-badge">{cartCount}</span>
                )}
              </button>
            </div>
          )}

          {inventory.length === 0 ? (
            <EmptyState message={t('common.noGoods')} />
          ) : filtered.length === 0 ? (
            <EmptyState message={t('common.noSearchResults')} />
          ) : (
            <div className="table-wrap">
              <table className="data-table stock-table stock-table--main shopping-table">
                <thead>
                  <tr>
                    <th className="col-item">{t('common.item')}</th>
                    <th className="col-unit">{t('common.unit')}</th>
                    <th className="col-qty">{t('common.qty')}</th>
                    <th className="col-max">{t('common.max')}</th>
                    <th className="col-order-qty">{t('common.amount')}</th>
                    <th className="col-actions">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {grouped.map((group) => (
                    <Fragment key={`cat-${group.category}`}>
                      <tr className="category-group-row">
                        <td colSpan={SHOP_CATALOGUE_COLS}>
                          <span className="category-group-label">{group.category}</span>
                          <span className="category-group-count muted">
                            {group.items.length}
                          </span>
                        </td>
                      </tr>
                      {group.items.map((item) => (
                        <tr key={item.id}>
                          <td className="col-item">
                            <div className="stock-item">
                              {item.imageUrl ? (
                                <img
                                  className="stock-item-thumb"
                                  src={item.imageUrl}
                                  alt=""
                                  loading="lazy"
                                />
                              ) : (
                                <span className="stock-item-thumb is-empty" aria-hidden>
                                  {t('common.noPhoto')}
                                </span>
                              )}
                              <div className="stock-item-meta">
                                <strong title={item.name}>{item.name}</strong>
                                {item.category && (
                                  <span className="muted">{item.category}</span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="col-unit">{item.unit}</td>
                          <td className="col-qty">
                            <strong>{item.quantity}</strong>
                          </td>
                          <td className="col-max">{item.maxStorage ?? '—'}</td>
                          <td className="col-order-qty">
                            <input
                              className="qty-input"
                              type="number"
                              min={1}
                              step="any"
                              value={amounts[item.id] ?? 1}
                              onChange={(e) =>
                                setAmounts((p) => ({
                                  ...p,
                                  [item.id]: Number(e.target.value) || 1,
                                }))
                              }
                            />
                          </td>
                          <td className="col-actions">
                            <div className="stock-actions">
                              <button
                                type="button"
                                className="btn btn-secondary btn-compact"
                                onClick={() => addToCart(item)}
                              >
                                <Plus size={14} /> {t('common.toCart')}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <section className="shopping-cart-panel">
          {shopCart.length === 0 ? (
            <EmptyState message={t('common.emptyShopCart')} />
          ) : (
            <>
              {shortfallCount > 0 && (
                <p className="shopping-shortfall-banner muted">
                  {t('common.cartHasShortfalls', { n: shortfallCount })}
                </p>
              )}
              <div className="btn-row shopping-cart-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={submitting}
                  onClick={() => setTab('catalogue')}
                >
                  {t('common.backToCatalogue')}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={submitting}
                  onClick={() => void submitOrder()}
                >
                  {submitting
                    ? t('common.saving')
                    : t('common.submitOrder', { n: cartCount })}
                </button>
              </div>

              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{t('common.item')}</th>
                      <th>{t('common.amount')}</th>
                      <th>{t('common.unit')}</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {shopCart.map((line) => (
                      <tr key={line.goodsId}>
                        <td>
                          <div className="shopping-cart-item-cell">
                            <span>{line.name}</span>
                            {line.fromShortfall && (
                              <span className="shopping-shortfall-tag">
                                {t('common.fromShortfall')}
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <input
                            className="qty-input"
                            type="number"
                            min={0.01}
                            step="any"
                            value={line.amount}
                            disabled={submitting}
                            onChange={(e) =>
                              updateShopCartAmount(
                                line.goodsId,
                                Number(e.target.value) || 1,
                              )
                            }
                          />
                        </td>
                        <td>{line.unit}</td>
                        <td>
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={t('common.delete')}
                            disabled={submitting}
                            onClick={() => removeFromShopCart(line.goodsId)}
                          >
                            <Trash2 size={16} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
