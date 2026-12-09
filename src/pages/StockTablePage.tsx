import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { DEPARTMENT_LABELS } from '../data/mockData';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { PageHeader, EmptyState } from '../components/PageHeader';
import type { DepartmentId, InventoryItem } from '../types';

export function StockTablePage() {
  const { dept } = useParams<{ dept: string }>();
  const { role } = useAuth();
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
  const [flash, setFlash] = useState('');
  const [busy, setBusy] = useState(false);
  const label = DEPARTMENT_LABELS[warehouse] ?? warehouse;
  const isMain = warehouse === 'main';
  const canManageMain =
    isMain &&
    (role?.id === 'manager' || role?.id === 'warehouse' || role?.id === 'stock-control');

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

  const doWriteoff = async (item: InventoryItem) => {
    const amountStr = window.prompt(`Writeoff amount for ${item.name}`, '1');
    if (!amountStr) return;
    const note = window.prompt('Describe writeoff', '') ?? '';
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
      setFlash('Writeoff added to logs');
      if (!isMain) setItems(await loadDepartmentStock(warehouse));
    } catch (err) {
      setFlash(err instanceof Error ? err.message : 'Writeoff failed');
    } finally {
      setBusy(false);
    }
  };

  const doManual = async (item: InventoryItem) => {
    const amountStr = window.prompt(`Manual update (± amount) for ${item.name}`, '0');
    if (amountStr == null) return;
    const note = window.prompt('Add note', '') ?? '';
    setBusy(true);
    try {
      await manualUpdate(item.id, Number(amountStr), note);
      setFlash('Manual update saved');
    } catch (err) {
      setFlash(err instanceof Error ? err.message : 'Failed');
    } finally {
      setBusy(false);
    }
  };

  const doConsumption = async (item: InventoryItem) => {
    const amountStr = window.prompt(`Consumption amount for ${item.name}`, '1');
    if (!amountStr) return;
    setBusy(true);
    try {
      await hotelConsumption(item.id, Number(amountStr));
      setFlash('Consumption recorded');
      setItems(await loadDepartmentStock(warehouse));
    } catch (err) {
      setFlash(err instanceof Error ? err.message : 'Failed');
    } finally {
      setBusy(false);
    }
  };

  const addItem = async () => {
    const name = window.prompt('Item name');
    if (!name) return;
    const unit = window.prompt('Unit', 'pcs') || 'pcs';
    const wt = window.prompt('Warehouse type (Kitchen,Bar,...)', 'Kitchen') || 'Kitchen';
    setBusy(true);
    try {
      await createGoods({
        Name: name,
        Unit: unit,
        'Warehouse type': wt.split(',').map((s) => s.trim()),
      });
      setFlash('Item created');
    } catch (err) {
      setFlash(err instanceof Error ? err.message : 'Create failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        title={isMain ? 'Main Warehouse' : `${label} Stock`}
        subtitle={
          airtableConnected
            ? 'Live data from Airtable sandbox'
            : 'Current on-hand quantities'
        }
        actions={
          canManageMain ? (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void addItem()}>
              Add item
            </button>
          ) : undefined
        }
      />

      {flash && <div className="flash success">{flash}</div>}

      {items.length === 0 ? (
        <EmptyState message="No stock items in this warehouse." />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Unit</th>
                <th>Qty</th>
                {isMain && <th>Max</th>}
                {isMain && <th>Warehouse type</th>}
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const low = item.minQuantity > 0 && item.quantity <= item.minQuantity;
                return (
                  <tr key={item.id} className={low ? 'row-warn' : undefined}>
                    <td>{item.name}</td>
                    <td>{item.unit}</td>
                    <td>
                      <strong>{item.quantity}</strong>
                    </td>
                    {isMain && <td>{item.maxStorage ?? '—'}</td>}
                    {isMain && <td>{(item.warehouseTypes || []).join(', ') || '—'}</td>}
                    <td>
                      {low ? (
                        <span className="badge badge-pending">Low stock</span>
                      ) : (
                        <span className="badge badge-completed">OK</span>
                      )}
                    </td>
                    <td className="btn-row">
                      <button
                        type="button"
                        className="btn btn-ghost"
                        disabled={busy}
                        onClick={() => void doWriteoff(item)}
                      >
                        Writeoff
                      </button>
                      {canManageMain && (
                        <>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={busy}
                            onClick={() => void doManual(item)}
                          >
                            Manual update
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost"
                            disabled={busy}
                            onClick={() => {
                              const price = window.prompt('New price', String(item.unitCost ?? ''));
                              if (price == null) return;
                              void updateGoods(item.id, { Price: Number(price) });
                            }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost"
                            disabled={busy}
                            onClick={() => {
                              if (window.confirm('Delete this item?')) void deleteGoods(item.id);
                            }}
                          >
                            Delete
                          </button>
                        </>
                      )}
                      {warehouse === 'hotel' && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={busy}
                          onClick={() => void doConsumption(item)}
                        >
                          Add consumption
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
