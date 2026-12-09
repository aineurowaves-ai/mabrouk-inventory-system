import dotenv from 'dotenv';

dotenv.config();

const token = process.env.AIRTABLE_TOKEN;
const baseId = process.env.AIRTABLE_BASE_ID;

if (!token || !baseId) {
  throw new Error('Missing AIRTABLE_TOKEN or AIRTABLE_BASE_ID in .env');
}

export const BASE_ID = baseId;
export const TOKEN = token;

/** Original Softr live base — do not point the app here by mistake */
export const PROD_BASE_ID = 'appK7KQ2SGJNYFYIk';
/** Active working copy (Automations ON) */
export const SANDBOX_BASE_ID = 'appBSSw0v1KidldJu';
/** Retired copies — do not use */
export const RETIRED_BASE_IDS = ['appEVCXhJrZIllpm5'];


/** Known tables in the Softr/Airtable Project base */
export const TABLES = {
  Recipe: 'Recipe',
  All_goods: 'All_goods',
  Recipe_Ingredients: 'Recipe_Ingredients',
  Sales_history: 'Sales history',
  Cart: 'Cart',
  Order: 'Order',
  User: 'User',
  Bar: 'Bar',
  Kitchen: 'Kitchen',
  Hotel: 'Hotel',
  Office: 'Office',
  Cafe: 'Cafe',
  Spa: 'Spa',
  Logs_General: 'Logs_General',
  Logs_Bar: 'Logs_Bar',
  Logs_Kitchen: 'Logs_Kitchen',
  Logs_Hotel: 'Logs_Hotel',
  Logs_Office: 'Logs_Office',
  Logs_Cafe: 'Logs_Cafe',
  Logs_Spa: 'Logs_Spa',
};

function flattenFields(fields) {
  const out = {};
  for (const [key, value] of Object.entries(fields ?? {})) {
    if (Array.isArray(value) && value.length && typeof value[0] === 'object' && value[0]?.url) {
      out[key] = value.map((a) => ({ url: a.url, filename: a.filename }));
    } else {
      out[key] = value;
    }
  }
  return out;
}

export function mapRecord(record) {
  return {
    id: record.id,
    // Native Airtable createdTime is always a full ISO datetime (unlike some
    // createdTime *fields* configured to return date-only).
    createdTime: record.createdTime || undefined,
    ...flattenFields(record.fields),
  };
}

async function sleep(ms) {
  await new Promise((r) => setTimeout(r, ms));
}

function isReadOnly() {
  return String(process.env.AIRTABLE_READ_ONLY ?? 'true').toLowerCase() !== 'false';
}

/** Hard guard: refuse mutations against prod Softr base or when READ_ONLY. */
export function assertWritable() {
  if (BASE_ID === PROD_BASE_ID) {
    throw new Error('Refusing write: AIRTABLE_BASE_ID is Softr production. Use sandbox copy only.');
  }
  if (isReadOnly()) {
    throw new Error('Airtable is in READ_ONLY mode. Set AIRTABLE_READ_ONLY=false for sandbox writes.');
  }
}

/**
 * Native fetch pagination — more reliable than airtable SDK .all()
 * @param {{ offset?: string, pageSize?: number, filterByFormula?: string, fields?: string[] }} opts
 */
async function fetchTablePage(tableName, { offset, pageSize = 100, filterByFormula, fields } = {}) {
  const params = new URLSearchParams();
  params.set('pageSize', String(pageSize));
  if (offset) params.set('offset', offset);
  if (filterByFormula) params.set('filterByFormula', filterByFormula);
  if (Array.isArray(fields)) {
    for (const f of fields) params.append('fields[]', f);
  }

  const url = `https://api.airtable.com/v0/${BASE_ID}/${encodeURIComponent(tableName)}?${params}`;

  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${TOKEN}` },
    });

    if (res.status === 429) {
      await sleep(1000 * (attempt + 1));
      continue;
    }

    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = body?.error?.message || body?.error || `Airtable ${res.status}`;
      throw new Error(String(msg));
    }

    return {
      records: Array.isArray(body?.records) ? body.records : [],
      offset: body?.offset,
    };
  }

  throw new Error(`Airtable rate limit: failed to read ${tableName}`);
}

export async function listRecords(tableName, { maxRecords = 100, filterByFormula, fields } = {}) {
  const page = await fetchTablePage(tableName, {
    pageSize: Math.min(maxRecords, 100),
    filterByFormula,
    fields,
  });
  return page.records.slice(0, maxRecords).map(mapRecord);
}

export async function listAllRecords(
  tableName,
  { pageSize = 100, filterByFormula, maxRecords, fields, pageDelayMs = 60 } = {},
) {
  const all = [];
  let offset;
  do {
    const page = await fetchTablePage(tableName, { offset, pageSize, filterByFormula, fields });
    all.push(...page.records);
    offset = page.offset;
    if (maxRecords && all.length >= maxRecords) break;
    // Stay under ~5 req/s; 60ms is enough when few parallel callers
    if (offset) await sleep(pageDelayMs);
  } while (offset);

  const mapped = all.map(mapRecord);
  return maxRecords ? mapped.slice(0, maxRecords) : mapped;
}

export async function getMetaTables() {
  const res = await fetch(`https://api.airtable.com/v0/meta/bases/${BASE_ID}/tables`, {
    headers: { Authorization: `Bearer ${TOKEN}` },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Meta API ${res.status}: ${text}`);
  }
  const data = await res.json();
  return data.tables.map((t) => ({
    id: t.id,
    name: t.name,
    fields: t.fields.map((f) => ({ name: f.name, type: f.type })),
  }));
}

export async function getRecord(tableName, recordId) {
  const url = `https://api.airtable.com/v0/${BASE_ID}/${encodeURIComponent(tableName)}/${recordId}`;
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${TOKEN}` },
    });
    if (res.status === 429) {
      await sleep(1000 * (attempt + 1));
      continue;
    }
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = body?.error?.message || body?.error || `Airtable ${res.status}`;
      throw new Error(String(msg));
    }
    return mapRecord(body);
  }
  throw new Error(`Airtable rate limit: failed to get ${tableName}/${recordId}`);
}

async function mutateTable(tableName, method, body) {
  assertWritable();
  const url = `https://api.airtable.com/v0/${BASE_ID}/${encodeURIComponent(tableName)}`;
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (res.status === 429) {
      await sleep(1000 * (attempt + 1));
      continue;
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.message || data?.error || `Airtable ${method} ${res.status}`;
      throw new Error(String(msg));
    }
    return data;
  }
  throw new Error(`Airtable rate limit: failed to ${method} ${tableName}`);
}

/**
 * Create records in batches of ≤10.
 * Accepts either raw field objects OR `{ fields }` wrappers.
 */
export async function createRecords(tableName, records) {
  const created = [];
  for (let i = 0; i < records.length; i += 10) {
    const chunk = records.slice(i, i + 10).map((row) => {
      if (row && typeof row === 'object' && row.fields && !row.id) {
        return { fields: row.fields };
      }
      return { fields: row };
    });
    const data = await mutateTable(tableName, 'POST', { records: chunk, typecast: true });
    created.push(...(data.records || []).map(mapRecord));
    if (i + 10 < records.length) await sleep(220);
  }
  return created;
}

/** Update records in batches of ≤10 — each item: { id, fields } */
export async function updateRecords(tableName, updates) {
  const updated = [];
  for (let i = 0; i < updates.length; i += 10) {
    const chunk = updates.slice(i, i + 10).map(({ id, fields }) => ({ id, fields }));
    const data = await mutateTable(tableName, 'PATCH', { records: chunk, typecast: true });
    updated.push(...(data.records || []).map(mapRecord));
    if (i + 10 < updates.length) await sleep(220);
  }
  return updated;
}

/** Delete records in batches of ≤10 */
export async function deleteRecords(tableName, ids) {
  const deleted = [];
  for (let i = 0; i < ids.length; i += 10) {
    const chunk = ids.slice(i, i + 10);
    const params = new URLSearchParams();
    chunk.forEach((id) => params.append('records[]', id));
    const url = `https://api.airtable.com/v0/${BASE_ID}/${encodeURIComponent(tableName)}?${params}`;

    assertWritable();
    for (let attempt = 0; attempt < 5; attempt++) {
      const res = await fetch(url, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${TOKEN}` },
      });
      if (res.status === 429) {
        await sleep(1000 * (attempt + 1));
        continue;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data?.error?.message || data?.error || `Airtable DELETE ${res.status}`;
        throw new Error(String(msg));
      }
      deleted.push(...(data.records || []));
      break;
    }
    if (i + 10 < ids.length) await sleep(220);
  }
  return deleted;
}

export async function findUserByEmail(email) {
  if (!email) return null;
  const safe = String(email).replace(/"/g, '\\"');
  const rows = await listRecords(TABLES.User, {
    maxRecords: 1,
    filterByFormula: `{Email}="${safe}"`,
  });
  return rows[0] || null;
}

/**
 * Upload a binary attachment into an existing record field.
 * `file` must be raw base64 (no data: prefix).
 */
export async function uploadAttachment(tableName, recordId, fieldName, {
  filename,
  contentType,
  file,
} = {}) {
  assertWritable();
  if (!recordId) throw new Error('recordId required');
  if (!fieldName) throw new Error('fieldName required');
  if (!filename || !contentType || !file) {
    throw new Error('filename, contentType and file are required for upload');
  }

  const url =
    `https://content.airtable.com/v0/${BASE_ID}/` +
    `${encodeURIComponent(recordId)}/${encodeURIComponent(fieldName)}/uploadAttachment`;

  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        filename,
        contentType,
        file,
      }),
    });

    if (res.status === 429) {
      await sleep(1000 * (attempt + 1));
      continue;
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.message || data?.error || `Airtable upload ${res.status}`;
      throw new Error(String(msg));
    }
    return data;
  }

  throw new Error(`Airtable rate limit: failed to upload attachment to ${tableName}/${recordId}`);
}
