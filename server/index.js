import cors from 'cors';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  TABLES,
  BASE_ID,
  PROD_BASE_ID,
  SANDBOX_BASE_ID,
  getMetaTables,
  listAllRecords,
  listRecords,
  createRecords,
  updateRecords,
  deleteRecords,
  getRecord,
} from './airtable.js';
import * as workflow from './workflow.js';
import { cached, cacheInvalidate } from './cache.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
// Railway injects PORT; local uses API_PORT or 8787
const PORT = Number(process.env.PORT || process.env.API_PORT) || 8787;
const READ_ONLY = String(process.env.AIRTABLE_READ_ONLY ?? 'true').toLowerCase() !== 'false';
const LIST_CACHE_TTL_MS = Number(process.env.AIRTABLE_CACHE_TTL_MS) || 45000;

const GOODS_FIELDS = [
  'Name',
  'Unit',
  'Price',
  'Max storage',
  'Warehouse type',
  'Inventory',
  'Product group',
  'Image',
  'RecID',
  'Note',
  'In cart',
  'Ordered - in process',
  'Able to order',
];

const RECIPE_FIELDS = [
  'Name',
  'Unit',
  'Price',
  'Recipe group',
  'Image',
  'Single/Multiple',
  'Ingredient (from Receip_Ingredients)',
  'Warehouse type (from Ingredient) (from Receip_Ingredients)',
];

app.use(cors());
app.use(express.json({ limit: '8mb' }));

/** Block mutations when READ_ONLY or when pointed at Softr production. */
app.use((req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (BASE_ID === PROD_BASE_ID) {
    return res.status(403).json({
      error: 'Refusing write: AIRTABLE_BASE_ID is Softr production. Use sandbox copy only.',
    });
  }
  if (READ_ONLY) {
    return res.status(403).json({
      error: 'Airtable is in READ_ONLY mode. Set AIRTABLE_READ_ONLY=false for sandbox writes.',
    });
  }
  // Writes change Airtable — drop list caches so UI sees fresh data
  cacheInvalidate();
  next();
});

function asyncHandler(fn) {
  return (req, res) => {
    Promise.resolve(fn(req, res)).catch((err) => {
      console.error('[api]', err.message || err);
      const status = /READ_ONLY|Refusing write|required/i.test(err.message) ? 400 : 500;
      res.status(status).json({ error: err.message || String(err) });
    });
  };
}

const AUTOMATIONS_ON =
  String(process.env.AIRTABLE_AUTOMATIONS ?? 'false').toLowerCase() === 'true';

app.get('/api/health', (_req, res) => {
  const isSandbox = BASE_ID === SANDBOX_BASE_ID;
  const isProd = BASE_ID === PROD_BASE_ID;
  res.json({
    ok: true,
    baseId: BASE_ID,
    sandbox: isSandbox,
    productionBlocked: isProd,
    readOnly: READ_ONLY,
    automations: AUTOMATIONS_ON,
    softrSafe: READ_ONLY || isSandbox,
    writesEnabled: !READ_ONLY && isSandbox,
    message: isProd
      ? 'ERROR: pointed at Softr production — writes blocked'
      : READ_ONLY
        ? 'Read-only mode'
        : isSandbox
          ? AUTOMATIONS_ON
            ? 'Write mode on Automations-enabled copy'
            : 'Write mode on Airtable copy (Automations off)'
          : 'Write mode on unknown base — verify before mutating',
  });
});


app.get(
  '/api/tables',
  asyncHandler(async (_req, res) => {
    const tables = await getMetaTables();
    res.json({ tables });
  }),
);

app.get('/api/logic-summary', (_req, res) => {
  res.json({
    readOnly: READ_ONLY,
    baseId: BASE_ID,
    writesEnabled: !READ_ONLY && BASE_ID === SANDBOX_BASE_ID,
    note: 'Make.com webhooks are not used. Workflow engine: /api/workflow/*',
    orderStatuses: [
      'New',
      'To order',
      'Ordered',
      'Received',
      'Not delivered',
      'Deleted',
    ],
    cartOrderFromMw: Object.values(workflow.ORDER_FROM_MW),
    docs: 'docs/AIRTABLE_LOGIC.md',
  });
});

app.get(
  '/api/goods',
  asyncHandler(async (req, res) => {
    const max = Number(req.query.limit) || 500;
    const dept = req.query.dept || req.query.warehouseType;
    const cacheKey = `goods:all:${GOODS_FIELDS.join(',')}`;
    const records = await cached(cacheKey, LIST_CACHE_TTL_MS, () =>
      listAllRecords(TABLES.All_goods, { fields: GOODS_FIELDS, pageDelayMs: 50 }),
    );
    let filtered = records;
    if (dept) {
      const label = String(dept).toLowerCase();
      filtered = records.filter((r) => {
        const types = Array.isArray(r['Warehouse type']) ? r['Warehouse type'] : [];
        return types.some((t) => String(t).toLowerCase() === label);
      });
    }
    res.set('Cache-Control', 'private, max-age=15');
    res.json({ count: filtered.length, records: filtered.slice(0, max) });
  }),
);

app.get(
  '/api/recipes',
  asyncHandler(async (_req, res) => {
    const records = await cached(`recipes:all`, LIST_CACHE_TTL_MS, () =>
      listAllRecords(TABLES.Recipe, { fields: RECIPE_FIELDS, pageDelayMs: 50 }),
    );
    res.set('Cache-Control', 'private, max-age=15');
    res.json({ count: records.length, records });
  }),
);

app.get(
  '/api/recipes/:id',
  asyncHandler(async (req, res) => {
    const recipe = await getRecord(TABLES.Recipe, req.params.id);
    const linkedIds = Array.isArray(recipe?.Receip_Ingredients)
      ? recipe.Receip_Ingredients
      : [];
    // Fast path: fetch only linked BOM rows by id (no full-table scan)
    const ingredients = await workflow.getRecipeIngredients(req.params.id, linkedIds);
    res.set('Cache-Control', 'private, max-age=10');
    res.json({ recipe, ingredients, count: ingredients.length });
  }),
);

app.get(
  '/api/orders',
  asyncHandler(async (_req, res) => {
    const records = await listRecords(TABLES.Order, { maxRecords: 200 });
    res.json({ count: records.length, records });
  }),
);

app.get(
  '/api/users',
  asyncHandler(async (_req, res) => {
    const records = await listRecords(TABLES.User, { maxRecords: 100 });
    res.json({ count: records.length, records });
  }),
);

app.get(
  '/api/stock/:dept',
  asyncHandler(async (req, res) => {
    const map = {
      kitchen: TABLES.Kitchen,
      bar: TABLES.Bar,
      hotel: TABLES.Hotel,
      office: TABLES.Office,
      cafe: TABLES.Cafe,
      spa: TABLES.Spa,
      main: TABLES.All_goods,
    };
    const table = map[req.params.dept.toLowerCase()];
    if (!table) return res.status(400).json({ error: 'Unknown department' });
    const records = await listAllRecords(table);
    res.json({ department: req.params.dept, count: records.length, records });
  }),
);

app.get(
  '/api/logs/:dept',
  asyncHandler(async (req, res) => {
    const map = {
      general: TABLES.Logs_General,
      kitchen: TABLES.Logs_Kitchen,
      bar: TABLES.Logs_Bar,
      hotel: TABLES.Logs_Hotel,
      office: TABLES.Logs_Office,
      cafe: TABLES.Logs_Cafe,
      spa: TABLES.Logs_Spa,
    };
    const table = map[req.params.dept.toLowerCase()];
    if (!table) return res.status(400).json({ error: 'Unknown log department' });
    const records = await listRecords(table, { maxRecords: 200 });
    res.json({ department: req.params.dept, count: records.length, records });
  }),
);

app.get(
  '/api/sales',
  asyncHandler(async (_req, res) => {
    const records = await listRecords(TABLES.Sales_history, { maxRecords: 200 });
    res.json({ count: records.length, records });
  }),
);

app.get(
  '/api/cart',
  asyncHandler(async (req, res) => {
    const { email, mode, status } = req.query;
    let records;
    if (mode === 'pre-cart') {
      records = await workflow.listPreCart({ email });
    } else if (mode === 'from-wh' || status) {
      const values = status
        ? String(status).split('|')
        : ['Move to requester WH', 'Accept to receive from main WH'];
      records = await workflow.listCartByOrderFromMw({ email, values });
    } else if (mode === 'requests') {
      records = await workflow.listCartByOrderFromMw({
        email,
        values: ['Ordered from WH', 'Declined'],
      });
    } else {
      // Paginate — a single page of ~100 misses newer Pre-Cart lines when Cart is large
      records = await listAllRecords(TABLES.Cart, { pageSize: 100 });
    }
    res.json({ count: records.length, records });
  }),
);

/* -------- generic CRUD (sandbox only) -------- */

app.post(
  '/api/:table/records',
  asyncHandler(async (req, res) => {
    const table = resolveTable(req.params.table);
    const rows = normalizeCreateBody(req.body);
    const records = await createRecords(table, rows);
    res.status(201).json({ count: records.length, records });
  }),
);

app.patch(
  '/api/:table/records',
  asyncHandler(async (req, res) => {
    const table = resolveTable(req.params.table);
    const rows = normalizeUpdateBody(req.body);
    const records = await updateRecords(table, rows);
    res.json({ count: records.length, records });
  }),
);

app.delete(
  '/api/:table/records',
  asyncHandler(async (req, res) => {
    const table = resolveTable(req.params.table);
    const ids = req.body?.ids || req.body?.records?.map((r) => r.id) || [];
    if (!ids.length) return res.status(400).json({ error: 'ids required' });
    const result = await deleteRecords(table, ids);
    res.json({ deleted: result });
  }),
);

app.get(
  '/api/:table/records/:id',
  asyncHandler(async (req, res) => {
    const table = resolveTable(req.params.table);
    const record = await getRecord(table, req.params.id);
    res.json({ record });
  }),
);

/* -------- workflow (Make.com replacement) -------- */

function wf(fn, wrapKey) {
  return asyncHandler(async (req, res) => {
    const result = await fn(req.body);
    if (Array.isArray(result)) {
      return res.json({ ok: true, [wrapKey || 'records']: result });
    }
    if (result && typeof result === 'object' && result.id && wrapKey) {
      return res.json({ ok: true, [wrapKey]: result });
    }
    if (result && typeof result === 'object') {
      return res.json({ ok: true, ...result });
    }
    return res.json({ ok: true, [wrapKey || 'result']: result });
  });
}

app.post('/api/workflow/add-to-cart', wf(workflow.addToCart, 'cart'));
app.post('/api/workflow/update-cart-line', wf(workflow.updateCartLine, 'cart'));
app.post('/api/workflow/delete-cart-lines', wf(workflow.deleteCartLines, 'deleted'));
app.post('/api/workflow/order-from-wh', wf(workflow.orderFromWh, 'carts'));
app.post('/api/workflow/aggregate', wf(workflow.aggregate, 'carts'));
app.post('/api/workflow/accept-all', wf(workflow.acceptAll, 'carts'));
app.post('/api/workflow/decline', wf(workflow.decline, 'cart'));
app.post('/api/workflow/move-to-requester', wf(workflow.moveToRequester, 'carts'));
app.post('/api/workflow/receive-from-wh', wf(workflow.receiveFromWh, 'carts'));
app.post('/api/workflow/receive', wf(workflow.receiveFromWh, 'carts'));
app.post('/api/workflow/order-status', wf(workflow.orderStatus));
app.post('/api/workflow/receive-all-orders', wf(workflow.receiveAllOrders, 'orders'));
app.post('/api/workflow/create-shop-order', wf(workflow.createShopOrder, 'order'));
app.post('/api/workflow/create-shop-orders', wf(workflow.createShopOrders, 'orders'));
app.post('/api/workflow/writeoff', wf(workflow.writeoff, 'record'));
app.post('/api/workflow/manual-update', wf(workflow.manualUpdate, 'goods'));
app.post('/api/workflow/consumption', wf(workflow.consumption, 'stock'));
app.post('/api/workflow/sales-submit', wf(workflow.salesSubmit));
app.post('/api/workflow/add-sales-draft', wf(workflow.addSalesDraft, 'sale'));
app.post('/api/workflow/update-sales-draft', wf(workflow.updateSalesDraft, 'sale'));
app.post('/api/workflow/delete-sales-draft', wf(workflow.deleteSalesDraft, 'deleted'));
app.post('/api/workflow/create-goods', asyncHandler(async (req, res) => {
  const fields = req.body?.fields || req.body || {};
  const image = req.body?.image;
  const record = await workflow.createGoods(fields, image);
  res.json({ ok: true, record });
}));
app.post('/api/workflow/update-goods', asyncHandler(async (req, res) => {
  const record = await workflow.updateGoods({
    goodsId: req.body?.goodsId,
    fields: req.body?.fields || {},
    image: req.body?.image,
  });
  res.json({ ok: true, record });
}));
app.post('/api/workflow/delete-goods', wf(workflow.deleteGoods, 'deleted'));
app.post('/api/workflow/create-recipe', asyncHandler(async (req, res) => {
  const fields = req.body?.fields || req.body || {};
  const image = req.body?.image;
  const record = await workflow.createRecipe(fields, image);
  cacheInvalidate('recipes:');
  res.json({ ok: true, record });
}));
app.post('/api/workflow/update-recipe', asyncHandler(async (req, res) => {
  const record = await workflow.updateRecipe({
    recipeId: req.body?.recipeId,
    fields: req.body?.fields || {},
    image: req.body?.image,
  });
  cacheInvalidate('recipes:');
  res.json({ ok: true, record });
}));
app.post('/api/workflow/create-recipe-ingredient', wf(workflow.createRecipeIngredient, 'record'));
app.post('/api/workflow/update-recipe-ingredient', wf(workflow.updateRecipeIngredient, 'record'));
app.post('/api/workflow/delete-recipe-ingredient', wf(workflow.deleteRecipeIngredient, 'deleted'));
app.post('/api/workflow/update-cart-amount', wf(workflow.updateCartLine, 'cart'));
app.post('/api/workflow/delete-cart', wf(workflow.deleteCartLines, 'deleted'));

function resolveTable(key) {
  const map = {
    goods: TABLES.All_goods,
    all_goods: TABLES.All_goods,
    cart: TABLES.Cart,
    order: TABLES.Order,
    orders: TABLES.Order,
    user: TABLES.User,
    users: TABLES.User,
    recipe: TABLES.Recipe,
    recipes: TABLES.Recipe,
    'sales-history': TABLES.Sales_history,
    sales_history: TABLES.Sales_history,
    kitchen: TABLES.Kitchen,
    bar: TABLES.Bar,
    hotel: TABLES.Hotel,
    office: TABLES.Office,
    cafe: TABLES.Cafe,
    spa: TABLES.Spa,
    logs_general: TABLES.Logs_General,
  };
  const table = map[key.toLowerCase()] || TABLES[key] || null;
  if (!table) throw new Error(`Unknown table key: ${key}`);
  return table;
}

function normalizeCreateBody(body) {
  if (Array.isArray(body?.records)) {
    return body.records.map((r) => (r.fields ? r.fields : r));
  }
  if (body?.fields) return [body.fields];
  throw new Error('Body must be { fields } or { records: [{ fields }] }');
}

function normalizeUpdateBody(body) {
  if (Array.isArray(body?.records)) {
    return body.records.map((r) => {
      if (!r.id) throw new Error('Each record needs id');
      return { id: r.id, fields: r.fields || {} };
    });
  }
  if (body?.id && body?.fields) return [{ id: body.id, fields: body.fields }];
  throw new Error('Body must be { id, fields } or { records: [{ id, fields }] }');
}

// Production: serve Vite build so one Railway service hosts UI + API
const distDir = path.join(__dirname, '..', 'dist');
app.use(express.static(distDir));
app.get(/^(?!\/api).*/, (req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  res.sendFile(path.join(distDir, 'index.html'), (err) => {
    if (err) next();
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Mabrouk Airtable API → http://0.0.0.0:${PORT}`);
  console.log(`base=${BASE_ID} readOnly=${READ_ONLY} sandbox=${BASE_ID === SANDBOX_BASE_ID}`);
  if (BASE_ID === PROD_BASE_ID) {
    console.error('CRITICAL: pointed at Softr production — all writes blocked');
  } else if (!READ_ONLY) {
    console.log('WRITE MODE — sandbox mutations enabled (Make.com not used)');
  }
});
