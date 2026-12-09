import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useInventory } from '../context/InventoryContext';
import { useLanguage } from '../context/LanguageContext';
import type { MessageKey } from '../i18n/translations';
import { PageHeader, EmptyState } from '../components/PageHeader';
import { formatDate } from '../components/StatusBadge';
import type { LogEntry } from '../types';

export function LogsPage() {
  const { dept } = useParams<{ dept: string }>();
  const { loadLogs } = useInventory();
  const { t, lang } = useLanguage();
  const department = dept ?? 'kitchen';
  const [list, setList] = useState<LogEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const label =
    department === 'general'
      ? t('dept.general')
      : t(`dept.${department}` as MessageKey);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const rows = await loadLogs(department);
        if (!cancelled) {
          setList(rows);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : t('common.failed'));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [department, loadLogs, t]);

  return (
    <div className="page">
      <PageHeader
        title={department === 'general' ? t('nav.Inventory movements') : t('page.logsTitle', { dept: label })}
        subtitle={department === 'general' ? t('page.movementsSub') : t('page.logsSub', { dept: label })}
      />

      {error && <div className="flash">{error}</div>}

      {list.length === 0 ? (
        <EmptyState message={t('common.noLogs')} />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('common.when')}</th>
                <th>{t('common.item')}</th>
                <th>{t('common.amount')}</th>
                <th>{t('common.movement')}</th>
                <th>{t('common.note')}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((log) => (
                <tr key={log.id}>
                  <td>{formatDate(log.timestamp, lang)}</td>
                  <td>{log.itemName}</td>
                  <td>
                    {log.quantity} {log.unit}
                  </td>
                  <td>
                    <span className="badge">{log.action}</span>
                  </td>
                  <td className="muted">{log.note ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
