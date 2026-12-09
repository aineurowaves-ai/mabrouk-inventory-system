import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Upload, X } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import type { Recipe } from '../types';

/** Official Airtable singleSelect choices (sandbox Recipe table). */
export const RECIPE_UNIT_CHOICES = ['kg', 'L', 'ml', 'pc', 'portion', 'grams'] as const;
export const RECIPE_GROUP_CHOICES = [
  'Drinks',
  'Alcohol Drinks',
  'Wine',
  'Pizza',
  'Tagines',
  'Couscous',
  'Tanjia',
  'Salades',
  'Les Chauds',
  'Tapas',
  'Sauces Et Pate',
  'Accompagnements',
  'Desserts',
  'Petit-Dejeuner',
  'Préparation et Nettoyage du Poulet',
] as const;
export const RECIPE_KIND_CHOICES = ['Single', 'Recipe'] as const;

export type RecipeFormPayload = {
  fields: Record<string, unknown>;
  image?: { filename: string; contentType: string; file: string };
};

export function AddRecipeModal({
  open,
  recipes,
  recipe,
  busy,
  onClose,
  onSave,
}: {
  open: boolean;
  recipes: Recipe[];
  recipe?: Recipe | null;
  busy?: boolean;
  onClose: () => void;
  onSave: (payload: RecipeFormPayload) => Promise<void>;
}) {
  const { t } = useLanguage();
  const fileRef = useRef<HTMLInputElement>(null);
  const isEdit = Boolean(recipe);
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('');
  const [price, setPrice] = useState('');
  const [group, setGroup] = useState('');
  const [kind, setKind] = useState('');
  const [imageName, setImageName] = useState('');
  const [imagePreview, setImagePreview] = useState('');
  const [imagePayload, setImagePayload] = useState<RecipeFormPayload['image']>();
  const [error, setError] = useState('');

  const unitOptions = useMemo(() => {
    const set = new Set<string>(RECIPE_UNIT_CHOICES);
    for (const row of recipes) {
      if (row.yield?.trim()) set.add(row.yield.trim());
    }
    if (recipe?.yield?.trim()) set.add(recipe.yield.trim());
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [recipes, recipe]);

  const groupOptions = useMemo(() => {
    const set = new Set<string>(RECIPE_GROUP_CHOICES);
    for (const row of recipes) {
      if (row.group?.trim()) set.add(row.group.trim());
    }
    if (recipe?.group?.trim()) set.add(recipe.group.trim());
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [recipes, recipe]);

  useEffect(() => {
    if (!open) return;
    setName(recipe?.name || '');
    setUnit(recipe?.yield || '');
    setPrice(recipe?.price != null ? String(recipe.price) : '');
    setGroup(recipe?.group || '');
    setKind(recipe?.singleOrRecipe || '');
    setImageName('');
    setImagePreview(recipe?.imageUrl || '');
    setImagePayload(undefined);
    setError('');
    if (fileRef.current) fileRef.current.value = '';
  }, [open, recipe]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  const onPickImage = async (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError(t('common.imageTypeError'));
      return;
    }
    if (file.size > 4.5 * 1024 * 1024) {
      setError(t('common.imageSizeError'));
      return;
    }
    const dataUrl = await readFileAsDataUrl(file);
    const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
    setImageName(file.name);
    setImagePreview(dataUrl);
    setImagePayload({
      filename: file.name,
      contentType: file.type || 'image/jpeg',
      file: base64,
    });
    setError('');
  };

  const submit = async () => {
    setError('');
    if (!name.trim()) return setError(t('common.fieldRequired', { field: t('common.name') }));
    if (!unit) return setError(t('common.fieldRequired', { field: t('common.unit') }));
    if (price === '' || Number.isNaN(Number(price))) {
      return setError(t('common.fieldRequired', { field: t('common.price') }));
    }
    if (!group) return setError(t('common.fieldRequired', { field: t('common.recipeGroup') }));
    if (!kind) {
      return setError(t('common.fieldRequired', { field: t('common.singleOrRecipe') }));
    }

    const fields: Record<string, unknown> = {
      Name: name.trim(),
      Unit: unit,
      Price: Number(price),
      'Recipe group': group,
      'Single/Multiple': kind,
    };

    try {
      await onSave({ fields, image: imagePayload });
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.createFailed'));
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
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="recipe-form-title"
      >
        <header className="modal-header">
          <h2 id="recipe-form-title">
            {isEdit ? t('common.editRecord') : t('common.addNewRecord')}
          </h2>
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
            <span>{t('common.image')}</span>
            <button
              type="button"
              className={`image-upload${imagePreview ? ' has-preview' : ''}`}
              disabled={busy}
              onClick={() => fileRef.current?.click()}
            >
              {imagePreview ? (
                <img src={imagePreview} alt="" />
              ) : (
                <>
                  <Upload size={22} />
                  <span>{t('common.uploadImage')}</span>
                </>
              )}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => void onPickImage(e.target.files?.[0] ?? null)}
            />
            {imageName && <span className="muted field-hint">{imageName}</span>}
          </label>

          <label className="field">
            <span>
              {t('common.name')} <em>*</em>
            </span>
            <input value={name} onChange={(e) => setName(e.target.value)} disabled={busy} />
          </label>

          <label className="field">
            <span>
              {t('common.unit')} <em>*</em>
            </span>
            <select value={unit} onChange={(e) => setUnit(e.target.value)} disabled={busy}>
              <option value="">{t('common.selectOption')}</option>
              {unitOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>
              {t('common.price')} <em>*</em>
            </span>
            <input
              type="number"
              min={0}
              step="any"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              disabled={busy}
            />
          </label>

          <label className="field">
            <span>
              {t('common.recipeGroup')} <em>*</em>
            </span>
            <select value={group} onChange={(e) => setGroup(e.target.value)} disabled={busy}>
              <option value="">{t('common.selectOption')}</option>
              {groupOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>
              {t('common.singleOrRecipe')} <em>*</em>
            </span>
            <select value={kind} onChange={(e) => setKind(e.target.value)} disabled={busy}>
              <option value="">{t('common.selectOption')}</option>
              {RECIPE_KIND_CHOICES.map((option) => (
                <option key={option} value={option}>
                  {option === 'Single'
                    ? t('common.recipeKindSingle')
                    : t('common.recipeKindRecipe')}
                </option>
              ))}
            </select>
          </label>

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
            {busy ? t('common.saving') : isEdit ? t('common.save') : t('common.add')}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.readAsDataURL(file);
  });
}
