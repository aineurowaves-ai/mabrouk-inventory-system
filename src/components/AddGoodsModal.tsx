import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Upload, X } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import type { InventoryItem } from '../types';

const DEFAULT_UNITS = ['grams', 'kg', 'L', 'ml', 'pc', 'portion'];
const DEFAULT_TYPES = ['Bar', 'Cafe', 'Hotel', 'Kitchen', 'Office', 'Spa'];

export type GoodsFormPayload = {
  fields: Record<string, unknown>;
  image?: { filename: string; contentType: string; file: string };
};

/** @deprecated use GoodsFormPayload */
export type NewGoodsPayload = GoodsFormPayload;

export function AddGoodsModal({
  open,
  items,
  item,
  busy,
  onClose,
  onSave,
}: {
  open: boolean;
  items: InventoryItem[];
  item?: InventoryItem | null;
  busy?: boolean;
  onClose: () => void;
  onSave: (payload: GoodsFormPayload) => Promise<void>;
}) {
  const { t } = useLanguage();
  const fileRef = useRef<HTMLInputElement>(null);
  const isEdit = Boolean(item);
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('');
  const [warehouseType, setWarehouseType] = useState('');
  const [price, setPrice] = useState('');
  const [maxStorage, setMaxStorage] = useState('');
  const [productGroup, setProductGroup] = useState('');
  const [note, setNote] = useState('');
  const [imageName, setImageName] = useState('');
  const [imagePreview, setImagePreview] = useState('');
  const [imagePayload, setImagePayload] = useState<GoodsFormPayload['image']>();
  const [error, setError] = useState('');

  const unitOptions = useMemo(() => {
    const set = new Set(DEFAULT_UNITS);
    for (const row of items) {
      if (row.unit?.trim()) set.add(row.unit.trim());
    }
    if (item?.unit?.trim()) set.add(item.unit.trim());
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [items, item]);

  const typeOptions = useMemo(() => {
    const set = new Set(DEFAULT_TYPES);
    for (const row of items) {
      for (const type of row.warehouseTypes || []) {
        if (type.trim()) set.add(type.trim());
      }
    }
    for (const type of item?.warehouseTypes || []) {
      if (type.trim()) set.add(type.trim());
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [items, item]);

  const groupOptions = useMemo(() => {
    const set = new Set<string>();
    for (const row of items) {
      if (row.category?.trim()) set.add(row.category.trim());
    }
    if (item?.category?.trim()) set.add(item.category.trim());
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [items, item]);

  useEffect(() => {
    if (!open) return;
    setName(item?.name ?? '');
    setUnit(item?.unit ?? '');
    setWarehouseType(item?.warehouseTypes?.[0] ?? '');
    setPrice(item?.unitCost != null && !Number.isNaN(item.unitCost) ? String(item.unitCost) : '');
    setMaxStorage(
      item?.maxStorage != null && !Number.isNaN(item.maxStorage) ? String(item.maxStorage) : '',
    );
    setProductGroup(item?.category && item.category !== 'General' ? item.category : '');
    setNote(item?.note ?? '');
    setImageName('');
    setImagePreview(item?.imageUrl ?? '');
    setImagePayload(undefined);
    setError('');
    if (fileRef.current) fileRef.current.value = '';
  }, [open, item]);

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
    if (!warehouseType) {
      return setError(t('common.fieldRequired', { field: t('common.warehouseType') }));
    }
    if (price === '' || Number.isNaN(Number(price))) {
      return setError(t('common.fieldRequired', { field: t('common.price') }));
    }
    if (maxStorage === '' || Number.isNaN(Number(maxStorage))) {
      return setError(t('common.fieldRequired', { field: t('common.maxStorage') }));
    }

    const fields: Record<string, unknown> = {
      Name: name.trim(),
      Unit: unit,
      'Warehouse type': [warehouseType],
      Price: Number(price),
      'Max storage': Number(maxStorage),
      'Product group': productGroup.trim(),
      Note: note.trim(),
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
        aria-labelledby="goods-form-title"
      >
        <header className="modal-header">
          <h2 id="goods-form-title">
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
            {isEdit && imagePreview && !imageName && (
              <span className="muted field-hint">{t('common.changeImageHint')}</span>
            )}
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
              {t('common.warehouseType')} <em>*</em>
            </span>
            <select
              value={warehouseType}
              onChange={(e) => setWarehouseType(e.target.value)}
              disabled={busy}
            >
              <option value="">{t('common.selectOption')}</option>
              {typeOptions.map((option) => (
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
              {t('common.maxStorage')} <em>*</em>
            </span>
            <input
              type="number"
              min={0}
              step="any"
              value={maxStorage}
              onChange={(e) => setMaxStorage(e.target.value)}
              disabled={busy}
            />
          </label>

          <label className="field">
            <span>{t('common.productGroupOptional')}</span>
            <select
              value={productGroup}
              onChange={(e) => setProductGroup(e.target.value)}
              disabled={busy}
            >
              <option value="">{t('common.selectOption')}</option>
              {groupOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>{t('common.note')}</span>
            <textarea
              rows={4}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={busy}
            />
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
            {busy ? t('common.saving') : t('common.save')}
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
