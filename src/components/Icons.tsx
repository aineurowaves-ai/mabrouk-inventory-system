import {
  ArrowLeftRight,
  Building2,
  Car,
  ChefHat,
  Coffee,
  Diamond,
  GitBranch,
  GraduationCap,
  History,
  LayoutGrid,
  List,
  Package,
  RefreshCw,
  Search,
  ShoppingCart,
  TrendingUp,
  Umbrella,
  Warehouse,
  Wine,
  type LucideIcon,
} from 'lucide-react';
import type { RoleId } from '../types';

const NAV_ICONS: Record<string, LucideIcon> = {
  'git-branch': GitBranch,
  'shopping-cart': ShoppingCart,
  'layout-grid': LayoutGrid,
  history: History,
  warehouse: Warehouse,
  chart: TrendingUp,
  'chef-hat': ChefHat,
  'arrow-left-right': ArrowLeftRight,
  package: Package,
  diamond: Diamond,
  refresh: RefreshCw,
  list: List,
};

export function NavIcon({ name, size = 18 }: { name: string; size?: number }) {
  const Icon = NAV_ICONS[name] ?? Package;
  return <Icon size={size} strokeWidth={1.75} />;
}

const ROLE_ICONS: Record<RoleId, LucideIcon> = {
  warehouse: Warehouse,
  manager: GraduationCap,
  'stock-control': Search,
  hotel: Building2,
  kitchen: ChefHat,
  spa: Umbrella,
  bar: Wine,
  courier: Car,
  cafe: Coffee,
  office: Building2,
};

export function RoleIcon({ role, size = 22 }: { role: RoleId; size?: number }) {
  const Icon = ROLE_ICONS[role] ?? Package;
  return <Icon size={size} strokeWidth={1.75} />;
}

export { ROLE_ICONS };
