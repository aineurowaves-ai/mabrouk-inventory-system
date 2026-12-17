import { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { useLanguage } from '../context/LanguageContext';
import { PageHeader, EmptyState } from '../components/PageHeader';
import { formatDate } from '../components/StatusBadge';

/** Softr Pre-Cart: Order from WH is empty */
export function CartPage() {
  const { role, email } = useAuth();
  const { t, lang } = useLanguage();
  const {
    preCartLines,
    updateCartAmount,
    deleteCartLines,
    orderFromWh,
    loadingAirtable,
  } = useInventory();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const lines = useMemo(
    () => preCartLines(email, role?.id),
    [preCartLines, email, role],
  );

  const submitAll = async () => {
    if (!lines.length) return;
    setBusy(true);
    setMessage('');
    try {
      await orderFromWh(
        lines.map((l) => l.id),
        email || undefined,
      );
      setMessage(t('common.orderedWh'));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : t('common.orderFailed'));
    } finally {
      setBusy(false);
    }
  };

  const orderOne = async (id: string) => {
    setBusy(true);
    try {
      await orderFromWh([id], email || undefined);
      setMessage(t('common.orderedOk'));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : t('common.orderFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        title={t('page.cartTitle')}
        subtitle={t('page.cartSub')}
        actions={
          lines.length > 0 ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => void submitAll()}
            >
              {t('common.orderFromWh')}
            </button>
          ) : undefined
        }
      />

      {message && <div className="flash success">{message}</div>}
      {loadingAirtable && <p className="muted">{t('common.loadingCart')}</p>}

      {lines.length === 0 ? (
        <EmptyState message={t('common.emptyCart')} />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('common.ingredient')}</th>
                <th>{t('common.amount')}</th>
                <th>{t('common.unit')}</th>
                <th>{t('common.maxStorage')}</th>
                <th>{t('common.user')}</th>
                <th>{t('common.created')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.id}>
                  <td>{line.name}</td>
                  <td>
                    <input
                      className="qty-input"
                      type="number"
                      min={0.01}
                      step="any"
                      defaultValue={line.amount}
                      onBlur={(e) => {
                        const v = Number(e.target.value);
                        if (v && v !== line.amount) void updateCartAmount(line.id, v);
                      }}
                    />
                  </td>
                  <td>{line.unit}</td>
                  <td>{line.maxStorage || '—'}</td>
                  <td>{line.emailUser || '—'}</td>
                  <td>{line.createdAt ? formatDate(line.createdAt, lang) : '—'}</td>
                  <td>
                    <div className="btn-row">
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={busy}
                        onClick={() => void orderOne(line.id)}
                      >
                        {t('common.order')}
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={t('common.delete')}
                        onClick={() => void deleteCartLines([line.id])}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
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
