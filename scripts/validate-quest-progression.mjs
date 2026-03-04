import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = process.cwd();
const questPath = path.join(root, 'src', 'engine', 'QuestManager.ts');
const src = fs.readFileSync(questPath, 'utf8');

const anchor = "const QUESTS: QuestDef[] = [";
const start = src.indexOf(anchor);
if (start < 0) throw new Error('Could not locate QUESTS array anchor');

const eq = src.indexOf('=', start);
const arrayStart = src.indexOf('[', eq);
if (arrayStart < 0) throw new Error('Could not locate QUESTS array start');

function findMatchingBracket(source, openIndex) {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let escaped = false;
  for (let i = openIndex; i < source.length; i++) {
    const ch = source[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\\\') {
      escaped = true;
      continue;
    }
    if (inSingle) {
      if (ch === "'") inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '\"') inDouble = false;
      continue;
    }
    if (inTemplate) {
      if (ch === '`') inTemplate = false;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '\"') {
      inDouble = true;
      continue;
    }
    if (ch === '`') {
      inTemplate = true;
      continue;
    }

    if (ch === '[') depth += 1;
    if (ch === ']') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

const arrayEnd = findMatchingBracket(src, arrayStart);
if (arrayEnd < 0) throw new Error('Could not locate QUESTS array end');

const arraySrc = src.slice(arrayStart, arrayEnd + 1);
const quests = vm.runInNewContext(arraySrc, Object.create(null));
if (!Array.isArray(quests) || quests.length === 0) {
  throw new Error('QUESTS did not evaluate to a non-empty array');
}

function ensureState(events, stateMap) {
  for (const q of quests) {
    if (!stateMap[q.id]) {
      stateMap[q.id] = { started: false, currentObjective: 0, completed: false, completedAt: 0 };
    }
  }

  for (const q of quests) {
    const st = stateMap[q.id];
    const requiresOk = !q.requiresQuestCompleted || Boolean(stateMap[q.requiresQuestCompleted]?.completed);
    const startEventOk = !q.startEventId || Boolean(events[q.startEventId]);
    if (!st.started && requiresOk && startEventOk) {
      if (q.autoStart || q.requiresQuestCompleted || q.startEventId) {
        st.started = true;
      }
    }
  }

  for (const q of quests) {
    const st = stateMap[q.id];
    if (!st.started) continue;
    let idx = 0;
    while (idx < q.objectives.length && events[q.objectives[idx].eventId]) idx++;
    st.currentObjective = Math.max(st.currentObjective, idx);
    if (st.currentObjective >= q.objectives.length) {
      st.completed = true;
      if (!st.completedAt) st.completedAt = Date.now();
    }
  }
}

function applyEvent(eventId, events, stateMap) {
  events[eventId] = true;
  ensureState(events, stateMap);

  let changed = true;
  while (changed) {
    changed = false;
    for (const q of quests) {
      const st = stateMap[q.id];
      const requiresOk = !q.requiresQuestCompleted || Boolean(stateMap[q.requiresQuestCompleted]?.completed);
      const startEventOk = !q.startEventId || Boolean(events[q.startEventId]);

      if (!st.started && requiresOk && startEventOk) {
        st.started = true;
        changed = true;
      }
      if (!st.started || st.completed) continue;

      while (st.currentObjective < q.objectives.length && events[q.objectives[st.currentObjective].eventId]) {
        st.currentObjective += 1;
        changed = true;
      }
      if (!st.completed && st.currentObjective >= q.objectives.length) {
        st.completed = true;
        st.completedAt = Date.now();
        changed = true;
      }
    }
  }
}

const stateMap = {};
const events = {};
ensureState(events, stateMap);

// Canonical full run: main quest + optional content + postgame liaison.
const scenario = [
  'talk_npc_mom',
  'visit_map_ilex_lab',
  'talk_npc_lab_assist',
  'visit_map_route_north',
  'defeat_trainer_scout',
  'talk_npc_route_instructor',
  'talk_npc_camper',
  'talk_npc_hiker',
  'defeat_trainer_bugboy',
  'talk_npc_brother',
  'talk_npc_briefing_officer',
  'talk_npc_merchant',
  'buy_any_item',
  'visit_map_field_clinic',
  'talk_npc_nurse_clinic',
  'visit_map_moss_grove',
  'talk_npc_grove_ranger',
  'defeat_trainer_grove_scout',
  'defeat_trainer_grove_twin',
  'visit_map_route_lakeside',
  'defeat_trainer_ace_mila',
  'talk_npc_angler',
  'talk_npc_quest_runner',
  'visit_map_route_canyon',
  'defeat_trainer_canyon_warden',
  'visit_map_signal_tower',
  'talk_npc_tower_operator',
  'talk_npc_tower_analyst',
  'defeat_trainer_tower_cadet',
  'talk_npc_canyon_researcher',
  'visit_map_tide_port',
  'talk_npc_port_dockmaster',
  'talk_npc_port_mechanic',
  'talk_npc_port_medic',
  'talk_npc_save_clerk',
  'talk_npc_port_courier',
  'defeat_trainer_port_courier',
  'talk_npc_healer',
  'buy_item_great_ball',
  'visit_map_route_ruins',
  'talk_npc_ruins_scout',
  'visit_map_ashen_dojo',
  'defeat_trainer_dojo_apprentice',
  'defeat_trainer_dojo_master',
  'talk_npc_dojo_medic',
  'defeat_trainer_ruins_sage',
  'defeat_trainer_ruins_sentinel',
  'talk_npc_archivist',
  'talk_npc_relic_hunter',
  'talk_npc_grove_scholar',
  'visit_map_ruins_shrine',
  'talk_npc_shrine_acolyte',
  'talk_npc_shrine_keeper',
  'defeat_trainer_shrine_oracle',
  'visit_map_final_summit',
  'defeat_trainer_archon_kaelus',
  'talk_npc_summit_herald',
  'talk_npc_mom_house',
  'talk_npc_port_dockmaster',
];

for (const ev of scenario) {
  applyEvent(ev, events, stateMap);
}

const notStarted = quests.filter((q) => !stateMap[q.id]?.started).map((q) => q.id);
const notCompleted = quests.filter((q) => !stateMap[q.id]?.completed).map((q) => q.id);

if (notStarted.length > 0 || notCompleted.length > 0) {
  throw new Error(
    `scenario progression failed | not_started=${notStarted.join(',') || '-'} | not_completed=${notCompleted.join(',') || '-'}`,
  );
}

const completedCount = quests.filter((q) => stateMap[q.id]?.completed).length;
console.log(`quest progression simulation ok | quests=${quests.length} completed=${completedCount} events_applied=${scenario.length}`);
