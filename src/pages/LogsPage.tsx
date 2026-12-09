import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { DEPARTMENT_LABELS } from '../data/mockData';
import { useInventory } from '../context/InventoryContext';
import { PageHeader, EmptyState } from '../components/PageHeader';
import { formatDate } from '../components/StatusBadge';
import type { LogEntry } from '../types';

export function LogsPage() {
  const { dept } = useParams<{ dept: string }>();
  const { loadLogs } = useInventory();
  const department = dept ?? 'kitchen';
  const [list, setList] = useState<LogEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const label =
    department === 'general'
      ? 'General Warehouse'
      : (DEPARTMENT_LABELS[department as keyof typeof DEPARTMENT_LABELS] ?? department);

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
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load logs');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [department, loadLogs]);

  return (
    <div className="page">
      <PageHeader
        title={department === 'general' ? 'Inventory movements' : `${label} Logs`}
        subtitle={
          department === 'general'
            ? 'Logs_General — Order, Consumption, Writeoff, Manual update'
            : `Audit trail for ${label}`
        }
      />

      {error && <div className="flash">{error}</div>}

      {list.length === 0 ? (
        <EmptyState message="No results found. Please adjust your filter." />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Item</th>
                <th>Amount</th>
                <th>Movement / Reason</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              {list.map((log) => (
                <tr key={log.id}>
                  <td>{formatDate(log.timestamp)}</td>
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
