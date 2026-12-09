import { useMemo } from 'react';
import { isActiveShopStatus } from '../data/airtableMaps';
import { useInventory } from '../context/InventoryContext';
import { PageHeader } from '../components/PageHeader';

export function StatisticsPage() {
  const { inventory, orders, sales, recipes, cartRecords, airtableCounts } = useInventory();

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
      const g = r.group || 'Other';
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
  }, [inventory, orders, sales, recipes, cartRecords]);

  return (
    <div className="page">
      <PageHeader
        title="Statistics"
        subtitle="Recipe overview & operational snapshot (sandbox Airtable)"
      />

      <div className="stat-grid">
        <div className="stat-card">
          <span>Total recipes</span>
          <strong>{airtableCounts.recipes || recipes.length}</strong>
        </div>
        <div className="stat-card">
          <span>Average recipe price</span>
          <strong>{stats.avgPrice.toFixed(2)}</strong>
        </div>
        <div className="stat-card">
          <span>Goods SKUs</span>
          <strong>{airtableCounts.goods}</strong>
        </div>
        <div className="stat-card">
          <span>Low stock SKUs</span>
          <strong>{stats.lowStock}</strong>
        </div>
        <div className="stat-card">
          <span>Open shop orders</span>
          <strong>{stats.openShop}</strong>
        </div>
        <div className="stat-card">
          <span>Open cart requests</span>
          <strong>{stats.openCart}</strong>
        </div>
        <div className="stat-card">
          <span>Sales revenue (logged)</span>
          <strong>{stats.revenue.toFixed(0)}</strong>
        </div>
      </div>

      <h2 className="section-title">Recipe count by group</h2>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Recipe group</th>
              <th>Count</th>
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
