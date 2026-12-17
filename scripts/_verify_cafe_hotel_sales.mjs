import dotenv from 'dotenv';
dotenv.config();
const { listAllRecords, TABLES } = await import('../server/airtable.js');

const recipes = await listAllRecords(TABLES.Recipe, {
  fields: [
    'Name',
    'Recipe group',
    'Single/Multiple',
    'Price',
    'Warehouse type (from Ingredient) (from Receip_Ingredients)',
    'Receip_Ingredients',
  ],
  pageDelayMs: 40,
});

const cafe = recipes.filter((r) => r['Recipe group'] === 'Cafe');
const hotel = recipes.filter((r) => r['Recipe group'] === 'Hotel');

console.log('Cafe recipes', cafe.length);
console.log(cafe.map((r) => r.Name).sort().join('\n'));
console.log('\nHotel recipes', hotel.length);
console.log(hotel.map((r) => `${r.Name} [${r['Single/Multiple']}] bom=${(r.Receip_Ingredients||[]).length}`).sort().join('\n'));

const collisions = ['Sidi Ali 33 cl', 'Oulmès 100 cl', 'Oulmès 50 cl', 'Sidi Ali 50 cl'];
for (const name of collisions) {
  const hits = recipes.filter((r) => String(r.Name).toLowerCase() === name.toLowerCase());
  console.log('\ncollision', name, hits.map((h) => ({ id: h.id, group: h['Recipe group'] })));
}
