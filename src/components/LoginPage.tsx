import { ROLES } from '../data/roles';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { useLanguage } from '../context/LanguageContext';
import type { MessageKey } from '../i18n/translations';
import { RoleIcon } from './Icons';
import type { RoleId } from '../types';

export function LoginPage() {
  const { login } = useAuth();
  const {
    airtableConnected,
    airtableError,
    airtableCounts,
    airtableWritesEnabled,
    airtableAutomations,
    loadingAirtable,
    refreshAirtable,
  } = useInventory();
  const { lang, setLang, t } = useLanguage();

  return (
    <div className="login-page">
      <div className="login-atmosphere" aria-hidden />
      <div className="login-panel">
        <div className="lang-switch light" role="group" aria-label={t('common.language')}>
          <button
            type="button"
            className={lang === 'en' ? 'active' : undefined}
            aria-pressed={lang === 'en'}
            onClick={() => setLang('en')}
          >
            EN
          </button>
          <button
            type="button"
            className={lang === 'fr' ? 'active' : undefined}
            aria-pressed={lang === 'fr'}
            onClick={() => setLang('fr')}
          >
            FR
          </button>
        </div>
        <p className="login-eyebrow">{t('login.eyebrow')}</p>
        <img className="login-logo" src="/logo.png?v=5" alt="Mabrouk Riad & Spa" />
        <p className="login-sub">{t('login.sub')}</p>

        <div
          className={`flash ${
            airtableConnected ? 'success' : airtableConnected === false ? 'error' : ''
          }`}
          style={{ marginBottom: 18 }}
        >
          {loadingAirtable && !airtableConnected && t('login.connecting')}
          {airtableConnected && (
            <>
              {t('login.connected')}
              {' · '}
              {airtableWritesEnabled ? t('login.writesOn') : t('login.readOnly')}
              {airtableAutomations ? ` · ${t('login.automationsOn')}` : ''}
              {loadingAirtable
                ? ` · ${t('login.loadingOrders', { orders: airtableCounts.orders })}`
                : ` · ${t('login.counts', {
                    goods: airtableCounts.goods,
                    recipes: airtableCounts.recipes,
                    orders: airtableCounts.orders,
                  })}`}
            </>
          )}
          {!loadingAirtable && airtableConnected === false && (
            <>
              {t('login.offline', { error: airtableError || '' })}{' '}
              <button type="button" className="btn btn-ghost" onClick={() => void refreshAirtable()}>
                {t('common.retry')}
              </button>
            </>
          )}
        </div>

        <div className="role-grid">
          {ROLES.map((role) => (
            <button
              key={role.id}
              type="button"
              className="role-card"
              onClick={() => login(role.id as RoleId)}
            >
              <span className="role-card-icon">
                <RoleIcon role={role.id} />
              </span>
              <span className="role-card-text">
                <strong>{t(`role.${role.id}` as MessageKey)}</strong>
                <span>{t(`role.${role.id}Desc` as MessageKey)}</span>
              </span>
            </button>
          ))}
        </div>

        <p className="login-note">{t('common.passwords')}</p>
      </div>
    </div>
  );
}
