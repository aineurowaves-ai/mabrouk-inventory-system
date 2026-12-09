import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

/** Multi-select filter with checkboxes + internal search (Softr-style Ingredients filter). */
export function MultiFilterDropdown({
  label,
  options,
  values,
  onChange,
}: {
  label: string;
  options: string[];
  values: string[];
  onChange: (next: string[]) => void;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const active = values.length > 0;

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((option) => option.toLowerCase().includes(q));
  }, [options, query]);

  const display = active
    ? values.length === 1
      ? values[0]
      : `${label} (${values.length})`
    : label;

  const toggle = (option: string) => {
    if (values.includes(option)) {
      onChange(values.filter((v) => v !== option));
    } else {
      onChange([...values, option]);
    }
  };

  return (
    <div
      className={`filter-dropdown filter-dropdown--multi${open ? ' is-open' : ''}${active ? ' is-active' : ''}`}
      ref={rootRef}
    >
      <button
        type="button"
        className="filter-dropdown-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => {
          setOpen((prev) => !prev);
          setQuery('');
        }}
      >
        <span>{display}</span>
        <ChevronDown size={15} aria-hidden />
      </button>

      {open && (
        <div className="filter-dropdown-panel filter-dropdown-panel--wide" role="listbox" id={listId}>
          <label className="filter-dropdown-search">
            <Search size={14} aria-hidden />
            <span className="sr-only">{t('common.search')}</span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('common.search')}
              autoComplete="off"
              autoFocus
            />
          </label>
          <div className="filter-dropdown-list">
            {filtered.length === 0 ? (
              <div className="filter-dropdown-empty">{t('common.noSearchResults')}</div>
            ) : (
              filtered.map((option) => {
                const selected = values.includes(option);
                return (
                  <label
                    key={option}
                    className={`filter-dropdown-option filter-dropdown-check${selected ? ' is-selected' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => toggle(option)}
                    />
                    <span>{option}</span>
                  </label>
                );
              })
            )}
          </div>
          {active && (
            <button
              type="button"
              className="filter-dropdown-clear"
              onClick={() => onChange([])}
            >
              {t('common.clearFilter')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
