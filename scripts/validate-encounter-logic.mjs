import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const overworldPath = path.join(root, 'src', 'scenes', 'OverworldScene.ts');
const battleScenePath = path.join(root, 'src', 'scenes', 'BattleScene.ts');

const overSrc = fs.readFileSync(overworldPath, 'utf8');
const battleSrc = fs.readFileSync(battleScenePath, 'utf8');

const checks = [
  {
    name: 'Overworld computes missing/unseen dex sets for encounters',
    ok: /getDexEntries\(\)/.test(overSrc)
      && /missingSet/.test(overSrc)
      && /unseenSet/.test(overSrc),
  },
  {
    name: 'Overworld supports tracked dex target boost in encounters',
    ok: /getTrackedDexId\(\)/.test(overSrc)
      && /trackedId/.test(overSrc)
      && /trackedId\) && Math\.random\(\) < 0\.22/.test(overSrc),
  },
  {
    name: 'Overworld has weighted encounter picker',
    ok: /_pickWeightedEncounterId\(/.test(overSrc)
      && /w \*= 2\.6/.test(overSrc)
      && /w \*= 4\.2/.test(overSrc),
  },
  {
    name: 'Battle capture uses status multiplier',
    ok: /_getCaptureStatusMultiplier\(/.test(battleSrc)
      && /chanceBase \* ball\.mult \* statusMult/.test(battleSrc),
  },
];

const failed = checks.filter((c) => !c.ok);
if (failed.length > 0) {
  throw new Error(`encounter logic check failed: ${failed.map((f) => f.name).join(' | ')}`);
}

console.log(`encounter logic ok | checks=${checks.length}`);

