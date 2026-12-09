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
} from '../types';

interface InventoryContextValue {
  inventory: InventoryItem[];
  orders: Order[];
  cartRecords: CartRecord[];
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
  receiveCartLines: (email?: string | null) => CartRecord[];
  addToCartRemote: (opts: {
    goodsId: string;
    amount: number;
    email?: string;
    role?: string;
    department?: string;
  }) => Promise<void>;
  orderFromWh: (cartIds: string[], email?: string) => Promise<void>;
  aggregateRequests: (cartIds?: string[]) => Promise<void>;
  acceptAllRequests: (cartIds?: string[]) => Promise<void>;
  declineRequest: (cartId: string, amount?: number) => Promise<void>;
  moveToRequester: (cartIds: string[]) => Promise<void>;
  receiveFromWh: (cartIds: string[], department?: string) => Promise<void>;
  updateCartAmount: (cartId: string, amount: number) => Promise<void>;
  deleteCartLines: (cartIds: string[]) => Promise<void>;
  setOrderStatus: (orderId: string, status: string, extra?: { amount?: number; price?: number }) => Promise<void>;
  receiveAllOrders: (opts?: { orderIds?: string[]; email?: string; role?: string }) => Promise<void>;
  createShopOrder: (opts: {
    goodsId: string;
    amount: number;
    email?: string;
    role?: string;
    price?: number;
    name?: string;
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
  createGoods: (fields: Record<string, unknown>) => Promise<void>;
  updateGoods: (goodsId: string, fields: Record<string, unknown>) => Promise<void>;
  deleteGoods: (goodsId: string) => Promise<void>;
  addSalesDraft: (recipeId: string, quantity: number, email?: string) => Promise<void>;
  updateSalesDraft: (salesId: string, quantity: number) => Promise<void>;
  deleteSalesDraft: (salesId: string) => Promise<void>;
  salesSubmit: (email?: string, warehouseType?: string) => Promise<void>;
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
    warehouseTypes: asStringArray(r['Warehouse type'] ?? r.Warehouse),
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
      createdAt: firstValue(r['Date order created']) || new Date().toISOString(),
      updatedAt: firstValue(r['Date uptated']) || new Date().toISOString(),
      price: asNumber(r.Price),
      sumTotal: asNumber(r['Sum total']),
      managerEmail: firstValue(r['Manager email']),
      warehouseEmail: firstValue(r['Warehouse user email']),
      courierEmail: firstValue(r['Courier user email']),
      stockControlEmail: firstValue(r['Stock control user email']),
      emailUser: firstValue(r['Email user']),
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
      warehouseEmail: firstValue(r['Warehouse email']),
      courierEmail: firstValue(r['Courier email']),
      managerEmail: firstValue(r['Manager email']),
      stockControlEmail: firstValue(r['Stock control email']),
      available: asNumber(r['In main WH']),
      createdAt: firstValue(r.Created),
      notes: firstValue(r.Notes),
      requestedBy: firstValue(r['Email (from User)']) || firstValue(r['Email user']),
    };
  });
}

function mapDeptStock(records: AirtableRecord[], warehouse: DepartmentId): InventoryItem[] {
  return records.map((r) => {
    const name = firstValue(r.Name) || 'Item';
    const amount =
      asNumber(r.Amount) ||
      asNumber(r['Amount In Bar']) ||
      asNumber(r['Amount In Hotel']) ||
      asNumber(r['Amount In Office']) ||
      asNumber(r['Amount In Cafe']) ||
      asNumber(r['Amount In Spa']) ||
      0;
    return {
      id: r.id,
      name: Array.isArray(r.Name) ? firstValue(r.Name) || name : name,
      sku: r.id.slice(-6),
      category: firstValue(r['Product group']) || 'General',
      unit: firstValue(r['Unit (from Name)']) || 'pcs',
      quantity: amount,
      minQuantity: asNumber(r['Max storage (from Name)'])
        ? Math.ceil(asNumber(r['Max storage (from Name)']) * 0.2)
        : 0,
      warehouse,
      unitCost: asNumber(r.Price),
    };
  });
}

function mapLogs(records: AirtableRecord[], department: string): LogEntry[] {
  return records.map((r) => ({
    id: r.id,
    timestamp:
      firstValue(r['Date created']) ||
      firstValue(r['Date creted']) ||
      firstValue(r.Created) ||
      new Date().toISOString(),
    department: (department === 'general' ? 'general' : department) as LogEntry['department'],
    action: firstValue(r.Reason) || firstValue(r.Movement_type) || firstValue(r['Movement type']) || 'Movement',
    itemName: firstValue(r.Name) || firstValue(r.Item) || 'Item',
    quantity: asNumber(r['Amount change']) || asNumber(r.Amount) || 0,
    unit: firstValue(r.Unit) || firstValue(r['Unit (from Name)']) || '',
    by: firstValue(r['Email user']) || 'system',
    note: firstValue(r.Note),
  }));
}

function mapSales(records: AirtableRecord[]): SaleEntry[] {
  return records.map((r) => ({
    id: r.id,
    recordId: r.id,
    department: 'kitchen',
    date: firstValue(r['Date created']) || new Date().toISOString(),
    itemName: firstValue(r['Name (from Recipe)']) || firstValue(r.Recipe) || 'Recipe',
    quantity: asNumber(r.Quantity),
    unit: firstValue(r.Unit) || 'portion',
    revenue: asNumber(r['Order sum']) || asNumber(r['Actual price']),
    status: firstValue(r.Status),
    recipeId: Array.isArray(r.Recipe) ? String(r.Recipe[0]) : undefined,
  }));
}

export function InventoryProvider({ children }: { children: ReactNode }) {
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [cartRecords, setCartRecords] = useState<CartRecord[]>([]);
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
      setCartRecords(mapCart(cartData.records));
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
      setCartRecords((prev) =>
        prev.map((c) => {
          if (c.ingredientId && goodsById.has(c.ingredientId)) {
            const g = goodsById.get(c.ingredientId)!;
            return { ...c, name: g.name, unit: c.unit || g.unit };
          }
          return c;
        }),
      );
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
        const mapped = mapDeptStock(data.records, dept);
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
    const mapped = mapLogs(data.records, dept);
    setLogs(mapped);
    return mapped;
  }, []);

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
    (email?: string | null, roleId?: RoleId | null) => {
      return cartRecords.filter((c) => {
        if (c.orderFromMw) return false;
        if (email && c.emailUser && c.emailUser.toLowerCase() !== email.toLowerCase()) {
          // also allow role match
          if (roleId && c.roleFromUser) {
            const roleMap: Record<string, string> = {
              kitchen: 'Kitchen',
              bar: 'Bar',
              hotel: 'Hotel',
              office: 'Office',
              cafe: 'Cafe',
              spa: 'Spa',
              manager: 'Manager',
              warehouse: 'Warehouse',
            };
            const label = roleMap[roleId] || roleId;
            if (!c.roleFromUser.toLowerCase().includes(label.toLowerCase())) return false;
          } else if (email) {
            return c.emailUser?.toLowerCase() === email.toLowerCase();
          }
        }
        return true;
      }).filter((c) => {
        if (!email) return !c.orderFromMw;
        return (
          !c.orderFromMw &&
          (c.emailUser?.toLowerCase() === email.toLowerCase() ||
            !c.emailUser)
        );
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
          return c.moveToRequester && status === 'Move to requester WH';
        }
        if (roleId === 'stock-control') {
          return !c.moveToRequester && status === 'Declined';
        }
        // warehouse / manager: Ordered from WH or Declined, move empty
        if (roleId === 'warehouse' || roleId === 'manager') {
          return (
            !c.moveToRequester &&
            (status === 'Ordered from WH' || status === 'Declined')
          );
        }
        return Boolean(status) && status !== 'Received from main WH (confirmed)';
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
      receiveCartLines,
      addToCartRemote: (opts) => runAndRefresh(() => workflow.addToCart(opts)),
      orderFromWh: (cartIds, email) =>
        runAndRefresh(() => workflow.orderFromWh({ cartIds, email })),
      aggregateRequests: (cartIds) => runAndRefresh(() => workflow.aggregate({ cartIds })),
      acceptAllRequests: (cartIds) => runAndRefresh(() => workflow.acceptAll({ cartIds })),
      declineRequest: (cartId, amount) =>
        runAndRefresh(() => workflow.decline({ cartId, amount })),
      moveToRequester: (cartIds) =>
        runAndRefresh(() => workflow.moveToRequester({ cartIds })),
      receiveFromWh: (cartIds, department) =>
        runAndRefresh(() => workflow.receiveFromWh({ cartIds, department })),
      updateCartAmount: (cartId, amount) =>
        runAndRefresh(() => workflow.updateCartAmount({ cartId, amount })),
      deleteCartLines: (cartIds) => runAndRefresh(() => workflow.deleteCart({ cartIds })),
      setOrderStatus: (orderId, status, extra) =>
        runAndRefresh(() => workflow.orderStatus({ orderId, status, ...extra })),
      receiveAllOrders: (opts) => runAndRefresh(() => workflow.receiveAllOrders(opts)),
      createShopOrder: (opts) => runAndRefresh(() => workflow.createShopOrder(opts)),
      writeoff: (opts) => runAndRefresh(() => workflow.writeoff(opts)),
      manualUpdate: (goodsId, amount, note) =>
        runAndRefresh(() => workflow.manualUpdate({ goodsId, amount, note })),
      hotelConsumption: (recordId, amount) =>
        runAndRefresh(() => workflow.consumption({ recordId, amount })),
      createGoods: (fields) => runAndRefresh(() => workflow.createGoods(fields)),
      updateGoods: (goodsId, fields) =>
        runAndRefresh(() => workflow.updateGoods({ goodsId, fields })),
      deleteGoods: (goodsId) => runAndRefresh(() => workflow.deleteGoods({ goodsId })),
      addSalesDraft: (recipeId, quantity, email) =>
        runAndRefresh(() => workflow.addSalesDraft({ recipeId, quantity, email })),
      updateSalesDraft: (salesId, quantity) =>
        runAndRefresh(() => workflow.updateSalesDraft({ salesId, quantity })),
      deleteSalesDraft: (salesId) =>
        runAndRefresh(() => workflow.deleteSalesDraft({ salesId })),
      salesSubmit: (email, warehouseType) =>
        runAndRefresh(() => workflow.salesSubmit({ email, warehouseType })),
    }),
    [
      inventory,
      orders,
      cartRecords,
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
      receiveCartLines,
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
