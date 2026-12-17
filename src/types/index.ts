export type RoleId =
  | 'warehouse'
  | 'manager'
  | 'stock-control'
  | 'hotel'
  | 'kitchen'
  | 'spa'
  | 'bar'
  | 'courier'
  | 'cafe'
  | 'office';

export type DepartmentId =
  | 'main'
  | 'kitchen'
  | 'bar'
  | 'office'
  | 'hotel'
  | 'cafe'
  | 'spa';

export type OrderType = 'internal' | 'external';

/** Softr/Airtable Order.Status values */
export type OrderStatus =
  | 'New'
  | 'To order'
  | 'Ordered'
  | 'Received'
  | 'Not delivered'
  | 'Deleted'
  | 'Delivered'
  | string;

export type CartOrderFromMw =
  | 'Ordered from WH'
  | 'Move to requester WH'
  | 'Accept to receive from main WH'
  | 'Received from main WH (confirmed)'
  | 'Main WH shopped'
  | 'Declined'
  | string;

export interface NavItem {
  id: string;
  label: string;
  path: string;
  icon: string;
}

export interface RoleConfig {
  id: RoleId;
  name: string;
  description: string;
  department?: DepartmentId;
  nav: NavItem[];
}

export interface InventoryItem {
  id: string;
  name: string;
  sku: string;
  category: string;
  unit: string;
  /** On-hand qty for this item's warehouse (dept Amount or All_goods Inventory). */
  quantity: number;
  /**
   * Main Warehouse (All_goods) Inventory for the linked product.
   * Set on department stock rows so UI can show dept vs main side-by-side.
   */
  mainWarehouseQuantity?: number;
  /** Linked All_goods record id when this row comes from a dept stock table. */
  goodsId?: string;
  minQuantity: number;
  warehouse: DepartmentId;
  unitCost?: number;
  warehouseTypes?: string[];
  maxStorage?: number;
  note?: string;
  imageUrl?: string;
}

export interface OrderLine {
  itemId: string;
  name: string;
  quantity: number;
  unit: string;
}

/** Local Shopping tab cart (persisted; can include Active Orders shortfalls) */
export interface ShopCartLine {
  goodsId: string;
  name: string;
  unit: string;
  amount: number;
  price?: number;
  /** True when qty (or part of it) came from an under-delivery on Active Orders */
  fromShortfall?: boolean;
}

export interface Order {
  id: string;
  /** Airtable record id when known */
  recordId?: string;
  type: OrderType;
  status: OrderStatus;
  from: DepartmentId | 'shop';
  to: DepartmentId | 'shop';
  requestedBy: RoleId | string;
  createdAt: string;
  updatedAt: string;
  lines: OrderLine[];
  notes?: string;
  price?: number;
  sumTotal?: number;
  managerEmail?: string;
  warehouseEmail?: string;
  courierEmail?: string;
  stockControlEmail?: string;
  emailUser?: string;
  /** Airtable Role (from User) lookup when Order is linked to User */
  roleFromUser?: string;
  airtableStatus?: string;
}

/** Cart table row (Airtable) — full Softr shape */
export interface CartRecord {
  id: string;
  ingredientId?: string;
  name: string;
  amount: number;
  unit: string;
  maxStorage?: string;
  orderFromMw?: CartOrderFromMw | '';
  moveToRequester?: boolean;
  declined?: boolean;
  aggregated?: boolean;
  consumption?: boolean;
  toOrder?: boolean;
  requestedBy?: string;
  emailUser?: string;
  roleFromUser?: string;
  /** Lookup Warehouse type (from Ingredient) — fallback for Deliver to */
  warehouseTypes?: string[];
  warehouseEmail?: string;
  courierEmail?: string;
  managerEmail?: string;
  stockControlEmail?: string;
  available?: number;
  createdAt?: string;
  notes?: string;
}

/** Pre-Cart / UI cart line (maps from CartRecord) */
export interface CartLine {
  id?: string;
  itemId: string;
  name: string;
  quantity: number;
  unit: string;
  warehouse: DepartmentId;
  orderFromMw?: CartOrderFromMw | '' | null;
  email?: string;
  notes?: string;
  aggregated?: boolean;
}

export interface LogEntry {
  id: string;
  timestamp: string;
  department: DepartmentId | 'general';
  action: string;
  itemName: string;
  quantity: number;
  unit: string;
  by: string;
  note?: string;
}

export interface Recipe {
  id: string;
  name: string;
  department: DepartmentId;
  yield: string;
  group?: string;
  price?: number;
  imageUrl?: string;
  warehouseTypes?: string[];
  /** Airtable "Single/Multiple": Single = sellable without BOM; Recipe = composition (incl. sub-recipes). */
  singleOrRecipe?: 'Single' | 'Recipe' | string;
  ingredients: { name: string; quantity: number; unit: string; id?: string }[];
}

export interface SaleEntry {
  id: string;
  recordId?: string;
  department: DepartmentId;
  date: string;
  itemName: string;
  quantity: number;
  unit: string;
  revenue: number;
  status?: string;
  recipeId?: string;
  warehouseTypes?: string[];
}
