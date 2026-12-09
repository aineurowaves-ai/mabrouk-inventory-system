import { Link } from 'react-router-dom';
import { useInventory } from '../context/InventoryContext';
import { PageHeader, EmptyState } from '../components/PageHeader';

export function RecipesPage() {
  const { recipes } = useInventory();

  return (
    <div className="page">
      <PageHeader title="Recipes" subtitle="Open a recipe to view / edit BOM ingredients" />

      {recipes.length === 0 ? (
        <EmptyState message="No recipes yet." />
      ) : (
        <div className="catalog-grid">
          {recipes.map((r) => (
            <article key={r.id} className="catalog-card recipe-card">
              {r.imageUrl && (
                <div className="catalog-card-media">
                  <img src={r.imageUrl} alt={r.name} loading="lazy" />
                  {r.group && <span className="chip catalog-card-tag">{r.group}</span>}
                </div>
              )}
              {!r.imageUrl && r.group && <span className="chip">{r.group}</span>}
              <h3>{r.name}</h3>
              <p className="muted">
                {r.yield}
                {r.price != null ? ` · MAD ${r.price}` : ''}
              </p>
              <Link className="btn btn-secondary" to={`/recipes/${r.id}`}>
                Open
              </Link>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
