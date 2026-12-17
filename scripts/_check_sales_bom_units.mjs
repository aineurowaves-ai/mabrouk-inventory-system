/** Find bar BOM lines where Excel unit disagrees with goods Unit. */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config();
const { listAllRecords, TABLES, getRecord } = await import('../server/airtable.js');
const { getRecipeIngredients } = await import('../server/workflow.js');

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
  return { amount: Number(amount), unit: u };
}

function convertToGoodsUnit(amount, fromUnit, goodsUnit) {
  const from = String(fromUnit || '').toLowerCase();
  const to = String(goodsUnit || '').toLowerCase();
  if (from === to) return amount;
  if ((from === 'grams' || from === 'g') && to === 'kg') return amount / 1000;
  if (from === 'kg' && (to === 'grams' || to === 'g')) return amount * 1000;
  if (from === 'ml' && (to === 'l' || to === 'liter' || to === 'litre')) return amount / 1000;
  if ((from === 'l' || from === 'liter') && to === 'ml') return amount * 1000;
  return amount;
}

const recipes = await listAllRecords(TABLES.Recipe, { fields: ['Name', 'Receip_Ingredients'], pageDelayMs: 40 });
const byName = new Map(recipes.map((r) => [norm(r.Name), r]));

const mismatches = [];
const ok = [];

for (const excel of [...DATA.subRecipes.map((s) => ({ ...s, _sub: true })), ...DATA.recipes]) {
  const rec = byName.get(norm(excel.name));
  if (!rec) continue;
  const bom = await getRecipeIngredients(rec.id, rec.Receip_Ingredients);
  for (const e of excel.ingredients || []) {
    const stored = expectedStored(e.amount, e.unit);
    const isSub = DATA.subRecipes.some((s) => norm(s.name) === norm(e.name));
    if (isSub) continue;
    const line = bom.find((l) => {
      // match later by goods name after resolve
      return true;
    });
    // resolve all ingredient lines
  }
  for (const line of bom) {
    if (line['Product type'] === 'Sub recipe' || (Array.isArray(line.Subrecept) && line.Subrecept.length)) {
      continue;
    }
    const gid = line.Ingredient?.[0];
    if (!gid) continue;
    const g = await getRecord(TABLES.All_goods, gid);
    const excelIng = (excel.ingredients || []).find((x) => norm(x.name) === norm(g.Name));
    if (!excelIng) continue;
    const stored = expectedStored(excelIng.amount, excelIng.unit);
    const want = convertToGoodsUnit(stored.amount, stored.unit, g.Unit);
    const have = Number(line.Amount);
    const ratio = want ? have / want : null;
    const bad = Math.abs(have - want) > 0.0001;
    const row = {
      recipe: excel.name,
      goods: g.Name,
      excel: `${excelIng.amount} ${excelIng.unit}`,
      goodsUnit: g.Unit,
      have,
      want,
      lineId: line.id,
      ratio,
    };
    if (bad) mismatches.push(row);
    else ok.push(row);
  }
}

console.log('OK', ok.length);
console.log('MISMATCH', mismatches.length);
console.log(JSON.stringify(mismatches, null, 2));
