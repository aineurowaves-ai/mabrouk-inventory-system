import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useInventory } from '../context/InventoryContext';
import { useLanguage } from '../context/LanguageContext';
import type { MessageKey } from '../i18n/translations';
import { PageHeader, EmptyState } from '../components/PageHeader';
import { formatDate } from '../components/StatusBadge';
import type { SaleEntry } from '../types';

const SALES_DEPTS = ['kitchen', 'bar', 'cafe', 'hotel', 'office', 'spa'] as const;

type StatusFilter = 'all' | 'Confirmed' | 'Created';

/** Match a sale to a department tab / scoped route. */
function saleMatchesDept(sale: SaleEntry, dept: string): boolean {
  const want = String(dept).toLowerCase();
  const saleDept = String(sale.department || '').toLowerCase();
  if (saleDept === want) return true;
  // Bar Sales Input can sell Kitchen recipes — keep them visible on Bar history.
  if (want === 'bar' && saleDept === 'kitchen') return true;
  return false;
}

/** Shared confirmed (+ draft) sales list for one department. */
export function SalesHistoryPanel({
  dept,
  showSalesLink = true,
}: {
  dept: string;
  showSalesLink?: boolean;
}) {
  const { sales } = useInventory();
  const { t, lang } = useLanguage();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const deptLabel = t(`dept.${dept}` as MessageKey);

  const rows = useMemo(() => {
    return sales
      .filter((s) => {
        if (!saleMatchesDept(s, dept)) return false;
        if (statusFilter === 'all') return true;
        return s.status === statusFilter;
      })
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }, [sales, dept, statusFilter]);

  const statusLabel = (status?: string) => {
    if (!status) return '—';
    const key = `status.${status}` as MessageKey;
    const translated = t(key);
    return translated === key ? status : translated;
  };

  return (
    <>
      <div className="btn-row" style={{ marginBottom: 12 }}>
        {(['all', 'Confirmed', 'Created'] as const).map((f) => (
          <button
            key={f}
            type="button"
            className={`btn ${statusFilter === f ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setStatusFilter(f)}
          >
            {f === 'all' ? t('common.allStatuses') : statusLabel(f)}
          </button>
        ))}
        {showSalesLink && (
          <Link className="btn btn-ghost" to={`/sales/${dept}`} style={{ marginLeft: 'auto' }}>
            {t('page.salesTitle', { dept: deptLabel })}
          </Link>
        )}
      </div>

      {rows.length === 0 ? (
        <EmptyState message={t('common.noSalesHistory')} />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('common.when')}</th>
                <th>{t('common.recipe')}</th>
                <th>{t('common.qty')}</th>
                <th>{t('common.unit')}</th>
                <th>{t('common.status')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <td>{formatDate(s.date, lang)}</td>
                  <td>{s.itemName}</td>
                  <td>{s.quantity}</td>
                  <td>{s.unit}</td>
                  <td>
                    <span className="badge">{statusLabel(s.status)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/** Confirmed (and draft) sales for a selling department — not stock movement logs.
 *  `/sales-history/:dept` — single department (Kitchen/Bar).
 *  `/sales-history` — Manager overview with tabs for all selling departments.
 */
export function SalesHistoryPage() {
  const { dept: deptParam } = useParams<{ dept: string }>();
  const { t } = useLanguage();
  const isOverview = !deptParam;
  const [tabDept, setTabDept] = useState<string>(SALES_DEPTS[0]);

  const dept = deptParam || tabDept;
  const deptLabel = t(`dept.${dept}` as MessageKey);

  return (
    <div className="page">
      <PageHeader
        title={
          isOverview
            ? t('page.managerSalesHistoryTitle')
            : t('page.salesHistoryTitle', { dept: deptLabel })
        }
        subtitle={
          isOverview ? t('page.managerSalesHistorySub') : t('page.salesHistorySub')
        }
        actions={
          !isOverview ? (
            <Link className="btn btn-primary" to={`/sales/${dept}`}>
              {t('page.salesTitle', { dept: deptLabel })}
            </Link>
          ) : undefined
        }
      />

      {isOverview && (
        <div className="sales-tabs shopping-tabs" role="tablist" style={{ marginBottom: 16 }}>
          {SALES_DEPTS.map((d) => (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={tabDept === d}
              className={`sales-tab${tabDept === d ? ' active' : ''}`}
              onClick={() => setTabDept(d)}
            >
              {t(`dept.${d}` as MessageKey)}
            </button>
          ))}
        </div>
      )}

      <SalesHistoryPanel
        key={dept}
        dept={dept}
        showSalesLink={isOverview}
      />
    </div>
  );
}
