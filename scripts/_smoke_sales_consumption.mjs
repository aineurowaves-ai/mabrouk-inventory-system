/**
 * Smoke-test: expand Mojito → write one Consumption log for MENTHE on Bar, then delete it.
 * Usage: node scripts/_smoke_sales_consumption.mjs [--apply]
 */
import dotenv from 'dotenv';
dotenv.config();
const { listAllRecords, createRecords, deleteRecords, getRecord, TABLES } =
  await import('../server/airtable.js');
const { expandRecipeBomToGoods } = await import('../server/workflow.js');

const APPLY = process.argv.includes('--apply');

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
const mojito = recipes.find((r) => norm(r.Name) === 'mojito');
if (!mojito) throw new Error('Mojito missing');

const expanded = await expandRecipeBomToGoods(mojito.id, 1, 0, mojito.Receip_Ingredients);
console.log(
  'expanded lines',
  await Promise.all(
    expanded.map(async (r) => {
      const g = await getRecord(TABLES.All_goods, r.goodsId);
      return `${g.Name}=${r.amount} ${g.Unit}`;
    }),
  ),
);

const menthe = expanded.find(async () => false);
let mentheRow = null;
for (const row of expanded) {
  const g = await getRecord(TABLES.All_goods, row.goodsId);
  if (norm(g.Name) === 'menthe') {
    mentheRow = { ...row, name: g.Name, unit: g.Unit };
    break;
  }
}
if (!mentheRow) throw new Error('MENTHE not in expand');

const barRows = await listAllRecords(TABLES.Bar, { maxRecords: 2000, pageDelayMs: 40 });
let stock = barRows.find((s) => Array.isArray(s.Name) && s.Name[0] === mentheRow.goodsId);
console.log('bar stock before', stock?.id, stock?.['Amount In Bar']);

if (!APPLY) {
  console.log('DRY-RUN would debit', mentheRow);
  process.exit(0);
}

if (!stock) {
  const [created] = await createRecords(TABLES.Bar, [{ Name: [mentheRow.goodsId] }]);
  stock = created;
}

const before = Number(stock['Amount In Bar']) || 0;
const [log] = await createRecords(TABLES.Logs_Bar, [
  {
    'Bar ID': [stock.id],
    Amount: -Math.abs(mentheRow.amount),
    Movement_type: 'Consumption',
    Note: 'SMOKE TEST sales consumption — delete me',
  },
]);
console.log('created log', log.id, 'amount', -mentheRow.amount);

// re-read stock
const stockAfter = await getRecord(TABLES.Bar, stock.id);
console.log('bar stock after', stockAfter['Amount In Bar'], '(before', before, ')');

await deleteRecords(TABLES.Logs_Bar, [log.id]);
const stockClean = await getRecord(TABLES.Bar, stock.id);
console.log('bar stock after log delete', stockClean['Amount In Bar']);
console.log('smoke ok');
