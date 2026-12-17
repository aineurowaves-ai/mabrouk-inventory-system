/**
 * Airtable mutations for Mabrouk UI.
 * When AIRTABLE_AUTOMATIONS=true: Softr-style trigger fields for Writeoff /
 * Manual update / shop Received — Automations own those side-effects.
 * WH Requests Accept/Move and Sales confirm always apply stock + logs in-app
 * (dept Amount / Amount In Bar are rollups over Logs_*; see applyWhIssueSideEffects
 * and applySalesConsumptionSideEffects). Disable any Airtable automation that also
 * debits dept stock on Sales Status=Confirmed to avoid double consumption.
 */
import {
  TABLES,
  createRecords,
  updateRecords,
  deleteRecords,
  listRecords,
  listAllRecords,
  getRecord,
  uploadAttachment,
} from './airtable.js';
import { notifyShopOrder, notifyWhRequest } from './telegram.js';

export function automationsOn() {
  return String(process.env.AIRTABLE_AUTOMATIONS ?? 'false').toLowerCase() === 'true';
}

/** Staff emails stamped on Cart so Softr-style filters work */
export const STAFF_EMAILS = {
  manager: 'cheferin1@gmail.com',
  warehouse: 'testuser5@example.com',
  stockControl: 'testuser6@example.com',
  courier: 'testuser7@example.com',
};

const DEPT_STOCK_TABLE = {
  kitchen: TABLES.Kitchen,
  bar: TABLES.Bar,
  hotel: TABLES.Hotel,
  office: TABLES.Office,
  cafe: TABLES.Cafe,
  spa: TABLES.Spa,
};

const DEPT_LOG_TABLE = {
  kitchen: TABLES.Logs_Kitchen,
  bar: TABLES.Logs_Bar,
  hotel: TABLES.Logs_Hotel,
  office: TABLES.Logs_Office,
  cafe: TABLES.Logs_Cafe,
  spa: TABLES.Logs_Spa,
  main: TABLES.Logs_General,
  general: TABLES.Logs_General,
};

const ORDER_FROM_MW = {
  ORDERED: 'Ordered from WH',
  MOVE: 'Move to requester WH',
  ACCEPT: 'Accept to receive from main WH',
  RECEIVED: 'Received from main WH (confirmed)',
  SHOPPED: 'Main WH shopped',
  DECLINED: 'Declined',
};

const DEPT_IDS = ['kitchen', 'bar', 'hotel', 'office', 'cafe', 'spa'];

const MOVED_REASON = {
  kitchen: 'Moved to Kitchen',
  bar: 'Moved to Bar',
  hotel: 'Moved to Hotel',
  office: 'Moved to Office',
  cafe: 'Moved to Cafe',
  spa: 'Moved to Spa',
};

/** Qty field on department stock tables (Kitchen/Bar/…) — READ only (these are rollups). */
const DEPT_QTY_FIELD = {
  kitchen: 'Amount',
  bar: 'Amount In Bar',
  hotel: 'Amount',
  office: 'Amount',
  cafe: 'Amount',
  spa: 'Amount',
};

/**
 * Logs_* → dept stock row link field.
 * Dept `Amount` is a rollup of Logs_*.Amount via this link — never write Amount directly.
 */
const DEPT_LOG_STOCK_LINK = {
  kitchen: 'Kitchen ID',
  bar: 'Bar ID',
  hotel: 'Hotel ID',
  office: 'Office ID',
  cafe: 'Cafe ID',
  spa: 'Spa ID',
};

/** singleSelect on Logs_* — inbound from main warehouse */
const DEPT_LOG_FROM_WH = 'From main warehouse';

function normalizeDeptKey(value) {
  if (!value) return null;
  const raw = String(value).trim().toLowerCase();
  for (const dept of DEPT_IDS) {
    if (raw === dept || raw.includes(dept)) return dept;
  }
  return null;
}

function departmentFromCartLine(line, fallback) {
  const fromRole = normalizeDeptKey(line?.['Role (from User)']);
  if (fromRole) return fromRole;
  const fromWarehouseType = Array.isArray(line?.['Warehouse type (from Ingredient)'])
    ? line['Warehouse type (from Ingredient)']
    : line?.['Warehouse type (from Ingredient)']
      ? [line['Warehouse type (from Ingredient)']]
      : [];
  for (const wt of fromWarehouseType) {
    const hit = normalizeDeptKey(wt);
    if (hit) return hit;
  }
  return normalizeDeptKey(fallback) || null;
}

function firstLinkedId(value) {
  if (Array.isArray(value) && value.length) return String(value[0]);
  if (typeof value === 'string' && value.startsWith('rec')) return value;
  return null;
}

function readDeptQty(record, dept) {
  const preferred = DEPT_QTY_FIELD[dept] || 'Amount';
  const keys = [
    preferred,
    'Amount',
    'Amount In Bar',
    'Amount In Hotel',
    'Amount In Office',
    'Amount In Cafe',
    'Amount In Spa',
  ];
  for (const key of keys) {
    if (record?.[key] != null && record[key] !== '') return Number(record[key]) || 0;
  }
  return 0;
}

/** Cache dept table scans: dept → records[] (shared across WH issue + sales). */
const _deptStockCache = new Map();

async function loadDeptStock(dept) {
  if (_deptStockCache.has(dept)) return _deptStockCache.get(dept);
  const table = DEPT_STOCK_TABLE[dept];
  if (!table) return [];
  const rows = await listAllRecords(table, { maxRecords: 2000, pageDelayMs: 40 });
  _deptStockCache.set(dept, rows);
  return rows;
}

/** Ensure a Kitchen/Bar/… row linked to All_goods exists; Amount comes from logs. */
async function ensureDeptStockRow(dept, goodsId) {
  const stockRows = await loadDeptStock(dept);
  const match = stockRows.find((s) => firstLinkedId(s.Name) === goodsId);
  if (match) return match;
  const [created] = await createRecords(DEPT_STOCK_TABLE[dept], [{ Name: [goodsId] }]);
  stockRows.push(created);
  return created;
}

/**
 * Reliable WH → dept fulfillment (Accept / Move).
 *
 * Airtable truth model (sandbox / Softr base):
 * - All_goods.Inventory = ROLLUP of Logs_General "Amount change" (not writable)
 * - Kitchen/Bar/….Amount = ROLLUP of Logs_*.Amount via "{Dept} ID" link (not writable)
 * - Dept rollup is a plain SUM of Logs_*.Amount → inbound positive, Consumption/Writeoff negative.
 * - So stock moves ONLY by creating log rows — never by PATCHing Amount/Inventory.
 *
 * We do NOT set "Get from main WH" (receive trigger; would double-count with Automations).
 */
async function applyWhIssueSideEffects(cartLines, { department: fallbackDept } = {}) {
  if (!Array.isArray(cartLines) || !cartLines.length) return { shortfalls: [] };

  const shortfalls = [];

  for (const line of cartLines) {
    const goodsId = firstLinkedId(line.Ingredient);
    const qty = Number(line.Amount) || 0;
    if (!goodsId || qty <= 0) continue;

    const dept = departmentFromCartLine(line, fallbackDept || line._department);
    if (!dept || !DEPT_STOCK_TABLE[dept]) {
      console.warn(`[workflow] skip issue side-effects: no dept for cart ${line.id}`);
      continue;
    }

    const reason = MOVED_REASON[dept] || 'Order';
    const note = `WH → ${dept}: cart ${line.id}`;

    // Read Main WH on-hand (rollup). Clamp outbound so Inventory never goes below 0.
    let inv = 0;
    try {
      const goods = await getRecord(TABLES.All_goods, goodsId);
      inv = Number(goods.Inventory) || 0;
    } catch (err) {
      console.warn(`[workflow] could not read Inventory for ${goodsId}:`, err?.message || err);
    }
    const whDebit = Math.min(qty, Math.max(0, inv));
    if (whDebit < qty) {
      shortfalls.push({ goodsId, dept, requested: qty, available: inv, cartId: line.id });
      console.warn(
        `[workflow] WH shortfall ${goodsId}: issue ${qty} but Inventory=${inv} — debiting ${whDebit}`,
      );
    }

    // 1) Logs_General → drives All_goods.Inventory rollup
    let generalLogId = null;
    if (whDebit > 0) {
      try {
        const [generalLog] = await createRecords(TABLES.Logs_General, [
          {
            Name: [goodsId],
            'Amount change': -whDebit,
            Reason: reason,
            Note: whDebit < qty ? `${note} (shortfall: had ${inv}, issued ${qty})` : note,
          },
        ]);
        generalLogId = generalLog?.id || null;
      } catch (err) {
        console.warn('[workflow] Logs_General create failed:', err?.message || err);
      }
    } else {
      // Still record the move attempt for audit when WH was empty
      try {
        const [generalLog] = await createRecords(TABLES.Logs_General, [
          {
            Name: [goodsId],
            'Amount change': 0,
            Reason: reason,
            Note: `${note} (WH was ${inv}; no Inventory debit)`,
          },
        ]);
        generalLogId = generalLog?.id || null;
      } catch (err) {
        console.warn('[workflow] Logs_General (zero debit) create failed:', err?.message || err);
      }
    }

    // 2) Dept stock row + Logs_* inbound → drives dept Amount rollup
    const logTable = DEPT_LOG_TABLE[dept];
    const stockLinkField = DEPT_LOG_STOCK_LINK[dept];
    if (!logTable || !stockLinkField) {
      console.warn(`[workflow] no log table/link for dept ${dept}`);
      continue;
    }

    try {
      const stockRow = await ensureDeptStockRow(dept, goodsId);
      const deptLogFields = {
        [stockLinkField]: [stockRow.id],
        Amount: qty,
        Movement_type: DEPT_LOG_FROM_WH,
        Note:
          whDebit < qty
            ? `From main WH (${qty}; WH shortfall had ${inv})`
            : `From main WH (${qty})`,
      };
      if (generalLogId) deptLogFields.Log_General_Id = [generalLogId];

      await createRecords(logTable, [deptLogFields]);
    } catch (err) {
      console.warn(`[workflow] ${logTable} create failed:`, err?.message || err);
    }
  }

  return { shortfalls };
}

/** Load Cart rows and merge issued amounts / dept hints before side-effects. */
async function loadCartLinesForIssue(cartIds, amounts, deptById, fallbackDept) {
  const lines = [];
  for (const id of cartIds) {
    try {
      const row = await getRecord(TABLES.Cart, id);
      if (amounts.has(id)) row.Amount = amounts.get(id);
      const deptHint = deptById.get(id) || fallbackDept;
      if (deptHint) row._department = deptHint;
      lines.push(row);
    } catch (err) {
      console.warn(`[workflow] could not load cart ${id}:`, err?.message || err);
    }
  }
  return lines;
}

async function findUserByEmail(email) {
  if (!email) return null;
  const safe = String(email).replace(/'/g, "\\'");
  const records = await listRecords(TABLES.User, {
    maxRecords: 5,
    filterByFormula: `LOWER({Email}) = LOWER('${safe}')`,
  });
  return records[0] || null;
}

function cartStaffFields(requesterEmail) {
  return {
    'Email user': requesterEmail || undefined,
    'Warehouse email': STAFF_EMAILS.warehouse,
    'Courier email': STAFF_EMAILS.courier,
    'Manager email': STAFF_EMAILS.manager,
    'Stock control email': STAFF_EMAILS.stockControl,
  };
}

/** Pre-Cart: Order from MW empty — filter server-side so we don't miss new lines past page 1 */
export async function listPreCart({ email } = {}) {
  const clauses = [`OR({Order from MW} = BLANK(), {Order from MW} = '')`];
  if (email) {
    const safe = String(email).replace(/'/g, "\\'");
    clauses.push(`LOWER({Email user}) = LOWER('${safe}')`);
  }
  return listAllRecords(TABLES.Cart, {
    filterByFormula: `AND(${clauses.join(', ')})`,
    pageSize: 100,
  });
}

export async function listCartByOrderFromMw({ email, values } = {}) {
  const want = Array.isArray(values) ? values : values ? [values] : [];
  let filterByFormula;
  if (want.length) {
    const parts = want.map((v) => {
      const safe = String(v).replace(/'/g, "\\'");
      return `{Order from MW} = '${safe}'`;
    });
    filterByFormula = parts.length === 1 ? parts[0] : `OR(${parts.join(', ')})`;
  }
  let records = await listAllRecords(TABLES.Cart, {
    filterByFormula,
    pageSize: 100,
  });
  if (!email) return records;
  const em = String(email).toLowerCase();
  return records.filter((r) => {
    return (
      String(r['Email user'] || '').toLowerCase() === em ||
      String(r['Warehouse email'] || '').toLowerCase() === em ||
      String(r['Courier email'] || '').toLowerCase() === em ||
      String(r['Stock control email'] || '').toLowerCase() === em ||
      String(r['Manager email'] || '').toLowerCase() === em
    );
  });
}

/** Department catalogue → Cart line (Pre-Cart: Order from MW empty) */
export async function addToCart({ goodsId, amount, email, userId }) {
  if (!goodsId) throw new Error('goodsId required');
  const qty = Number(amount) || 1;
  const user = userId ? { id: userId } : await findUserByEmail(email);

  // Reuse open Pre-Cart line for same ingredient + email
  if (email) {
    const open = (await listPreCart({ email })).find((r) => {
      const links = Array.isArray(r.Ingredient) ? r.Ingredient : [];
      return links.includes(goodsId);
    });
    if (open) {
      const [updated] = await updateRecords(TABLES.Cart, [
        { id: open.id, fields: { Amount: (Number(open.Amount) || 0) + qty } },
      ]);
      return updated;
    }
  }

  const fields = {
    Ingredient: [goodsId],
    Amount: qty,
    ...cartStaffFields(email),
  };
  if (user?.id) fields.User = [user.id];

  // Do NOT write Softr "Add to cart (dept)" on All_goods — those fields trigger
  // Automations that replace/clear other Pre-Cart lines (only one product survives).
  // Cart rows are created directly here and persist in the Cart table.

  const [created] = await createRecords(TABLES.Cart, [fields]);
  return created;
}

/** Pre-Cart bulk: set Order from MW = Ordered from WH */
export async function orderFromWh({ cartIds, email }) {
  if (!Array.isArray(cartIds) || !cartIds.length) throw new Error('cartIds required');
  void email;
  // Do NOT set Cart "To order" here — that Softr flag meant "add to next shop
  // purchase". Restocks go to the Shopping cart (addToShopCart) when WH stock
  // hits 0 on Accept, not onto Active Orders as Order rows.
  // Do NOT rewrite Email user / staff emails — keep the department requester
  // who created the Pre-Cart (otherwise Deliver to becomes Manager/Warehouse).
  const updates = cartIds.map((id) => ({
    id,
    fields: {
      'Order from MW': ORDER_FROM_MW.ORDERED,
    },
  }));
  const updated = await updateRecords(TABLES.Cart, updates);

  // Telegram: load lines for a readable summary (dept + items)
  try {
    const lines = [];
    let department = null;
    for (const id of cartIds) {
      try {
        const row = await getRecord(TABLES.Cart, id);
        const name =
          (Array.isArray(row['Name (from Ingredient)'])
            ? row['Name (from Ingredient)'][0]
            : row['Name (from Ingredient)']) ||
          row.Name ||
          'Item';
        const unit =
          (Array.isArray(row['Unit (from Product name)'])
            ? row['Unit (from Product name)'][0]
            : row['Unit (from Product name)']) ||
          row.Unit ||
          '';
        lines.push({
          name: String(name),
          amount: Number(row.Amount) || 1,
          unit: unit ? String(unit) : '',
        });
        if (!department) {
          department = departmentFromCartLine(row, null);
        }
      } catch {
        /* skip one line */
      }
    }
    await notifyWhRequest({
      department,
      lines,
    });
  } catch (err) {
    console.warn('[telegram] WH request notify skipped:', err?.message || err);
  }

  return updated;
}

/** Mark lines Aggregated (Make Aggregate replacement) */
export async function aggregateCart({ cartIds }) {
  if (!Array.isArray(cartIds) || !cartIds.length) {
    // Aggregate all WH-visible open lines
    const all = await listRecords(TABLES.Cart, { maxRecords: 200 });
    cartIds = all
      .filter((r) => {
        const status = r['Order from MW'];
        const move = r['Move to requester WH'];
        return (
          !move &&
          (status === ORDER_FROM_MW.ORDERED || status === ORDER_FROM_MW.DECLINED || !status)
        );
      })
      .map((r) => r.id);
  }
  if (!cartIds.length) return [];
  return updateRecords(
    TABLES.Cart,
    cartIds.map((id) => ({ id, fields: { Aggregated: true } })),
  );
}

/** Optional per-line Amount / department patches when accepting / moving. */
function amountFieldsFromLineUpdates(lineUpdates) {
  const map = new Map();
  if (!Array.isArray(lineUpdates)) return map;
  for (const row of lineUpdates) {
    const id = row?.cartId || row?.orderId || row?.id;
    if (!id || row.amount == null) continue;
    const amount = Number(row.amount);
    if (!Number.isFinite(amount) || amount < 0) continue;
    map.set(id, amount);
  }
  return map;
}

function departmentFieldsFromLineUpdates(lineUpdates) {
  const map = new Map();
  if (!Array.isArray(lineUpdates)) return map;
  for (const row of lineUpdates) {
    const id = row?.cartId || row?.orderId || row?.id;
    const dept = normalizeDeptKey(row?.department || row?.dept);
    if (!id || !dept) continue;
    map.set(id, dept);
  }
  return map;
}

/**
 * Accept / Move to requester WH:
 * 1) Cart → Move status (+ optional issued Amount)
 * 2) App-side Inventory − / dept Amount + / Logs_General + Logs_* 
 */
async function acceptOrMoveCartLines({ cartIds, lineUpdates, department } = {}) {
  if (!Array.isArray(cartIds) || !cartIds.length) throw new Error('cartIds required');
  const amounts = amountFieldsFromLineUpdates(lineUpdates);
  const deptById = departmentFieldsFromLineUpdates(lineUpdates);

  // Load before patch so Ingredient / Role lookups are available for side-effects
  const before = await loadCartLinesForIssue(cartIds, amounts, deptById, department);

  const updated = await updateRecords(
    TABLES.Cart,
    cartIds.map((id) => ({
      id,
      fields: {
        'Order from MW': ORDER_FROM_MW.MOVE,
        'Move to requester WH': true,
        ...(amounts.has(id) ? { Amount: amounts.get(id) } : {}),
      },
    })),
  );

  const byId = new Map(updated.map((r) => [r.id, r]));
  const forEffects = before.map((row) => {
    const patch = byId.get(row.id);
    return {
      ...row,
      ...(patch || {}),
      Amount: amounts.has(row.id)
        ? amounts.get(row.id)
        : Number(patch?.Amount ?? row.Amount) || 0,
      Ingredient: row.Ingredient,
      'Role (from User)': row['Role (from User)'],
      _department: row._department,
    };
  });

  await applyWhIssueSideEffects(forEffects, { department });
  return updated;
}

/** Accept all → Move to requester WH step (optional issued Amount via lineUpdates). */
export async function acceptAll({ cartIds, lineUpdates, department } = {}) {
  if (!Array.isArray(cartIds) || !cartIds.length) {
    const all = await listRecords(TABLES.Cart, { maxRecords: 200 });
    cartIds = all
      .filter((r) => r['Order from MW'] === ORDER_FROM_MW.ORDERED && !r['Move to requester WH'])
      .map((r) => r.id);
  }
  if (!cartIds.length) return [];
  return acceptOrMoveCartLines({ cartIds, lineUpdates, department });
}

export async function moveToRequester({ cartIds, lineUpdates, department } = {}) {
  if (!Array.isArray(cartIds) || !cartIds.length) throw new Error('cartIds required');
  return acceptOrMoveCartLines({ cartIds, lineUpdates, department });
}

export async function declineCart({ cartId, amount }) {
  if (!cartId) throw new Error('cartId required');
  const fields = {
    'Order from MW': ORDER_FROM_MW.DECLINED,
    'Declined by Warehouse user': true,
  };
  if (amount != null) fields.Amount = Number(amount);
  const [updated] = await updateRecords(TABLES.Cart, [{ id: cartId, fields }]);
  return updated;
}

export async function updateCartAmount({ cartId, amount }) {
  if (!cartId) throw new Error('cartId required');
  const [updated] = await updateRecords(TABLES.Cart, [
    { id: cartId, fields: { Amount: Number(amount) } },
  ]);
  return updated;
}

export async function deleteCartLines({ cartIds }) {
  if (!Array.isArray(cartIds) || !cartIds.length) throw new Error('cartIds required');
  return deleteRecords(TABLES.Cart, cartIds);
}

/**
 * Dept confirms receive from main WH.
 * Stock + logs are applied on Accept/Move (see applyWhIssueSideEffects).
 * Receive only closes the Cart line — do NOT set "Get from main WH" or write
 * Inventory again (would double-count after Accept fulfillment).
 */
export async function receiveFromWh({ cartIds, department: _department }) {
  void _department;
  if (!Array.isArray(cartIds) || !cartIds.length) throw new Error('cartIds required');
  return updateRecords(
    TABLES.Cart,
    cartIds.map((id) => ({
      id,
      fields: {
        'Order from MW': ORDER_FROM_MW.RECEIVED,
        'Move to requester WH': false,
      },
    })),
  );
}

/**
 * Update Order status and/or Amount.
 * Prefer `lineUpdates` when closing a multi-line shop batch with per-line received qty —
 * Amount is written in the same patch as Status so Automations stock from received qty.
 * @param {object} opts
 * @param {string} [opts.orderId]
 * @param {string[]} [opts.orderIds]
 * @param {string} [opts.status]
 * @param {number} [opts.amount] — single Amount for all ids (legacy)
 * @param {number} [opts.price]
 * @param {Array<{ orderId: string, amount?: number, status?: string, price?: number }>} [opts.lineUpdates]
 */
export async function setOrderStatus({
  orderId,
  orderIds,
  status,
  amount,
  price,
  lineUpdates,
}) {
  if (Array.isArray(lineUpdates) && lineUpdates.length) {
    const records = lineUpdates
      .map((u) => {
        const id = u?.orderId || u?.id;
        if (!id) return null;
        const fields = {};
        const lineStatus = u.status || status;
        if (lineStatus) fields.Status = lineStatus;
        if (u.amount != null) fields.Amount = Number(u.amount);
        else if (amount != null) fields.Amount = Number(amount);
        if (u.price != null) fields.Price = Number(u.price);
        else if (price != null) fields.Price = Number(price);
        return { id, fields };
      })
      .filter(Boolean);
    if (!records.length) throw new Error('orderId required');
    const updated = await updateRecords(TABLES.Order, records);
    return updated.length === 1 ? updated[0] : updated;
  }

  const rawIds = [
    ...(Array.isArray(orderIds) ? orderIds : []),
    ...(Array.isArray(orderId) ? orderId : orderId ? [orderId] : []),
  ].filter((id) => typeof id === 'string' && id);
  const ids = [...new Set(rawIds)];
  if (!ids.length) throw new Error('orderId required');
  const fields = {};
  if (status) fields.Status = status;
  if (amount != null) fields.Amount = Number(amount);
  if (price != null) fields.Price = Number(price);
  const updated = await updateRecords(
    TABLES.Order,
    ids.map((id) => ({ id, fields })),
  );
  return updated.length === 1 ? updated[0] : updated;
}

export async function receiveAllOrders({ orderIds, email, role }) {
  let ids = orderIds;
  if (!Array.isArray(ids) || !ids.length) {
    const all = await listRecords(TABLES.Order, { maxRecords: 200 });
    ids = all
      .filter(
        (o) =>
          o.Status !== 'Received' &&
          o.Status !== 'Not delivered' &&
          o.Status !== 'Deleted',
      )
      .filter((o) => {
        if (!email) return true;
        const em = email.toLowerCase();
        return (
          String(o['Manager email'] || '').toLowerCase().includes(em) ||
          String(o['Warehouse user email'] || '').toLowerCase().includes(em) ||
          String(o['Stock control user email'] || '').toLowerCase().includes(em) ||
          String(o['Email user'] || '').toLowerCase().includes(em) ||
          role === 'manager' ||
          role === 'warehouse' ||
          role === 'stock-control'
        );
      })
      .map((o) => o.id);
  }
  if (!ids.length) return [];
  return updateRecords(
    TABLES.Order,
    ids.map((id) => ({ id, fields: { Status: 'Received' } })),
  );
}

/**
 * Formed shop order (Shopping cart submit only).
 * Status "New" = Active Orders; "Received" / closed = Order history.
 * Do not create Order rows for WH restocks — those stay in Shopping cart until submit.
 */
function buildShopOrderFields({ goodsId, amount, email, price, name, userId }) {
  const fields = {
    Product: [goodsId],
    Amount: Number(amount) || 1,
    Status: 'New',
    'Email user': email || undefined,
    'Manager email': STAFF_EMAILS.manager,
    'Warehouse user email': STAFF_EMAILS.warehouse,
    'Courier user email': STAFF_EMAILS.courier,
    'Stock control user email': STAFF_EMAILS.stockControl,
  };
  if (name) fields.Name = name;
  if (price != null) fields.Price = Number(price);
  if (userId) fields.User = [userId];
  return fields;
}

/** Prefer linked User for Role (from User); fall back to staff email for known roles. */
async function resolveShopOrderUser(email, role) {
  let user = await findUserByEmail(email);
  if (user?.id) return { user, email: email || undefined };
  const fallbackEmail =
    role === 'manager'
      ? STAFF_EMAILS.manager
      : role === 'warehouse'
        ? STAFF_EMAILS.warehouse
        : role === 'stock-control'
          ? STAFF_EMAILS.stockControl
          : null;
  if (fallbackEmail && fallbackEmail !== email) {
    user = await findUserByEmail(fallbackEmail);
  }
  return {
    user,
    // Keep the real login email on the order when present so UI can map role.
    email: email || fallbackEmail || undefined,
  };
}

export async function createShopOrder({ goodsId, amount, email, role, price, name }) {
  if (!goodsId) throw new Error('goodsId required');
  const resolved = await resolveShopOrderUser(email, role);
  const fields = buildShopOrderFields({
    goodsId,
    amount,
    email: resolved.email,
    price,
    name,
    userId: resolved.user?.id,
  });

  // Do not write All_goods "Add to cart (manager)" — Softr automations on that
  // field create extra Order rows and dump unfinished lines onto Active Orders.

  const [created] = await createRecords(TABLES.Order, [fields]);
  try {
    await notifyShopOrder({
      role,
      lines: [
        {
          name: name || created?.Name || 'Item',
          amount: Number(amount) || 1,
          unit: '',
        },
      ],
    });
  } catch (err) {
    console.warn('[telegram] shop order notify skipped:', err?.message || err);
  }
  return created;
}

/** Create all cart lines in one Airtable batch so they share nearly identical created times. */
export async function createShopOrders({ lines, email, role }) {
  if (!Array.isArray(lines) || !lines.length) throw new Error('lines required');
  const resolved = await resolveShopOrderUser(email, role);
  const records = lines.map((line) => {
    if (!line?.goodsId) throw new Error('goodsId required');
    return buildShopOrderFields({
      goodsId: line.goodsId,
      amount: line.amount,
      email: resolved.email,
      price: line.price,
      name: line.name,
      userId: resolved.user?.id,
    });
  });

  const created = await createRecords(TABLES.Order, records);
  try {
    await notifyShopOrder({
      role,
      lines: lines.map((line) => ({
        name: line.name || 'Item',
        amount: Number(line.amount) || 1,
        unit: line.unit || '',
      })),
    });
  } catch (err) {
    console.warn('[telegram] shop orders notify skipped:', err?.message || err);
  }
  return created;
}

export async function writeoff({ department, recordId, amount, note, goodsId }) {
  const qty = Number(amount);
  if (!qty) throw new Error('amount required');

  if (department === 'main' || !department) {
    if (!goodsId && !recordId) throw new Error('goodsId required for main writeoff');
    const id = goodsId || recordId;
    const [updated] = await updateRecords(TABLES.All_goods, [
      {
        id,
        fields: {
          Writeoff: qty,
          'Writeoff note': note || '',
        },
      },
    ]);
    if (!automationsOn()) {
      try {
        await createRecords(TABLES.Logs_General, [
          {
            Name: [id],
            'Amount change': -qty,
            Reason: 'Writeoff',
            Note: note || '',
          },
        ]);
      } catch {
        /* optional */
      }
    }
    return updated;
  }

  const table = DEPT_STOCK_TABLE[department];
  if (!table) throw new Error(`Unknown department ${department}`);
  if (!recordId) throw new Error('recordId required');
  const [updated] = await updateRecords(table, [
    {
      id: recordId,
      fields: {
        Writeoff: qty,
        'Writeoff note': note || '',
      },
    },
  ]);

  if (!automationsOn()) {
    const logTable = DEPT_LOG_TABLE[department];
    if (logTable) {
      try {
        await createRecords(logTable, [
          {
            Amount: -Math.abs(qty),
            Note: note || 'Writeoff',
            Movement_type: 'Writeoff',
          },
        ]);
      } catch {
        try {
          await createRecords(TABLES.Logs_General, [
            {
              'Amount change': -qty,
              Reason: 'Writeoff',
              Note: `${department}: ${note || ''}`,
            },
          ]);
        } catch {
          /* optional */
        }
      }
    }
  }
  return updated;
}

export async function manualUpdate({ goodsId, amount, note }) {
  if (!goodsId) throw new Error('goodsId required');
  const qty = Number(amount);
  if (Number.isNaN(qty)) throw new Error('amount required');
  const [updated] = await updateRecords(TABLES.All_goods, [
    {
      id: goodsId,
      fields: {
        'Manual update': qty,
        Note: note || undefined,
      },
    },
  ]);
  if (!automationsOn()) {
    try {
      await createRecords(TABLES.Logs_General, [
        {
          Name: [goodsId],
          'Amount change': qty,
          Reason: 'Manual update',
          Note: note || '',
        },
      ]);
    } catch {
      /* optional */
    }
  }
  return updated;
}

export async function hotelConsumption({ recordId, amount }) {
  if (!recordId) throw new Error('recordId required');
  const qty = Number(amount);
  if (!qty) throw new Error('amount required');
  // Softr Hotel: edit consumption amount — Automations handle logs
  let updated;
  try {
    [updated] = await updateRecords(TABLES.Hotel, [
      { id: recordId, fields: { Consumption: qty } },
    ]);
  } catch {
    [updated] = await updateRecords(TABLES.Hotel, [
      {
        id: recordId,
        fields: {
          Writeoff: qty,
          'Writeoff note': `Consumption ${qty}`,
        },
      },
    ]);
  }
  if (!automationsOn()) {
    try {
      await createRecords(TABLES.Logs_Hotel, [
        {
          Amount: -Math.abs(qty),
          Note: 'Consumption',
          Movement_type: 'Consumption',
        },
      ]);
    } catch {
      try {
        await createRecords(TABLES.Logs_General, [
          {
            'Amount change': -qty,
            Reason: 'Consumption',
            Note: 'Hotel consumption',
          },
        ]);
      } catch {
        /* optional */
      }
    }
  }
  return updated;
}

export async function createGoods(fields = {}, image) {
  const payload = { ...fields };
  delete payload.Image;

  if (payload.Name != null) payload.Name = String(payload.Name).trim();
  if (payload.Unit != null) payload.Unit = String(payload.Unit).trim();
  if (payload.Note != null) payload.Note = String(payload.Note);
  if (payload['Product group'] != null) {
    const group = String(payload['Product group']).trim();
    if (group) payload['Product group'] = group;
    else delete payload['Product group'];
  }
  if (payload.Price != null && payload.Price !== '') {
    payload.Price = Number(payload.Price);
  } else {
    delete payload.Price;
  }
  if (payload['Max storage'] != null && payload['Max storage'] !== '') {
    payload['Max storage'] = Number(payload['Max storage']);
  } else {
    delete payload['Max storage'];
  }
  if (payload['Warehouse type'] != null) {
    const types = Array.isArray(payload['Warehouse type'])
      ? payload['Warehouse type']
      : String(payload['Warehouse type'])
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
    payload['Warehouse type'] = types;
  }

  if (!payload.Name) throw new Error('Name required');
  if (!payload.Unit) throw new Error('Unit required');
  if (!payload['Warehouse type']?.length) throw new Error('Warehouse type required');
  if (payload.Price == null || Number.isNaN(payload.Price)) throw new Error('Price required');
  if (payload['Max storage'] == null || Number.isNaN(payload['Max storage'])) {
    throw new Error('Max storage required');
  }

  const [created] = await createRecords(TABLES.All_goods, [payload]);

  if (image?.file && image?.filename && image?.contentType) {
    await uploadAttachment(TABLES.All_goods, created.id, 'Image', {
      filename: image.filename,
      contentType: image.contentType,
      file: image.file,
    });
    return getRecord(TABLES.All_goods, created.id);
  }

  return created;
}

export async function updateGoods({ goodsId, fields = {}, image } = {}) {
  if (!goodsId) throw new Error('goodsId required');

  const payload = { ...fields };
  delete payload.Image;

  if (payload.Name != null) payload.Name = String(payload.Name).trim();
  if (payload.Unit != null) payload.Unit = String(payload.Unit).trim();
  if (payload.Note != null) payload.Note = String(payload.Note);
  if (Object.prototype.hasOwnProperty.call(payload, 'Product group')) {
    const group = String(payload['Product group'] ?? '').trim();
    payload['Product group'] = group || null;
  }
  if (payload.Price != null && payload.Price !== '') {
    payload.Price = Number(payload.Price);
  }
  if (payload['Max storage'] != null && payload['Max storage'] !== '') {
    payload['Max storage'] = Number(payload['Max storage']);
  }
  if (payload['Warehouse type'] != null) {
    const types = Array.isArray(payload['Warehouse type'])
      ? payload['Warehouse type']
      : String(payload['Warehouse type'])
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
    payload['Warehouse type'] = types;
  }

  if (payload.Name !== undefined && !payload.Name) throw new Error('Name required');
  if (payload.Unit !== undefined && !payload.Unit) throw new Error('Unit required');
  if (payload['Warehouse type'] !== undefined && !payload['Warehouse type']?.length) {
    throw new Error('Warehouse type required');
  }
  if (payload.Price !== undefined && Number.isNaN(payload.Price)) throw new Error('Price required');
  if (payload['Max storage'] !== undefined && Number.isNaN(payload['Max storage'])) {
    throw new Error('Max storage required');
  }

  let updated = null;
  if (Object.keys(payload).length) {
    [updated] = await updateRecords(TABLES.All_goods, [{ id: goodsId, fields: payload }]);
  }

  if (image?.file && image?.filename && image?.contentType) {
    await uploadAttachment(TABLES.All_goods, goodsId, 'Image', {
      filename: image.filename,
      contentType: image.contentType,
      file: image.file,
    });
    return getRecord(TABLES.All_goods, goodsId);
  }

  return updated || getRecord(TABLES.All_goods, goodsId);
}

export async function deleteGoods({ goodsId }) {
  return deleteRecords(TABLES.All_goods, [goodsId]);
}

/** Create a Recipe record (sellable item or composition / sub-recipe shell). */
export async function createRecipe(fields = {}, image) {
  const payload = { ...fields };
  delete payload.Image;

  if (payload.Name != null) payload.Name = String(payload.Name).trim();
  if (payload.Unit != null) payload.Unit = String(payload.Unit).trim();
  if (payload['Recipe group'] != null) {
    const group = String(payload['Recipe group']).trim();
    if (group) payload['Recipe group'] = group;
    else delete payload['Recipe group'];
  }
  if (payload['Single/Multiple'] != null) {
    const kind = String(payload['Single/Multiple']).trim();
    if (kind) payload['Single/Multiple'] = kind;
    else delete payload['Single/Multiple'];
  }
  if (payload.Price != null && payload.Price !== '') {
    payload.Price = Number(payload.Price);
  } else {
    delete payload.Price;
  }

  if (!payload.Name) throw new Error('Name required');
  if (!payload.Unit) throw new Error('Unit required');
  if (!payload['Recipe group']) throw new Error('Recipe group required');
  if (!payload['Single/Multiple']) throw new Error('Single/Multiple required');
  if (payload.Price == null || Number.isNaN(payload.Price)) throw new Error('Price required');

  const [created] = await createRecords(TABLES.Recipe, [payload]);

  if (image?.file && image?.filename && image?.contentType) {
    await uploadAttachment(TABLES.Recipe, created.id, 'Image', {
      filename: image.filename,
      contentType: image.contentType,
      file: image.file,
    });
    return getRecord(TABLES.Recipe, created.id);
  }

  return created;
}

/** Kitchen/Bar sales: create Sales history Status=Created */
export async function addSalesDraft({ recipeId, quantity, email }) {
  if (!recipeId) throw new Error('recipeId required');
  const user = await findUserByEmail(email);
  const fields = {
    Recipe: [recipeId],
    Quantity: Number(quantity) || 1,
    Status: 'Created',
    'Email user': email || undefined,
  };
  if (user?.id) fields.User = [user.id];
  const [created] = await createRecords(TABLES.Sales_history, [fields]);
  return created;
}

export async function updateSalesDraft({ salesId, quantity }) {
  const [updated] = await updateRecords(TABLES.Sales_history, [
    { id: salesId, fields: { Quantity: Number(quantity) } },
  ]);
  return updated;
}

export async function deleteSalesDraft({ salesId }) {
  return deleteRecords(TABLES.Sales_history, [salesId]);
}

/**
 * Submit sales drafts (Status=Created) → mark Confirmed and debit selling-dept stock
 * from expanded BOM (ingredients + nested sub-recipes) via Logs_* Consumption.
 * Prefer explicit saleIds from the UI cart so Kitchen/Bar don't confirm each other's drafts.
 */
export async function salesSubmit({ email, warehouseType, saleIds }) {
  const all = await listRecords(TABLES.Sales_history, { maxRecords: 200 });
  const idSet = Array.isArray(saleIds) && saleIds.length
    ? new Set(saleIds.map(String))
    : null;
  const drafts = all.filter((r) => {
    if (r.Status !== 'Created') return false;
    if (idSet) return idSet.has(String(r.id));
    if (email) {
      const em = String(email).toLowerCase();
      const field = String(r['Email user'] || '').toLowerCase();
      const fromUser = Array.isArray(r['Email (from User)'])
        ? r['Email (from User)'].map((x) => String(x).toLowerCase())
        : [];
      if (field && !field.includes(em) && !fromUser.some((x) => x.includes(em))) {
        return false;
      }
    }
    if (warehouseType) {
      const wt = r['Warehouse type'];
      const list = Array.isArray(wt) ? wt : wt ? [wt] : [];
      if (list.length) {
        const want = String(warehouseType).toLowerCase();
        const hit = list.some((x) => String(x).toLowerCase().includes(want));
        // Bar may sell Kitchen recipes — allow Kitchen types when confirming Bar
        if (!hit && want === 'bar') {
          return list.some((x) => String(x).toLowerCase().includes('kitchen'));
        }
        if (!hit) return false;
      }
    }
    return true;
  });

  if (!drafts.length) {
    throw new Error('No draft sales to confirm');
  }

  const updated = await updateRecords(
    TABLES.Sales_history,
    drafts.map((d) => ({ id: d.id, fields: { Status: 'Confirmed' } })),
  );

  // Always debit selling department stock from BOM (same pattern as WH Accept).
  // Do not create legacy Cart Consumption lines — those skipped sub-recipes and
  // could double-fire with Airtable automations.
  if (automationsOn()) {
    console.warn(
      '[workflow] salesSubmit: writing Logs_* Consumption in-app; disable any Airtable automation that also consumes on Sales Confirmed',
    );
  }
  const consumption = await applySalesConsumptionSideEffects(drafts, {
    warehouseType,
    email,
  });

  return { updated, cartLines: [], consumption, automations: automationsOn() };
}

/** Slim field set for BOM list reads (skip heavy lookups / formulas). */
const RECIPE_INGREDIENT_FIELDS = [
  'Recipe',
  'Amount',
  'Amount subreceipt',
  'Product type',
  'Ingredient',
  'Subrecept',
  'Unit',
  'Unit (from Subrecept)',
  'Id',
  'RecordID (from Recipe)',
];

/**
 * Fetch Recipe_Ingredients by record IDs in one (or few) filtered list calls.
 * Avoids N+1 getRecord and avoids scanning the whole BOM table.
 */
async function listRecipeIngredientsByIds(ids) {
  const unique = [...new Set((ids || []).map(String).filter(Boolean))];
  if (!unique.length) return [];

  const out = [];
  const chunkSize = 40;
  for (let i = 0; i < unique.length; i += chunkSize) {
    const chunk = unique.slice(i, i + chunkSize);
    const formula = `OR(${chunk.map((id) => `RECORD_ID()='${id}'`).join(',')})`;
    const rows = await listAllRecords(TABLES.Recipe_Ingredients, {
      maxRecords: chunk.length,
      filterByFormula: formula,
      fields: RECIPE_INGREDIENT_FIELDS,
      pageDelayMs: 40,
    });
    out.push(...rows);
  }

  // Preserve linked-field order when possible
  const byId = new Map(out.map((r) => [r.id, r]));
  return unique.map((id) => byId.get(id)).filter(Boolean);
}

/**
 * Load BOM lines for a recipe.
 * Prefer linked Receip_Ingredients IDs from the parent Recipe (fast path).
 * Fallback: filter by RecordID lookup — never scan the full table.
 */
export async function getRecipeIngredients(recipeId, linkedIds) {
  if (!recipeId) throw new Error('recipeId required');

  const fromLinks = Array.isArray(linkedIds)
    ? linkedIds.map(String).filter(Boolean)
    : [];
  if (fromLinks.length) {
    return listRecipeIngredientsByIds(fromLinks);
  }

  try {
    // RecordID (from Recipe) is a lookup of the linked recipe's record id — reliable vs FIND on {Recipe} names
    const filtered = await listAllRecords(TABLES.Recipe_Ingredients, {
      maxRecords: 200,
      filterByFormula: `FIND('${recipeId}', ARRAYJOIN({RecordID (from Recipe)}))`,
      fields: RECIPE_INGREDIENT_FIELDS,
      pageDelayMs: 40,
    });
    if (filtered.length) return filtered;
  } catch {
    /* try alternate formula */
  }

  try {
    const filtered = await listAllRecords(TABLES.Recipe_Ingredients, {
      maxRecords: 200,
      filterByFormula: `FIND('${recipeId}', ARRAYJOIN({Recipe}))`,
      fields: RECIPE_INGREDIENT_FIELDS,
      pageDelayMs: 40,
    });
    return filtered;
  } catch {
    return [];
  }
}

const PRODUCT_TYPE_INGREDIENT = 'Ingredient';
const PRODUCT_TYPE_SUB = 'Sub recipe';

/** Default bar mix-batch yield when Recipe.Note has no Yield:… (Excel batches are 100 cl). */
const DEFAULT_SUB_YIELD_ML = 1000;

function normalizeProductType(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (raw === 'sub recipe' || raw === 'subrecept' || raw === 'sub-recipe') {
    return PRODUCT_TYPE_SUB;
  }
  return PRODUCT_TYPE_INGREDIENT;
}

function parseRecipeYieldMl(recipe) {
  const note = String(recipe?.Note || '');
  const m = note.match(/yield\s*[:=]?\s*([\d.,]+)\s*(ml|cl|l)?/i);
  if (m) {
    let n = Number(String(m[1]).replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0) return DEFAULT_SUB_YIELD_ML;
    const u = String(m[2] || 'ml').toLowerCase();
    if (u === 'cl') n *= 10;
    if (u === 'l') n *= 1000;
    return n;
  }
  return DEFAULT_SUB_YIELD_ML;
}

function mergeGoodsAmounts(rows) {
  const map = new Map();
  for (const row of rows) {
    if (!row?.goodsId || !row.amount) continue;
    map.set(row.goodsId, (map.get(row.goodsId) || 0) + row.amount);
  }
  return [...map.entries()].map(([goodsId, amount]) => ({ goodsId, amount }));
}

/**
 * Expand a recipe BOM into leaf All_goods lines (amounts already × portions sold).
 * Sub-recipe pours use Amount subreceipt (ml) vs batch yield (default 1000 ml / 100 cl).
 */
export async function expandRecipeBomToGoods(recipeId, multiplier = 1, depth = 0, linkedIds) {
  if (!recipeId) return [];
  if (depth > 6) {
    console.warn(`[workflow] BOM expand depth exceeded for ${recipeId}`);
    return [];
  }

  let recipe = null;
  try {
    recipe = await getRecord(TABLES.Recipe, recipeId);
  } catch {
    recipe = null;
  }

  const lines = await getRecipeIngredients(
    recipeId,
    linkedIds || recipe?.Receip_Ingredients || recipe?.['Receip_Ingredients'],
  );
  const out = [];

  for (const line of lines) {
    const isSub =
      normalizeProductType(line['Product type']) === PRODUCT_TYPE_SUB ||
      (Array.isArray(line.Subrecept) && line.Subrecept.length > 0);

    if (isSub) {
      const subId = firstLinkedId(line.Subrecept);
      const pourMl = Number(line['Amount subreceipt']) || 0;
      if (!subId || pourMl <= 0) continue;
      let subRecipe = null;
      try {
        subRecipe = await getRecord(TABLES.Recipe, subId);
      } catch {
        continue;
      }
      const yieldMl = parseRecipeYieldMl(subRecipe);
      const scale = (pourMl / yieldMl) * multiplier;
      if (!scale) continue;
      const nested = await expandRecipeBomToGoods(
        subId,
        scale,
        depth + 1,
        subRecipe?.Receip_Ingredients,
      );
      out.push(...nested);
      continue;
    }

    const goodsId = firstLinkedId(line.Ingredient);
    const amount = (Number(line.Amount) || 0) * multiplier;
    if (!goodsId || !amount) continue;
    out.push({ goodsId, amount });
  }

  return mergeGoodsAmounts(out);
}

/**
 * Debit selling-department stock for confirmed sales.
 * Logs_*.Amount is signed (Consumption negative) because dept qty is SUM(Amount).
 */
async function applySalesConsumptionSideEffects(drafts, { warehouseType, email } = {}) {
  const fallbackDept = normalizeDeptKey(warehouseType);
  const consumed = [];
  const errors = [];

  for (const sale of drafts) {
    const recipeIds = Array.isArray(sale.Recipe) ? sale.Recipe : [];
    if (!recipeIds.length) {
      errors.push({ saleId: sale.id, error: 'no recipe' });
      continue;
    }

    const saleWt = Array.isArray(sale['Warehouse type'])
      ? sale['Warehouse type'][0]
      : sale['Warehouse type'];
    // Stock leaves the department that sold (UI warehouseType), not the recipe's home WH.
    const dept = fallbackDept || normalizeDeptKey(saleWt);
    if (!dept || !DEPT_LOG_TABLE[dept] || !DEPT_LOG_STOCK_LINK[dept]) {
      errors.push({ saleId: sale.id, error: `unknown dept for ${warehouseType || saleWt}` });
      continue;
    }

    const qty = Number(sale.Quantity) || 1;
    let goodsLines = [];
    try {
      goodsLines = await expandRecipeBomToGoods(recipeIds[0], qty);
    } catch (err) {
      errors.push({ saleId: sale.id, error: err?.message || String(err) });
      continue;
    }

    if (!goodsLines.length) {
      errors.push({ saleId: sale.id, error: 'empty BOM after expand' });
      continue;
    }

    const logTable = DEPT_LOG_TABLE[dept];
    const stockLinkField = DEPT_LOG_STOCK_LINK[dept];

    for (const { goodsId, amount } of goodsLines) {
      const debit = Math.round(Math.abs(Number(amount) || 0) * 1e6) / 1e6;
      if (!goodsId || !debit) continue;
      try {
        const stockRow = await ensureDeptStockRow(dept, goodsId);
        const fields = {
          [stockLinkField]: [stockRow.id],
          Amount: -debit,
          Movement_type: 'Consumption',
          Note: `Sale ${sale.id} ×${qty}`,
        };
        if (email) fields['Email user'] = email;
        await createRecords(logTable, [fields]);
        consumed.push({ saleId: sale.id, goodsId, amount: debit, dept });
      } catch (err) {
        console.warn(
          `[workflow] sales consumption log failed (${dept}/${goodsId}):`,
          err?.message || err,
        );
        errors.push({ saleId: sale.id, goodsId, error: err?.message || String(err) });
      }
    }
  }

  return { consumed, errors };
}

/** Create a Recipe_Ingredients BOM line (Ingredient or Sub recipe). */
export async function createRecipeIngredient({
  recipeId,
  productType,
  goodsId,
  subRecipeId,
  amount,
} = {}) {
  if (!recipeId) throw new Error('recipeId required');
  const type = normalizeProductType(productType);
  const amt = Number(amount);
  if (!amt || Number.isNaN(amt) || amt <= 0) throw new Error('amount required');

  const fields = {
    Recipe: [recipeId],
    'Product type': type,
  };

  if (type === PRODUCT_TYPE_SUB) {
    if (!subRecipeId) throw new Error('subRecipeId required');
    if (subRecipeId === recipeId) throw new Error('Cannot add a recipe as its own sub-recipe');
    fields.Subrecept = [subRecipeId];
    fields['Amount subreceipt'] = amt;
  } else {
    if (!goodsId) throw new Error('goodsId required');
    fields.Ingredient = [goodsId];
    fields.Amount = amt;
  }

  const [created] = await createRecords(TABLES.Recipe_Ingredients, [fields]);
  return created;
}

/** Update amount and/or linked Ingredient / Subrecept on a BOM line. */
export async function updateRecipeIngredient({
  lineId,
  productType,
  goodsId,
  subRecipeId,
  amount,
} = {}) {
  if (!lineId) throw new Error('lineId required');

  const existing = await getRecord(TABLES.Recipe_Ingredients, lineId);
  const inferredType =
    productType != null
      ? normalizeProductType(productType)
      : Array.isArray(existing.Subrecept) && existing.Subrecept.length
        ? PRODUCT_TYPE_SUB
        : normalizeProductType(existing['Product type']);

  const fields = { 'Product type': inferredType };

  if (amount != null && amount !== '') {
    const amt = Number(amount);
    if (!amt || Number.isNaN(amt) || amt <= 0) throw new Error('amount required');
    if (inferredType === PRODUCT_TYPE_SUB) fields['Amount subreceipt'] = amt;
    else fields.Amount = amt;
  }

  if (inferredType === PRODUCT_TYPE_SUB) {
    if (subRecipeId) {
      const parentIds = Array.isArray(existing.Recipe) ? existing.Recipe : [];
      if (parentIds.includes(subRecipeId)) {
        throw new Error('Cannot add a recipe as its own sub-recipe');
      }
      fields.Subrecept = [subRecipeId];
    }
    // Switching Ingredient → Sub recipe: clear goods link / amount
    if (productType != null || subRecipeId) {
      fields.Ingredient = null;
      fields.Amount = null;
    }
  } else {
    if (goodsId) fields.Ingredient = [goodsId];
    if (productType != null || goodsId) {
      fields.Subrecept = null;
      fields['Amount subreceipt'] = null;
    }
  }

  const [updated] = await updateRecords(TABLES.Recipe_Ingredients, [{ id: lineId, fields }]);
  return updated;
}

export async function deleteRecipeIngredient({ lineId } = {}) {
  if (!lineId) throw new Error('lineId required');
  return deleteRecords(TABLES.Recipe_Ingredients, [lineId]);
}

/** Update Recipe header fields (name, price, unit, group, kind, image). */
export async function updateRecipe({ recipeId, fields = {}, image } = {}) {
  if (!recipeId) throw new Error('recipeId required');

  const payload = { ...fields };
  delete payload.Image;

  if (payload.Name != null) payload.Name = String(payload.Name).trim();
  if (payload.Unit != null) payload.Unit = String(payload.Unit).trim();
  if (payload['Recipe group'] != null) {
    const group = String(payload['Recipe group']).trim();
    if (group) payload['Recipe group'] = group;
    else delete payload['Recipe group'];
  }
  if (payload['Single/Multiple'] != null) {
    const kind = String(payload['Single/Multiple']).trim();
    if (kind) payload['Single/Multiple'] = kind;
    else delete payload['Single/Multiple'];
  }
  if (payload.Price != null && payload.Price !== '') {
    payload.Price = Number(payload.Price);
  } else if (Object.prototype.hasOwnProperty.call(payload, 'Price')) {
    delete payload.Price;
  }

  if (payload.Name !== undefined && !payload.Name) throw new Error('Name required');
  if (payload.Unit !== undefined && !payload.Unit) throw new Error('Unit required');
  if (payload['Recipe group'] !== undefined && !payload['Recipe group']) {
    throw new Error('Recipe group required');
  }
  if (payload['Single/Multiple'] !== undefined && !payload['Single/Multiple']) {
    throw new Error('Single/Multiple required');
  }
  if (payload.Price !== undefined && Number.isNaN(payload.Price)) throw new Error('Price required');

  let updated = null;
  if (Object.keys(payload).length) {
    [updated] = await updateRecords(TABLES.Recipe, [{ id: recipeId, fields: payload }]);
  }

  if (image?.file && image?.filename && image?.contentType) {
    await uploadAttachment(TABLES.Recipe, recipeId, 'Image', {
      filename: image.filename,
      contentType: image.contentType,
      file: image.file,
    });
    return getRecord(TABLES.Recipe, recipeId);
  }

  return updated || getRecord(TABLES.Recipe, recipeId);
}

/** Aliases used by /api/workflow routes */
export const updateCartLine = updateCartAmount;
export const aggregate = aggregateCart;
export const decline = declineCart;
export async function orderStatus(body) {
  if (body?.receiveAll) {
    const orders = await receiveAllOrders(body);
    return { orders, status: 'Received' };
  }
  const updated = await setOrderStatus(body);
  const orders = Array.isArray(updated) ? updated : updated ? [updated] : [];
  return { orders, status: body?.status };
}
export const consumption = hotelConsumption;

export { ORDER_FROM_MW, DEPT_STOCK_TABLE, getRecord };
