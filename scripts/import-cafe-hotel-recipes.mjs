/**
 * Import Café + Hotel sellable recipes from parsed Excel JSON.
 *
 * Usage:
 *   node scripts/import-cafe-hotel-recipes.mjs           # dry-run
 *   node scripts/import-cafe-hotel-recipes.mjs --apply   # write sandbox
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config();

const __dirname = dirname(fileURLToPath(import.meta.url));
const APPLY = process.argv.includes('--apply');
const DATA = JSON.parse(
  readFileSync(join(__dirname, '_cafe_hotel_parsed.json'), 'utf8'),
);

const { listAllRecords, updateRecords, TABLES } = await import('../server/airtable.js');
const workflow = await import('../server/workflow.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function stripAccents(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function normKey(s) {
  return stripAccents(s)
    .toLowerCase()
    .replace(/['’]/g, "'")
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function normalizeUnitAmount(amount, unit) {
  const u = String(unit || '').toLowerCase();
  if (u === 'cl') {
    return { amount: amount != null ? Number(amount) * 10 : null, unit: 'ml' };
  }
  if (u === 'l') return { amount, unit: 'L' };
  if (u === 'g' || u === 'grams') return { amount, unit: 'grams' };
  if (u === 'pc' || u === 'pcs' || u === 'piece') return { amount, unit: 'pc' };
  if (u === 'drops') return { amount, unit: 'ml' };
  if (!u) return { amount, unit: 'pc' };
  return { amount, unit: u };
}

function amountInGoodsUnit(amount, fromUnit, goodsUnit) {
  if (amount == null || !Number.isFinite(Number(amount))) return amount;
  const from = String(fromUnit || '').toLowerCase();
  const to = String(goodsUnit || '').toLowerCase();
  const n = Number(amount);
  if (from === to) return n;
  if ((from === 'grams' || from === 'g') && to === 'kg') return n / 1000;
  if (from === 'kg' && (to === 'grams' || to === 'g')) return n * 1000;
  if (from === 'ml' && (to === 'l' || to === 'liter' || to === 'litre')) return n / 1000;
  if ((from === 'l' || from === 'liter' || from === 'litre') && to === 'ml') return n * 1000;
  if ((from === 'grams' || from === 'g') && to === 'l') return n / 1000;
  if (from === 'ml' && to === 'pc') return n / 1000;
  return n;
}

function firstName(record) {
  const n = record.Name ?? record.name;
  if (Array.isArray(n)) return String(n[0] || '');
  return String(n || '');
}

function buildNameIndex(records) {
  const map = new Map();
  for (const r of records) {
    const name = firstName(r);
    if (!name) continue;
    const key = normKey(name);
    if (!map.has(key)) map.set(key, r);
  }
  return map;
}

function findByName(index, name) {
  const key = normKey(name);
  if (!key) return null;
  if (index.has(key)) return index.get(key);
  return null;
}

function asWarehouseList(value) {
  if (Array.isArray(value)) return value.map(String);
  if (value) return [String(value)];
  return [];
}

async function ensureGoods(name, preferredUnit, dept, goodsIndex, report) {
  const existing = findByName(goodsIndex, name);
  const wantDept = dept === 'cafe' ? 'Cafe' : 'Hotel';

  if (existing && !existing._dry) {
    const types = asWarehouseList(existing['Warehouse type']);
    if (!types.some((t) => t.toLowerCase() === wantDept.toLowerCase())) {
      report.goodsDeptPatched.push({ id: existing.id, name, add: wantDept, had: types });
      if (APPLY) {
        await updateRecords(TABLES.All_goods, [
          { id: existing.id, fields: { 'Warehouse type': [...types, wantDept] } },
        ]);
        existing['Warehouse type'] = [...types, wantDept];
        await sleep(80);
      }
    }
    return existing;
  }

  const { unit } = normalizeUnitAmount(1, preferredUnit || 'pc');
  report.goodsMissing.push({ name, unit, dept: wantDept });

  if (!APPLY) {
    const stub = {
      id: `dry-goods-${normKey(name)}`,
      Name: name,
      Unit: unit,
      'Warehouse type': [wantDept],
      _dry: true,
    };
    goodsIndex.set(normKey(name), stub);
    return stub;
  }

  const created = await workflow.createGoods({
    Name: name,
    Unit: unit === 'cl' ? 'ml' : unit,
    'Warehouse type': [wantDept],
    Price: 0,
    'Max storage': 100,
    'Product group':
      dept === 'hotel' ? "PRODUIT D'HYGIENE ,D'ENTRETIEN ET DIVERS" : 'JUS & BOISSONS',
    Note: `Imported from Fiche Technique ${wantDept}`,
  });
  report.goodsCreated.push({ id: created.id, name, dept: wantDept });
  goodsIndex.set(normKey(name), created);
  await sleep(120);
  return created;
}

async function ensureRecipe(fields, recipesIndex, report, { forceGroup = false } = {}) {
  const name = fields.Name;
  const existing = findByName(recipesIndex, name);

  if (existing && !existing._dry) {
    const targetGroup = fields['Recipe group'];
    const currentGroup = existing['Recipe group'];
    // Don't steal Cafe↔Hotel names — create an aliased recipe instead.
    if (
      forceGroup &&
      targetGroup &&
      currentGroup &&
      currentGroup !== targetGroup &&
      (currentGroup === 'Cafe' || currentGroup === 'Hotel')
    ) {
      const alias = `${name} (${targetGroup})`;
      report.recipesAliased.push({ from: name, to: alias, keptGroup: currentGroup });
      return ensureRecipe({ ...fields, Name: alias }, recipesIndex, report, { forceGroup: false });
    }

    report.recipesSkipped.push({ name, id: existing.id, reason: 'already exists' });
    if (forceGroup && APPLY && targetGroup && currentGroup !== targetGroup) {
      try {
        await workflow.updateRecipe({
          recipeId: existing.id,
          fields: {
            'Recipe group': targetGroup,
            ...(fields.Price != null ? { Price: fields.Price } : {}),
            ...(fields['Single/Multiple'] ? { 'Single/Multiple': fields['Single/Multiple'] } : {}),
          },
        });
        report.recipesRetagged.push({
          id: existing.id,
          name,
          group: targetGroup,
        });
        existing['Recipe group'] = targetGroup;
        await sleep(100);
      } catch (err) {
        report.retagErrors.push({ name, error: String(err.message || err) });
      }
    }
    // If recipe has no BOM links, allow importer to add them
    const hasBom =
      (Array.isArray(existing.Receip_Ingredients) && existing.Receip_Ingredients.length) ||
      (Array.isArray(existing['Receip_Ingredients']) && existing['Receip_Ingredients'].length);
    return { ...existing, _skipBom: Boolean(hasBom) };
  }

  report.recipesPlanned.push({ name, fields });

  if (!APPLY) {
    const stub = { id: `dry-recipe-${normKey(name)}`, Name: name, _dry: true };
    recipesIndex.set(normKey(name), stub);
    return stub;
  }

  const created = await workflow.createRecipe(fields);
  recipesIndex.set(normKey(name), created);
  report.recipesCreated.push({ id: created.id, name, kind: fields['Single/Multiple'] });
  await sleep(150);
  return created;
}

async function addBomLine({ recipeId, goodsId, amount }, report) {
  if (!amount || amount <= 0) {
    report.bomSkipped.push({ recipeId, reason: 'bad amount', amount });
    return;
  }
  if (!APPLY || String(recipeId).startsWith('dry-')) {
    report.bomPlanned.push({ recipeId, goodsId, amount });
    return;
  }
  try {
    await workflow.createRecipeIngredient({
      recipeId,
      productType: 'Ingredient',
      goodsId,
      amount,
    });
    report.bomCreated += 1;
    await sleep(100);
  } catch (err) {
    report.bomErrors.push({
      recipeId,
      goodsId,
      amount,
      error: String(err.message || err),
    });
  }
}

async function importDeptRecipes(rows, dept, goodsIndex, recipesIndex, report) {
  const group = dept === 'cafe' ? 'Cafe' : 'Hotel';
  const wantDept = group;

  for (const row of rows) {
    if (!row.name) continue;
    const recipe = await ensureRecipe(
      {
        Name: row.name,
        Unit: 'portion',
        Price: row.price != null ? row.price : 0,
        'Recipe group': group,
        'Single/Multiple': row.kind === 'Single' ? 'Single' : 'Recipe',
      },
      recipesIndex,
      report,
      { forceGroup: true },
    );

    for (const line of row.ingredients || []) {
      const { amount, unit } = normalizeUnitAmount(line.amount, line.unit);
      const goodsRec = await ensureGoods(line.name, unit, dept, goodsIndex, report);
      // Ensure dept on warehouse type even when recipe BOM is skipped
      if (goodsRec && !goodsRec._dry) {
        const types = asWarehouseList(goodsRec['Warehouse type']);
        if (!types.some((t) => t.toLowerCase() === wantDept.toLowerCase())) {
          /* ensureGoods already patches */
        }
      }
      if (recipe._skipBom) continue;
      const amt = amountInGoodsUnit(amount ?? 1, unit, goodsRec.Unit);
      await addBomLine({ recipeId: recipe.id, goodsId: goodsRec.id, amount: amt ?? 1 }, report);
    }
  }
}

async function main() {
  console.log(APPLY ? '=== APPLY MODE ===' : '=== DRY RUN ===');

  const goods = await listAllRecords(TABLES.All_goods, {
    fields: ['Name', 'Unit', 'Warehouse type', 'Product group'],
    pageDelayMs: 40,
  });
  const recipes = await listAllRecords(TABLES.Recipe, {
    fields: ['Name', 'Unit', 'Recipe group', 'Single/Multiple', 'Price', 'Receip_Ingredients'],
    pageDelayMs: 40,
  });

  const goodsIndex = buildNameIndex(goods);
  const recipesIndex = buildNameIndex(recipes);

  const report = {
    goodsMissing: [],
    goodsCreated: [],
    goodsDeptPatched: [],
    recipesSkipped: [],
    recipesPlanned: [],
    recipesCreated: [],
    recipesRetagged: [],
    recipesAliased: [],
    retagErrors: [],
    bomPlanned: [],
    bomCreated: 0,
    bomSkipped: [],
    bomErrors: [],
  };

  await importDeptRecipes(DATA.cafe, 'cafe', goodsIndex, recipesIndex, report);
  await importDeptRecipes(DATA.hotel, 'hotel', goodsIndex, recipesIndex, report);

  console.log(
    JSON.stringify(
      {
        mode: APPLY ? 'apply' : 'dry-run',
        cafeIn: DATA.cafe.length,
        hotelIn: DATA.hotel.length,
        goodsMissing: report.goodsMissing.length,
        goodsCreated: report.goodsCreated.length,
        goodsDeptPatched: report.goodsDeptPatched.length,
        recipesCreated: report.recipesCreated.length,
        recipesRetagged: report.recipesRetagged.length,
        recipesSkipped: report.recipesSkipped.length,
        bomCreated: report.bomCreated,
        bomPlanned: report.bomPlanned.length,
        bomErrors: report.bomErrors.length,
        retagErrors: report.retagErrors,
        sampleMissing: report.goodsMissing.slice(0, 20),
        sampleCreated: report.recipesCreated.slice(0, 20),
        sampleRetagged: report.recipesRetagged.slice(0, 20),
        bomErrorSample: report.bomErrors.slice(0, 10),
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
