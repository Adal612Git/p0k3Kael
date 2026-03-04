import type { MoveData, PokemonBaseData } from '../data/pokedex';
import { getTypeEffectiveness } from '../data/typeChart';

export type NonVolatileStatus = 'none' | 'poison' | 'burn' | 'paralysis' | 'sleep' | 'freeze';

export interface PokemonState {
    baseData: PokemonBaseData;
    level: number;
    currentHP: number;
    maxHP: number;
    currentPP: number[];
    atkStage: number;
    defStage: number;
    spdStage: number;
    status: NonVolatileStatus;
    sleepTurns: number;
}

export interface TurnResult {
    playerDamage: number;
    enemyDamage: number;
    playerMoveUsed: string;
    enemyMoveUsed: string;
    battleOver: boolean;
    playerWon: boolean;
    log: string[];
}

export interface EnemyTurnResult {
    enemyDamage: number;
    enemyMoveUsed: string;
    battleOver: boolean;
    log: string[];
}

function calcMaxHP(base: number, level: number): number {
    return Math.floor(((2 * base * level) / 100) + level + 10);
}

function calcStat(base: number, level: number): number {
    return Math.floor(((2 * base * level) / 100) + 5);
}

function stageMultiplier(stage: number): number {
    const table = [2 / 8, 2 / 7, 2 / 6, 2 / 5, 2 / 4, 2 / 3, 1, 3 / 2, 4 / 2, 5 / 2, 6 / 2, 7 / 2, 8 / 2];
    return table[Math.max(0, Math.min(table.length - 1, stage + 6))];
}

function clampStage(stage: number): number {
    return Math.max(-6, Math.min(6, stage));
}

function calcDamage(
    attackerLevel: number,
    power: number,
    atk: number,
    def: number,
    atkStage: number,
    defStage: number,
    mult = 1,
): number {
    if (power <= 0) return 0;
    if (mult <= 0) return 0;

    const modAtk = Math.floor(atk * stageMultiplier(atkStage));
    const modDef = Math.max(1, Math.floor(def * stageMultiplier(defStage)));
    const base = Math.floor((Math.floor((2 * attackerLevel) / 5 + 2) * power * modAtk) / modDef / 50) + 2;
    const rand = (85 + Math.floor(Math.random() * 16)) / 100;
    const dmg = Math.floor(base * rand * Math.max(0, mult));
    return Math.max(1, dmg);
}

function pickEnemyMove(moves: MoveData[]): MoveData {
    return moves[Math.floor(Math.random() * moves.length)];
}

const STRUGGLE_MOVE: MoveData = {
    name: 'Struggle',
    type: 'Normal',
    category: 'physical',
    power: 50,
    pp: 1,
    accuracy: 100,
};

interface ResolvedMove {
    move: MoveData;
    index: number;
    isStruggle: boolean;
    noPPMessage: string | null;
}

export class BattleManager {
    player: PokemonState;
    enemy: PokemonState;

    constructor(playerState: PokemonState, enemyState: PokemonState) {
        this.player = playerState;
        this.enemy = enemyState;
    }

    static createState(base: PokemonBaseData, level: number): PokemonState {
        const maxHP = calcMaxHP(base.baseHP, level);
        return {
            baseData: base,
            level,
            currentHP: maxHP,
            maxHP,
            currentPP: base.learnset.map((m) => m.pp),
            atkStage: 0,
            defStage: 0,
            spdStage: 0,
            status: 'none',
            sleepTurns: 0,
        };
    }

    executeTurn(playerMoveIndex: number): TurnResult {
        const log: string[] = [];
        let playerDamage = 0;
        let enemyDamage = 0;

        const pResolved = this._resolvePlayerMove(playerMoveIndex);
        const eResolved = this._resolveEnemyMove();
        const pMove = pResolved.move;
        const eMove = eResolved.move;

        const playerAtk = calcStat(this.player.baseData.baseAtk, this.player.level);
        const playerSAtk = calcStat(this.player.baseData.baseSAtk, this.player.level);
        const playerDef = calcStat(this.player.baseData.baseDef, this.player.level);
        const playerSDef = calcStat(this.player.baseData.baseSDef, this.player.level);
        const playerSpd = calcStat(this.player.baseData.baseSpd, this.player.level);

        const enemyAtk = calcStat(this.enemy.baseData.baseAtk, this.enemy.level);
        const enemySAtk = calcStat(this.enemy.baseData.baseSAtk, this.enemy.level);
        const enemyDef = calcStat(this.enemy.baseData.baseDef, this.enemy.level);
        const enemySDef = calcStat(this.enemy.baseData.baseSDef, this.enemy.level);
        const enemySpd = calcStat(this.enemy.baseData.baseSpd, this.enemy.level);

        if (!pResolved.isStruggle && pResolved.index >= 0 && this.player.currentPP[pResolved.index] > 0) {
            this.player.currentPP[pResolved.index]--;
        }
        if (!eResolved.isStruggle && eResolved.index >= 0 && this.enemy.currentPP[eResolved.index] > 0) {
            this.enemy.currentPP[eResolved.index]--;
        }

        const applyPlayerMove = () => {
            if (pResolved.noPPMessage) log.push(pResolved.noPPMessage);
            if (!this._canActBeforeMove(this.player, log)) return;
            log.push(`${this.player.baseData.name} uso ${pMove.name}!`);
            if (!this._rollAccuracy(pMove)) {
                log.push('Pero fallo!');
                return;
            }
            if (pMove.power <= 0) {
                this._applyStatusMove(this.player, this.enemy, pMove, log);
                return;
            }
            const useSpecial = pMove.category === 'special';
            const atkBurnMult = !useSpecial && this.player.status === 'burn' ? 0.5 : 1;
            const atk = Math.max(1, Math.floor((useSpecial ? playerSAtk : playerAtk) * atkBurnMult));
            const def = useSpecial ? enemySDef : enemyDef;
            const stab = pMove.type === this.player.baseData.type1 || pMove.type === this.player.baseData.type2 ? 1.5 : 1;
            const typeMult = getTypeEffectiveness(pMove.type, this.enemy.baseData.type1, this.enemy.baseData.type2);
            const critical = this._rollCritical(playerSpd, false);
            const critMult = critical ? 1.75 : 1;
            const dmg = calcDamage(this.player.level, pMove.power, atk, def, this.player.atkStage, this.enemy.defStage, stab * typeMult * critMult);
            this.enemy.currentHP = Math.max(0, this.enemy.currentHP - dmg);
            playerDamage = dmg;
            log.push(`Causo ${dmg} de dano!`);
            if (critical) log.push('Golpe critico!');
            this._appendEffectivenessLog(typeMult, log);
            if (this.enemy.currentHP > 0) {
                this._tryApplySecondaryStatus(this.enemy, pMove, log);
            }
            if (pResolved.isStruggle) {
                const recoil = Math.max(1, Math.floor(dmg / 4));
                this.player.currentHP = Math.max(0, this.player.currentHP - recoil);
                log.push(`${this.player.baseData.name} sufrio ${recoil} de retroceso!`);
            }
        };

        const applyEnemyMove = () => {
            if (eResolved.noPPMessage) log.push(eResolved.noPPMessage);
            if (!this._canActBeforeMove(this.enemy, log)) return;
            log.push(`${this.enemy.baseData.name} uso ${eMove.name}!`);
            if (!this._rollAccuracy(eMove)) {
                log.push('Pero fallo!');
                return;
            }
            if (eMove.power <= 0) {
                this._applyStatusMove(this.enemy, this.player, eMove, log);
                return;
            }
            const useSpecial = eMove.category === 'special';
            const atkBurnMult = !useSpecial && this.enemy.status === 'burn' ? 0.5 : 1;
            const atk = Math.max(1, Math.floor((useSpecial ? enemySAtk : enemyAtk) * atkBurnMult));
            const def = useSpecial ? playerSDef : playerDef;
            const stab = eMove.type === this.enemy.baseData.type1 || eMove.type === this.enemy.baseData.type2 ? 1.5 : 1;
            const typeMult = getTypeEffectiveness(eMove.type, this.player.baseData.type1, this.player.baseData.type2);
            const critical = this._rollCritical(enemySpd, true);
            const critMult = critical ? 1.75 : 1;
            const dmg = calcDamage(this.enemy.level, eMove.power, atk, def, this.enemy.atkStage, this.player.defStage, stab * typeMult * critMult);
            this.player.currentHP = Math.max(0, this.player.currentHP - dmg);
            enemyDamage = dmg;
            log.push(`Causo ${dmg} de dano!`);
            if (critical) log.push('Golpe critico!');
            this._appendEffectivenessLog(typeMult, log);
            if (this.player.currentHP > 0) {
                this._tryApplySecondaryStatus(this.player, eMove, log);
            }
            if (eResolved.isStruggle) {
                const recoil = Math.max(1, Math.floor(dmg / 4));
                this.enemy.currentHP = Math.max(0, this.enemy.currentHP - recoil);
                log.push(`${this.enemy.baseData.name} sufrio ${recoil} de retroceso!`);
            }
        };

        const playerTurnSpd = this._effectiveSpeed(playerSpd, this.player);
        const enemyTurnSpd = this._effectiveSpeed(enemySpd, this.enemy);
        const playerFirst = playerTurnSpd >= enemyTurnSpd;
        if (playerFirst) {
            applyPlayerMove();
            if (this.enemy.currentHP > 0) applyEnemyMove();
        } else {
            applyEnemyMove();
            if (this.player.currentHP > 0) applyPlayerMove();
        }

        if (this.player.currentHP > 0 && this.enemy.currentHP > 0) {
            this._applyResidualStatuses(log);
        }

        const playerFainted = this.player.currentHP <= 0;
        const enemyFainted = this.enemy.currentHP <= 0;
        if (enemyFainted) log.push(`${this.enemy.baseData.name} fue derrotado!`);
        if (playerFainted) log.push(`${this.player.baseData.name} se debilito!`);

        return {
            playerDamage,
            enemyDamage,
            playerMoveUsed: pMove.name,
            enemyMoveUsed: eMove.name,
            battleOver: playerFainted || enemyFainted,
            playerWon: enemyFainted && !playerFainted,
            log,
        };
    }

    executeEnemyTurn(): EnemyTurnResult {
        const log: string[] = [];
        let enemyDamage = 0;

        const eResolved = this._resolveEnemyMove();
        const eMove = eResolved.move;
        const enemyAtk = calcStat(this.enemy.baseData.baseAtk, this.enemy.level);
        const enemySAtk = calcStat(this.enemy.baseData.baseSAtk, this.enemy.level);
        const playerDef = calcStat(this.player.baseData.baseDef, this.player.level);
        const playerSDef = calcStat(this.player.baseData.baseSDef, this.player.level);
        const enemySpd = calcStat(this.enemy.baseData.baseSpd, this.enemy.level);

        if (!eResolved.isStruggle && eResolved.index >= 0 && this.enemy.currentPP[eResolved.index] > 0) {
            this.enemy.currentPP[eResolved.index]--;
        }

        if (eResolved.noPPMessage) log.push(eResolved.noPPMessage);
        if (!this._canActBeforeMove(this.enemy, log)) {
            // no-op
        } else {
            log.push(`${this.enemy.baseData.name} uso ${eMove.name}!`);
            if (!this._rollAccuracy(eMove)) {
                log.push('Pero fallo!');
            } else if (eMove.power <= 0) {
                this._applyStatusMove(this.enemy, this.player, eMove, log);
            } else {
                const useSpecial = eMove.category === 'special';
                const atkBurnMult = !useSpecial && this.enemy.status === 'burn' ? 0.5 : 1;
                const atk = Math.max(1, Math.floor((useSpecial ? enemySAtk : enemyAtk) * atkBurnMult));
                const def = useSpecial ? playerSDef : playerDef;
                const stab = eMove.type === this.enemy.baseData.type1 || eMove.type === this.enemy.baseData.type2 ? 1.5 : 1;
                const typeMult = getTypeEffectiveness(eMove.type, this.player.baseData.type1, this.player.baseData.type2);
                const critical = this._rollCritical(enemySpd, true);
                const critMult = critical ? 1.75 : 1;
                const dmg = calcDamage(this.enemy.level, eMove.power, atk, def, this.enemy.atkStage, this.player.defStage, stab * typeMult * critMult);
                this.player.currentHP = Math.max(0, this.player.currentHP - dmg);
                enemyDamage = dmg;
                log.push(`Causo ${dmg} de dano!`);
                if (critical) log.push('Golpe critico!');
                this._appendEffectivenessLog(typeMult, log);
                if (this.player.currentHP > 0) {
                    this._tryApplySecondaryStatus(this.player, eMove, log);
                }
                if (eResolved.isStruggle) {
                    const recoil = Math.max(1, Math.floor(dmg / 4));
                    this.enemy.currentHP = Math.max(0, this.enemy.currentHP - recoil);
                    log.push(`${this.enemy.baseData.name} sufrio ${recoil} de retroceso!`);
                }
            }
        }
        if (this.player.currentHP > 0 && this.enemy.currentHP > 0) {
            this._applyResidualStatuses(log);
        }
        if (this.player.currentHP <= 0) {
            log.push(`${this.player.baseData.name} se debilito!`);
        }

        return {
            enemyDamage,
            enemyMoveUsed: eMove.name,
            battleOver: this.player.currentHP <= 0,
            log,
        };
    }

    private _appendEffectivenessLog(mult: number, log: string[]): void {
        if (mult <= 0) {
            log.push('No afecta...');
            return;
        }
        if (mult >= 2) {
            log.push('Es super efectivo!');
            return;
        }
        if (mult < 1) {
            log.push('No es muy efectivo...');
        }
    }

    private _canActBeforeMove(attacker: PokemonState, log: string[]): boolean {
        if (attacker.status === 'sleep') {
            if (attacker.sleepTurns > 0) {
                attacker.sleepTurns -= 1;
            }
            if (attacker.sleepTurns > 0) {
                log.push(`${attacker.baseData.name} sigue dormido.`);
                return false;
            }
            attacker.status = 'none';
            log.push(`${attacker.baseData.name} desperto!`);
            return true;
        }

        if (attacker.status === 'freeze') {
            if (Math.random() < 0.2) {
                attacker.status = 'none';
                log.push(`${attacker.baseData.name} se descongelo!`);
                return true;
            }
            log.push(`${attacker.baseData.name} esta congelado!`);
            return false;
        }

        if (attacker.status === 'paralysis' && Math.random() < 0.25) {
            log.push(`${attacker.baseData.name} esta paralizado. No pudo moverse!`);
            return false;
        }

        return true;
    }

    private _applyResidualStatuses(log: string[]): void {
        const apply = (target: PokemonState): void => {
            if (target.currentHP <= 0) return;
            if (target.status !== 'poison' && target.status !== 'burn') return;

            const dmg = Math.max(1, Math.floor(target.maxHP / 8));
            target.currentHP = Math.max(0, target.currentHP - dmg);
            const label = target.status === 'poison' ? 'veneno' : 'quemadura';
            log.push(`${target.baseData.name} sufre ${dmg} por ${label}.`);
        };

        apply(this.player);
        apply(this.enemy);
    }

    private _tryApplySecondaryStatus(defender: PokemonState, move: MoveData, log: string[]): void {
        const moveName = move.name.toLowerCase();
        if (moveName === 'poison sting') {
            if (Math.random() < 0.3) this._tryInflictStatus(defender, 'poison', log);
            return;
        }
        if (moveName === 'ember' || moveName === 'flame wheel') {
            if (Math.random() < 0.1) this._tryInflictStatus(defender, 'burn', log);
            return;
        }
        if (moveName === 'thundershock') {
            if (Math.random() < 0.1) this._tryInflictStatus(defender, 'paralysis', log);
            return;
        }
        if (moveName === 'spark' || moveName === 'lick') {
            if (Math.random() < 0.3) this._tryInflictStatus(defender, 'paralysis', log);
            return;
        }
        if (moveName === 'powder snow') {
            if (Math.random() < 0.1) this._tryInflictStatus(defender, 'freeze', log);
        }
    }

    private _tryInflictStatus(defender: PokemonState, status: NonVolatileStatus, log: string[]): void {
        if (status === 'none') return;
        if (defender.currentHP <= 0) return;
        if (defender.status !== 'none') return;
        if (!this._canInflictStatus(defender, status)) return;

        defender.status = status;
        if (status === 'sleep') {
            defender.sleepTurns = 1 + Math.floor(Math.random() * 3);
        } else {
            defender.sleepTurns = 0;
        }
        const statusName = this._statusLabel(status);
        log.push(`${defender.baseData.name} quedo con ${statusName}!`);
    }

    private _canInflictStatus(defender: PokemonState, status: NonVolatileStatus): boolean {
        if (status === 'poison') {
            return defender.baseData.type1 !== 'Poison'
                && defender.baseData.type2 !== 'Poison'
                && defender.baseData.type1 !== 'Steel'
                && defender.baseData.type2 !== 'Steel';
        }
        if (status === 'burn') {
            return defender.baseData.type1 !== 'Fire' && defender.baseData.type2 !== 'Fire';
        }
        if (status === 'freeze') {
            return defender.baseData.type1 !== 'Ice' && defender.baseData.type2 !== 'Ice';
        }
        return true;
    }

    private _statusLabel(status: NonVolatileStatus): string {
        switch (status) {
            case 'poison': return 'veneno';
            case 'burn': return 'quemadura';
            case 'paralysis': return 'paralisis';
            case 'sleep': return 'sueno';
            case 'freeze': return 'congelacion';
            default: return 'estado';
        }
    }

    private _applyStatusMove(attacker: PokemonState, defender: PokemonState, move: MoveData, log: string[]): void {
        const name = move.name.toLowerCase();
        if (name === 'growl') {
            const before = defender.atkStage;
            defender.atkStage = clampStage(defender.atkStage - 1);
            if (defender.atkStage === before) log.push(`Ataque de ${defender.baseData.name} no puede bajar mas.`);
            else log.push(`Ataque de ${defender.baseData.name} bajo.`);
            return;
        }
        if (name === 'leer' || name === 'tail whip') {
            const before = defender.defStage;
            defender.defStage = clampStage(defender.defStage - 1);
            if (defender.defStage === before) log.push(`Defensa de ${defender.baseData.name} no puede bajar mas.`);
            else log.push(`Defensa de ${defender.baseData.name} bajo.`);
            return;
        }
        if (name === 'string shot') {
            const before = defender.spdStage;
            defender.spdStage = clampStage(defender.spdStage - 1);
            if (defender.spdStage === before) log.push(`Velocidad de ${defender.baseData.name} no puede bajar mas.`);
            else log.push(`Velocidad de ${defender.baseData.name} bajo.`);
            return;
        }
        if (name === 'harden') {
            const before = attacker.defStage;
            attacker.defStage = clampStage(attacker.defStage + 1);
            if (attacker.defStage === before) log.push(`Defensa de ${attacker.baseData.name} no puede subir mas.`);
            else log.push(`Defensa de ${attacker.baseData.name} subio.`);
            return;
        }
        if (name === 'agility') {
            const before = attacker.spdStage;
            attacker.spdStage = clampStage(attacker.spdStage + 2);
            if (attacker.spdStage === before) log.push(`Velocidad de ${attacker.baseData.name} no puede subir mas.`);
            else log.push(`Velocidad de ${attacker.baseData.name} subio mucho.`);
            return;
        }
        if (name === 'hypnosis' || name === 'sing') {
            if (!this._canInflictStatus(defender, 'sleep')) {
                log.push('Pero no funciono.');
                return;
            }
            if (defender.status !== 'none') {
                log.push(`${defender.baseData.name} ya tiene un estado.`);
                return;
            }
            this._tryInflictStatus(defender, 'sleep', log);
            return;
        }
        log.push('No tuvo efecto notable.');
    }

    private _resolvePlayerMove(playerMoveIndex: number): ResolvedMove {
        const moves = this.player.baseData.learnset;
        if (moves.length <= 0) {
            return {
                move: STRUGGLE_MOVE,
                index: -1,
                isStruggle: true,
                noPPMessage: `${this.player.baseData.name} no tiene movimientos!`,
            };
        }
        const safeIndex = Math.max(0, Math.min(moves.length - 1, Math.floor(playerMoveIndex)));
        const pp = this.player.currentPP[safeIndex] ?? 0;
        if (pp > 0) {
            return { move: moves[safeIndex], index: safeIndex, isStruggle: false, noPPMessage: null };
        }
        return {
            move: STRUGGLE_MOVE,
            index: -1,
            isStruggle: true,
            noPPMessage: `${this.player.baseData.name} no tiene PP para ese movimiento!`,
        };
    }

    private _resolveEnemyMove(): ResolvedMove {
        const moves = this.enemy.baseData.learnset;
        if (moves.length <= 0) {
            return {
                move: STRUGGLE_MOVE,
                index: -1,
                isStruggle: true,
                noPPMessage: `${this.enemy.baseData.name} no tiene movimientos!`,
            };
        }

        const usableIndexes: number[] = [];
        for (let i = 0; i < moves.length; i++) {
            if ((this.enemy.currentPP[i] ?? 0) > 0) usableIndexes.push(i);
        }
        if (usableIndexes.length <= 0) {
            return {
                move: STRUGGLE_MOVE,
                index: -1,
                isStruggle: true,
                noPPMessage: `${this.enemy.baseData.name} no tiene PP!`,
            };
        }
        const scored = usableIndexes.map((idx) => ({
            idx,
            score: this._scoreEnemyMove(idx, moves[idx] ?? STRUGGLE_MOVE),
        }));
        scored.sort((a, b) => b.score - a.score);

        let idx = scored[0]?.idx ?? usableIndexes[0];
        const top = scored[0]?.score ?? 0;
        const second = scored[1]?.score ?? -Infinity;
        if (scored.length > 1 && second >= top * 0.86 && Math.random() < 0.33) {
            idx = scored[1].idx;
        }

        return {
            move: moves[idx] ?? pickEnemyMove(moves),
            index: idx,
            isStruggle: false,
            noPPMessage: null,
        };
    }

    private _scoreEnemyMove(index: number, move: MoveData): number {
        const acc = Number.isFinite(move.accuracy) ? Math.max(1, Math.min(100, Math.floor(move.accuracy))) : 100;
        const accMult = acc / 100;

        if (move.power <= 0) {
            return this._scoreEnemyStatusMove(move);
        }

        const estimatedDamage = this._estimateMoveDamage(this.enemy, this.player, move);
        if (estimatedDamage <= 0) return 0;

        let score = estimatedDamage * accMult;
        if (estimatedDamage >= this.player.currentHP) score += 180;
        if (this.player.currentHP <= Math.floor(this.player.maxHP * 0.35)) score += 45;
        if ((this.enemy.currentPP[index] ?? 0) <= 1) score -= 2;
        return score;
    }

    private _scoreEnemyStatusMove(move: MoveData): number {
        const name = move.name.toLowerCase();
        if (name === 'hypnosis' || name === 'sing') {
            return this.player.status === 'none' ? 72 : 5;
        }
        if (name === 'growl') {
            return this.player.atkStage > -3 ? 28 : 4;
        }
        if (name === 'leer' || name === 'tail whip') {
            return this.player.defStage > -3 ? 31 : 4;
        }
        if (name === 'string shot') {
            return this.player.spdStage > -2 ? 24 : 3;
        }
        if (name === 'harden') {
            return this.enemy.defStage < 3 ? 22 : 3;
        }
        if (name === 'agility') {
            return this.enemy.spdStage < 3 ? 23 : 3;
        }
        return 8;
    }

    private _estimateMoveDamage(attacker: PokemonState, defender: PokemonState, move: MoveData): number {
        if (move.power <= 0) return 0;

        const useSpecial = move.category === 'special';
        const attackerAtkBase = useSpecial
            ? calcStat(attacker.baseData.baseSAtk, attacker.level)
            : calcStat(attacker.baseData.baseAtk, attacker.level);
        const defenderDefBase = useSpecial
            ? calcStat(defender.baseData.baseSDef, defender.level)
            : calcStat(defender.baseData.baseDef, defender.level);

        const attackBurnMult = !useSpecial && attacker.status === 'burn' ? 0.5 : 1;
        const atk = Math.max(1, Math.floor(attackerAtkBase * attackBurnMult));
        const atkStage = attacker.atkStage;
        const defStage = defender.defStage;
        const stab = move.type === attacker.baseData.type1 || move.type === attacker.baseData.type2 ? 1.5 : 1;
        const typeMult = getTypeEffectiveness(move.type, defender.baseData.type1, defender.baseData.type2);
        if (typeMult <= 0) return 0;

        const modAtk = Math.floor(atk * stageMultiplier(atkStage));
        const modDef = Math.max(1, Math.floor(defenderDefBase * stageMultiplier(defStage)));
        const base = Math.floor((Math.floor((2 * attacker.level) / 5 + 2) * move.power * modAtk) / modDef / 50) + 2;
        const estimated = Math.floor(base * 0.93 * stab * typeMult);
        return Math.max(1, estimated);
    }

    private _rollAccuracy(move: MoveData): boolean {
        const acc = Number.isFinite(move.accuracy) ? Math.max(1, Math.min(100, Math.floor(move.accuracy))) : 100;
        if (acc >= 100) return true;
        return Math.random() * 100 < acc;
    }

    private _rollCritical(speedStat: number, enemySide: boolean): boolean {
        // Gen-like feel: faster Pokemon crit slightly more often, capped to avoid spam.
        const base = Math.max(0.04, Math.min(0.16, speedStat / 520));
        const bias = enemySide ? 0 : 0.01;
        return Math.random() < Math.min(0.22, base + bias);
    }

    private _effectiveSpeed(baseSpd: number, state: PokemonState): number {
        const staged = Math.max(1, Math.floor(baseSpd * stageMultiplier(state.spdStage)));
        if (state.status === 'paralysis') {
            return Math.max(1, Math.floor(staged * 0.5));
        }
        return staged;
    }
}

export type { MoveData };
