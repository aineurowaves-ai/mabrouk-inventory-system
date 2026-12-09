import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, X } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import type { InventoryItem, Recipe } from '../types';

export type BomLineKind = 'Ingredient' | 'Sub recipe';

export type RecipeBomPayload = {
  productType: BomLineKind;
  goodsId?: string;
  subRecipeId?: string;
  amount: number;
};

export type RecipeBomLineDraft = {
  id: string;
  productType: BomLineKind;
  goodsId?: string;
  subRecipeId?: string;
  name: string;
  amount: number;
  unit: string;
};

export function RecipeBomModal({
  open,
  mode,
  kind,
  goods,
  recipes,
  excludeRecipeId,
  line,
  busy,
  onClose,
  onSave,
}: {
  open: boolean;
  mode: 'add' | 'edit';
  kind: BomLineKind;
  goods: InventoryItem[];
  recipes: Recipe[];
  excludeRecipeId?: string;
  line?: RecipeBomLineDraft | null;
  busy?: boolean;
  onClose: () => void;
  onSave: (payload: RecipeBomPayload) => Promise<void>;
}) {
  const { t } = useLanguage();
  const isIngredient = kind === 'Ingredient';
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setError('');
    if (line) {
      setSelectedId(isIngredient ? line.goodsId || '' : line.subRecipeId || '');
      setAmount(line.amount ? String(line.amount) : '');
    } else {
      setSelectedId('');
      setAmount('');
    }
  }, [open, line, isIngredient]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  const options = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list: Array<{ id: string; label: string; unit: string }>;
    if (isIngredient) {
      list = goods
        .filter((g) => !q || g.name.toLowerCase().includes(q) || g.sku.toLowerCase().includes(q))
        .slice(0, 80)
        .map((g) => ({ id: g.id, label: g.name, unit: g.unit }));
    } else {
      list = recipes
        .filter((r) => r.id !== excludeRecipeId)
        .filter(
          (r) => !q || r.name.toLowerCase().includes(q) || (r.group || '').toLowerCase().includes(q),
        )
        .slice(0, 80)
        .map((r) => ({ id: r.id, label: r.name, unit: r.yield }));
    }

    if (line && selectedId && !list.some((o) => o.id === selectedId)) {
      list = [{ id: selectedId, label: line.name, unit: line.unit }, ...list];
    }
    return list;
  }, [goods, recipes, query, isIngredient, excludeRecipeId, line, selectedId]);

  const selected = options.find((o) => o.id === selectedId) || null;

  const title =
    mode === 'edit'
      ? isIngredient
        ? t('common.editIngredient')
        : t('common.editSubRecipe')
      : isIngredient
        ? t('common.addIngredient')
        : t('common.addSubRecipe');

  const submit = async () => {
    setError('');
    if (!selectedId) {
      return setError(
        t('common.fieldRequired', {
          field: isIngredient ? t('common.ingredient') : t('common.subRecipe'),
        }),
      );
    }
    const amt = Number(amount);
    if (!amount || Number.isNaN(amt) || amt <= 0) {
      return setError(t('common.fieldRequired', { field: t('common.amount') }));
    }
    try {
      await onSave({
        productType: kind,
        amount: amt,
        ...(isIngredient ? { goodsId: selectedId } : { subRecipeId: selectedId }),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.actionFailed'));
    }
  };

  if (!open) return null;

  return createPortal(
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="bom-form-title">
        <header className="modal-header">
          <h2 id="bom-form-title">{title}</h2>
          <button
            type="button"
            className="icon-btn"
            aria-label={t('common.cancel')}
            disabled={busy}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        <div className="modal-body">
          <label className="field">
            <span>
              {isIngredient ? t('common.ingredient') : t('common.subRecipe')} <em>*</em>
            </span>
            <div className="bom-picker">
              <label className="stock-search bom-picker-search">
                <Search size={16} aria-hidden />
                <span className="sr-only">{t('common.search')}</span>
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('common.search')}
                  disabled={busy}
                  autoComplete="off"
                />
              </label>
              <select
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                disabled={busy}
                size={8}
                className="bom-picker-list"
              >
                {!selectedId && <option value="">{t('common.selectOption')}</option>}
                {options.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                    {opt.unit ? ` · ${opt.unit}` : ''}
                  </option>
                ))}
              </select>
            </div>
            {selected && (
              <span className="muted field-hint">
                {selected.label}
                {selected.unit ? ` · ${t('common.unit')}: ${selected.unit}` : ''}
              </span>
            )}
          </label>

          <label className="field">
            <span>
              {t('common.amount')} <em>*</em>
            </span>
            <input
              type="number"
              min={0}
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              disabled={busy}
            />
          </label>

          <p className="muted field-hint">{t('common.bomUnitHint')}</p>

          {error && <div className="flash error">{error}</div>}
        </div>

        <footer className="modal-footer">
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => void submit()}
          >
            {busy ? t('common.saving') : mode === 'edit' ? t('common.save') : t('common.add')}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
