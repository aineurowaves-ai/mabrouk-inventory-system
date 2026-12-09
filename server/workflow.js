/**
 * Airtable mutations for Mabrouk UI.
 * When AIRTABLE_AUTOMATIONS=true: only Softr-style trigger fields —
 * Automations own logs / stock / BOM side-effects (no double work).
 */
import {
  TABLES,
  createRecords,
  updateRecords,
  deleteRecords,
  listRecords,
  listAllRecords,
  getRecord,
} from './airtable.js';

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

const DEPT_CART_FIELD = {
  kitchen: 'Add to cart (kitchen)',
  bar: 'Add to cart (bar)',
  hotel: 'Add to cart (hotel)',
  office: 'Add to cart (office)',
  manager: 'Add to cart (manager)',
  cafe: 'Add to cart (kitchen)',
  spa: 'Add to cart (hotel)',
  warehouse: 'Add to cart (manager)',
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

/** Pre-Cart: Order from MW empty */
export async function listPreCart({ email } = {}) {
  const all = await listRecords(TABLES.Cart, { maxRecords: 200 });
  return all.filter((r) => {
    if (r['Order from MW']) return false;
    if (email && String(r['Email user'] || '').toLowerCase() !== String(email).toLowerCase()) {
      return false;
    }
    return true;
  });
}

export async function listCartByOrderFromMw({ email, values } = {}) {
  const want = Array.isArray(values) ? values : values ? [values] : [];
  const all = await listRecords(TABLES.Cart, { maxRecords: 200 });
  return all.filter((r) => {
    if (want.length && !want.includes(r['Order from MW'])) return false;
    if (!email) return true;
    const em = String(email).toLowerCase();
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
export async function addToCart({ goodsId, amount, email, role, roleId, userId, department }) {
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

  // Soft mirror Softr "Add to cart (dept)" number on All_goods
  const cartField = DEPT_CART_FIELD[department] || DEPT_CART_FIELD[role] || DEPT_CART_FIELD[roleId];
  if (cartField) {
    try {
      await updateRecords(TABLES.All_goods, [
        {
          id: goodsId,
          fields: {
            [cartField]: qty,
            'Ordered by': email || undefined,
            ...(user?.id ? { User: [user.id] } : {}),
          },
        },
      ]);
    } catch {
      // Non-fatal if field rejected
    }
  }

  const [created] = await createRecords(TABLES.Cart, [fields]);
  return created;
}

/** Pre-Cart bulk: set Order from MW = Ordered from WH */
export async function orderFromWh({ cartIds, email }) {
  if (!Array.isArray(cartIds) || !cartIds.length) throw new Error('cartIds required');
  const updates = cartIds.map((id) => ({
    id,
    fields: {
      'Order from MW': ORDER_FROM_MW.ORDERED,
      'To order': true,
      ...cartStaffFields(email),
    },
  }));
  return updateRecords(TABLES.Cart, updates);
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

/** Accept all → Move to requester WH step */
export async function acceptAll({ cartIds }) {
  if (!Array.isArray(cartIds) || !cartIds.length) {
    const all = await listRecords(TABLES.Cart, { maxRecords: 200 });
    cartIds = all
      .filter((r) => r['Order from MW'] === ORDER_FROM_MW.ORDERED && !r['Move to requester WH'])
      .map((r) => r.id);
  }
  if (!cartIds.length) return [];
  return updateRecords(
    TABLES.Cart,
    cartIds.map((id) => ({
      id,
      fields: {
        'Order from MW': ORDER_FROM_MW.MOVE,
        'Move to requester WH': true,
      },
    })),
  );
}

export async function moveToRequester({ cartIds }) {
  if (!Array.isArray(cartIds) || !cartIds.length) throw new Error('cartIds required');
  return updateRecords(
    TABLES.Cart,
    cartIds.map((id) => ({
      id,
      fields: {
        'Order from MW': ORDER_FROM_MW.MOVE,
        'Move to requester WH': true,
      },
    })),
  );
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

/** Dept confirms receive from main WH */
export async function receiveFromWh({ cartIds, department }) {
  if (!Array.isArray(cartIds) || !cartIds.length) throw new Error('cartIds required');
  const updated = await updateRecords(
    TABLES.Cart,
    cartIds.map((id) => ({
      id,
      fields: {
        'Order from MW': ORDER_FROM_MW.RECEIVED,
        'Move to requester WH': false,
      },
    })),
  );

  // Softr trigger on dept stock: Get from main WH (Automations then update amount/logs)
  const deptTable = DEPT_STOCK_TABLE[department];
  if (deptTable) {
    for (const line of updated) {
      const ingredientIds = Array.isArray(line.Ingredient) ? line.Ingredient : [];
      const qty = Number(line.Amount) || 0;
      if (!ingredientIds.length || !qty) continue;
      try {
        const stock = await listAllRecords(deptTable, { maxRecords: 500 });
        const match = stock.find((s) => {
          const names = Array.isArray(s.Name) ? s.Name : [];
          return names.includes(ingredientIds[0]);
        });
        if (match) {
          const fields = { 'Get from main WH': qty };
          // Some tables use Get from WH_main
          try {
            await updateRecords(deptTable, [{ id: match.id, fields }]);
          } catch {
            await updateRecords(deptTable, [
              { id: match.id, fields: { 'Get from WH_main': qty } },
            ]).catch(() => {});
          }
        }
      } catch {
        /* optional */
      }
    }
  }

  // Manual Logs_General only when Automations are OFF
  if (!automationsOn()) {
    try {
      const deptLabel = department
        ? department.charAt(0).toUpperCase() + department.slice(1)
        : '';
      const reasonMap = {
        Bar: 'Moved to Bar',
        Kitchen: 'Moved to Kitchen',
        Hotel: 'Moved to Hotel',
        Office: 'Moved to Office',
        Cafe: 'Moved to Cafe',
        Spa: 'Moved to Spa',
      };
      await createRecords(TABLES.Logs_General, [
        {
          'Amount change': updated.reduce((s, r) => s + (Number(r.Amount) || 0), 0),
          Reason: reasonMap[deptLabel] || 'Order',
          Note: `Received from WH: ${cartIds.join(', ')}`,
        },
      ]);
    } catch {
      /* optional */
    }
  }

  return updated;
}

export async function setOrderStatus({ orderId, status, amount, price }) {
  if (!orderId) throw new Error('orderId required');
  const fields = {};
  if (status) fields.Status = status;
  if (amount != null) fields.Amount = Number(amount);
  if (price != null) fields.Price = Number(price);
  const [updated] = await updateRecords(TABLES.Order, [{ id: orderId, fields }]);
  return updated;
}

export async function receiveAllOrders({ orderIds, email, role }) {
  let ids = orderIds;
  if (!Array.isArray(ids) || !ids.length) {
    const all = await listRecords(TABLES.Order, { maxRecords: 200 });
    ids = all
      .filter((o) => o.Status !== 'Received' && o.Status !== 'Not delivered')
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

export async function createShopOrder({ goodsId, amount, email, role, price, name }) {
  if (!goodsId) throw new Error('goodsId required');
  const user = await findUserByEmail(email);
  const fields = {
    Product: [goodsId],
    Amount: Number(amount) || 1,
    Status: 'To order',
    'Email user': email || undefined,
    'Manager email': STAFF_EMAILS.manager,
    'Warehouse user email': STAFF_EMAILS.warehouse,
    'Courier user email': STAFF_EMAILS.courier,
    'Stock control user email': STAFF_EMAILS.stockControl,
  };
  if (name) fields.Name = name;
  if (price != null) fields.Price = Number(price);
  if (user?.id) fields.User = [user.id];

  // Manager/WH shopping also sets Add to cart? via manager field
  if (role === 'manager' || role === 'warehouse') {
    try {
      await updateRecords(TABLES.All_goods, [
        {
          id: goodsId,
          fields: {
            'Add to cart (manager)': Number(amount) || 1,
            ...(user?.id ? { User: [user.id] } : {}),
          },
        },
      ]);
    } catch {
      /* optional */
    }
  }

  const [created] = await createRecords(TABLES.Order, [fields]);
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
            Amount: qty,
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
          Amount: qty,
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

export async function createGoods(fields) {
  const [created] = await createRecords(TABLES.All_goods, [fields]);
  return created;
}

export async function updateGoods({ goodsId, fields }) {
  const [updated] = await updateRecords(TABLES.All_goods, [{ id: goodsId, fields }]);
  return updated;
}

export async function deleteGoods({ goodsId }) {
  return deleteRecords(TABLES.All_goods, [goodsId]);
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
 * Submit sales drafts (Status=Created) → mark Submitted and create Cart consumption lines from BOM.
 */
export async function salesSubmit({ email, warehouseType }) {
  const all = await listRecords(TABLES.Sales_history, { maxRecords: 200 });
  const drafts = all.filter((r) => {
    if (r.Status !== 'Created') return false;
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
      // If recipe has warehouse types, prefer match; if none match any Created rows for this user, still allow
      if (list.length) {
        const hit = list.some((x) =>
          String(x).toLowerCase().includes(String(warehouseType).toLowerCase()),
        );
        if (!hit) {
          // keep row — Softr Bar filter includes Kitchen too; don't drop user drafts
        }
      }
    }
    return true;
  });

  if (!drafts.length) return { updated: [], cartLines: [] };

  // Softr Submit → Status Confirmed (Automations / Make then consume BOM)
  const updated = await updateRecords(
    TABLES.Sales_history,
    drafts.map((d) => ({ id: d.id, fields: { Status: 'Confirmed' } })),
  );

  const cartLines = [];
  if (!automationsOn()) {
    for (const sale of drafts) {
      const recipeIds = Array.isArray(sale.Recipe) ? sale.Recipe : [];
      if (!recipeIds.length) continue;
      const qty = Number(sale.Quantity) || 1;
      let ingredients = [];
      try {
        ingredients = await getRecipeIngredients(recipeIds[0]);
      } catch {
        ingredients = [];
      }
      for (const ing of ingredients) {
        const ingredientIds = Array.isArray(ing.Ingredient) ? ing.Ingredient : [];
        if (!ingredientIds.length) continue;
        const amount = (Number(ing.Amount) || 0) * qty;
        if (!amount) continue;
        try {
          const [line] = await createRecords(TABLES.Cart, [
            {
              Ingredient: [ingredientIds[0]],
              Amount: amount,
              Consumption: true,
              'Order from MW': ORDER_FROM_MW.ORDERED,
              ...cartStaffFields(email),
              ...(Array.isArray(sale.User) && sale.User[0] ? { User: [sale.User[0]] } : {}),
              'Sales history': [sale.id],
            },
          ]);
          cartLines.push(line);
        } catch {
          /* skip bad BOM lines */
        }
      }
    }
  }

  return { updated, cartLines, automations: automationsOn() };
}

export async function getRecipeIngredients(recipeId) {
  if (!recipeId) throw new Error('recipeId required');
  try {
    const filtered = await listAllRecords(TABLES.Recipe_Ingredients, {
      maxRecords: 200,
      filterByFormula: `FIND('${recipeId}', ARRAYJOIN({Recipe}))`,
    });
    if (filtered.length) return filtered;
  } catch {
    /* fall through */
  }
  const all = await listAllRecords(TABLES.Recipe_Ingredients, { maxRecords: 800 });
  return all.filter((r) => Array.isArray(r.Recipe) && r.Recipe.includes(recipeId));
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
  const order = await setOrderStatus(body);
  return { orders: order ? [order] : [], status: body?.status };
}
export const consumption = hotelConsumption;

export { ORDER_FROM_MW, DEPT_STOCK_TABLE, getRecord };
