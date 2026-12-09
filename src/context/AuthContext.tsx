import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { getRole } from '../data/roles';
import { AIRTABLE_ROLE_MAP } from '../data/airtableMaps';
import type { RoleConfig, RoleId } from '../types';

interface AuthUser {
  role: RoleConfig;
  email: string;
  name: string;
}

interface AuthContextValue {
  role: RoleConfig | null;
  email: string | null;
  userName: string | null;
  login: (roleId: RoleId, opts?: { email?: string; name?: string }) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const STORAGE_KEY = 'mabrouk-auth';

/** Fallback emails from Airtable User table (Softr test users) */
export const DEFAULT_ROLE_EMAILS: Record<RoleId, string> = {
  manager: 'cheferin1@gmail.com',
  warehouse: 'testuser5@example.com',
  'stock-control': 'testuser6@example.com',
  courier: 'testuser7@example.com',
  kitchen: 'testuser1@example.com',
  bar: 'testuser2@example.com',
  hotel: 'testuser3@example.com',
  office: 'testuser4@example.com',
  cafe: 'testuser8@example.com',
  spa: 'testuser9@example.com',
};

function loadAuth(): AuthUser | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const legacy = localStorage.getItem('mabrouk-role');
      if (!legacy) return null;
      const role = getRole(legacy);
      if (!role) return null;
      return {
        role,
        email: DEFAULT_ROLE_EMAILS[role.id],
        name: role.name,
      };
    }
    const parsed = JSON.parse(raw) as { roleId: RoleId; email: string; name: string };
    const role = getRole(parsed.roleId);
    if (!role) return null;
    return { role, email: parsed.email, name: parsed.name };
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<AuthUser | null>(() => loadAuth());

  const login = useCallback((roleId: RoleId, opts?: { email?: string; name?: string }) => {
    const next = getRole(roleId);
    if (!next) return;
    const user: AuthUser = {
      role: next,
      email: opts?.email || DEFAULT_ROLE_EMAILS[roleId],
      name: opts?.name || next.name,
    };
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ roleId, email: user.email, name: user.name }),
    );
    setAuth(user);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem('mabrouk-role');
    setAuth(null);
  }, []);

  const value = useMemo(
    () => ({
      role: auth?.role ?? null,
      email: auth?.email ?? null,
      userName: auth?.name ?? null,
      login,
      logout,
    }),
    [auth, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

export function roleIdFromAirtableRole(airtableRole: string): RoleId | null {
  return (AIRTABLE_ROLE_MAP[airtableRole] as RoleId) ?? null;
}
