/**
 * Fix bar Recipe_Ingredients amounts so they match All_goods.Unit
 * (e.g. Excel 35 g + goods Unit=kg → Amount 0.035).
 *
 * Usage: node scripts/_fix_bar_bom_units.mjs           # dry-run
 *        node scripts/_fix_bar_bom_units.mjs --apply  # write
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config();
const { listAllRecords, TABLES, getRecord, updateRecords } = await import('../server/airtable.js');
const { getRecipeIngredients } = await import('../server/workflow.js');

const APPLY = process.argv.includes('--apply');
const DATA = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), '_bar_parsed.json'), 'utf8'),
);

function norm(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function expectedStored(amount, unit) {
  const u = String(unit || '').toLowerCase();
  if (u === 'cl') return { amount: Number(amount) * 10, unit: 'ml' };
  if (u === 'g' || u === 'grams') return { amount: Number(amount), unit: 'grams' };
  if (u === 'l') return { amount: Number(amount), unit: 'L' };
  return { amount: Number(amount), unit: u };
}

function convertToGoodsUnit(amount, fromUnit, goodsUnit) {
  const from = String(fromUnit || '').toLowerCase();
  const to = String(goodsUnit || '').toLowerCase();
  if (!Number.isFinite(amount) || amount <= 0) return null;
  if (from === to) return amount;
  if ((from === 'grams' || from === 'g') && to === 'kg') return amount / 1000;
  if (from === 'kg' && (to === 'grams' || to === 'g')) return amount * 1000;
  if (from === 'ml' && (to === 'l' || to === 'liter' || to === 'litre')) return amount / 1000;
  if ((from === 'l' || from === 'liter' || from === 'litre') && to === 'ml') return amount * 1000;
  return amount;
}

const recipes = await listAllRecords(TABLES.Recipe, {
  fields: ['Name', 'Receip_Ingredients'],
  pageDelayMs: 40,
});
const byName = new Map(recipes.map((r) => [norm(r.Name), r]));
const subNames = new Set(DATA.subRecipes.map((s) => norm(s.name)));

const fixes = [];
for (const excel of [...DATA.subRecipes, ...DATA.recipes]) {
  const rec = byName.get(norm(excel.name));
  if (!rec) continue;
  const bom = await getRecipeIngredients(rec.id, rec.Receip_Ingredients);
  for (const line of bom) {
    if (line['Product type'] === 'Sub recipe' || (Array.isArray(line.Subrecept) && line.Subrecept.length)) {
      continue;
    }
    const gid = line.Ingredient?.[0];
    if (!gid) continue;
    const g = await getRecord(TABLES.All_goods, gid);
    const excelIng = (excel.ingredients || []).find((x) => norm(x.name) === norm(g.Name));
    if (!excelIng) continue;
    if (subNames.has(norm(excelIng.name))) continue;

    const stored = expectedStored(excelIng.amount, excelIng.unit);
    if (!Number.isFinite(stored.amount) || stored.amount <= 0) continue;

    const want = convertToGoodsUnit(stored.amount, stored.unit, g.Unit);
    if (want == null) continue;
    const have = Number(line.Amount);
    if (!Number.isFinite(have)) continue;
    if (Math.abs(have - want) <= 0.0000001) continue;

    fixes.push({
      lineId: line.id,
      recipe: excel.name,
      goods: g.Name,
      goodsUnit: g.Unit,
      from: have,
      to: want,
      excel: `${excelIng.amount} ${excelIng.unit}`,
    });
  }
}

console.log(`${APPLY ? 'APPLY' : 'DRY-RUN'}: ${fixes.length} BOM lines to fix`);
console.log(JSON.stringify(fixes, null, 2));

if (APPLY && fixes.length) {
  const chunk = 10;
  for (let i = 0; i < fixes.length; i += chunk) {
    const batch = fixes.slice(i, i + chunk);
    await updateRecords(
      TABLES.Recipe_Ingredients,
      batch.map((f) => ({ id: f.lineId, fields: { Amount: f.to } })),
    );
    console.log(`updated ${Math.min(i + chunk, fixes.length)}/${fixes.length}`);
  }
}

// Stamp Yield on bar sub-recipes so sales expand scales pours correctly.
const { updateRecipe } = await import('../server/workflow.js');
for (const name of DATA.subRecipes.map((s) => s.name)) {
  const rec = byName.get(norm(name));
  if (!rec) continue;
  console.log(`Yield note → ${name} (${rec.id})`);
  if (APPLY) {
    try {
      await updateRecipe({
        recipeId: rec.id,
        fields: { Note: 'Yield:1000ml (Bar mix batch 100 cl)' },
      });
    } catch (err) {
      console.warn('yield note failed', name, err?.message || err);
    }
  }
}

if (APPLY) console.log('done');
