export type AirtableRecord = {
  id: string;
  [key: string]: unknown;
};

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error || `Request failed: ${res.status}`);
  }
  return res.json() as Promise<T>;
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error((data as { error?: string }).error || `Request failed: ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export function fetchHealth() {
  return getJson<{
    ok: boolean;
    baseId: string;
    message: string;
    readOnly?: boolean;
    softrSafe?: boolean;
    writesEnabled?: boolean;
    sandbox?: boolean;
    isSandbox?: boolean;
    automations?: boolean;
  }>('/api/health');
}

export function fetchGoods(dept?: string) {
  const q = dept ? `?dept=${encodeURIComponent(dept)}&limit=500` : '?limit=500';
  return getJson<{ count: number; records: AirtableRecord[] }>(`/api/goods${q}`);
}

export function fetchRecipes() {
  return getJson<{ count: number; records: AirtableRecord[] }>('/api/recipes');
}

export function fetchRecipeDetail(id: string) {
  return getJson<{
    recipe: AirtableRecord;
    ingredients: AirtableRecord[];
    count: number;
  }>(`/api/recipes/${encodeURIComponent(id)}`);
}

export function fetchOrders() {
  return getJson<{ count: number; records: AirtableRecord[] }>('/api/orders');
}

export function fetchUsers() {
  return getJson<{ count: number; records: AirtableRecord[] }>('/api/users');
}

export function fetchStock(dept: string) {
  return getJson<{ department: string; count: number; records: AirtableRecord[] }>(
    `/api/stock/${dept}`,
  );
}

export function fetchLogs(dept: string) {
  return getJson<{ department: string; count: number; records: AirtableRecord[] }>(
    `/api/logs/${dept}`,
  );
}

export function fetchCart(params?: { email?: string; mode?: string; status?: string }) {
  const sp = new URLSearchParams();
  if (params?.email) sp.set('email', params.email);
  if (params?.mode) sp.set('mode', params.mode);
  if (params?.status) sp.set('status', params.status);
  const q = sp.toString();
  return getJson<{ count: number; records: AirtableRecord[] }>(`/api/cart${q ? `?${q}` : ''}`);
}

export function fetchSales() {
  return getJson<{ count: number; records: AirtableRecord[] }>('/api/sales');
}

/** Named helpers used by InventoryContext */
export function workflowAddToCart(body: {
  goodsId: string;
  amount?: number;
  email?: string;
  roleId?: string;
  role?: string;
  department?: string;
  notes?: string;
}) {
  return postJson<{ ok: boolean; cart: AirtableRecord }>('/api/workflow/add-to-cart', {
    ...body,
    role: body.role || body.roleId,
    amount: body.amount ?? 1,
  });
}

export function workflowUpdateCartLine(body: { cartId: string; amount?: number; notes?: string }) {
  return postJson<{ ok: boolean; cart: AirtableRecord }>('/api/workflow/update-cart-line', body);
}

export function workflowDeleteCartLines(cartIds: string[]) {
  return postJson<{ ok: boolean; deleted: unknown[] }>('/api/workflow/delete-cart-lines', {
    cartIds,
  });
}

export function workflowOrderFromWh(cartIds: string[], email?: string) {
  return postJson<{ ok: boolean; carts: AirtableRecord[] }>('/api/workflow/order-from-wh', {
    cartIds,
    email,
  });
}

export function workflowOrderStatus(body: {
  orderId?: string;
  orderIds?: string[];
  status?: string;
  amount?: number;
  price?: number;
  /** Per-line Amount (+ optional status) when confirming received quantities */
  lineUpdates?: Array<{
    orderId: string;
    amount?: number;
    status?: string;
    price?: number;
  }>;
}) {
  return postJson<{ ok: boolean; orders?: AirtableRecord[]; status?: string }>(
    '/api/workflow/order-status',
    body,
  );
}

export function workflowSalesSubmit(body: {
  recipeId?: string;
  quantity?: number;
  email?: string;
  warehouseType?: string;
  saleIds?: string[];
  status?: string;
}) {
  return postJson<{ ok: boolean; sale?: AirtableRecord; updated?: AirtableRecord[] }>(
    '/api/workflow/sales-submit',
    body,
  );
}

/** Object API for pages that prefer workflow.* */
export const workflow = {
  addToCart: workflowAddToCart,
  orderFromWh: (body: { cartIds: string[]; email?: string }) =>
    workflowOrderFromWh(body.cartIds, body.email),
  aggregate: (body: { cartIds?: string[] } = {}) =>
    postJson<{ ok: boolean; carts: AirtableRecord[] }>('/api/workflow/aggregate', body),
  acceptAll: (
    body: {
      cartIds?: string[];
      /** Persist issued Amount on Cart lines before/while accepting */
      lineUpdates?: Array<{ cartId: string; amount: number; department?: string }>;
      /** Destination department for WH → dept stock / logs */
      department?: string;
    } = {},
  ) => postJson<{ ok: boolean; carts: AirtableRecord[] }>('/api/workflow/accept-all', body),
  decline: (body: { cartId: string; amount?: number }) =>
    postJson<{ ok: boolean; cart: AirtableRecord }>('/api/workflow/decline', body),
  moveToRequester: (body: {
    cartIds: string[];
    lineUpdates?: Array<{ cartId: string; amount: number; department?: string }>;
    department?: string;
  }) => postJson<{ ok: boolean; carts: AirtableRecord[] }>('/api/workflow/move-to-requester', body),
  receiveFromWh: (body: { cartIds: string[]; department?: string }) =>
    postJson<{ ok: boolean; carts: AirtableRecord[] }>('/api/workflow/receive-from-wh', body),
  updateCartAmount: workflowUpdateCartLine,
  deleteCart: (body: { cartIds: string[] }) => workflowDeleteCartLines(body.cartIds),
  orderStatus: workflowOrderStatus,
  createShopOrder: (body: {
    goodsId: string;
    amount: number;
    email?: string;
    role?: string;
    price?: number;
    name?: string;
  }) => postJson<{ ok: boolean; order: AirtableRecord }>('/api/workflow/create-shop-order', body),
  createShopOrders: (body: {
    lines: Array<{
      goodsId: string;
      amount: number;
      price?: number;
      name?: string;
    }>;
    email?: string;
    role?: string;
  }) => postJson<{ ok: boolean; orders: AirtableRecord[] }>('/api/workflow/create-shop-orders', body),
  writeoff: (body: Record<string, unknown>) =>
    postJson<{ ok: boolean; record?: AirtableRecord }>('/api/workflow/writeoff', body),
  manualUpdate: (body: { goodsId: string; amount: number; note?: string }) =>
    postJson<{ ok: boolean; goods: AirtableRecord }>('/api/workflow/manual-update', body),
  consumption: (body: { recordId: string; amount: number }) =>
    postJson<{ ok: boolean; stock: AirtableRecord }>('/api/workflow/consumption', body),
  addSalesDraft: (body: { recipeId: string; quantity: number; email?: string }) =>
    postJson<{ ok: boolean; sale: AirtableRecord }>('/api/workflow/add-sales-draft', body),
  updateSalesDraft: (body: { salesId: string; quantity: number }) =>
    postJson<{ ok: boolean; sale: AirtableRecord }>('/api/workflow/update-sales-draft', body),
  deleteSalesDraft: (body: { salesId: string }) =>
    postJson<{ ok: boolean }>('/api/workflow/delete-sales-draft', body),
  salesSubmit: workflowSalesSubmit,
  createGoods: (
    fields: Record<string, unknown>,
    image?: { filename: string; contentType: string; file: string },
  ) =>
    postJson<{ ok: boolean; record: AirtableRecord }>('/api/workflow/create-goods', {
      fields,
      image,
    }),
  updateGoods: (body: {
    goodsId: string;
    fields: Record<string, unknown>;
    image?: { filename: string; contentType: string; file: string };
  }) => postJson<{ ok: boolean; record: AirtableRecord }>('/api/workflow/update-goods', body),
  deleteGoods: (body: { goodsId: string }) =>
    postJson<{ ok: boolean }>('/api/workflow/delete-goods', body),
  createRecipe: (
    fields: Record<string, unknown>,
    image?: { filename: string; contentType: string; file: string },
  ) =>
    postJson<{ ok: boolean; record: AirtableRecord }>('/api/workflow/create-recipe', {
      fields,
      image,
    }),
  updateRecipe: (body: {
    recipeId: string;
    fields: Record<string, unknown>;
    image?: { filename: string; contentType: string; file: string };
  }) => postJson<{ ok: boolean; record: AirtableRecord }>('/api/workflow/update-recipe', body),
  createRecipeIngredient: (body: {
    recipeId: string;
    productType: 'Ingredient' | 'Sub recipe' | string;
    goodsId?: string;
    subRecipeId?: string;
    amount: number;
  }) =>
    postJson<{ ok: boolean; record: AirtableRecord }>(
      '/api/workflow/create-recipe-ingredient',
      body,
    ),
  updateRecipeIngredient: (body: {
    lineId: string;
    productType?: 'Ingredient' | 'Sub recipe' | string;
    goodsId?: string;
    subRecipeId?: string;
    amount?: number;
  }) =>
    postJson<{ ok: boolean; record: AirtableRecord }>(
      '/api/workflow/update-recipe-ingredient',
      body,
    ),
  deleteRecipeIngredient: (body: { lineId: string }) =>
    postJson<{ ok: boolean; deleted?: unknown }>('/api/workflow/delete-recipe-ingredient', body),
};

export function firstValue(value: unknown): string {
  if (Array.isArray(value)) {
    if (!value.length) return '';
    const v = value[0];
    return typeof v === 'string' || typeof v === 'number' ? String(v) : '';
  }
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  return '';
}

export function asNumber(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') return Number(value) || 0;
  if (Array.isArray(value)) return asNumber(value[0]);
  return 0;
}

export function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return value ? [String(value)] : [];
  return value.map((v) => String(v));
}
