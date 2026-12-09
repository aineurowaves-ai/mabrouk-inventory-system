import type { RoleConfig } from '../types';

export const ROLES: RoleConfig[] = [
  {
    id: 'warehouse',
    name: 'Warehouse',
    description: 'Main warehouse operations & fulfillment',
    department: 'main',
    nav: [
      { id: 'requests', label: 'Requests', path: '/requests', icon: 'git-branch' },
      { id: 'warehouse-shopping', label: 'Warehouse shopping', path: '/shopping', icon: 'shopping-cart' },
      { id: 'active-orders-wh', label: 'Active orders', path: '/orders/active-warehouse', icon: 'layout-grid' },
      { id: 'order-history-shop', label: 'Order history (shop)', path: '/orders/history-shop', icon: 'history' },
      { id: 'main-warehouse', label: 'Main Warehouse', path: '/stock/main', icon: 'warehouse' },
    ],
  },
  {
    id: 'manager',
    name: 'Manager',
    description: 'Oversight, shopping, recipes & analytics',
    nav: [
      { id: 'requests', label: 'Requests', path: '/requests', icon: 'git-branch' },
      { id: 'manager-shopping', label: 'Manager shopping', path: '/shopping', icon: 'shopping-cart' },
      { id: 'active-orders-shop', label: 'Active orders (shop)', path: '/orders/active-shop', icon: 'layout-grid' },
      { id: 'order-history-shop', label: 'Order history (shop)', path: '/orders/history-shop', icon: 'history' },
      { id: 'main-warehouse', label: 'Main Warehouse', path: '/stock/main', icon: 'warehouse' },
      { id: 'statistics', label: 'Statistics', path: '/statistics', icon: 'chart' },
      { id: 'recipe', label: 'Recipe', path: '/recipes', icon: 'chef-hat' },
      { id: 'movements', label: 'Inventory movements', path: '/logs/general', icon: 'arrow-left-right' },
    ],
  },
  {
    id: 'stock-control',
    name: 'Stock Control',
    description: 'All department stock tables & control',
    nav: [
      { id: 'requests', label: 'Requests', path: '/requests', icon: 'git-branch' },
      { id: 'active-orders-shop', label: 'Active orders (shop)', path: '/orders/active-shop', icon: 'layout-grid' },
      { id: 'order-history-shop', label: 'Order history (shop)', path: '/orders/history-shop', icon: 'history' },
      { id: 'main-warehouse', label: 'Main Warehouse', path: '/stock/main', icon: 'warehouse' },
      { id: 'statistics', label: 'Statistics', path: '/statistics', icon: 'chart' },
      { id: 'movements', label: 'Inventory movements', path: '/logs/general', icon: 'arrow-left-right' },
      { id: 'kitchen-stock', label: 'Kitchen Stock Table', path: '/stock/kitchen', icon: 'package' },
      { id: 'bar-stock', label: 'Bar stock table', path: '/stock/bar', icon: 'package' },
      { id: 'office-stock', label: 'Office Stock Table', path: '/stock/office', icon: 'package' },
      { id: 'hotel-stock', label: 'Hotel Stock Table', path: '/stock/hotel', icon: 'package' },
      { id: 'cafe-stock', label: 'Cafe Stock Table', path: '/stock/cafe', icon: 'package' },
      { id: 'spa-stock', label: 'Spa Stock Table', path: '/stock/spa', icon: 'package' },
    ],
  },
  {
    id: 'kitchen',
    name: 'Kitchen',
    description: 'Kitchen sales, catalog & stock',
    department: 'kitchen',
    nav: [
      { id: 'sales', label: 'Kitchen Sales Input', path: '/sales/kitchen', icon: 'diamond' },
      { id: 'food-grid', label: 'Food grid', path: '/catalog/kitchen', icon: 'layout-grid' },
      { id: 'cart', label: 'Cart', path: '/cart', icon: 'shopping-cart' },
      { id: 'active-orders', label: 'Active orders (from warehouse)', path: '/orders/from-warehouse', icon: 'layout-grid' },
      { id: 'stock', label: 'Kitchen Stock table', path: '/stock/kitchen', icon: 'refresh' },
      { id: 'logs', label: 'Kitchen Logs', path: '/logs/kitchen', icon: 'list' },
    ],
  },
  {
    id: 'bar',
    name: 'Bar',
    description: 'Bar sales, catalog & stock',
    department: 'bar',
    nav: [
      { id: 'sales', label: 'Bar Sales Input', path: '/sales/bar', icon: 'diamond' },
      { id: 'catalog', label: 'Grid catalogue Bar', path: '/catalog/bar', icon: 'layout-grid' },
      { id: 'cart', label: 'Cart', path: '/cart', icon: 'shopping-cart' },
      { id: 'active-orders', label: 'Active orders (from warehouse)', path: '/orders/from-warehouse', icon: 'layout-grid' },
      { id: 'stock', label: 'Bar stock table', path: '/stock/bar', icon: 'refresh' },
      { id: 'logs', label: 'Bar Logs', path: '/logs/bar', icon: 'list' },
    ],
  },
  {
    id: 'office',
    name: 'Office',
    description: 'Office supplies & stock',
    department: 'office',
    nav: [
      { id: 'catalog', label: 'Grid catalogue Office', path: '/catalog/office', icon: 'layout-grid' },
      { id: 'stock', label: 'Office Stock table', path: '/stock/office', icon: 'refresh' },
      { id: 'cart', label: 'Cart', path: '/cart', icon: 'shopping-cart' },
      { id: 'active-orders', label: 'Active orders (from warehouse)', path: '/orders/from-warehouse', icon: 'layout-grid' },
      { id: 'logs', label: 'Office Logs', path: '/logs/office', icon: 'list' },
    ],
  },
  {
    id: 'hotel',
    name: 'Hotel',
    description: 'Hotel floor inventory',
    department: 'hotel',
    nav: [
      { id: 'catalog', label: 'Grid catalogue Hotel', path: '/catalog/hotel', icon: 'layout-grid' },
      { id: 'stock', label: 'Hotel Stock table', path: '/stock/hotel', icon: 'refresh' },
      { id: 'cart', label: 'Cart', path: '/cart', icon: 'shopping-cart' },
      { id: 'active-orders', label: 'Active orders (from warehouse)', path: '/orders/from-warehouse', icon: 'layout-grid' },
      { id: 'logs', label: 'Hotel Logs', path: '/logs/hotel', icon: 'list' },
    ],
  },
  {
    id: 'courier',
    name: 'Courier',
    description: 'Deliveries between warehouse & departments',
    nav: [
      { id: 'requests', label: 'Requests', path: '/requests', icon: 'git-branch' },
      { id: 'active-orders', label: 'Active orders', path: '/orders/courier', icon: 'layout-grid' },
    ],
  },
  {
    id: 'cafe',
    name: 'Cafe',
    description: 'Cafe catalog & stock',
    department: 'cafe',
    nav: [
      { id: 'catalog', label: 'Grid catalogue Cafe', path: '/catalog/cafe', icon: 'layout-grid' },
      { id: 'cart', label: 'Cart', path: '/cart', icon: 'shopping-cart' },
      { id: 'active-orders', label: 'Active orders (from warehouse)', path: '/orders/from-warehouse', icon: 'layout-grid' },
      { id: 'stock', label: 'Cafe Stock Table', path: '/stock/cafe', icon: 'refresh' },
      { id: 'logs', label: 'Cafe logs', path: '/logs/cafe', icon: 'list' },
    ],
  },
  {
    id: 'spa',
    name: 'Spa',
    description: 'Spa products & stock',
    department: 'spa',
    nav: [
      { id: 'catalog', label: 'Grid catalogue Spa', path: '/catalog/spa', icon: 'layout-grid' },
      { id: 'cart', label: 'Cart', path: '/cart', icon: 'shopping-cart' },
      { id: 'active-orders', label: 'Active orders (from warehouse)', path: '/orders/from-warehouse', icon: 'layout-grid' },
      { id: 'stock', label: 'Spa Stock Table', path: '/stock/spa', icon: 'refresh' },
      { id: 'logs', label: 'Spa logs', path: '/logs/spa', icon: 'list' },
    ],
  },
];

export function getRole(id: string) {
  return ROLES.find((r) => r.id === id);
}
