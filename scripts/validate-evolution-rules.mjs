import RAW from '../src/data/gen3_evolution_data.json' with { type: 'json' };

const MIN_ID = 1;
const MAX_ID = 386;

const SUPPORTED_ITEMS = new Set([
    'fire-stone',
    'water-stone',
    'thunder-stone',
    'leaf-stone',
    'moon-stone',
    'sun-stone',
    'ice-stone',
    'dawn-stone',
    'dusk-stone',
    'shiny-stone',
    'kings-rock',
    'metal-coat',
    'dragon-scale',
    'up-grade',
    'deep-sea-tooth',
    'deep-sea-scale',
    'prism-scale',
]);

const ALLOWED_UNKNOWN = new Set([
    'galarica-cuff',
    'galarica-wreath',
]);

let total = 0;
let level = 0;
let stone = 0;
let trade = 0;
let special = 0;
const unsupported = [];

for (const [fromRaw, rules] of Object.entries(RAW)) {
    const from = Number(fromRaw);
    if (!Number.isFinite(from) || from < MIN_ID || from > MAX_ID) continue;
    for (const rule of rules ?? []) {
        const to = Number(rule.to ?? 0);
        if (!Number.isFinite(to) || to < MIN_ID || to > MAX_ID) continue;
        total += 1;

        const trigger = String(rule.trigger ?? '');
        if (trigger === 'level') level += 1;
        else if (trigger === 'stone') stone += 1;
        else if (trigger === 'trade') trade += 1;
        else special += 1;

        const item = rule.item ? String(rule.item) : '';
        const held = rule.heldItem ? String(rule.heldItem) : '';
        const itemOk = !item || SUPPORTED_ITEMS.has(item) || ALLOWED_UNKNOWN.has(item);
        const heldOk = !held || SUPPORTED_ITEMS.has(held) || ALLOWED_UNKNOWN.has(held);
        if (!itemOk || !heldOk) {
            unsupported.push({ from, to, trigger, item, held });
        }
    }
}

console.log(`evolution rules ok | total=${total} level=${level} stone=${stone} trade=${trade} special=${special} unsupported=${unsupported.length}`);
if (unsupported.length > 0) {
    for (const row of unsupported.slice(0, 12)) {
        console.log(`unsupported from=${row.from} to=${row.to} trigger=${row.trigger} item=${row.item || '-'} held=${row.held || '-'}`);
    }
}

if (unsupported.length > 0) {
    process.exitCode = 1;
}
