import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const gamePath = path.join(root, 'src', 'engine', 'Game.ts');
const overPath = path.join(root, 'src', 'scenes', 'OverworldScene.ts');

const gameSrc = fs.readFileSync(gamePath, 'utf8');
const overSrc = fs.readFileSync(overPath, 'utf8');

const checks = [
  {
    name: 'Game has global page-hide autosave hooks',
    ok: gameSrc.includes("addEventListener('visibilitychange', this._visibilitySaveHandler)")
      && gameSrc.includes("addEventListener('pagehide', this._pageHideSaveHandler)"),
  },
  {
    name: 'Game.setEvent persists progress',
    ok: /setEvent\([\s\S]*?\{[\s\S]*?_saveProgress\(\);[\s\S]*?\n\s*return updates;[\s\S]*?\n\s*\}/m.test(gameSrc),
  },
  {
    name: 'Game.setWorldPosition persists progress',
    ok: /setWorldPosition\([\s\S]*?\{[\s\S]*?_saveProgress\(\);[\s\S]*?\n\s*\}/m.test(gameSrc),
  },
  {
    name: 'Overworld has immediate world save helper',
    ok: overSrc.includes('private _saveWorldNow(): void'),
  },
  {
    name: 'Overworld saves on page hide',
    ok: overSrc.includes("addEventListener('pagehide', this._pageHideSaveHandler)")
      && overSrc.includes("removeEventListener('pagehide', this._pageHideSaveHandler)"),
  },
  {
    name: 'Overworld saves before wild battle',
    ok: /_startWildEncounter\([\s\S]*?_saveWorldNow\(\);[\s\S]*?game\.scenes\.push\(/m.test(overSrc),
  },
  {
    name: 'Overworld saves before trainer battle',
    ok: /_startTrainerBattle\([\s\S]*?_saveWorldNow\(\);[\s\S]*?game\.scenes\.push\(/m.test(overSrc),
  },
  {
    name: 'Overworld flushes on exit',
    ok: /onExit\(\): void \{[\s\S]*?_saveWorldNow\(\);[\s\S]*?\}/m.test(overSrc),
  },
];

const failed = checks.filter((c) => !c.ok);
if (failed.length > 0) {
  throw new Error(`save coverage check failed: ${failed.map((f) => f.name).join(' | ')}`);
}

console.log(`save coverage ok | checks=${checks.length}`);
