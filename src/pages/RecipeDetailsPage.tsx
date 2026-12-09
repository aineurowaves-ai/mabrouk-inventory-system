import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ChevronDown,
  ChevronUp,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  asNumber,
  fetchRecipeDetail,
  firstValue,
  workflow,
  type AirtableRecord,
} from '../api/client';
import { AddRecipeModal, type RecipeFormPayload } from '../components/AddRecipeModal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState } from '../components/PageHeader';
import {
  RecipeBomModal,
  type BomLineKind,
  type RecipeBomLineDraft,
  type RecipeBomPayload,
} from '../components/RecipeBomModal';
import { statusLabel } from '../components/StatusBadge';
import { useInventory } from '../context/InventoryContext';
import { useLanguage } from '../context/LanguageContext';
import { formatMad } from '../utils/formatMoney';

type TypeFilter = '' | 'Ingredient' | 'Sub recipe';

type BomView = {
  id: string;
  productType: BomLineKind;
  goodsId?: string;
  subRecipeId?: string;
  name: string;
  amount: number;
  unit: string;
};

function isSubRecipeType(value: unknown, hasSub: boolean): boolean {
  const raw = String(value || '').toLowerCase();
  if (raw.includes('sub')) return true;
  return hasSub;
}

function recipeImageUrl(recipe: AirtableRecord | null, fallback?: string) {
  if (fallback) return fallback;
  if (!recipe) return undefined;
  const cover = recipe['Cover media'] ?? recipe.Image;
  if (Array.isArray(cover) && cover[0] && typeof cover[0] === 'object' && 'url' in (cover[0] as object)) {
    return String((cover[0] as { url: string }).url);
  }
  return undefined;
}

export function RecipeDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useLanguage();
  const { inventory, recipes, updateRecipe } = useInventory();

  const cached = useMemo(() => recipes.find((r) => r.id === id) || null, [recipes, id]);

  const [recipe, setRecipe] = useState<AirtableRecord | null>(null);
  const [ingredients, setIngredients] = useState<AirtableRecord[]>([]);
  const [loadingBom, setLoadingBom] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState('');
  const [busy, setBusy] = useState(false);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);

  const [editRecipeOpen, setEditRecipeOpen] = useState(false);
  const [bomModal, setBomModal] = useState<{
    mode: 'add' | 'edit';
    kind: BomLineKind;
    line?: RecipeBomLineDraft | null;
  } | null>(null);
  const [deleteLine, setDeleteLine] = useState<BomView | null>(null);

  const goodsById = useMemo(() => {
    const map = new Map<string, { name: string; unit: string }>();
    for (const g of inventory) map.set(g.id, { name: g.name, unit: g.unit });
    return map;
  }, [inventory]);

  const recipesById = useMemo(() => {
    const map = new Map<string, { name: string; unit: string }>();
    for (const r of recipes) map.set(r.id, { name: r.name, unit: r.yield });
    return map;
  }, [recipes]);

  const loadDetail = useCallback(
    async (opts?: { soft?: boolean }) => {
      if (!id) return;
      if (!opts?.soft) setLoadingBom(true);
      try {
        const data = await fetchRecipeDetail(id);
        setRecipe(data.recipe);
        setIngredients(data.ingredients);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : t('common.failed'));
      } finally {
        setLoadingBom(false);
      }
    },
    [id, t],
  );

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const bomLines = useMemo<BomView[]>(() => {
    return ingredients.map((ing) => {
      const goodsId = Array.isArray(ing.Ingredient) ? String(ing.Ingredient[0] || '') : '';
      const subRecipeId = Array.isArray(ing.Subrecept) ? String(ing.Subrecept[0] || '') : '';
      const productType: BomLineKind = isSubRecipeType(ing['Product type'], Boolean(subRecipeId))
        ? 'Sub recipe'
        : 'Ingredient';

      if (productType === 'Sub recipe') {
        const linked = recipesById.get(subRecipeId);
        return {
          id: ing.id,
          productType,
          subRecipeId: subRecipeId || undefined,
          name: linked?.name || firstValue(ing.Subrecept) || '—',
          amount: asNumber(ing['Amount subreceipt']),
          unit: firstValue(ing['Unit (from Subrecept)']) || linked?.unit || '—',
        };
      }

      const linked = goodsById.get(goodsId);
      return {
        id: ing.id,
        productType,
        goodsId: goodsId || undefined,
        name: linked?.name || firstValue(ing.Ingredient) || '—',
        amount: asNumber(ing.Amount),
        unit: firstValue(ing.Unit) || linked?.unit || '—',
      };
    });
  }, [ingredients, goodsById, recipesById]);

  const filteredLines = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bomLines.filter((line) => {
      if (typeFilter && line.productType !== typeFilter) return false;
      if (!q) return true;
      return [line.name, line.unit, line.productType].join(' ').toLowerCase().includes(q);
    });
  }, [bomLines, search, typeFilter]);

  const displayName =
    firstValue(recipe?.Name) || cached?.name || t('page.recipeDetails');
  const displayUnit = firstValue(recipe?.Unit) || cached?.yield || '';
  const displayPrice = recipe ? asNumber(recipe.Price) : cached?.price;
  const displayGroup = firstValue(recipe?.['Recipe group']) || cached?.group || '';
  const displayKind =
    firstValue(recipe?.['Single/Multiple']) || cached?.singleOrRecipe || '';
  const imageUrl = recipeImageUrl(recipe, cached?.imageUrl);

  const saveRecipeEdit = async (payload: RecipeFormPayload) => {
    if (!id) return;
    setBusy(true);
    setFlash('');
    try {
      await updateRecipe(id, payload.fields, payload.image);
      setEditRecipeOpen(false);
      setFlash(t('common.recipeUpdated'));
      await loadDetail({ soft: true });
    } catch (err) {
      throw err instanceof Error ? err : new Error(t('common.updateFailed'));
    } finally {
      setBusy(false);
    }
  };

  const saveBomLine = async (payload: RecipeBomPayload) => {
    if (!id || !bomModal) return;
    setBusy(true);
    setFlash('');
    try {
      if (bomModal.mode === 'add') {
        await workflow.createRecipeIngredient({
          recipeId: id,
          productType: payload.productType,
          goodsId: payload.goodsId,
          subRecipeId: payload.subRecipeId,
          amount: payload.amount,
        });
        setFlash(
          payload.productType === 'Sub recipe'
            ? t('common.subRecipeAdded')
            : t('common.ingredientAdded'),
        );
      } else if (bomModal.line) {
        await workflow.updateRecipeIngredient({
          lineId: bomModal.line.id,
          productType: payload.productType,
          goodsId: payload.goodsId,
          subRecipeId: payload.subRecipeId,
          amount: payload.amount,
        });
        setFlash(t('common.bomLineUpdated'));
      }
      setBomModal(null);
      await loadDetail({ soft: true });
    } catch (err) {
      throw err instanceof Error ? err : new Error(t('common.actionFailed'));
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteLine) return;
    setBusy(true);
    setFlash('');
    try {
      await workflow.deleteRecipeIngredient({ lineId: deleteLine.id });
      setDeleteLine(null);
      setFlash(
        deleteLine.productType === 'Sub recipe'
          ? t('common.subRecipeDeleted')
          : t('common.ingredientDeleted'),
      );
      await loadDetail({ soft: true });
    } catch (err) {
      setFlash(err instanceof Error ? err.message : t('common.deleteFailed'));
    } finally {
      setBusy(false);
    }
  };

  const editDraftFromLine = (line: BomView): RecipeBomLineDraft => ({
    id: line.id,
    productType: line.productType,
    goodsId: line.goodsId,
    subRecipeId: line.subRecipeId,
    name: line.name,
    amount: line.amount,
    unit: line.unit,
  });

  return (
    <div className="page recipe-details-page">
      <div className="recipe-detail-topbar">
        <Link to="/recipes" className="icon-btn" aria-label={t('common.back')}>
          <X size={18} />
        </Link>
      </div>

      <section className="recipe-detail-header">
        <div className={`recipe-detail-photo${imageUrl ? '' : ' is-empty'}`}>
          {imageUrl ? <img src={imageUrl} alt="" /> : <span>{t('common.noPhoto')}</span>}
        </div>
        <div className="recipe-detail-meta">
          <h1>{displayName}</h1>
          <p className="muted">
            {[
              displayPrice != null ? `${t('common.price')}: ${formatMad(displayPrice)}` : null,
              displayUnit,
              displayGroup,
              displayKind === 'Single'
                ? t('common.recipeKindSingle')
                : displayKind === 'Recipe'
                  ? t('common.recipeKindRecipe')
                  : displayKind,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {displayUnit && <span className="chip chip-soft">{displayUnit}</span>}
          <div className="recipe-detail-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !id}
              onClick={() => setEditRecipeOpen(true)}
            >
              <Pencil size={16} aria-hidden />
              {t('common.edit')}
            </button>
          </div>
        </div>
      </section>

      {error && <div className="flash">{error}</div>}
      {flash && <div className="flash success">{flash}</div>}

      <section className="recipe-bom-section">
        <h2 className="section-title">
          {t('common.recipeIngredientsTitle', { name: displayName })}
        </h2>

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
          <div className="recipe-bom-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !id}
              onClick={() => setBomModal({ mode: 'add', kind: 'Ingredient' })}
            >
              <Plus size={16} aria-hidden />
              {t('common.addIngredient')}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy || !id}
              onClick={() => setBomModal({ mode: 'add', kind: 'Sub recipe' })}
            >
              <Plus size={16} aria-hidden />
              {t('common.addSubRecipe')}
            </button>
          </div>
          <div className="recipes-toolbar-row">
            <div className="stock-filters recipe-bom-filters">
              {(
                [
                  ['', t('common.recipe')],
                  ['Ingredient', t('common.ingredient')],
                  ['Sub recipe', t('common.subRecipe')],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value || 'all'}
                  type="button"
                  className={`btn btn-ghost filter-chip${typeFilter === value ? ' is-active' : ''}`}
                  onClick={() => setTypeFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="stock-count muted">
              {t('common.showingCount', {
                shown: String(filteredLines.length),
                total: String(bomLines.length),
              })}
            </span>
          </div>
        </div>

        {loadingBom && bomLines.length === 0 ? (
          <div className="bom-skeleton" aria-busy="true" aria-label={t('common.loading')}>
            <div className="bom-skeleton-card" />
            <div className="bom-skeleton-card" />
            <div className="bom-skeleton-card" />
          </div>
        ) : filteredLines.length === 0 ? (
          <EmptyState
            message={bomLines.length === 0 ? t('common.noIngredients') : t('common.noSearchResults')}
          />
        ) : (
          <div className="bom-card-list">
            {filteredLines.map((line) => {
              const open = Boolean(expanded[line.id]);
              const menuOpen = menuOpenId === line.id;
              return (
                <article key={line.id} className="bom-card">
                  <div className="bom-card-top">
                    <span
                      className={`chip${line.productType === 'Sub recipe' ? ' chip-subrecipe' : ''}`}
                    >
                      {statusLabel(line.productType, t)}
                    </span>
                    <div className="bom-card-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-compact"
                        disabled={busy}
                        onClick={() =>
                          setBomModal({
                            mode: 'edit',
                            kind: 'Ingredient',
                            line: {
                              ...editDraftFromLine(line),
                              productType: 'Ingredient',
                            },
                          })
                        }
                      >
                        <Pencil size={14} aria-hidden />
                        {t('common.ingredient')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-compact"
                        disabled={busy}
                        onClick={() =>
                          setBomModal({
                            mode: 'edit',
                            kind: 'Sub recipe',
                            line: {
                              ...editDraftFromLine(line),
                              productType: 'Sub recipe',
                            },
                          })
                        }
                      >
                        <Pencil size={14} aria-hidden />
                        {t('common.subRecipe')}
                      </button>
                      <div className="bom-menu">
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={t('common.actions')}
                          disabled={busy}
                          onClick={() => setMenuOpenId(menuOpen ? null : line.id)}
                        >
                          <MoreHorizontal size={16} />
                        </button>
                        {menuOpen && (
                          <div className="bom-menu-panel">
                            <button
                              type="button"
                              className="bom-menu-item is-danger"
                              onClick={() => {
                                setMenuOpenId(null);
                                setDeleteLine(line);
                              }}
                            >
                              <Trash2 size={14} aria-hidden />
                              {line.productType === 'Sub recipe'
                                ? t('common.deleteSubRecipe')
                                : t('common.deleteIngredient')}
                            </button>
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-expanded={open}
                        aria-label={open ? t('common.collapse') : t('common.expand')}
                        onClick={() =>
                          setExpanded((prev) => ({ ...prev, [line.id]: !prev[line.id] }))
                        }
                      >
                        {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </button>
                    </div>
                  </div>

                  <h3>
                    {line.productType === 'Sub recipe'
                      ? `${t('common.subRecipe')}: ${line.name}`
                      : `${t('common.ingredient')}: ${line.name}`}
                  </h3>
                  <p className="bom-card-fields">
                    <span>
                      {t('common.amount')}: {line.amount || '—'}
                    </span>
                    <span>
                      {t('common.unit')}: {line.unit || '—'}
                    </span>
                  </p>

                  {open && (
                    <div className="bom-card-extra">
                      {line.productType === 'Ingredient' ? (
                        <>
                          <p>
                            <span className="muted">{t('common.subRecipe')}:</span> —
                          </p>
                          <p>
                            <span className="muted">{t('common.amountSubRecipe')}:</span> —
                          </p>
                        </>
                      ) : (
                        <>
                          <p>
                            <span className="muted">{t('common.ingredient')}:</span> —
                          </p>
                          <p>
                            <span className="muted">{t('common.amount')}:</span> —
                          </p>
                        </>
                      )}
                      <div className="bom-card-foot">
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={
                            line.productType === 'Sub recipe'
                              ? t('common.deleteSubRecipe')
                              : t('common.deleteIngredient')
                          }
                          disabled={busy}
                          onClick={() => setDeleteLine(line)}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <AddRecipeModal
        open={editRecipeOpen}
        recipes={recipes}
        recipe={
          cached ||
          (recipe
            ? {
                id: recipe.id,
                name: firstValue(recipe.Name) || '',
                department: 'kitchen',
                yield: firstValue(recipe.Unit) || 'portion',
                group: firstValue(recipe['Recipe group']),
                price: asNumber(recipe.Price),
                imageUrl,
                singleOrRecipe: firstValue(recipe['Single/Multiple']) || undefined,
                ingredients: [],
              }
            : null)
        }
        busy={busy}
        onClose={() => {
          if (!busy) setEditRecipeOpen(false);
        }}
        onSave={saveRecipeEdit}
      />

      <RecipeBomModal
        open={Boolean(bomModal)}
        mode={bomModal?.mode || 'add'}
        kind={bomModal?.kind || 'Ingredient'}
        goods={inventory}
        recipes={recipes}
        excludeRecipeId={id}
        line={bomModal?.line}
        busy={busy}
        onClose={() => {
          if (!busy) setBomModal(null);
        }}
        onSave={saveBomLine}
      />

      <ConfirmDialog
        open={Boolean(deleteLine)}
        title={
          deleteLine?.productType === 'Sub recipe'
            ? t('common.deleteSubRecipe')
            : t('common.deleteIngredient')
        }
        message={t('common.confirmDeleteBom', { name: deleteLine?.name || '' })}
        confirmLabel={t('common.delete')}
        danger
        busy={busy}
        onCancel={() => {
          if (!busy) setDeleteLine(null);
        }}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
