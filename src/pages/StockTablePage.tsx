import { Fragment, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { useLanguage } from '../context/LanguageContext';
import type { MessageKey } from '../i18n/translations';
import { AddGoodsModal, type GoodsFormPayload } from '../components/AddGoodsModal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FilterDropdown } from '../components/FilterDropdown';
import { PageHeader, EmptyState } from '../components/PageHeader';
import type { DepartmentId, InventoryItem } from '../types';
import { formatMoneyAmount } from '../utils/formatMoney';
import { groupByCategory } from '../utils/groupByCategory';

export function StockTablePage() {
  const { dept } = useParams<{ dept: string }>();
  const { role } = useAuth();
  const { t } = useLanguage();
  const {
    loadDepartmentStock,
    inventory,
    writeoff,
    manualUpdate,
    hotelConsumption,
    createGoods,
    updateGoods,
    deleteGoods,
    airtableConnected,
  } = useInventory();
  const warehouse = (dept ?? 'main') as DepartmentId;
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [search, setSearch] = useState('');
  const [unitFilter, setUnitFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [flash, setFlash] = useState('');
  const [busy, setBusy] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [editItem, setEditItem] = useState<InventoryItem | null>(null);
  const [deleteItem, setDeleteItem] = useState<InventoryItem | null>(null);
  const label = t(`dept.${warehouse}` as MessageKey);
  const isMain = warehouse === 'main';
  const isHotel = warehouse === 'hotel';
  const canManageMain =
    isMain &&
    (role?.id === 'manager' || role?.id === 'warehouse' || role?.id === 'stock-control');
  /** All stock tables show Actions: Writeoff everywhere; Hotel also keeps consumption; Main keeps Adjust/edit. */
  const showActionsColumn = true;

  useEffect(() => {
    setSearch('');
    setUnitFilter('');
    setTypeFilter('');
  }, [warehouse]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (isMain) {
        if (!cancelled) setItems(inventory);
        return;
      }
      const loaded = await loadDepartmentStock(warehouse);
      if (!cancelled) setItems(loaded);
    })();
    return () => {
      cancelled = true;
    };
  }, [warehouse, isMain, inventory, loadDepartmentStock]);

  const unitOptions = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      const unit = item.unit?.trim();
      if (unit) set.add(unit);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [items]);

  const typeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      for (const type of item.warehouseTypes || []) {
        const value = type.trim();
        if (value) set.add(value);
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (unitFilter && item.unit.trim().toLowerCase() !== unitFilter.toLowerCase()) {
        return false;
      }
      if (
        typeFilter &&
        !(item.warehouseTypes || []).some(
          (type) => type.trim().toLowerCase() === typeFilter.toLowerCase(),
        )
      ) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        item.name,
        item.category,
        item.sku,
        item.unit,
        ...(item.warehouseTypes || []),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [items, search, unitFilter, typeFilter]);

  const groupedItems = useMemo(
    () =>
      groupByCategory(
        filteredItems,
        (item) => item.category,
        (item) => item.name,
        t('common.other'),
      ),
    [filteredItems, t],
  );

  const stockColCount =
    3 + // item, unit, status
    (isMain ? 4 : 2) + // main: qty+price+max+type | dept: dept qty + main qty
    (showActionsColumn ? 1 : 0);

  const doWriteoff = async (item: InventoryItem) => {
    const amountStr = window.prompt(t('common.writeoffAmount', { name: item.name }), '1');
    if (!amountStr) return;
    const note = window.prompt(t('common.writeoffNote'), '') ?? '';
    setBusy(true);
    setFlash('');
    try {
      await writeoff({
        department: isMain ? 'main' : warehouse,
        recordId: isMain ? undefined : item.id,
        goodsId: isMain ? item.id : undefined,
        amount: Number(amountStr),
        note,
      });
      setFlash(t('common.writeoffDone'));
      if (!isMain) setItems(await loadDepartmentStock(warehouse));
    } catch (err) {
      setFlash(err instanceof Error ? err.message : t('common.failed'));
    } finally {
      setBusy(false);
    }
  };

  const doManual = async (item: InventoryItem) => {
    const amountStr = window.prompt(t('common.manualAmount', { name: item.name }), '0');
    if (amountStr == null) return;
    const note = window.prompt(t('common.manualNote'), '') ?? '';
    setBusy(true);
    try {
      await manualUpdate(item.id, Number(amountStr), note);
      setFlash(t('common.manualDone'));
    } catch (err) {
      setFlash(err instanceof Error ? err.message : t('common.failed'));
    } finally {
      setBusy(false);
    }
  };

  const doConsumption = async (item: InventoryItem) => {
    const amountStr = window.prompt(t('common.consumptionAmount', { name: item.name }), '1');
    if (!amountStr) return;
    setBusy(true);
    try {
      await hotelConsumption(item.id, Number(amountStr));
      setFlash(t('common.consumptionDone'));
      setItems(await loadDepartmentStock(warehouse));
    } catch (err) {
      setFlash(err instanceof Error ? err.message : t('common.failed'));
    } finally {
      setBusy(false);
    }
  };

  const saveNewItem = async (payload: GoodsFormPayload) => {
    setBusy(true);
    setFlash('');
    try {
      await createGoods(payload.fields, payload.image);
      setAddOpen(false);
      setFlash(t('common.itemCreated'));
    } catch (err) {
      throw err instanceof Error ? err : new Error(t('common.createFailed'));
    } finally {
      setBusy(false);
    }
  };

  const saveEditItem = async (payload: GoodsFormPayload) => {
    if (!editItem) return;
    setBusy(true);
    setFlash('');
    try {
      await updateGoods(editItem.id, payload.fields, payload.image);
      setEditItem(null);
      setFlash(t('common.itemUpdated'));
    } catch (err) {
      throw err instanceof Error ? err : new Error(t('common.updateFailed'));
    } finally {
      setBusy(false);
    }
  };

  const confirmDeleteItem = async () => {
    if (!deleteItem) return;
    setBusy(true);
    setFlash('');
    try {
      await deleteGoods(deleteItem.id);
      setDeleteItem(null);
      setFlash(t('common.itemDeleted'));
    } catch (err) {
      setFlash(err instanceof Error ? err.message : t('common.deleteFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`page${isMain ? ' page--wide' : ''}`}>
      <PageHeader
        title={isMain ? t('dept.main') : t('page.stockTitle', { dept: label })}
        subtitle={airtableConnected ? t('common.liveStock') : t('common.onHand')}
        actions={
          canManageMain ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => setAddOpen(true)}
            >
              {t('common.addItem')}
            </button>
          ) : undefined
        }
      />

      {canManageMain && (
        <>
          <AddGoodsModal
            open={addOpen}
            items={items}
            busy={busy}
            onClose={() => {
              if (!busy) setAddOpen(false);
            }}
            onSave={saveNewItem}
          />
          <AddGoodsModal
            open={Boolean(editItem)}
            items={items}
            item={editItem}
            busy={busy}
            onClose={() => {
              if (!busy) setEditItem(null);
            }}
            onSave={saveEditItem}
          />
          <ConfirmDialog
            open={Boolean(deleteItem)}
            title={t('common.deleteRecord')}
            message={t('common.confirmDeleteNamed', { name: deleteItem?.name || '' })}
            confirmLabel={t('common.delete')}
            danger
            busy={busy}
            onCancel={() => {
              if (!busy) setDeleteItem(null);
            }}
            onConfirm={() => void confirmDeleteItem()}
          />
        </>
      )}

      {flash && <div className="flash success">{flash}</div>}

      {items.length > 0 && (
        <div className="stock-toolbar">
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
          {isMain && (
            <div className="stock-filters">
              <FilterDropdown
                label={t('common.unit')}
                options={unitOptions}
                value={unitFilter}
                onChange={setUnitFilter}
                allLabel={t('common.allUnits')}
              />
              <FilterDropdown
                label={t('common.warehouseType')}
                options={typeOptions}
                value={typeFilter}
                onChange={setTypeFilter}
                allLabel={t('common.allDepartments')}
              />
            </div>
          )}
          <span className="stock-count muted">
            {t('common.showingCount', {
              shown: String(filteredItems.length),
              total: String(items.length),
            })}
          </span>
        </div>
      )}

      {items.length === 0 ? (
        <EmptyState message={t('common.noStock')} />
      ) : filteredItems.length === 0 ? (
        <EmptyState message={t('common.noSearchResults')} />
      ) : (
        <div className="table-wrap">
          <table className={`data-table stock-table${isMain ? ' stock-table--main' : ''}`}>
            <thead>
              <tr>
                <th className="col-item">{t('common.item')}</th>
                <th className="col-unit">{t('common.unit')}</th>
                {isMain ? (
                  <th className="col-qty">{t('common.qty')}</th>
                ) : (
                  <>
                    <th className="col-qty col-qty-dept">{t('common.deptStock')}</th>
                    <th className="col-qty col-qty-main">{t('common.mainWhStock')}</th>
                  </>
                )}
                {isMain && <th className="col-price">{t('common.priceMad')}</th>}
                {isMain && <th className="col-max">{t('common.max')}</th>}
                {isMain && <th className="col-type">{t('common.warehouseType')}</th>}
                <th className="col-status">{t('common.status')}</th>
                {showActionsColumn && (
                  <th className="col-actions">{t('common.actions')}</th>
                )}
              </tr>
            </thead>
            <tbody>
              {groupedItems.map((group) => (
                <Fragment key={`cat-${group.category}`}>
                  <tr className="category-group-row">
                    <td colSpan={stockColCount}>
                      <span className="category-group-label">{group.category}</span>
                      <span className="category-group-count muted">
                        {group.items.length}
                      </span>
                    </td>
                  </tr>
                  {group.items.map((item) => {
                    const max = item.maxStorage ?? 0;
                    const lowThreshold =
                      item.minQuantity > 0
                        ? item.minQuantity
                        : max > 0
                          ? Math.ceil(max * 0.2)
                          : 0;
                    const low = lowThreshold > 0 && item.quantity <= lowThreshold;
                    const high = max > 0 && item.quantity >= max;
                    const statusClass = low
                      ? 'badge-pending'
                      : high
                        ? 'badge-full'
                        : 'badge-completed';
                    const statusLabel = low
                      ? t('common.lowStock')
                      : high
                        ? t('common.highStock')
                        : t('common.ok');
                    return (
                      <tr key={item.id} className={low ? 'row-warn' : undefined}>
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
                        {isMain ? (
                          <td className="col-qty">
                            <strong>{item.quantity}</strong>
                          </td>
                        ) : (
                          <>
                            <td className="col-qty col-qty-dept">
                              <strong>{item.quantity}</strong>
                            </td>
                            <td className="col-qty col-qty-main">
                              <strong>{item.mainWarehouseQuantity ?? 0}</strong>
                            </td>
                          </>
                        )}
                        {isMain && (
                          <td className="col-price">
                            {formatMoneyAmount(item.unitCost)}
                          </td>
                        )}
                        {isMain && <td className="col-max">{item.maxStorage ?? '—'}</td>}
                        {isMain && (
                          <td className="col-type">
                            <span className="stock-type">
                              {(item.warehouseTypes || []).join(', ') || '—'}
                            </span>
                          </td>
                        )}
                        <td className="col-status">
                          {isMain ? (
                            <span
                              className={`badge stock-capacity ${statusClass}`}
                              title={statusLabel}
                            >
                              <span className="stock-capacity-ratio">
                                {t('common.stockCapacity', {
                                  qty: item.quantity,
                                  max: max > 0 ? max : '—',
                                  unit: item.unit,
                                })}
                              </span>
                              <span className="stock-capacity-label">{statusLabel}</span>
                            </span>
                          ) : low ? (
                            <span className="badge badge-pending">
                              {t('common.lowStock')}
                            </span>
                          ) : (
                            <span className="badge badge-completed">{t('common.ok')}</span>
                          )}
                        </td>
                        {showActionsColumn && (
                          <td className="col-actions">
                            <div className="stock-actions">
                              <button
                                type="button"
                                className="btn btn-ghost btn-compact"
                                disabled={busy}
                                onClick={() => void doWriteoff(item)}
                              >
                                {t('common.writeoff')}
                              </button>
                              {canManageMain && (
                                <>
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-compact"
                                    disabled={busy}
                                    title={t('common.manualUpdate')}
                                    onClick={() => void doManual(item)}
                                  >
                                    {t('common.manualUpdateShort')}
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-btn stock-icon-btn"
                                    disabled={busy}
                                    title={t('common.edit')}
                                    aria-label={t('common.edit')}
                                    onClick={() => setEditItem(item)}
                                  >
                                    <Pencil size={16} />
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-btn stock-icon-btn"
                                    disabled={busy}
                                    title={t('common.delete')}
                                    aria-label={t('common.delete')}
                                    onClick={() => setDeleteItem(item)}
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                </>
                              )}
                              {isHotel && (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-compact"
                                  disabled={busy}
                                  onClick={() => void doConsumption(item)}
                                >
                                  <Plus size={14} />
                                  {t('common.addConsumption')}
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
