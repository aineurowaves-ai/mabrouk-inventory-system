import { ROLES } from '../data/roles';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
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

  return (
    <div className="login-page">
      <div className="login-atmosphere" aria-hidden />
      <div className="login-panel">
        <p className="login-eyebrow">Hotel inventory</p>
        <h1 className="login-brand">Mabrouk</h1>
        <p className="login-sub">
          Choose your workspace. Each role only sees its own tabs — no more clutter
          from other departments.
        </p>

        <div
          className={`flash ${
            airtableConnected ? 'success' : airtableConnected === false ? 'error' : ''
          }`}
          style={{ marginBottom: 18 }}
        >
          {loadingAirtable && !airtableConnected && 'Connecting to Airtable…'}
          {airtableConnected && (
            <>
              Airtable connected
              {airtableWritesEnabled ? ' · writes ON' : ' · read-only'}
              {airtableAutomations ? ' · Automations ON' : ''}
              {loadingAirtable
                ? ` · loading catalogue… (${airtableCounts.orders} orders)`
                : ` · ${airtableCounts.goods} goods · ${airtableCounts.recipes} recipes · ${airtableCounts.orders} orders`}
            </>
          )}
          {!loadingAirtable && airtableConnected === false && (
            <>
              Airtable offline: {airtableError}. Using demo data.{' '}
              <button type="button" className="btn btn-ghost" onClick={() => void refreshAirtable()}>
                Retry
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
                <strong>{role.name}</strong>
                <span>{role.description}</span>
              </span>
            </button>
          ))}
        </div>

        <p className="login-note">Passwords will be added once the system is ready.</p>
      </div>
    </div>
  );
}
