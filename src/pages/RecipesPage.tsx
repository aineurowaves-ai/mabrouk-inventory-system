import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import { useLanguage } from '../context/LanguageContext';
import { AddRecipeModal, type RecipeFormPayload } from '../components/AddRecipeModal';
import { FilterDropdown } from '../components/FilterDropdown';
import { MultiFilterDropdown } from '../components/MultiFilterDropdown';
import { PageHeader, EmptyState } from '../components/PageHeader';
import { formatMad } from '../utils/formatMoney';

export function RecipesPage() {
  const { recipes, createRecipe } = useInventory();
  const { t } = useLanguage();
  const [search, setSearch] = useState('');
  const [unitFilter, setUnitFilter] = useState('');
  const [groupFilter, setGroupFilter] = useState('');
  const [ingredientFilter, setIngredientFilter] = useState<string[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState('');

  const unitOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of recipes) {
      const unit = r.yield?.trim();
      if (unit) set.add(unit);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [recipes]);

  const groupOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of recipes) {
      const group = r.group?.trim();
      if (group) set.add(group);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [recipes]);

  const ingredientOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of recipes) {
      for (const ing of r.ingredients || []) {
        const name = ing.name?.trim();
        if (name) set.add(name);
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [recipes]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recipes.filter((r) => {
      if (unitFilter && r.yield.trim().toLowerCase() !== unitFilter.toLowerCase()) {
        return false;
      }
      if (groupFilter && (r.group || '').trim().toLowerCase() !== groupFilter.toLowerCase()) {
        return false;
      }
      if (ingredientFilter.length > 0) {
        const names = new Set(
          (r.ingredients || []).map((ing) => ing.name.trim().toLowerCase()).filter(Boolean),
        );
        const matchAny = ingredientFilter.some((name) => names.has(name.toLowerCase()));
        if (!matchAny) return false;
      }
      if (!q) return true;
      const haystack = [r.name, r.group, r.yield, r.singleOrRecipe]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [recipes, search, unitFilter, groupFilter, ingredientFilter]);

  const saveNewRecipe = async (payload: RecipeFormPayload) => {
    setBusy(true);
    setFlash('');
    try {
      await createRecipe(payload.fields, payload.image);
      setAddOpen(false);
      setFlash(t('common.recipeCreated'));
    } catch (err) {
      throw err instanceof Error ? err : new Error(t('common.createFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        title={t('page.recipesTitle')}
        subtitle={t('page.recipesSub')}
        actions={
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => setAddOpen(true)}
          >
            <Plus size={16} aria-hidden />
            {t('common.addRecipe')}
          </button>
        }
      />

      <AddRecipeModal
        open={addOpen}
        recipes={recipes}
        busy={busy}
        onClose={() => {
          if (!busy) setAddOpen(false);
        }}
        onSave={saveNewRecipe}
      />

      {flash && <div className="flash success">{flash}</div>}

      {recipes.length > 0 && (
        <div className="recipes-toolbar">
          <label className="stock-search recipes-search">
            <Search size={16} aria-hidden />
            <span className="sr-only">{t('common.search')}</span>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('common.search')}
              autoComplete="off"
            />
          </label>
          <div className="recipes-toolbar-row">
            <div className="stock-filters">
              <FilterDropdown
                label={t('common.unit')}
                options={unitOptions}
                value={unitFilter}
                onChange={setUnitFilter}
                allLabel={t('common.allUnits')}
              />
              <MultiFilterDropdown
                label={t('common.ingredients')}
                options={ingredientOptions}
                values={ingredientFilter}
                onChange={setIngredientFilter}
              />
              <FilterDropdown
                label={t('common.recipeGroup')}
                options={groupOptions}
                value={groupFilter}
                onChange={setGroupFilter}
                allLabel={t('common.allRecipeGroups')}
              />
            </div>
            <span className="stock-count muted">
              {t('common.showingCount', {
                shown: String(filtered.length),
                total: String(recipes.length),
              })}
            </span>
          </div>
        </div>
      )}

      {recipes.length === 0 ? (
        <EmptyState message={t('common.noRecipes')} />
      ) : filtered.length === 0 ? (
        <EmptyState message={t('common.noSearchResults')} />
      ) : (
        <div className="catalog-grid">
          {filtered.map((r) => (
            <article key={r.id} className="catalog-card recipe-card">
              <div className={`catalog-card-media${r.imageUrl ? '' : ' is-empty'}`}>
                {r.imageUrl ? (
                  <img src={r.imageUrl} alt={r.name} loading="lazy" />
                ) : (
                  <span>{t('common.noPhoto')}</span>
                )}
                {r.group && <span className="chip catalog-card-tag">{r.group}</span>}
              </div>
              <h3>{r.name}</h3>
              <p className="muted">
                {r.yield}
                {r.price != null ? ` · ${formatMad(r.price)}` : ''}
              </p>
              {r.singleOrRecipe && (
                <span className="chip chip-soft">
                  {r.singleOrRecipe === 'Single'
                    ? t('common.recipeKindSingle')
                    : r.singleOrRecipe === 'Recipe'
                      ? t('common.recipeKindRecipe')
                      : r.singleOrRecipe}
                </span>
              )}
              <Link className="btn btn-secondary" to={`/recipes/${r.id}`}>
                {t('common.open')}
              </Link>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
