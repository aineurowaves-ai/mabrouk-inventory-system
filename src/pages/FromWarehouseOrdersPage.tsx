import { useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { useLanguage } from '../context/LanguageContext';
import { PageHeader, EmptyState } from '../components/PageHeader';
import { formatDate } from '../components/StatusBadge';

/** Softr cart-order-wh — receive lines moved to requester WH */
export function FromWarehouseOrdersPage() {
  const { email, role } = useAuth();
  const { t, lang } = useLanguage();
  const { receiveCartLines, receiveFromWh } = useInventory();
  const [flash, setFlash] = useState('');
  const [busy, setBusy] = useState(false);

  const list = useMemo(() => receiveCartLines(email), [receiveCartLines, email]);

  const receive = async (ids: string[]) => {
    setBusy(true);
    setFlash('');
    try {
      await receiveFromWh(ids, role?.department);
      setFlash(t('common.orderedOk'));
    } catch (err) {
      setFlash(err instanceof Error ? err.message : t('common.receiveFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        title={t('page.activeOrders')}
        subtitle={t('page.fromWhSub')}
      />
      {flash && <div className="flash success">{flash}</div>}

      {list.length === 0 ? (
        <EmptyState message={t('common.noReceipt')} />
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
              {list.map((line) => (
                <tr key={line.id}>
                  <td>{line.name}</td>
                  <td>{line.amount}</td>
                  <td>{line.unit}</td>
                  <td>{line.maxStorage || '—'}</td>
                  <td>{line.emailUser || '—'}</td>
                  <td>{line.createdAt ? formatDate(line.createdAt, lang) : '—'}</td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busy}
                      onClick={() => void receive([line.id])}
                    >
                      {t('common.received')}
                    </button>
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
