import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  asNumber,
  asStringArray,
  fetchCart,
  fetchGoods,
  fetchHealth,
  fetchLogs,
  fetchOrders,
  fetchRecipes,
  fetchSales,
  fetchStock,
  firstValue,
  workflow,
  type AirtableRecord,
} from '../api/client';
import { mapOrderStatus } from '../data/airtableMaps';
import type {
  CartRecord,
  DepartmentId,
  InventoryItem,
  LogEntry,
  Order,
  Recipe,
  RoleId,
  SaleEntry,
  ShopCartLine,
} from '../types';
import { pickAirtableTimestamp } from '../utils/dates';
import { departmentFromRoleLabel } from '../utils/groupWhRequests';

const SHOP_CART_STORAGE_KEY = 'mabrouk-shop-cart';
/** Backup of open department Pre-Cart lines (survives refresh / long absences). */
const DEPT_PRE_CART_STORAGE_KEY = 'mabrouk-dept-pre-cart-v1';

type StoredDeptCartLine = {
  email: string;
  goodsId: string;
  amount: number;
  name: string;
  unit: string;
  cartId?: string;
};

function loadDeptPreCartBackup(): StoredDeptCartLine[] {
  try {
    const raw = localStorage.getItem(DEPT_PRE_CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (line): line is StoredDeptCartLine =>
          Boolean(line) &&
          typeof line === 'object' &&
          typeof (line as StoredDeptCartLine).email === 'string' &&
          typeof (line as StoredDeptCartLine).goodsId === 'string',
      )
      .map((line) => ({
        email: line.email.toLowerCase(),
        goodsId: line.goodsId,
        amount: Math.max(0.01, Number(line.amount) || 1),
        name: line.name || 'Item',
        unit: line.unit || 'pcs',
        cartId: line.cartId,
      }))
      .filter((line) => line.goodsId.startsWith('rec'));
  } catch {
    return [];
  }
}

function saveDeptPreCartBackup(lines: StoredDeptCartLine[]) {
  try {
    localStorage.setItem(DEPT_PRE_CART_STORAGE_KEY, JSON.stringify(lines));
  } catch {
    // ignore quota / private mode
  }
}

function loadShopCart(): ShopCartLine[] {
  try {
    const raw = localStorage.getItem(SHOP_CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (line): line is ShopCartLine =>
          Boolean(line) &&
          typeof line === 'object' &&
          typeof (line as ShopCartLine).goodsId === 'string' &&
          typeof (line as ShopCartLine).name === 'string',
      )
      .map((line) => ({
        goodsId: line.goodsId,
        name: line.name,
        unit: line.unit || 'pcs',
        amount: Math.max(0, Number(line.amount) || 0),
        price: line.price != null ? Number(line.price) : undefined,
        fromShortfall: Boolean(line.fromShortfall),
      }))
      .filter((line) => line.amount > 0);
  } catch {
    return [];
  }
}

function mergeShopCartLines(
  prev: ShopCartLine[],
  incoming: Array<Omit<ShopCartLine, 'fromShortfall'> & { fromShortfall?: boolean }>,
): ShopCartLine[] {
  const next = [...prev];
  for (const line of incoming) {
    const amount = Math.max(0, Number(line.amount) || 0);
    if (amount <= 0 || !line.goodsId) continue;
    const idx = next.findIndex((l) => l.goodsId === line.goodsId);
    if (idx >= 0) {
      const existing = next[idx];
      next[idx] = {
        ...existing,
        amount: existing.amount + amount,
        fromShortfall: Boolean(existing.fromShortfall || line.fromShortfall),
        price: line.price ?? existing.price,
        unit: line.unit || existing.unit,
        name: line.name || existing.name,
      };
    } else {
      next.push({
        goodsId: line.goodsId,
        name: line.name,
        unit: line.unit || 'pcs',
        amount,
        price: line.price,
        fromShortfall: Boolean(line.fromShortfall),
      });
    }
  }
  return next;
}

interface InventoryContextValue {
  inventory: InventoryItem[];
  orders: Order[];
  cartRecords: CartRecord[];
  /** Shopping tab cart — shared with Active Orders shortfalls; persisted in localStorage */
  shopCart: ShopCartLine[];
  logs: LogEntry[];
  recipes: Recipe[];
  sales: SaleEntry[];
  airtableConnected: boolean | null;
  airtableReadOnly: boolean;
  airtableWritesEnabled: boolean;
  airtableAutomations: boolean;
  airtableError: string | null;
  airtableCounts: { goods: number; recipes: number; orders: number; cart: number };
  loadingAirtable: boolean;
  refreshAirtable: () => Promise<void>;
  loadDepartmentStock: (dept: DepartmentId) => Promise<InventoryItem[]>;
  loadLogs: (dept: string) => Promise<LogEntry[]>;
  stockFor: (warehouse: DepartmentId) => InventoryItem[];
  catalogForDept: (dept: DepartmentId | string) => InventoryItem[];
  preCartLines: (email?: string | null, roleId?: RoleId | null) => CartRecord[];
  requestLines: (roleId?: RoleId | null, email?: string | null) => CartRecord[];
  /** Past WH requests (accepted / moved / received / declined) for Request history. */
  requestHistoryLines: (roleId?: RoleId | null, email?: string | null) => CartRecord[];
  receiveCartLines: (email?: string | null) => CartRecord[];
  addToShopCart: (
    lines: Array<Omit<ShopCartLine, 'fromShortfall'> & { fromShortfall?: boolean }>,
  ) => void;
  updateShopCartAmount: (goodsId: string, amount: number) => void;
  removeFromShopCart: (goodsId: string) => void;
  clearShopCart: () => void;
  addToCartRemote: (opts: {
    goodsId: string;
    amount: number;
    email?: string;
    role?: string;
    department?: string;
  }) => Promise<void>;
  orderFromWh: (cartIds: string[], email?: string) => Promise<void>;
  aggregateRequests: (cartIds?: string[]) => Promise<void>;
  acceptAllRequests: (
    cartIds?: string[],
    opts?: { lineUpdates?: Array<{ cartId: string; amount: number }> },
  ) => Promise<void>;
  declineRequest: (cartId: string, amount?: number) => Promise<void>;
  moveToRequester: (
    cartIds: string[],
    opts?: { lineUpdates?: Array<{ cartId: string; amount: number }> },
  ) => Promise<void>;
  /**
   * Accept/move WH request lines, persist issued amounts, push shortfalls into
   * the destination department Pre-Cart. Server decrements Main WH Inventory,
   * increments dept stock, and writes Logs_General + Logs_*.
   */
  fulfillWhRequests: (opts: {
    cartIds: string[];
    lineUpdates?: Array<{ cartId: string; amount: number; department?: string }>;
    /** Under-issued qty → that department's next Pre-Cart (any product). */
    deptShortfalls?: Array<{
      goodsId: string;
      amount: number;
      email?: string;
      department?: string;
      role?: string;
    }>;
    /** Destination department for the whole batch (fallback per line). */
    department?: string;
    mode?: 'accept' | 'move';
  }) => Promise<void>;
  receiveFromWh: (cartIds: string[], department?: string) => Promise<void>;
  updateCartAmount: (cartId: string, amount: number) => Promise<void>;
  deleteCartLines: (cartIds: string[]) => Promise<void>;
  setOrderStatus: (
    orderId: string | string[],
    status: string,
    extra?: {
      amount?: number;
      price?: number;
      lineUpdates?: Array<{
        orderId: string;
        amount?: number;
        status?: string;
        price?: number;
      }>;
    },
  ) => Promise<void>;
  createShopOrder: (opts: {
    goodsId: string;
    amount: number;
    email?: string;
    role?: string;
    price?: number;
    name?: string;
  }) => Promise<void>;
  createShopOrders: (opts: {
    lines: Array<{
      goodsId: string;
      amount: number;
      price?: number;
      name?: string;
    }>;
    email?: string;
    role?: string;
  }) => Promise<void>;
  writeoff: (opts: {
    department?: string;
    recordId?: string;
    goodsId?: string;
    amount: number;
    note?: string;
  }) => Promise<void>;
  manualUpdate: (goodsId: string, amount: number, note?: string) => Promise<void>;
  hotelConsumption: (recordId: string, amount: number) => Promise<void>;
  createGoods: (
    fields: Record<string, unknown>,
    image?: { filename: string; contentType: string; file: string },
  ) => Promise<void>;
  updateGoods: (
    goodsId: string,
    fields: Record<string, unknown>,
    image?: { filename: string; contentType: string; file: string },
  ) => Promise<void>;
  deleteGoods: (goodsId: string) => Promise<void>;
  createRecipe: (
    fields: Record<string, unknown>,
    image?: { filename: string; contentType: string; file: string },
  ) => Promise<void>;
  updateRecipe: (
    recipeId: string,
    fields: Record<string, unknown>,
    image?: { filename: string; contentType: string; file: string },
  ) => Promise<void>;
  addSalesDraft: (recipeId: string, quantity: number, email?: string) => Promise<void>;
  updateSalesDraft: (salesId: string, quantity: number) => Promise<void>;
  deleteSalesDraft: (salesId: string) => Promise<void>;
  salesSubmit: (email?: string, warehouseType?: string, saleIds?: string[]) => Promise<void>;
}

const InventoryContext = createContext<InventoryContextValue | null>(null);

function mapGoodsToInventory(records: AirtableRecord[]): InventoryItem[] {
  return records.map((r) => {
    const types = asStringArray(r['Warehouse type']);
    return {
      id: r.id,
      name: firstValue(r.Name) || 'Unnamed',
      sku: firstValue(r.RecID) || r.id.slice(-6),
      category: firstValue(r['Product group']) || 'General',
      unit: firstValue(r.Unit) || 'pcs',
      quantity: asNumber(r.Inventory),
      minQuantity: asNumber(r['Max storage']) ? Math.ceil(asNumber(r['Max storage']) * 0.2) : 0,
      warehouse: 'main' as DepartmentId,
      unitCost: asNumber(r.Price),
      warehouseTypes: types,
      maxStorage: asNumber(r['Max storage']),
      note: firstValue(r.Note),
      imageUrl: Array.isArray(r.Image) && (r.Image[0] as { url?: string })?.url
        ? String((r.Image[0] as { url: string }).url)
        : undefined,
    };
  });
}

function mapRecipes(records: AirtableRecord[]): Recipe[] {
  return records.map((r) => ({
    id: r.id,
    name: firstValue(r.Name) || 'Recipe',
    department: 'kitchen' as DepartmentId,
    yield: firstValue(r.Unit) || 'portion',
    group: firstValue(r['Recipe group']),
    price: asNumber(r.Price),
    singleOrRecipe: firstValue(r['Single/Multiple']) || undefined,
    warehouseTypes: asStringArray(
      r['Warehouse type'] ??
        r['Warehouse type (from Ingredient) (from Receip_Ingredients)'] ??
        r.Warehouse,
    ),
    imageUrl: (() => {
      const cover = r['Cover media'] ?? r.Image;
      if (Array.isArray(cover) && cover[0] && typeof cover[0] === 'object' && 'url' in (cover[0] as object)) {
        return String((cover[0] as { url: string }).url);
      }
      return undefined;
    })(),
    ingredients: (Array.isArray(r['Ingredient (from Receip_Ingredients)'])
      ? (r['Ingredient (from Receip_Ingredients)'] as string[])
      : []
    ).map((name) => ({ name, quantity: 0, unit: '' })),
  }));
}

function mapAirtableOrders(records: AirtableRecord[]): Order[] {
  return records.map((r) => {
    const statusLabel = firstValue(r.Status);
    const status = mapOrderStatus(statusLabel);
    const names = Array.isArray(r['Name (from Product)'])
      ? (r['Name (from Product)'] as string[])
      : firstValue(r.Name)
        ? [firstValue(r.Name)]
        : ['Item'];
    const productIds = Array.isArray(r.Product) ? (r.Product as string[]) : [];

    return {
      id: `ORD-${firstValue(r.Id) || r.id.slice(-5)}`,
      recordId: r.id,
      type: 'external' as const,
      status,
      from: 'shop' as const,
      to: 'main' as DepartmentId,
      requestedBy: firstValue(r['Email user']) || 'airtable',
      createdAt:
        pickAirtableTimestamp(
          firstValue(r['Date order created']),
          firstValue(r.createdTime),
        ) || new Date().toISOString(),
      updatedAt:
        pickAirtableTimestamp(
          firstValue(r['Date uptated']),
          firstValue(r['Date order created']),
          firstValue(r.createdTime),
        ) || new Date().toISOString(),
      price: asNumber(r.Price),
      sumTotal: asNumber(r['Sum total']),
      managerEmail: firstValue(r['Manager email']),
      warehouseEmail: firstValue(r['Warehouse user email']),
      courierEmail: firstValue(r['Courier user email']),
      stockControlEmail: firstValue(r['Stock control user email']),
      emailUser: firstValue(r['Email user']),
      roleFromUser: firstValue(r['Role (from User)']) || firstValue(r.Role),
      lines: names.map((name, i) => ({
        itemId: productIds[i] || `${r.id}-${i}`,
        name,
        quantity: asNumber(r.Amount) || 1,
        unit: firstValue(r.Unit) || 'pcs',
      })),
    };
  });
}

function mapCart(records: AirtableRecord[]): CartRecord[] {
  return records.map((r) => {
    const ingredientIds = Array.isArray(r.Ingredient) ? (r.Ingredient as string[]) : [];
    const nameFromLookup = firstValue(r['Name (from Ingredient)']);
    // Ingredient link may only be id; name often comes via other lookups
    const name =
      nameFromLookup ||
      firstValue(r.Ingredient) ||
      (ingredientIds[0] ? ingredientIds[0].slice(-6) : 'Item');
    return {
      id: r.id,
      ingredientId: ingredientIds[0],
      name: typeof name === 'string' && name.startsWith('rec') ? 'Item' : String(name),
      amount: asNumber(r.Amount),
      unit: firstValue(r['Unit (from Product name)']) || firstValue(r.Unit) || 'pcs',
      maxStorage: firstValue(r['Max storage (from Ingredient)']),
      orderFromMw: (firstValue(r['Order from MW']) || '') as CartRecord['orderFromMw'],
      moveToRequester: Boolean(r['Move to requester WH']),
      declined: Boolean(r['Declined by Warehouse user']),
      aggregated: Boolean(r.Aggregated),
      consumption: Boolean(r.Consumption),
      toOrder: Boolean(r['To order']),
      emailUser: firstValue(r['Email user']) || firstValue(r['Email (from User)']),
      roleFromUser: firstValue(r['Role (from User)']),
      warehouseTypes: asStringArray(
        r['Warehouse type (from Ingredient)'] ?? r['Warehouse type'],
      ),
      warehouseEmail: firstValue(r['Warehouse email']),
      courierEmail: firstValue(r['Courier email']),
      managerEmail: firstValue(r['Manager email']),
      stockControlEmail: firstValue(r['Stock control email']),
      available: asNumber(r['In main WH']),
      createdAt: pickAirtableTimestamp(
        firstValue(r.Created),
        firstValue(r['Last modified']),
        firstValue(r.createdTime),
      ),
      notes: firstValue(r.Notes),
      requestedBy: firstValue(r['Email (from User)']) || firstValue(r['Email user']),
    };
  });
}

function attachmentUrl(value: unknown): string | undefined {
  if (typeof value === 'string' && /^https?:\/\//i.test(value)) return value;
  if (!Array.isArray(value) || !value.length) return undefined;
  const first = value[0];
  if (typeof first === 'string' && /^https?:\/\//i.test(first)) return first;
  if (first && typeof first === 'object' && 'url' in first) {
    const url = String((first as { url?: string }).url || '');
    return url || undefined;
  }
  return undefined;
}

/** Dept table qty fields — never All_goods.Inventory. */
function deptStockAmount(r: AirtableRecord): number {
  const keys = [
    'Amount',
    'Amount In Bar',
    'Amount In Hotel',
    'Amount In Office',
    'Amount In Cafe',
    'Amount In Spa',
  ];
  for (const key of keys) {
    if (r[key] != null && r[key] !== '') return asNumber(r[key]);
  }
  return 0;
}

function mapDeptStock(
  records: AirtableRecord[],
  warehouse: DepartmentId,
  goodsById?: Map<string, InventoryItem>,
): InventoryItem[] {
  return records.map((r) => {
    // Name is a linked All_goods record (rec…); resolve like Logs_General
    const linkedId = firstValue(r.Name) || '';
    const goods = linkedId ? goodsById?.get(linkedId) : undefined;
    const lookupName = firstValue(r['Name (from Name)']) || '';
    let name = lookupName || linkedId || 'Item';
    if (name.startsWith('rec')) {
      name = goods?.name || 'Item';
    }

    const amount = deptStockAmount(r);
    const maxStorage =
      asNumber(r['Max storage (from Name)']) || goods?.maxStorage || 0;
    const mainWarehouseQuantity =
      r['In main WH'] != null && r['In main WH'] !== ''
        ? asNumber(r['In main WH'])
        : (goods?.quantity ?? 0);

    const unitRaw =
      firstValue(r['Unit (from Name)']) || firstValue(r.Unit) || goods?.unit || 'pcs';
    const unit = unitRaw.startsWith('rec') ? goods?.unit || 'pcs' : unitRaw;

    return {
      id: r.id,
      goodsId: linkedId || undefined,
      name,
      sku: linkedId ? linkedId.slice(-6) : r.id.slice(-6),
      category:
        firstValue(r['Product group']) || goods?.category || 'General',
      unit,
      quantity: amount,
      mainWarehouseQuantity,
      minQuantity: maxStorage ? Math.ceil(maxStorage * 0.2) : 0,
      warehouse,
      unitCost: asNumber(r.Price) || goods?.unitCost,
      maxStorage: maxStorage || undefined,
      note: firstValue(r.Note) || firstValue(r['Note (from Name)']) || goods?.note,
      imageUrl:
        attachmentUrl(r['Image (from Name)']) ||
        attachmentUrl(r.Image) ||
        goods?.imageUrl,
    };
  });
}

function mapLogs(
  records: AirtableRecord[],
  department: string,
  goodsById?: Map<string, InventoryItem>,
): LogEntry[] {
  return records
    .map((r) => {
      // Logs_General: Name → All_goods. Dept Logs_*: Name comes from "{Dept} ID" lookups.
      const linkedId = firstValue(r.Name) || firstValue(r.Item) || '';
      const lookupName =
        firstValue(r['Name (from Name)']) ||
        firstValue(r['Name (from Item)']) ||
        firstValue(r['Name (from Kitchen ID)']) ||
        firstValue(r['Name (from Bar ID)']) ||
        firstValue(r['Name (from Cafe ID)']) ||
        firstValue(r['Name (from Spa ID)']) ||
        firstValue(r['Name (from Hotel ID)']) ||
        firstValue(r['Name (from Office ID)']) ||
        '';
      let itemName = lookupName || linkedId || 'Item';
      if (itemName.startsWith('rec')) {
        itemName = goodsById?.get(itemName)?.name || 'Item';
      }

      return {
        id: r.id,
        timestamp:
          pickAirtableTimestamp(
            firstValue(r.createdTime),
            firstValue(r.Created),
            firstValue(r['Date created']),
            firstValue(r['Date creted']),
          ) || new Date().toISOString(),
        department: (department === 'general' ? 'general' : department) as LogEntry['department'],
        action:
          firstValue(r.Reason) ||
          firstValue(r.Movement_type) ||
          firstValue(r['Movement type']) ||
          'Movement',
        itemName,
        quantity: asNumber(r['Amount change']) || asNumber(r.Amount) || 0,
        unit:
          firstValue(r.Unit) ||
          firstValue(r['Unit (from Name)']) ||
          firstValue(r['Unit (from Name) (from Kitchen ID)']) ||
          firstValue(r['Unit (from Name) (from Bar ID)']) ||
          firstValue(r['Unit (from Cafe ID)']) ||
          firstValue(r['Unit (from Spa ID)']) ||
          firstValue(r['Unit (from Hotel ID)']) ||
          firstValue(r['Unit (from Office ID)']) ||
          '',
        by: firstValue(r['Email user']) || 'system',
        note: firstValue(r.Note),
      };
    })
    // Newest first — sort by real ISO timestamp, not the display string.
    .sort((a, b) => (Date.parse(b.timestamp) || 0) - (Date.parse(a.timestamp) || 0));
}

function departmentFromWarehouseTypes(types: string[]): DepartmentId {
  const typeHit = types.map((x) => x.toLowerCase());
  if (typeHit.some((x) => x.includes('bar')) && !typeHit.some((x) => x.includes('kitchen'))) {
    return 'bar';
  }
  if (typeHit.some((x) => x.includes('cafe'))) return 'cafe';
  if (typeHit.some((x) => x.includes('spa'))) return 'spa';
  if (typeHit.some((x) => x.includes('hotel'))) return 'hotel';
  if (typeHit.some((x) => x.includes('office'))) return 'office';
  if (typeHit.some((x) => x.includes('bar'))) return 'bar';
  return 'kitchen';
}

function mapSales(records: AirtableRecord[]): SaleEntry[] {
  return records.map((r) => {
    const warehouseTypes = asStringArray(
      r['Warehouse type'] ?? r['Warehouse type (from Recipe)'],
    );
    // Prefer seller role/department when present; fall back to recipe warehouse type.
    const roleLabel =
      firstValue(r['Role (from User)']) ||
      firstValue(r.Role) ||
      firstValue(r.Department) ||
      firstValue(r['User role']) ||
      firstValue(r['Department (from User)']);
    const fromRole = departmentFromRoleLabel(roleLabel);
    const department: SaleEntry['department'] =
      fromRole || departmentFromWarehouseTypes(warehouseTypes);
    return {
      id: r.id,
      recordId: r.id,
      department,
      date:
        // Prefer API createdTime / Updated (full ISO) over Date created (often date-only).
        pickAirtableTimestamp(
          firstValue(r.createdTime),
          firstValue(r.Updated),
          firstValue(r.Created),
          firstValue(r['Date created']),
        ) || new Date().toISOString(),
      itemName:
        firstValue(r['Name (from Recipe)']) || firstValue(r.Recipe) || 'Recipe',
      quantity: asNumber(r.Quantity),
      unit: firstValue(r.Unit) || 'portion',
      revenue: asNumber(r['Order sum']) || asNumber(r['Actual price']),
      status: firstValue(r.Status),
      recipeId: Array.isArray(r.Recipe) ? String(r.Recipe[0]) : undefined,
      warehouseTypes,
    };
  });
}

export function InventoryProvider({ children }: { children: ReactNode }) {
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [cartRecords, setCartRecords] = useState<CartRecord[]>([]);
  const [shopCart, setShopCart] = useState<ShopCartLine[]>(() => loadShopCart());
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [sales, setSales] = useState<SaleEntry[]>([]);
  const [deptStock, setDeptStock] = useState<Partial<Record<DepartmentId, InventoryItem[]>>>({});
  const [airtableConnected, setAirtableConnected] = useState<boolean | null>(null);
  const [airtableReadOnly, setAirtableReadOnly] = useState(true);
  const [airtableWritesEnabled, setAirtableWritesEnabled] = useState(false);
  const [airtableAutomations, setAirtableAutomations] = useState(false);
  const [airtableError, setAirtableError] = useState<string | null>(null);
  const [loadingAirtable, setLoadingAirtable] = useState(false);
  const [airtableCounts, setAirtableCounts] = useState({
    goods: 0,
    recipes: 0,
    orders: 0,
    cart: 0,
  });

  useEffect(() => {
    try {
      localStorage.setItem(SHOP_CART_STORAGE_KEY, JSON.stringify(shopCart));
    } catch {
      /* ignore quota / private mode */
    }
  }, [shopCart]);

  const addToShopCart = useCallback(
    (lines: Array<Omit<ShopCartLine, 'fromShortfall'> & { fromShortfall?: boolean }>) => {
      setShopCart((prev) => mergeShopCartLines(prev, lines));
    },
    [],
  );

  const updateShopCartAmount = useCallback((goodsId: string, amount: number) => {
    setShopCart((prev) =>
      prev
        .map((line) =>
          line.goodsId === goodsId
            ? { ...line, amount: Math.max(0.01, Number(amount) || 0.01) }
            : line,
        )
        .filter((line) => line.amount > 0),
    );
  }, []);

  const removeFromShopCart = useCallback((goodsId: string) => {
    setShopCart((prev) => prev.filter((line) => line.goodsId !== goodsId));
  }, []);

  const clearShopCart = useCallback(() => {
    setShopCart([]);
  }, []);

  const refreshAirtable = useCallback(async () => {
    setLoadingAirtable(true);
    setAirtableError(null);
    try {
      const health = await fetchHealth();
      setAirtableReadOnly(health.readOnly !== false);
      setAirtableWritesEnabled(health.writesEnabled === true || health.readOnly === false);
      setAirtableAutomations(health.automations === true);

      // Progressive load: small tables first so UI unlocks, heavy goods/recipes in parallel
      const goodsPromise = fetchGoods();
      const recipesPromise = fetchRecipes();

      const [orderData, cartData, salesData] = await Promise.all([
        fetchOrders(),
        fetchCart(),
        fetchSales().catch(() => ({ count: 0, records: [] as AirtableRecord[] })),
      ]);
      setOrders(mapAirtableOrders(orderData.records));
      setSales(mapSales(salesData.records));
      let mappedCart = mapCart(cartData.records);
      setCartRecords(mappedCart);
      setAirtableCounts((prev) => ({
        ...prev,
        orders: orderData.count,
        cart: cartData.count,
      }));
      // Mark connected early so login status updates while catalogue still loads
      setAirtableConnected(true);

      const [goods, recipeData] = await Promise.all([goodsPromise, recipesPromise]);
      const mappedGoods = mapGoodsToInventory(goods.records);
      const goodsById = new Map(mappedGoods.map((g) => [g.id, g]));
      setInventory(mappedGoods);
      setRecipes(mapRecipes(recipeData.records));
      mappedCart = mappedCart.map((c) => {
        if (c.ingredientId && goodsById.has(c.ingredientId)) {
          const g = goodsById.get(c.ingredientId)!;
          return { ...c, name: g.name, unit: c.unit || g.unit };
        }
        return c;
      });
      setCartRecords(mappedCart);

      // Persist open Pre-Cart to localStorage; restore any missing lines into Airtable
      const openPreCart = mappedCart.filter((c) => !c.orderFromMw && c.ingredientId);
      const backupFromServer: StoredDeptCartLine[] = openPreCart
        .filter((c) => c.emailUser && c.ingredientId)
        .map((c) => ({
          email: String(c.emailUser).toLowerCase(),
          goodsId: c.ingredientId!,
          amount: c.amount || 1,
          name: c.name,
          unit: c.unit || 'pcs',
          cartId: c.id,
        }));
      const previousBackup = loadDeptPreCartBackup();
      const serverKeys = new Set(
        backupFromServer.map((l) => `${l.email}::${l.goodsId}`),
      );
      const missing = previousBackup.filter(
        (l) => l.email && l.goodsId && !serverKeys.has(`${l.email}::${l.goodsId}`),
      );
      saveDeptPreCartBackup([
        ...backupFromServer,
        ...missing,
      ]);
      if (missing.length) {
        for (const line of missing) {
          try {
            await workflow.addToCart({
              goodsId: line.goodsId,
              amount: line.amount,
              email: line.email,
            });
          } catch {
            // keep in localStorage for next refresh
          }
        }
        try {
          const again = await fetchCart();
          const remapped = mapCart(again.records).map((c) => {
            if (c.ingredientId && goodsById.has(c.ingredientId)) {
              const g = goodsById.get(c.ingredientId)!;
              return { ...c, name: g.name, unit: c.unit || g.unit };
            }
            return c;
          });
          setCartRecords(remapped);
          saveDeptPreCartBackup(
            remapped
              .filter((c) => !c.orderFromMw && c.emailUser && c.ingredientId)
              .map((c) => ({
                email: String(c.emailUser).toLowerCase(),
                goodsId: c.ingredientId!,
                amount: c.amount || 1,
                name: c.name,
                unit: c.unit || 'pcs',
                cartId: c.id,
              })),
          );
        } catch {
          // ignore
        }
      }

      setAirtableCounts((prev) => ({
        ...prev,
        goods: goods.count,
        recipes: recipeData.count,
      }));
    } catch (err) {
      setAirtableConnected(false);
      setAirtableError(err instanceof Error ? err.message : 'Airtable connection failed');
    } finally {
      setLoadingAirtable(false);
    }
  }, []);

  useEffect(() => {
    void refreshAirtable();
  }, [refreshAirtable]);

  const runAndRefresh = useCallback(
    async (fn: () => Promise<unknown>) => {
      await fn();
      await refreshAirtable();
    },
    [refreshAirtable],
  );

  const loadDepartmentStock = useCallback(
    async (dept: DepartmentId) => {
      if (dept === 'main') return inventory.filter((i) => i.warehouse === 'main');
      try {
        const data = await fetchStock(dept);
        const goodsById = new Map(inventory.map((g) => [g.id, g]));
        const mapped = mapDeptStock(data.records, dept, goodsById);
        setDeptStock((prev) => ({ ...prev, [dept]: mapped }));
        return mapped;
      } catch {
        return inventory.filter((i) => i.warehouse === dept);
      }
    },
    [inventory],
  );

  const loadLogs = useCallback(async (dept: string) => {
    const data = await fetchLogs(dept);
    const goodsById = new Map(inventory.map((g) => [g.id, g]));
    const mapped = mapLogs(data.records, dept, goodsById);
    setLogs(mapped);
    return mapped;
  }, [inventory]);

  const stockFor = useCallback(
    (warehouse: DepartmentId) => {
      if (warehouse === 'main') return inventory;
      if (deptStock[warehouse]) return deptStock[warehouse]!;
      return [];
    },
    [inventory, deptStock],
  );

  const catalogForDept = useCallback(
    (dept: DepartmentId | string) => {
      const key = String(dept).toLowerCase();
      if (key === 'main') return inventory;
      return inventory.filter((i) =>
        (i.warehouseTypes || []).some((t) => t.toLowerCase() === key),
      );
    },
    [inventory],
  );

  const preCartLines = useCallback(
    (email?: string | null, _roleId?: RoleId | null) => {
      return cartRecords.filter((c) => {
        if (c.orderFromMw) return false;
        if (!email) return true;
        const em = email.toLowerCase();
        // Prefer owner email; also keep lines still missing Email user (just created)
        if (!c.emailUser) return true;
        return c.emailUser.toLowerCase() === em;
      });
    },
    [cartRecords],
  );

  const requestLines = useCallback(
    (roleId?: RoleId | null, _email?: string | null) => {
      void _email;
      return cartRecords.filter((c) => {
        const status = c.orderFromMw || '';
        if (roleId === 'courier') {
          // Dept → Main WH jobs for courier: open WH orders + lines ready / in transit.
          return (
            status === 'Ordered from WH' ||
            status === 'Move to requester WH' ||
            status === 'Accept to receive from main WH'
          );
        }
        // Active Requests: only pending open orders (not declined / moved / received)
        if (roleId === 'warehouse' || roleId === 'manager' || roleId === 'stock-control') {
          return !c.moveToRequester && status === 'Ordered from WH';
        }
        return status === 'Ordered from WH' && !c.moveToRequester;
      });
    },
    [cartRecords],
  );

  const requestHistoryLines = useCallback(
    (roleId?: RoleId | null, _email?: string | null) => {
      void _email;
      void roleId;
      return cartRecords.filter((c) => {
        const status = c.orderFromMw || '';
        if (!status || c.consumption) return false;
        return (
          status === 'Move to requester WH' ||
          status === 'Accept to receive from main WH' ||
          status === 'Received from main WH (confirmed)' ||
          status === 'Declined' ||
          status === 'Main WH shopped' ||
          Boolean(c.moveToRequester)
        );
      });
    },
    [cartRecords],
  );

  const receiveCartLines = useCallback(
    (email?: string | null) => {
      return cartRecords.filter((c) => {
        if (c.orderFromMw !== 'Move to requester WH') return false;
        if (!email) return true;
        return c.emailUser?.toLowerCase() === email.toLowerCase();
      });
    },
    [cartRecords],
  );

  const value = useMemo<InventoryContextValue>(
    () => ({
      inventory,
      orders,
      cartRecords,
      shopCart,
      logs,
      recipes,
      sales,
      airtableConnected,
      airtableReadOnly,
      airtableWritesEnabled,
      airtableAutomations,
      airtableError,
      airtableCounts,
      loadingAirtable,
      refreshAirtable,
      loadDepartmentStock,
      loadLogs,
      stockFor,
      catalogForDept,
      preCartLines,
      requestLines,
      requestHistoryLines,
      receiveCartLines,
      addToShopCart,
      updateShopCartAmount,
      removeFromShopCart,
      clearShopCart,
      addToCartRemote: (opts) =>
        runAndRefresh(async () => {
          await workflow.addToCart(opts);
          const email = String(opts.email || '').toLowerCase();
          const goodsId = String(opts.goodsId || '');
          if (!email || !goodsId.startsWith('rec')) return;
          const goods = inventory.find((g) => g.id === goodsId);
          const amount = Math.max(0.01, Number(opts.amount) || 1);
          const prev = loadDeptPreCartBackup();
          const idx = prev.findIndex((l) => l.email === email && l.goodsId === goodsId);
          if (idx >= 0) {
            prev[idx] = {
              ...prev[idx],
              amount: prev[idx].amount + amount,
              name: goods?.name || prev[idx].name,
              unit: goods?.unit || prev[idx].unit,
            };
          } else {
            prev.push({
              email,
              goodsId,
              amount,
              name: goods?.name || 'Item',
              unit: goods?.unit || 'pcs',
            });
          }
          saveDeptPreCartBackup(prev);
        }),
      orderFromWh: (cartIds, email) =>
        runAndRefresh(() => workflow.orderFromWh({ cartIds, email })),
      aggregateRequests: (cartIds) => runAndRefresh(() => workflow.aggregate({ cartIds })),
      acceptAllRequests: (cartIds, opts) =>
        runAndRefresh(() =>
          workflow.acceptAll({ cartIds, lineUpdates: opts?.lineUpdates }),
        ),
      declineRequest: (cartId, amount) =>
        runAndRefresh(() => workflow.decline({ cartId, amount })),
      moveToRequester: (cartIds, opts) =>
        runAndRefresh(() =>
          workflow.moveToRequester({ cartIds, lineUpdates: opts?.lineUpdates }),
        ),
      fulfillWhRequests: ({
        cartIds,
        lineUpdates,
        deptShortfalls,
        department,
        mode = 'accept',
      }) =>
        runAndRefresh(async () => {
          const body = { cartIds, lineUpdates, department };
          if (mode === 'move') {
            await workflow.moveToRequester(body);
          } else {
            await workflow.acceptAll(body);
          }
          for (const row of deptShortfalls || []) {
            if (!row.goodsId || !row.goodsId.startsWith('rec')) continue;
            const amount = Number(row.amount) || 0;
            if (amount <= 0) continue;
            await workflow.addToCart({
              goodsId: row.goodsId,
              amount,
              email: row.email,
              department: row.department,
              role: row.role || row.department,
            });
          }
        }),
      receiveFromWh: (cartIds, department) =>
        runAndRefresh(() => workflow.receiveFromWh({ cartIds, department })),
      updateCartAmount: (cartId, amount) =>
        runAndRefresh(() => workflow.updateCartAmount({ cartId, amount })),
      deleteCartLines: (cartIds) => runAndRefresh(() => workflow.deleteCart({ cartIds })),
      setOrderStatus: (orderId, status, extra) =>
        runAndRefresh(() => {
          const ids = (Array.isArray(orderId) ? orderId : orderId ? [orderId] : []).filter(
            (id): id is string => Boolean(id),
          );
          // Always send both keys: server batch path uses orderIds; singular orderId
          // keeps older handlers working. lineUpdates (if any) patch each Airtable row.
          return workflow.orderStatus({
            orderId: ids[0],
            orderIds: ids,
            status,
            ...extra,
          });
        }),
      createShopOrder: (opts) => runAndRefresh(() => workflow.createShopOrder(opts)),
      createShopOrders: (opts) => runAndRefresh(() => workflow.createShopOrders(opts)),
      writeoff: (opts) => runAndRefresh(() => workflow.writeoff(opts)),
      manualUpdate: (goodsId, amount, note) =>
        runAndRefresh(() => workflow.manualUpdate({ goodsId, amount, note })),
      hotelConsumption: (recordId, amount) =>
        runAndRefresh(() => workflow.consumption({ recordId, amount })),
      createGoods: (fields, image) =>
        runAndRefresh(() => workflow.createGoods(fields, image)),
      updateGoods: (goodsId, fields, image) =>
        runAndRefresh(() => workflow.updateGoods({ goodsId, fields, image })),
      deleteGoods: (goodsId) => runAndRefresh(() => workflow.deleteGoods({ goodsId })),
      createRecipe: (fields, image) =>
        runAndRefresh(() => workflow.createRecipe(fields, image)),
      updateRecipe: (recipeId, fields, image) =>
        runAndRefresh(() => workflow.updateRecipe({ recipeId, fields, image })),
      addSalesDraft: (recipeId, quantity, email) =>
        runAndRefresh(() => workflow.addSalesDraft({ recipeId, quantity, email })),
      updateSalesDraft: (salesId, quantity) =>
        runAndRefresh(() => workflow.updateSalesDraft({ salesId, quantity })),
      deleteSalesDraft: (salesId) =>
        runAndRefresh(() => workflow.deleteSalesDraft({ salesId })),
      salesSubmit: (email, warehouseType, saleIds) =>
        runAndRefresh(() => workflow.salesSubmit({ email, warehouseType, saleIds })),
    }),
    [
      inventory,
      orders,
      cartRecords,
      shopCart,
      logs,
      recipes,
      sales,
      airtableConnected,
      airtableReadOnly,
      airtableWritesEnabled,
      airtableAutomations,
      airtableError,
      airtableCounts,
      loadingAirtable,
      refreshAirtable,
      loadDepartmentStock,
      loadLogs,
      stockFor,
      catalogForDept,
      preCartLines,
      requestLines,
      requestHistoryLines,
      receiveCartLines,
      addToShopCart,
      updateShopCartAmount,
      removeFromShopCart,
      clearShopCart,
      runAndRefresh,
    ],
  );

  return (
    <InventoryContext.Provider value={value}>{children}</InventoryContext.Provider>
  );
}

export function useInventory() {
  const ctx = useContext(InventoryContext);
  if (!ctx) throw new Error('useInventory must be used within InventoryProvider');
  return ctx;
}
