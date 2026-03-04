import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const questPath = path.join(root, 'src', 'engine', 'QuestManager.ts');
const mapsDir = path.join(root, 'public', 'assets', 'maps');

const questSrc = fs.readFileSync(questPath, 'utf8');

const questIdMatches = [...questSrc.matchAll(/\n\s*id:\s*'([^']+)',\s*\n\s*title:/g)];
const questIds = questIdMatches.map((m) => m[1]);
const uniqueQuestIds = new Set(questIds);
if (uniqueQuestIds.size !== questIds.length) {
  throw new Error('duplicate quest id detected');
}

const requires = [...questSrc.matchAll(/requiresQuestCompleted:\s*'([^']+)'/g)].map((m) => m[1]);
for (const req of requires) {
  if (!uniqueQuestIds.has(req)) {
    throw new Error(`quest dependency missing target: ${req}`);
  }
}

const objectiveEvents = [...questSrc.matchAll(/eventId:\s*'([^']+)'/g)].map((m) => m[1]);
const startEvents = [...questSrc.matchAll(/startEventId:\s*'([^']+)'/g)].map((m) => m[1]);

const producers = new Set();
const files = fs.readdirSync(mapsDir).filter((f) => f.endsWith('.json'));
for (const file of files) {
  const mapId = path.basename(file, '.json');
  producers.add(`visit_map_${mapId}`);

  const data = JSON.parse(fs.readFileSync(path.join(mapsDir, file), 'utf8'));
  const entitiesLayer = (data.layerInstances || []).find((l) => l.__identifier === 'Entities');
  const entities = entitiesLayer?.entityInstances || [];

  for (const e of entities) {
    if (e.__identifier !== 'NPC') continue;
    const fields = Object.fromEntries((e.fieldInstances || []).map((fi) => [fi.__identifier, fi.__value]));
    const npcId = String(fields.id || '').trim();
    if (!npcId) continue;
    producers.add(`talk_npc_${npcId}`);
    if (Boolean(fields.trainer)) {
      producers.add(`defeat_trainer_${npcId}`);
    }
  }
}

// Dynamic and system-wide producer events.
producers.add('buy_any_item');

const unresolvedObjectives = [];
for (const ev of objectiveEvents) {
  if (producers.has(ev)) continue;
  if (ev.startsWith('buy_item_')) continue;
  unresolvedObjectives.push(ev);
}

const unresolvedStarts = [];
for (const ev of startEvents) {
  if (producers.has(ev)) continue;
  if (ev.startsWith('buy_item_')) continue;
  unresolvedStarts.push(ev);
}

if (unresolvedObjectives.length > 0 || unresolvedStarts.length > 0) {
  const details = [
    unresolvedObjectives.length > 0
      ? `unresolved objective events: ${[...new Set(unresolvedObjectives)].join(', ')}`
      : '',
    unresolvedStarts.length > 0
      ? `unresolved start events: ${[...new Set(unresolvedStarts)].join(', ')}`
      : '',
  ].filter(Boolean).join(' | ');
  throw new Error(details);
}

// Dependency cycle check (requiresQuestCompleted graph)
const edges = new Map();
for (const id of uniqueQuestIds) edges.set(id, []);

const questBlocks = [...questSrc.matchAll(/\{[\s\S]*?id:\s*'([^']+)'[\s\S]*?title:[\s\S]*?\}/g)];
for (const block of questBlocks) {
  const id = block[1];
  if (!uniqueQuestIds.has(id)) continue;
  const req = /requiresQuestCompleted:\s*'([^']+)'/.exec(block[0]);
  if (req) {
    edges.get(id).push(req[1]);
  }
}

const visiting = new Set();
const visited = new Set();

function dfs(node) {
  if (visiting.has(node)) return true;
  if (visited.has(node)) return false;
  visiting.add(node);
  for (const next of edges.get(node) || []) {
    if (dfs(next)) return true;
  }
  visiting.delete(node);
  visited.add(node);
  return false;
}

for (const id of uniqueQuestIds) {
  if (dfs(id)) throw new Error(`quest dependency cycle detected at ${id}`);
}

console.log(`quest coherence ok | quests=${questIds.length} objectives=${objectiveEvents.length} start_events=${startEvents.length} producers=${producers.size}`);
