/** Dry-run: expand Mojito / Piña BOM to leaf goods as sales would debit. */
import dotenv from 'dotenv';
dotenv.config();
const { listAllRecords, getRecord, TABLES } = await import('../server/airtable.js');
const { expandRecipeBomToGoods, getRecipeIngredients } = await import('../server/workflow.js');

function norm(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const recipes = await listAllRecords(TABLES.Recipe, {
  fields: ['Name', 'Receip_Ingredients'],
  pageDelayMs: 40,
});

async function show(name) {
  const rec = recipes.find((r) => norm(r.Name) === norm(name));
  if (!rec) {
    console.log('MISSING', name);
    return;
  }
  console.log(`\n=== ${name} (${rec.id}) ===`);
  const bom = await getRecipeIngredients(rec.id, rec.Receip_Ingredients);
  for (const line of bom) {
    const isSub =
      line['Product type'] === 'Sub recipe' ||
      (Array.isArray(line.Subrecept) && line.Subrecept.length);
    if (isSub) {
      const sub = await getRecord(TABLES.Recipe, line.Subrecept[0]);
      console.log(`  BOM sub: ${sub.Name} pour=${line['Amount subreceipt']} ml`);
    } else {
      const g = await getRecord(TABLES.All_goods, line.Ingredient[0]);
      console.log(`  BOM ing: ${g.Name} = ${line.Amount} ${g.Unit}`);
    }
  }
  const expanded = await expandRecipeBomToGoods(rec.id, 1, 0, rec.Receip_Ingredients);
  console.log('  EXPANDED (1 sale):');
  for (const row of expanded) {
    const g = await getRecord(TABLES.All_goods, row.goodsId);
    console.log(`    - ${g.Name}: ${row.amount} ${g.Unit}`);
  }
}

await show('Mojito');
await show('Piña Colada');
await show('Sirop simple');
await show('Camino Dose');
