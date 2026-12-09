import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

export function FilterDropdown({
  label,
  options,
  value,
  onChange,
  allLabel,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (next: string) => void;
  allLabel: string;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();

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
    const list = [allLabel, ...options];
    if (!q) return list;
    return list.filter((option) => option.toLowerCase().includes(q));
  }, [allLabel, options, query]);

  const display = value || label;

  return (
    <div className={`filter-dropdown${open ? ' is-open' : ''}${value ? ' is-active' : ''}`} ref={rootRef}>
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
        <div className="filter-dropdown-panel" role="listbox" id={listId}>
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
                const isAll = option === allLabel;
                const selected = isAll ? !value : value === option;
                return (
                  <button
                    key={option}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`filter-dropdown-option${selected ? ' is-selected' : ''}`}
                    onClick={() => {
                      onChange(isAll ? '' : option);
                      setOpen(false);
                      setQuery('');
                    }}
                  >
                    {option}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
