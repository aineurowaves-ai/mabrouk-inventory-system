import { useMemo } from 'react';
import { isActiveShopStatus } from '../data/airtableMaps';
import { useInventory } from '../context/InventoryContext';
import { useLanguage } from '../context/LanguageContext';
import { PageHeader } from '../components/PageHeader';
import { formatMad } from '../utils/formatMoney';

export function StatisticsPage() {
  const { inventory, orders, sales, recipes, cartRecords, airtableCounts } = useInventory();
  const { t } = useLanguage();

  const stats = useMemo(() => {
    const lowStock = inventory.filter(
      (i) => i.minQuantity > 0 && i.quantity <= i.minQuantity,
    ).length;
    const openShop = orders.filter((o) => isActiveShopStatus(String(o.status))).length;
    const openCart = cartRecords.filter(
      (c) => c.orderFromMw && c.orderFromMw !== 'Received from main WH (confirmed)',
    ).length;
    const revenue = sales.reduce((s, x) => s + x.revenue, 0);
    const byGroup = new Map<string, number>();
    for (const r of recipes) {
      const g = r.group || t('common.other');
      byGroup.set(g, (byGroup.get(g) || 0) + 1);
    }
    const recipeGroups = [...byGroup.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 12);
    const avgPrice =
      recipes.length > 0
        ? recipes.reduce((s, r) => s + (r.price || 0), 0) / recipes.length
        : 0;
    return { lowStock, openShop, openCart, revenue, recipeGroups, avgPrice };
  }, [inventory, orders, sales, recipes, cartRecords, t]);

  return (
    <div className="page">
      <PageHeader
        title={t('page.statsTitle')}
        subtitle={t('page.statsSub')}
      />

      <div className="stat-grid">
        <div className="stat-card">
          <span>{t('page.totalRecipes')}</span>
          <strong>{airtableCounts.recipes || recipes.length}</strong>
        </div>
        <div className="stat-card">
          <span>{t('page.avgPrice')}</span>
          <strong>{formatMad(stats.avgPrice)}</strong>
        </div>
        <div className="stat-card">
          <span>{t('page.goodsSkus')}</span>
          <strong>{airtableCounts.goods}</strong>
        </div>
        <div className="stat-card">
          <span>{t('page.lowSkus')}</span>
          <strong>{stats.lowStock}</strong>
        </div>
        <div className="stat-card">
          <span>{t('page.openShopOrders')}</span>
          <strong>{stats.openShop}</strong>
        </div>
        <div className="stat-card">
          <span>{t('page.openCart')}</span>
          <strong>{stats.openCart}</strong>
        </div>
        <div className="stat-card">
          <span>{t('page.revenue')}</span>
          <strong>{formatMad(stats.revenue)}</strong>
        </div>
      </div>

      <h2 className="section-title">{t('page.recipeByGroup')}</h2>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>{t('common.recipeGroup')}</th>
              <th>{t('common.count')}</th>
            </tr>
          </thead>
          <tbody>
            {stats.recipeGroups.map((g) => (
              <tr key={g.label}>
                <td>{g.label}</td>
                <td>{g.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
