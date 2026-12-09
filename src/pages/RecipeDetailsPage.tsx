import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fetchRecipeDetail, firstValue, asNumber, type AirtableRecord } from '../api/client';
import { PageHeader, EmptyState } from '../components/PageHeader';

export function RecipeDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const [recipe, setRecipe] = useState<AirtableRecord | null>(null);
  const [ingredients, setIngredients] = useState<AirtableRecord[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await fetchRecipeDetail(id);
        if (!cancelled) {
          setRecipe(data.recipe);
          setIngredients(data.ingredients);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  return (
    <div className="page">
      <PageHeader
        title={recipe ? firstValue(recipe.Name) || 'Recipe' : 'Recipe details'}
        subtitle={
          recipe
            ? `${firstValue(recipe.Unit) || ''} · MAD ${asNumber(recipe.Price) || '—'}`
            : 'Loading…'
        }
        actions={
          <Link to="/recipes" className="btn btn-ghost">
            Back
          </Link>
        }
      />

      {error && <div className="flash">{error}</div>}

      <h2 className="section-title">Ingredients</h2>
      {ingredients.length === 0 ? (
        <EmptyState message="No ingredients linked." />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Type</th>
                <th>Ingredient</th>
                <th>Amount</th>
                <th>Unit</th>
                <th>Sub recipe</th>
              </tr>
            </thead>
            <tbody>
              {ingredients.map((ing) => (
                <tr key={ing.id}>
                  <td>
                    <span className="chip">{firstValue(ing['Product type']) || 'Ingredient'}</span>
                  </td>
                  <td>{firstValue(ing.Ingredient) || '—'}</td>
                  <td>{asNumber(ing.Amount)}</td>
                  <td>{firstValue(ing.Unit) || '—'}</td>
                  <td>
                    {firstValue(ing.Subrecept) || '—'}
                    {asNumber(ing['Amount subreceipt'])
                      ? ` × ${asNumber(ing['Amount subreceipt'])}`
                      : ''}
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
