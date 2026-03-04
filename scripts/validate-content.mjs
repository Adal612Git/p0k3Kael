import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const mapsDir = path.join(root, 'public', 'assets', 'maps');
const dialoguesPath = path.join(root, 'public', 'data', 'dialogues.json');

const mapFiles = fs
    .readdirSync(mapsDir)
    .filter((name) => name.endsWith('.json'))
    .sort();

const mapIds = new Set(mapFiles.map((name) => name.replace('.json', '')));
const dialogues = JSON.parse(fs.readFileSync(dialoguesPath, 'utf8'));
const dialogueKeys = new Set(Object.keys(dialogues));

const failures = [];
let npcCount = 0;
let warpCount = 0;

for (const file of mapFiles) {
    const mapId = file.replace('.json', '');
    const fullPath = path.join(mapsDir, file);
    const json = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    const entitiesLayer = (json.layerInstances || []).find((l) => l.__identifier === 'Entities');
    const entities = entitiesLayer?.entityInstances || [];

    const playerSpawns = entities.filter((e) => e.__identifier === 'PlayerSpawn').length;
    if (playerSpawns < 1) {
        failures.push(`${mapId}: missing PlayerSpawn`);
    }

    for (const entity of entities) {
        if (entity.__identifier === 'WarpZone') {
            warpCount += 1;
            const mapField = (entity.fieldInstances || []).find((f) => f.__identifier === 'mapId');
            const targetMap = String(mapField?.__value || '');
            if (!mapIds.has(targetMap)) {
                failures.push(`${mapId}: warp target "${targetMap}" does not exist`);
            }
        }

        if (entity.__identifier === 'NPC') {
            npcCount += 1;
            const keyField = (entity.fieldInstances || []).find((f) => f.__identifier === 'dialogueKey');
            const dialogueKey = String(keyField?.__value || '');
            if (dialogueKey && !dialogueKeys.has(dialogueKey)) {
                failures.push(`${mapId}: missing dialogue key "${dialogueKey}"`);
            }

            const afterKeyField = (entity.fieldInstances || []).find((f) => f.__identifier === 'dialogueAfterKey');
            const dialogueAfterKey = String(afterKeyField?.__value || '');
            if (dialogueAfterKey && !dialogueKeys.has(dialogueAfterKey)) {
                failures.push(`${mapId}: missing conditional dialogue key "${dialogueAfterKey}"`);
            }
        }
    }
}

if (failures.length > 0) {
    console.error('content validation failed:');
    for (const item of failures) {
        console.error(` - ${item}`);
    }
    process.exit(1);
}

console.log(`content validation ok | maps=${mapFiles.length} npcs=${npcCount} warps=${warpCount} dialogues=${dialogueKeys.size}`);
