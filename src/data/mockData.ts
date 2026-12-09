import type {
  InventoryItem,
  LogEntry,
  Order,
  Recipe,
  SaleEntry,
} from '../types';

export const DEPARTMENT_LABELS: Record<string, string> = {
  main: 'Main Warehouse',
  kitchen: 'Kitchen',
  bar: 'Bar',
  office: 'Office',
  hotel: 'Hotel',
  cafe: 'Cafe',
  spa: 'Spa',
  shop: 'External Shop',
};

export const INITIAL_INVENTORY: InventoryItem[] = [
  // Main warehouse
  { id: 'mw-1', name: 'Olive Oil Extra Virgin', sku: 'KIT-001', category: 'Oils', unit: 'L', quantity: 48, minQuantity: 12, warehouse: 'main', unitCost: 8.5 },
  { id: 'mw-2', name: 'Basmati Rice', sku: 'KIT-002', category: 'Dry Goods', unit: 'kg', quantity: 120, minQuantity: 30, warehouse: 'main', unitCost: 2.1 },
  { id: 'mw-3', name: 'Chicken Breast', sku: 'KIT-003', category: 'Protein', unit: 'kg', quantity: 35, minQuantity: 15, warehouse: 'main', unitCost: 6.8 },
  { id: 'mw-4', name: 'Tomato Paste', sku: 'KIT-004', category: 'Canned', unit: 'pcs', quantity: 80, minQuantity: 20, warehouse: 'main', unitCost: 1.2 },
  { id: 'mw-5', name: 'Vodka Premium', sku: 'BAR-001', category: 'Spirits', unit: 'btl', quantity: 24, minQuantity: 6, warehouse: 'main', unitCost: 18 },
  { id: 'mw-6', name: 'Red Wine House', sku: 'BAR-002', category: 'Wine', unit: 'btl', quantity: 60, minQuantity: 12, warehouse: 'main', unitCost: 9 },
  { id: 'mw-7', name: 'Tonic Water', sku: 'BAR-003', category: 'Mixers', unit: 'pcs', quantity: 96, minQuantity: 24, warehouse: 'main', unitCost: 0.9 },
  { id: 'mw-8', name: 'Bath Towels', sku: 'HTL-001', category: 'Linen', unit: 'pcs', quantity: 200, minQuantity: 50, warehouse: 'main', unitCost: 4.5 },
  { id: 'mw-9', name: 'Shampoo Mini', sku: 'HTL-002', category: 'Amenities', unit: 'pcs', quantity: 500, minQuantity: 100, warehouse: 'main', unitCost: 0.45 },
  { id: 'mw-10', name: 'A4 Paper Ream', sku: 'OFF-001', category: 'Stationery', unit: 'pcs', quantity: 40, minQuantity: 10, warehouse: 'main', unitCost: 3.2 },
  { id: 'mw-11', name: 'Espresso Beans', sku: 'CAF-001', category: 'Coffee', unit: 'kg', quantity: 25, minQuantity: 8, warehouse: 'main', unitCost: 14 },
  { id: 'mw-12', name: 'Massage Oil', sku: 'SPA-001', category: 'Spa', unit: 'L', quantity: 12, minQuantity: 3, warehouse: 'main', unitCost: 22 },
  { id: 'mw-13', name: 'Face Masks', sku: 'SPA-002', category: 'Spa', unit: 'pcs', quantity: 80, minQuantity: 20, warehouse: 'main', unitCost: 3.5 },
  { id: 'mw-14', name: 'Cleaning Spray', sku: 'HTL-003', category: 'Cleaning', unit: 'pcs', quantity: 60, minQuantity: 15, warehouse: 'main', unitCost: 2.8 },
  { id: 'mw-15', name: 'Sugar Packets', sku: 'CAF-002', category: 'Supplies', unit: 'box', quantity: 30, minQuantity: 8, warehouse: 'main', unitCost: 5 },

  // Kitchen
  { id: 'k-1', name: 'Olive Oil Extra Virgin', sku: 'KIT-001', category: 'Oils', unit: 'L', quantity: 6, minQuantity: 3, warehouse: 'kitchen', unitCost: 8.5 },
  { id: 'k-2', name: 'Basmati Rice', sku: 'KIT-002', category: 'Dry Goods', unit: 'kg', quantity: 18, minQuantity: 8, warehouse: 'kitchen', unitCost: 2.1 },
  { id: 'k-3', name: 'Chicken Breast', sku: 'KIT-003', category: 'Protein', unit: 'kg', quantity: 8, minQuantity: 5, warehouse: 'kitchen', unitCost: 6.8 },
  { id: 'k-4', name: 'Tomato Paste', sku: 'KIT-004', category: 'Canned', unit: 'pcs', quantity: 12, minQuantity: 6, warehouse: 'kitchen', unitCost: 1.2 },

  // Bar
  { id: 'b-1', name: 'Vodka Premium', sku: 'BAR-001', category: 'Spirits', unit: 'btl', quantity: 4, minQuantity: 2, warehouse: 'bar', unitCost: 18 },
  { id: 'b-2', name: 'Red Wine House', sku: 'BAR-002', category: 'Wine', unit: 'btl', quantity: 10, minQuantity: 4, warehouse: 'bar', unitCost: 9 },
  { id: 'b-3', name: 'Tonic Water', sku: 'BAR-003', category: 'Mixers', unit: 'pcs', quantity: 24, minQuantity: 12, warehouse: 'bar', unitCost: 0.9 },

  // Office
  { id: 'o-1', name: 'A4 Paper Ream', sku: 'OFF-001', category: 'Stationery', unit: 'pcs', quantity: 5, minQuantity: 2, warehouse: 'office', unitCost: 3.2 },
  { id: 'o-2', name: 'Cleaning Spray', sku: 'HTL-003', category: 'Cleaning', unit: 'pcs', quantity: 3, minQuantity: 2, warehouse: 'office', unitCost: 2.8 },

  // Hotel
  { id: 'h-1', name: 'Bath Towels', sku: 'HTL-001', category: 'Linen', unit: 'pcs', quantity: 40, minQuantity: 20, warehouse: 'hotel', unitCost: 4.5 },
  { id: 'h-2', name: 'Shampoo Mini', sku: 'HTL-002', category: 'Amenities', unit: 'pcs', quantity: 80, minQuantity: 40, warehouse: 'hotel', unitCost: 0.45 },
  { id: 'h-3', name: 'Cleaning Spray', sku: 'HTL-003', category: 'Cleaning', unit: 'pcs', quantity: 12, minQuantity: 6, warehouse: 'hotel', unitCost: 2.8 },

  // Cafe
  { id: 'c-1', name: 'Espresso Beans', sku: 'CAF-001', category: 'Coffee', unit: 'kg', quantity: 4, minQuantity: 2, warehouse: 'cafe', unitCost: 14 },
  { id: 'c-2', name: 'Sugar Packets', sku: 'CAF-002', category: 'Supplies', unit: 'box', quantity: 3, minQuantity: 2, warehouse: 'cafe', unitCost: 5 },
  { id: 'c-3', name: 'Olive Oil Extra Virgin', sku: 'KIT-001', category: 'Oils', unit: 'L', quantity: 2, minQuantity: 1, warehouse: 'cafe', unitCost: 8.5 },

  // Spa
  { id: 's-1', name: 'Massage Oil', sku: 'SPA-001', category: 'Spa', unit: 'L', quantity: 2, minQuantity: 1, warehouse: 'spa', unitCost: 22 },
  { id: 's-2', name: 'Face Masks', sku: 'SPA-002', category: 'Spa', unit: 'pcs', quantity: 15, minQuantity: 8, warehouse: 'spa', unitCost: 3.5 },
  { id: 's-3', name: 'Bath Towels', sku: 'HTL-001', category: 'Linen', unit: 'pcs', quantity: 20, minQuantity: 10, warehouse: 'spa', unitCost: 4.5 },
];

export const INITIAL_ORDERS: Order[] = [
  {
    id: 'ORD-1042',
    type: 'internal',
    status: 'pending',
    from: 'main',
    to: 'kitchen',
    requestedBy: 'kitchen',
    createdAt: '2026-10-01T09:15:00',
    updatedAt: '2026-10-01T09:15:00',
    lines: [
      { itemId: 'mw-1', name: 'Olive Oil Extra Virgin', quantity: 4, unit: 'L' },
      { itemId: 'mw-3', name: 'Chicken Breast', quantity: 10, unit: 'kg' },
    ],
    notes: 'Needed before weekend service',
  },
  {
    id: 'ORD-1043',
    type: 'internal',
    status: 'picking',
    from: 'main',
    to: 'bar',
    requestedBy: 'bar',
    createdAt: '2026-10-01T11:30:00',
    updatedAt: '2026-10-02T08:00:00',
    lines: [
      { itemId: 'mw-5', name: 'Vodka Premium', quantity: 6, unit: 'btl' },
      { itemId: 'mw-7', name: 'Tonic Water', quantity: 24, unit: 'pcs' },
    ],
  },
  {
    id: 'ORD-1044',
    type: 'internal',
    status: 'in_transit',
    from: 'main',
    to: 'hotel',
    requestedBy: 'hotel',
    createdAt: '2026-09-30T14:00:00',
    updatedAt: '2026-10-02T10:20:00',
    lines: [
      { itemId: 'mw-8', name: 'Bath Towels', quantity: 30, unit: 'pcs' },
      { itemId: 'mw-9', name: 'Shampoo Mini', quantity: 100, unit: 'pcs' },
    ],
  },
  {
    id: 'ORD-1045',
    type: 'internal',
    status: 'pending',
    from: 'main',
    to: 'spa',
    requestedBy: 'spa',
    createdAt: '2026-10-02T08:45:00',
    updatedAt: '2026-10-02T08:45:00',
    lines: [
      { itemId: 'mw-12', name: 'Massage Oil', quantity: 3, unit: 'L' },
      { itemId: 'mw-13', name: 'Face Masks', quantity: 20, unit: 'pcs' },
    ],
  },
  {
    id: 'ORD-1046',
    type: 'external',
    status: 'shopping',
    from: 'shop',
    to: 'main',
    requestedBy: 'warehouse',
    createdAt: '2026-10-02T07:00:00',
    updatedAt: '2026-10-02T07:00:00',
    lines: [
      { itemId: 'mw-2', name: 'Basmati Rice', quantity: 50, unit: 'kg' },
      { itemId: 'mw-11', name: 'Espresso Beans', quantity: 10, unit: 'kg' },
      { itemId: 'mw-6', name: 'Red Wine House', quantity: 24, unit: 'btl' },
    ],
    notes: 'Weekly restock from supplier market',
  },
  {
    id: 'ORD-1040',
    type: 'external',
    status: 'completed',
    from: 'shop',
    to: 'main',
    requestedBy: 'manager',
    createdAt: '2026-09-28T10:00:00',
    updatedAt: '2026-09-28T16:30:00',
    lines: [
      { itemId: 'mw-8', name: 'Bath Towels', quantity: 100, unit: 'pcs' },
      { itemId: 'mw-10', name: 'A4 Paper Ream', quantity: 20, unit: 'pcs' },
    ],
  },
  {
    id: 'ORD-1038',
    type: 'internal',
    status: 'delivered',
    from: 'main',
    to: 'cafe',
    requestedBy: 'cafe',
    createdAt: '2026-09-29T09:00:00',
    updatedAt: '2026-09-29T15:00:00',
    lines: [
      { itemId: 'mw-11', name: 'Espresso Beans', quantity: 5, unit: 'kg' },
    ],
  },
];

export const INITIAL_LOGS: LogEntry[] = [
  { id: 'L1', timestamp: '2026-10-02T10:20:00', department: 'hotel', action: 'Transfer out (courier)', itemName: 'Bath Towels', quantity: 30, unit: 'pcs', by: 'Warehouse', note: 'ORD-1044' },
  { id: 'L2', timestamp: '2026-10-02T08:00:00', department: 'main', action: 'Picking started', itemName: 'Vodka Premium', quantity: 6, unit: 'btl', by: 'Warehouse', note: 'ORD-1043' },
  { id: 'L3', timestamp: '2026-10-01T16:00:00', department: 'kitchen', action: 'Sale / usage', itemName: 'Chicken Breast', quantity: 4, unit: 'kg', by: 'Kitchen' },
  { id: 'L4', timestamp: '2026-10-01T14:30:00', department: 'bar', action: 'Sale / usage', itemName: 'Red Wine House', quantity: 3, unit: 'btl', by: 'Bar' },
  { id: 'L5', timestamp: '2026-09-29T15:00:00', department: 'cafe', action: 'Received from warehouse', itemName: 'Espresso Beans', quantity: 5, unit: 'kg', by: 'Courier', note: 'ORD-1038' },
  { id: 'L6', timestamp: '2026-09-28T16:30:00', department: 'main', action: 'Stock in (shopping)', itemName: 'Bath Towels', quantity: 100, unit: 'pcs', by: 'Courier', note: 'ORD-1040' },
  { id: 'L7', timestamp: '2026-10-01T12:00:00', department: 'spa', action: 'Sale / usage', itemName: 'Face Masks', quantity: 4, unit: 'pcs', by: 'Spa' },
  { id: 'L8', timestamp: '2026-09-30T11:00:00', department: 'office', action: 'Usage', itemName: 'A4 Paper Ream', quantity: 1, unit: 'pcs', by: 'Office' },
];

export const INITIAL_RECIPES: Recipe[] = [
  {
    id: 'R1',
    name: 'House Pasta Sauce',
    department: 'kitchen',
    yield: '10 portions',
    ingredients: [
      { name: 'Tomato Paste', quantity: 4, unit: 'pcs' },
      { name: 'Olive Oil Extra Virgin', quantity: 0.2, unit: 'L' },
    ],
  },
  {
    id: 'R2',
    name: 'Chicken Pilaf',
    department: 'kitchen',
    yield: '20 portions',
    ingredients: [
      { name: 'Basmati Rice', quantity: 3, unit: 'kg' },
      { name: 'Chicken Breast', quantity: 4, unit: 'kg' },
      { name: 'Olive Oil Extra Virgin', quantity: 0.15, unit: 'L' },
    ],
  },
  {
    id: 'R3',
    name: 'Classic Gin & Tonic (batch prep)',
    department: 'bar',
    yield: '12 glasses',
    ingredients: [
      { name: 'Tonic Water', quantity: 12, unit: 'pcs' },
    ],
  },
];

export const INITIAL_SALES: SaleEntry[] = [
  { id: 'S1', department: 'kitchen', date: '2026-10-01', itemName: 'Chicken Breast', quantity: 4, unit: 'kg', revenue: 180 },
  { id: 'S2', department: 'kitchen', date: '2026-10-01', itemName: 'Basmati Rice', quantity: 2, unit: 'kg', revenue: 45 },
  { id: 'S3', department: 'bar', date: '2026-10-01', itemName: 'Red Wine House', quantity: 3, unit: 'btl', revenue: 96 },
  { id: 'S4', department: 'bar', date: '2026-10-01', itemName: 'Vodka Premium', quantity: 1, unit: 'btl', revenue: 85 },
];
