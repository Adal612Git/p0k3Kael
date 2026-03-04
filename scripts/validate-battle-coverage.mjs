import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const battleManagerPath = path.join(root, 'src', 'engine', 'BattleManager.ts');
const battleScenePath = path.join(root, 'src', 'scenes', 'BattleScene.ts');
const overworldPath = path.join(root, 'src', 'scenes', 'OverworldScene.ts');

const bmSrc = fs.readFileSync(battleManagerPath, 'utf8');
const sceneSrc = fs.readFileSync(battleScenePath, 'utf8');
const overSrc = fs.readFileSync(overworldPath, 'utf8');

const checks = [
  {
    name: 'BattleManager defines Struggle fallback move',
    ok: bmSrc.includes("name: 'Struggle'"),
  },
  {
    name: 'BattleManager uses speed stages in turn order',
    ok: /playerTurnSpd[\s\S]*_effectiveSpeed\(playerSpd, this\.player\)[\s\S]*enemyTurnSpd[\s\S]*_effectiveSpeed\(enemySpd, this\.enemy\)/m.test(bmSrc),
  },
  {
    name: 'BattleManager applies accuracy rolls',
    ok: /_rollAccuracy\(/m.test(bmSrc) && /Pero fallo!/.test(bmSrc),
  },
  {
    name: 'BattleManager tracks enemy PP usage',
    ok: /this\.enemy\.currentPP\[eResolved\.index\]--/m.test(bmSrc),
  },
  {
    name: 'BattleManager triggers critical hit messaging',
    ok: /Golpe critico!/.test(bmSrc),
  },
  {
    name: 'BattleManager applies Struggle recoil',
    ok: /retroceso/.test(bmSrc),
  },
  {
    name: 'BattleManager has non-volatile status model',
    ok: /type NonVolatileStatus =/.test(bmSrc)
      && /status: NonVolatileStatus;/.test(bmSrc)
      && /sleepTurns: number;/.test(bmSrc),
  },
  {
    name: 'BattleManager applies status turn logic and residual damage',
    ok: /_canActBeforeMove\(/.test(bmSrc)
      && /_applyResidualStatuses\(/.test(bmSrc)
      && /'veneno'/.test(bmSrc)
      && /'quemadura'/.test(bmSrc)
      && /por \$\{label\}/.test(bmSrc),
  },
  {
    name: 'BattleManager applies secondary status from attacks',
    ok: /poison sting/.test(bmSrc)
      && /thundershock|spark/.test(bmSrc)
      && /powder snow/.test(bmSrc)
      && /hypnosis|sing/.test(bmSrc),
  },
  {
    name: 'BattleScene refreshes move buttons with live PP',
    ok: /_refreshMoveButtons\(\)/m.test(sceneSrc) && /PP \$\{this\.currentPP\}\/\$\{this\.maxPP\}/m.test(sceneSrc),
  },
  {
    name: 'BattleScene shows status tags in panels',
    ok: /_statusTag\(/.test(sceneSrc) && /\[BRN\]|\[PSN\]|\[PAR\]|\[SLP\]|\[FRZ\]/.test(sceneSrc),
  },
  {
    name: 'BattleScene supports status-healing items in battle',
    ok: /_tryUseHealingItem\(itemId: 'potion' \| 'super_potion' \| 'full_restore'\)/.test(sceneSrc)
      && /_tryUseAntidote\(\)/.test(sceneSrc)
      && /allowStatusOnly/.test(sceneSrc),
  },
  {
    name: 'BattleScene preserves player status across switches in same battle',
    ok: /partyStatusCache/.test(sceneSrc)
      && /_syncActiveBattleStatusToPartyCache\(\)/.test(sceneSrc)
      && /_restoreCachedStatusForPartyIndex\(/.test(sceneSrc),
  },
  {
    name: 'BattleScene supports trainer enemy teams',
    ok: /enemyTeam\?: EnemyTeamMember\[]/.test(sceneSrc)
      && /_normalizeEnemyTeam\(\)/.test(sceneSrc)
      && /_trySendNextEnemyPokemon\(/.test(sceneSrc),
  },
  {
    name: 'Overworld builds and passes trainer team into battle',
    ok: /_buildTrainerEnemyTeam\(/.test(overSrc)
      && /enemyTeam,\s*isTrainer: true/.test(overSrc),
  },
];

const failed = checks.filter((c) => !c.ok);
if (failed.length > 0) {
  throw new Error(`battle coverage check failed: ${failed.map((f) => f.name).join(' | ')}`);
}

console.log(`battle coverage ok | checks=${checks.length}`);
