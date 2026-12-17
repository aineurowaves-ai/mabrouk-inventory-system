/**
 * Import Bar Sub recipes + Bar sellable recipes from parsed Excel JSON into Airtable.
 *
 * Usage:
 *   node scripts/import-bar-recipes.mjs           # dry-run
 *   node scripts/import-bar-recipes.mjs --apply   # write to sandbox
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config();

const __dirname = dirname(fileURLToPath(import.meta.url));
const APPLY = process.argv.includes('--apply');
const DATA = JSON.parse(
  readFileSync(join(__dirname, '_bar_parsed.json'), 'utf8'),
);

const { listAllRecords, TABLES } = await import('../server/airtable.js');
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

/** Map Excel category → Airtable Recipe group (must exist or be creatable as text). */
function mapRecipeGroup(category) {
  const c = stripAccents(category).toUpperCase();
  if (c.includes('VIN') || c.includes('CHAMPAGNE')) return 'Wine';
  if (c.includes('COCKTAIL') && c.includes('SANS')) return 'Drinks';
  if (c.includes('COCKTAIL') || c.includes('SPIRIT') || c.includes('BIERE') || c.includes('BIÈRE')) {
    return 'Alcohol Drinks';
  }
  if (c.includes('SOFT') || c.includes('CHAUDE') || c.includes('BOISSON')) return 'Drinks';
  return 'Alcohol Drinks';
}

/** Prefer Airtable-friendly units. Convert cl → ml (*10) for amounts. */
function normalizeUnitAmount(amount, unit) {
  const u = String(unit || '').toLowerCase();
  if (u === 'cl') {
    return { amount: amount != null ? Number(amount) * 10 : null, unit: 'ml' };
  }
  if (u === 'l') return { amount, unit: 'L' };
  if (u === 'g' || u === 'grams') return { amount, unit: 'grams' };
  if (u === 'pc' || u === 'pcs' || u === 'piece') return { amount, unit: 'pc' };
  if (u === 'drops') return { amount, unit: 'ml' }; // fallback
  if (!u) return { amount, unit: 'pc' };
  return { amount, unit: u };
}

/** Convert recipe amount into the unit already stored on All_goods (kg vs grams, L vs ml). */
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
  // Mismatched catalog units: prefer correcting goods Unit in a fix script; as fallback
  // treat L like kg for solids and pc like 1 L can for liquids.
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

/** Exact / near-exact name match only (no loose substring). */
function findByName(index, name) {
  const key = normKey(name);
  if (!key) return null;
  if (index.has(key)) return index.get(key);
  // Allow trailing whitespace / punctuation already stripped by normKey
  for (const [k, rec] of index) {
    if (k === key) return rec;
  }
  return null;
}

async function ensureGoods(name, preferredUnit, goodsIndex, report) {
  const existing = findByName(goodsIndex, name);
  if (existing) return existing;

  const { unit } = normalizeUnitAmount(1, preferredUnit || 'pc');
  report.goodsMissing.push({ name, unit });

  if (!APPLY) {
    const stub = { id: `dry-goods-${normKey(name)}`, Name: name, Unit: unit, _dry: true };
    goodsIndex.set(normKey(name), stub);
    return stub;
  }

  const productGroup =
    /jus|soft|sprite|cola|eau|oulm|sidi|orang|peche|mangue|ananas|citron|menthe|gingembre|cafe|the|nespresso|sucre|sel|glace/i.test(
      name,
    )
      ? 'JUS & BOISSONS'
      : 'ALCOOL';

  const created = await workflow.createGoods({
    Name: name,
    Unit: unit === 'cl' ? 'ml' : unit,
    'Warehouse type': ['Bar'],
    Price: 0,
    'Max storage': 100,
    'Product group': productGroup,
    Note: 'Imported from Fiche Technique Bar',
  });
  report.goodsCreated.push({ id: created.id, name });
  goodsIndex.set(normKey(name), created);
  await sleep(120);
  return created;
}

async function ensureRecipe(fields, recipesIndex, report, bucket) {
  const name = fields.Name;
  const existing = findByName(recipesIndex, name);
  // Prefer not to overwrite existing; skip if already present
  if (existing && !existing._dry) {
    report.recipesSkipped.push({ name, id: existing.id, reason: 'already exists' });
    return { ...existing, _skipBom: true };
  }

  if (!report[bucket]) report[bucket] = [];
  report[bucket].push({ name, fields });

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

async function addBomLine({ recipeId, productType, goodsId, subRecipeId, amount }, report) {
  if (!amount || amount <= 0) {
    report.bomSkipped.push({ recipeId, reason: 'bad amount', amount });
    return;
  }
  if (!APPLY || String(recipeId).startsWith('dry-')) {
    report.bomPlanned.push({ recipeId, productType, goodsId, subRecipeId, amount });
    return;
  }
  try {
    await workflow.createRecipeIngredient({
      recipeId,
      productType,
      goodsId,
      subRecipeId,
      amount,
    });
    report.bomCreated += 1;
    await sleep(100);
  } catch (err) {
    report.bomErrors.push({ recipeId, productType, goodsId, subRecipeId, amount, error: String(err.message || err) });
  }
}

async function main() {
  console.log(APPLY ? '=== APPLY MODE (writes Airtable) ===' : '=== DRY RUN (no writes) ===');

  const goods = await listAllRecords(TABLES.All_goods, {
    fields: ['Name', 'Unit', 'Warehouse type', 'Product group'],
  });
  const recipes = await listAllRecords(TABLES.Recipe, {
    fields: ['Name', 'Unit', 'Recipe group', 'Single/Multiple', 'Price'],
  });

  const goodsIndex = buildNameIndex(goods);
  const recipesIndex = buildNameIndex(recipes);

  const subNames = new Set(DATA.subRecipes.map((s) => normKey(s.name)));

  const report = {
    goodsMissing: [],
    goodsCreated: [],
    recipesSkipped: [],
    subRecipesPlanned: [],
    sellRecipesPlanned: [],
    recipesCreated: [],
    bomPlanned: [],
    bomCreated: 0,
    bomSkipped: [],
    bomErrors: [],
  };

  // ---- 1) Sub-recipes first ----
  for (const sub of DATA.subRecipes) {
    const recipe = await ensureRecipe(
      {
        Name: sub.name,
        Unit: 'portion',
        Price: 0,
        'Recipe group': 'Alcohol Drinks',
        'Single/Multiple': 'Recipe',
      },
      recipesIndex,
      report,
      'subRecipesPlanned',
    );

    if (!recipe._skipBom) {
      for (const line of sub.ingredients) {
        const { amount, unit } = normalizeUnitAmount(line.amount, line.unit);
        const goodsRec = await ensureGoods(line.name, unit, goodsIndex, report);
        const amt = amountInGoodsUnit(amount, unit, goodsRec.Unit);
        await addBomLine(
          {
            recipeId: recipe.id,
            productType: 'Ingredient',
            goodsId: goodsRec.id,
            amount: amt,
          },
          report,
        );
      }
    }
  }

  // ---- 2) Sellable bar recipes ----
  for (const row of DATA.recipes) {
    if (!row.name || row.price == null) continue;

    const recipe = await ensureRecipe(
      {
        Name: row.name,
        Unit: 'portion',
        Price: row.price,
        'Recipe group': mapRecipeGroup(row.category),
        'Single/Multiple': row.kind === 'Single' ? 'Single' : 'Recipe',
      },
      recipesIndex,
      report,
      'sellRecipesPlanned',
    );

    if (recipe._skipBom) continue;

    for (const line of row.ingredients) {
      // Only the 5 Bar Sub recipes become Sub recipe BOM links
      if (subNames.has(normKey(line.name))) {
        const subHit = findByName(recipesIndex, line.name);
        if (subHit) {
          const { amount } = normalizeUnitAmount(line.amount, line.unit);
          await addBomLine(
            {
              recipeId: recipe.id,
              productType: 'Sub recipe',
              subRecipeId: subHit.id,
              amount: amount || line.amount,
            },
            report,
          );
          continue;
        }
      }

      const { amount, unit } = normalizeUnitAmount(line.amount, line.unit);
      const goodsRec = await ensureGoods(line.name, unit, goodsIndex, report);
      const amt = amountInGoodsUnit(amount ?? 1, unit, goodsRec.Unit);
      await addBomLine(
        {
          recipeId: recipe.id,
          productType: 'Ingredient',
          goodsId: goodsRec.id,
          amount: amt ?? 1,
        },
        report,
      );
    }
  }

  const summary = {
    mode: APPLY ? 'apply' : 'dry-run',
    existingGoods: goods.length,
    existingRecipes: recipes.length,
    goodsMissing: report.goodsMissing.length,
    goodsCreated: report.goodsCreated.length,
    subRecipes: report.subRecipesPlanned.length,
    sellRecipes: report.sellRecipesPlanned.length,
    recipesSkipped: report.recipesSkipped.length,
    recipesCreated: report.recipesCreated.length,
    bomPlanned: report.bomPlanned.length,
    bomCreated: report.bomCreated,
    bomErrors: report.bomErrors.length,
  };

  console.log('\nSUMMARY');
  console.log(JSON.stringify(summary, null, 2));
  console.log('\nMissing goods (will create if --apply):', report.goodsMissing.length);
  console.log(report.goodsMissing.slice(0, 40).map((g) => `${g.name} [${g.unit}]`).join('\n'));
  if (report.goodsMissing.length > 40) console.log(`… +${report.goodsMissing.length - 40} more`);

  console.log('\nSkipped existing recipes:', report.recipesSkipped.slice(0, 15));
  if (report.bomErrors.length) {
    console.log('\nBOM errors:', report.bomErrors.slice(0, 20));
  }

  if (!APPLY) {
    console.log('\nRe-run with --apply to write to Airtable sandbox.');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
