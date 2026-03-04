import { Assets, Container, Graphics, Sprite, Text, TextStyle, Texture, type Application } from 'pixi.js';
import { Game } from '../engine/Game';
import type { Scene } from '../engine/SceneManager';
import { HPBar } from '../ui/HPBar';
import { BattleManager } from '../engine/BattleManager';
import type { MoveData, NonVolatileStatus, PokemonState } from '../engine/BattleManager';
import { getBaseData } from '../data/pokedex';
import { AssetLoader } from '../engine/AssetLoader';
import { createNDSOverlay } from '../ui/NDSOverlay';
import { getItemDef, type ItemId } from '../data/items';

export interface EnemyTeamMember {
    pokeId: number;
    level: number;
}

export interface BattleConfig {
    /** Player's Pokemon Pokedex id, e.g. 4 for Charmander */
    playerPokeId: number;
    playerLevel: number;
    /** Optional index in player's party to battle with */
    playerPartyIndex?: number;
    /** Enemy Pokemon Pokedex id */
    enemyPokeId: number;
    enemyLevel: number;
    enemyTeam?: EnemyTeamMember[];
    /** If true, escape is not possible (trainer battle) */
    isTrainer?: boolean;
    /** Optional seed for trainer portrait selection */
    trainerTag?: string;
    /** Optional explicit trainer name for intro text */
    trainerName?: string;
    /** Marks boss-like trainer encounter visuals/rewards */
    bossBattle?: boolean;
}

interface HPPanelRefs {
    hpBar: HPBar;
    nameText: Text;
    levelText: Text;
    hpText: Text;
}

export class BattleScene implements Scene {
    readonly root: Container;
    private app!: Application;

    private config: BattleConfig;
    private bm!: BattleManager;
    private playerState!: PokemonState;
    private enemyState!: PokemonState;
    private enemyTeam: EnemyTeamMember[] = [];
    private enemyTeamCursor = 0;

    // UI
    private playerPanel!: HPPanelRefs;
    private enemyPanel!: HPPanelRefs;
    private movesMenuContainer!: Container;
    private moveButtons: MoveButton[] = [];
    private dialogContainer!: Container;
    private dialogText!: Text;
    private dialogHintText!: Text;

    // Input state
    private selectedMove = 0;
    private waitingForInput = true;
    private logPages: string[][] = [];
    private logPageIdx = 0;
    private playerPartyIndex = 0;
    private readonly partyStatusCache = new Map<number, { status: NonVolatileStatus; sleepTurns: number }>();
    private forceBattleEnd = false;
    private finalized = false;
    private battleOutcome: 'ongoing' | 'victory' | 'defeat' | 'escaped' | 'captured' = 'ongoing';

    constructor(config?: BattleConfig) {
        this.root = new Container();
        this.config = config ?? {
            playerPokeId: 4,
            playerLevel: 5,
            enemyPokeId: 19,
            enemyLevel: 3,
        };
    }

    async onEnter(app: Application): Promise<void> {
        this.app = app;
        const W = app.screen.width;
        const H = app.screen.height;

        await AssetLoader.loadBattleAssets();

        const game = Game.getInstance();
        let partyIndex = this.config.playerPartyIndex ?? game.getFirstUsablePartyIndex();
        if (partyIndex < 0) {
            game.handleFullDefeat();
            partyIndex = game.getFirstUsablePartyIndex();
        }
        if (partyIndex < 0) partyIndex = 0;
        game.setActivePartyIndex(partyIndex);
        this.playerPartyIndex = partyIndex;

        const partyMon = game.getParty()[partyIndex];
        const playerPokeId = partyMon?.pokeId ?? this.config.playerPokeId;
        const playerLevel = partyMon?.level ?? this.config.playerLevel;

        this.playerState = BattleManager.createState(getBaseData(playerPokeId), playerLevel);
        if (partyMon) {
            this.playerState.currentHP = Math.max(1, Math.min(this.playerState.maxHP, partyMon.currentHP));
        }
        this.partyStatusCache.clear();
        this.partyStatusCache.set(this.playerPartyIndex, { status: this.playerState.status, sleepTurns: this.playerState.sleepTurns });
        this.enemyTeam = this._normalizeEnemyTeam();
        this.enemyTeamCursor = 0;
        const firstEnemy = this.enemyTeam[0] ?? {
            pokeId: this.config.enemyPokeId,
            level: this.config.enemyLevel,
        };
        this.enemyState = BattleManager.createState(
            getBaseData(firstEnemy.pokeId),
            firstEnemy.level,
        );
        game.registerSeenPokemon(this.playerState.baseData.id);
        game.registerSeenPokemon(this.enemyState.baseData.id);
        this.bm = new BattleManager(this.playerState, this.enemyState);
        this.battleOutcome = 'ongoing';

        this._buildBattleBackground(W, H);
        if (this.config.isTrainer) {
            this._buildTrainerPortraitLayer(W, H);
        }
        if (this._isBossBattle()) {
            this._buildBossAuraLayer(W, H);
        }

        const enemyVisual = this._buildPokemonVisual(this.enemyState.baseData.id, 'enemy');
        enemyVisual.x = W * 0.7;
        enemyVisual.y = H * 0.36;
        this.root.addChild(enemyVisual);

        const playerVisual = this._buildPokemonVisual(this.playerState.baseData.id, 'player');
        playerVisual.x = W * 0.22;
        playerVisual.y = H * 0.63;
        this.root.addChild(playerVisual);

        this.enemyPanel = this._buildHPPanel(this.enemyState, 16, 12, false);
        this.playerPanel = this._buildHPPanel(this.playerState, W - 188, H * 0.56, true);

        const bottomY = Math.floor(H * 0.65);
        const menuW = Math.floor(W * 0.52);
        this._buildMovesMenu(0, bottomY, menuW, H - bottomY);
        this._buildDialogBox(menuW, bottomY, W - menuW, H - bottomY);

        const fx = createNDSOverlay(W, H, {
            tintColor: 0xb2d8ff,
            tintAlpha: 0.07,
            scanlineAlpha: 0.09,
            vignetteAlpha: 0.34,
            frameColor: 0xd1e8ff,
        });
        this.root.addChild(fx);

        this._syncPanels();
        Game.getInstance().audio.playBGM(this._isBossBattle() ? 'cinematic' : 'battle');

        if (this.config.isTrainer) {
            if (this._isBossBattle()) {
                const trainer = this.config.trainerName ?? this.config.trainerTag ?? 'Entrenador';
                this._showMessage(`${trainer} emerge del Santuario!\nSu aura pesa sobre todo el campo...`);
            } else {
                const trainer = this.config.trainerName ?? this.config.trainerTag ?? this.enemyState.baseData.name;
                const teamTxt = this.enemyTeam.length > 1 ? `\nEquipo rival: ${this.enemyTeam.length} Pokemon.` : '';
                this._showMessage(`${trainer} te desafia!${teamTxt}`);
            }
        } else {
            this._showMessage(`Un ${this.enemyState.baseData.name} salvaje aparecio!`);
        }
    }

    update(dt: number): void {
        const input = Game.getInstance().input;

        this.playerPanel.hpBar.update(dt);
        this.enemyPanel.hpBar.update(dt);

        if (!this.waitingForInput) {
            if (input.justPressed('KeyZ')) {
                this.logPageIdx++;
                if (this.logPageIdx < this.logPages.length) {
                    this._displayLogPage(this.logPageIdx);
                } else {
                    if (this._isBattleOver()) {
                        this._finalizeBattle();
                        Game.getInstance().scenes.pop();
                        return;
                    }
                    this.waitingForInput = true;
                    this.dialogText.text = `Que hara\n${this.playerState.baseData.name}?`;
                    this._highlightMove(this.selectedMove);
                    this._setMovesVisible(true);
                    this._refreshHintText();
                }
            }
            return;
        }

        const moveCount = this.playerState.baseData.learnset.length;
        if (input.justPressed('ArrowRight') || input.justPressed('KeyD')) {
            this.selectedMove = Math.min(this.selectedMove + 1, moveCount - 1);
            this._highlightMove(this.selectedMove);
        }
        if (input.justPressed('ArrowLeft') || input.justPressed('KeyA')) {
            this.selectedMove = Math.max(this.selectedMove - 1, 0);
            this._highlightMove(this.selectedMove);
        }
        if (input.justPressed('ArrowDown') || input.justPressed('KeyS')) {
            this.selectedMove = Math.min(this.selectedMove + 2, moveCount - 1);
            this._highlightMove(this.selectedMove);
        }
        if (input.justPressed('ArrowUp') || input.justPressed('KeyW')) {
            this.selectedMove = Math.max(this.selectedMove - 2, 0);
            this._highlightMove(this.selectedMove);
        }

        if (input.justPressed('KeyZ')) {
            this._executeTurn(this.selectedMove);
        }

        if (input.justPressed('KeyC') && !this.config.isTrainer) {
            this._tryCapture();
            return;
        }
        if (input.justPressed('KeyV')) {
            this._tryUseHealingItem('potion');
            return;
        }
        if (input.justPressed('KeyB')) {
            this._tryUseHealingItem('super_potion');
            return;
        }
        if (input.justPressed('KeyF')) {
            this._tryUseHealingItem('full_restore');
            return;
        }
        if (input.justPressed('KeyN')) {
            this._tryUseAntidote();
            return;
        }

        if (input.justPressed('KeyX') && !this.config.isTrainer) {
            this.waitingForInput = false;
            this.logPages = [['Escapaste con exito!']];
            this.logPageIdx = 0;
            this._displayLogPage(0);
            this.forceBattleEnd = true;
            this.battleOutcome = 'escaped';
            this._setMovesVisible(false);
        }
    }

    private _executeTurn(moveIdx: number): void {
        this.waitingForInput = false;
        this._setMovesVisible(false);

        const result = this.bm.executeTurn(moveIdx);

        if (this.bm.player.currentHP <= 0 && this.bm.enemy.currentHP > 0) {
            const switched = this._trySendNextPartyPokemon(result.log);
            if (!switched) {
                this.battleOutcome = 'defeat';
            }
        }

        if (this.bm.enemy.currentHP <= 0) {
            this._appendVictoryRewards(result.log);
            const switchedEnemy = this._trySendNextEnemyPokemon(result.log);
            if (!switchedEnemy) {
                this.battleOutcome = 'victory';
            }
        }

        this._syncActiveBattleStatusToPartyCache();
        this._syncPanels();

        this.logPages = [];
        for (let i = 0; i < result.log.length; i += 2) {
            this.logPages.push(result.log.slice(i, i + 2));
        }
        this.logPageIdx = 0;
        this._displayLogPage(0);
    }

    private _trySendNextPartyPokemon(log: string[]): boolean {
        const game = Game.getInstance();
        const party = game.getParty();
        let nextIndex = -1;

        for (let i = 0; i < party.length; i++) {
            if (i === this.playerPartyIndex) continue;
            if (party[i].currentHP > 0) {
                nextIndex = i;
                break;
            }
        }

        if (nextIndex < 0) return false;

        this._syncActiveBattleStatusToPartyCache();
        game.updatePartyPokemonHP(this.playerPartyIndex, this.bm.player.currentHP);
        game.setActivePartyIndex(nextIndex);
        this.playerPartyIndex = nextIndex;

        const member = party[nextIndex];
        this.playerState = BattleManager.createState(getBaseData(member.pokeId), member.level);
        this.playerState.currentHP = Math.max(1, Math.min(this.playerState.maxHP, member.currentHP));
        this._restoreCachedStatusForPartyIndex(nextIndex, this.playerState);
        this.bm.player = this.playerState;
        this.selectedMove = 0;
        this._rebuildMovesMenu();

        this._syncPanels(true);
        log.push(`${this.playerState.baseData.name} entra al combate!`);
        return true;
    }

    private _appendVictoryRewards(log: string[]): void {
        const game = Game.getInstance();
        const baseTotal =
            this.enemyState.baseData.baseHP +
            this.enemyState.baseData.baseAtk +
            this.enemyState.baseData.baseDef +
            this.enemyState.baseData.baseSAtk +
            this.enemyState.baseData.baseSDef +
            this.enemyState.baseData.baseSpd;

        const trainerMult = this.config.isTrainer ? 1.35 : 1;
        const gained = Math.max(8, Math.floor((baseTotal * this.enemyState.level * trainerMult) / 24));
        const xp = game.gainPartyXp(this.playerPartyIndex, gained);

        log.push(`Ganaste ${xp.gained} EXP!`);
        if (this.config.isTrainer) {
            const payout = Math.max(20, Math.floor(this.enemyState.level * 18 + baseTotal * 0.08));
            game.addCredits(payout);
            log.push(`Recibiste $${payout} por ganar!`);
        }
        if (this._isBossBattle() && this.config.trainerTag) {
            const rewardMarker = `reward_boss_${this.config.trainerTag}`;
            if (!game.hasEvent(rewardMarker)) {
                const bonusCredits = 220;
                game.addCredits(bonusCredits);
                const superCount = game.addItem('super_potion', 1);
                game.setEvent(rewardMarker, false);
                log.push(`Recompensa de jefe: +$${bonusCredits} y Super Pocion.`);
                log.push(`Inventario Super Pocion: x${superCount}`);
            }
        }
        if (xp.levelsGained > 0) {
            log.push(`${this.playerState.baseData.name} subio a Nv.${xp.newLevel}!`);
            this.playerState.level = xp.newLevel;
            this._syncPanels();
        }
        if (xp.evolutions.length > 0) {
            for (const evo of xp.evolutions) {
                log.push(evo);
            }
            const refreshed = game.getParty()[this.playerPartyIndex];
            if (refreshed) {
                this.playerState.baseData = getBaseData(refreshed.pokeId);
                this.playerState.maxHP = game.getPokemonMaxHP(refreshed.pokeId, refreshed.level);
                this.playerState.currentHP = Math.min(this.playerState.maxHP, Math.max(1, refreshed.currentHP));
                this._syncPanels(true);
            }
        }
    }

    private _trySendNextEnemyPokemon(log: string[]): boolean {
        if (!this.config.isTrainer) return false;
        if (this.enemyTeamCursor + 1 >= this.enemyTeam.length) return false;

        this.enemyTeamCursor += 1;
        const next = this.enemyTeam[this.enemyTeamCursor];
        if (!next) return false;

        const nextId = this._safeEnemyPokeId(next.pokeId);
        const nextLevel = Math.max(1, Math.min(100, Math.floor(next.level)));
        this.enemyState = BattleManager.createState(getBaseData(nextId), nextLevel);
        this.bm.enemy = this.enemyState;
        Game.getInstance().registerSeenPokemon(nextId);

        this._syncPanels(true);
        const trainer = this.config.trainerName ?? this.config.trainerTag ?? 'Entrenador';
        log.push(`${trainer} envia a ${this.enemyState.baseData.name}!`);
        return true;
    }

    private _isBattleOver(): boolean {
        return this.forceBattleEnd || this.battleOutcome !== 'ongoing' || this.bm.player.currentHP <= 0 || this.bm.enemy.currentHP <= 0;
    }

    private _finalizeBattle(): void {
        if (this.finalized) return;
        this.finalized = true;

        const game = Game.getInstance();
        this._syncActiveBattleStatusToPartyCache();
        game.updatePartyPokemonHP(this.playerPartyIndex, this.bm.player.currentHP);
        if (this.config.isTrainer && this.config.trainerTag && this.battleOutcome === 'victory') {
            game.setEvent(`defeat_trainer_${this.config.trainerTag}`);
        }

        const usable = game.getFirstUsablePartyIndex();
        if (usable >= 0) {
            game.setActivePartyIndex(usable);
        } else {
            this.battleOutcome = 'defeat';
            game.handleFullDefeat();
        }
    }

    private _tryCapture(): void {
        if (this.config.isTrainer) {
            this._showMessage('No puedes capturar en combates de entrenador.');
            return;
        }

        const game = Game.getInstance();
        const ball = this._consumeBestBall();
        if (!ball) {
            this._showMessage('No tienes Pokeballs disponibles.');
            return;
        }
        const hpRatio = this.bm.enemy.currentHP / Math.max(1, this.bm.enemy.maxHP);
        const catchRateFactor = this.enemyState.baseData.catchRate / 255;
        const levelPenalty = Math.min(0.25, this.enemyState.level * 0.012);
        const chanceBase = 0.12 + (1 - hpRatio) * 0.55 + catchRateFactor * 0.28 - levelPenalty;
        const statusMult = this._getCaptureStatusMultiplier(this.bm.enemy.status);
        const chance = Math.max(0.05, Math.min(0.985, chanceBase * ball.mult * statusMult));

        if (Math.random() > chance) {
            this._showMessage(`La ${ball.name} fallo!`);
            return;
        }

        const result = game.capturePokemon(this.enemyState.baseData.id, this.enemyState.level);
        if (!result.ok) {
            this._showMessage('Equipo y PokePark llenos. No se pudo capturar.');
            return;
        }

        this.waitingForInput = false;
        this.forceBattleEnd = true;
        this.battleOutcome = 'captured';
        const place = result.storedIn === 'pokepark'
            ? 'Fue enviado a PokePark (equipo lleno).'
            : 'Se unio a tu equipo.';
        this.logPages = [[`Atrapaste a ${this.enemyState.baseData.name}!`, `${place} Captura con ${ball.name}.`]];
        this.logPageIdx = 0;
        this._displayLogPage(0);
        this._setMovesVisible(false);
    }

    private _getCaptureStatusMultiplier(status: NonVolatileStatus): number {
        if (status === 'sleep' || status === 'freeze') return 1.6;
        if (status === 'paralysis' || status === 'burn' || status === 'poison') return 1.3;
        return 1;
    }

    private _tryUseHealingItem(itemId: 'potion' | 'super_potion' | 'full_restore'): void {
        const game = Game.getInstance();
        const statusBefore = this.bm.player.status;
        const allowStatusOnly = itemId === 'full_restore' && statusBefore !== 'none';
        const result = game.useHealingItemOnParty(this.playerPartyIndex, itemId, allowStatusOnly);
        if (!result.ok) {
            if (result.reason === 'item_missing') {
                this._showMessage(`No tienes ${result.item?.name ?? itemId}.`);
                return;
            }
            if (result.reason === 'already_full') {
                this._showMessage('Tu Pokemon ya tiene HP completo.');
                return;
            }
            this._showMessage('No puedes usar ese objeto ahora.');
            return;
        }

        this.playerState.currentHP = result.currentHP;
        this.bm.player.currentHP = result.currentHP;
        if (itemId === 'full_restore' && this.bm.player.status !== 'none') {
            this._clearStatus(this.bm.player);
            this._clearStatus(this.playerState);
        }
        this._syncActiveBattleStatusToPartyCache();

        const log: string[] = [
            `Usaste ${result.item.name}.`,
            `${this.playerState.baseData.name} recupero ${result.healed} HP.`,
        ];
        if (itemId === 'full_restore' && statusBefore !== 'none') {
            log.push(`${this.playerState.baseData.name} quedo sin estados alterados.`);
        }

        this._runEnemyTurnAfterItem(log);
    }

    private _tryUseAntidote(): void {
        const game = Game.getInstance();
        const antidote = getItemDef('antidote');
        if (this.bm.player.status !== 'poison') {
            this._showMessage('No hay veneno que curar.');
            return;
        }
        if (game.getItemCount('antidote') <= 0 || !game.tryConsumeItem('antidote', 1)) {
            this._showMessage(`No tienes ${antidote.name}.`);
            return;
        }

        this._clearStatus(this.bm.player);
        this._clearStatus(this.playerState);
        this._syncActiveBattleStatusToPartyCache();

        const log: string[] = [
            `Usaste ${antidote.name}.`,
            `${this.playerState.baseData.name} se curo del veneno.`,
        ];
        this._runEnemyTurnAfterItem(log);
    }

    private _runEnemyTurnAfterItem(log: string[]): void {
        const enemyTurn = this.bm.executeEnemyTurn();
        log.push(...enemyTurn.log);

        if (this.bm.player.currentHP <= 0 && this.bm.enemy.currentHP > 0) {
            const switched = this._trySendNextPartyPokemon(log);
            if (!switched) {
                this.battleOutcome = 'defeat';
            }
        }
        this._syncActiveBattleStatusToPartyCache();

        this._syncPanels();
        this.waitingForInput = false;
        this._setMovesVisible(false);
        this.logPages = [];
        for (let i = 0; i < log.length; i += 2) {
            this.logPages.push(log.slice(i, i + 2));
        }
        this.logPageIdx = 0;
        this._displayLogPage(0);
    }

    private _displayLogPage(idx: number): void {
        const page = this.logPages[idx];
        if (!page) return;
        this.dialogText.text = page.join('\n');
    }

    private _showMessage(msg: string): void {
        this.waitingForInput = false;
        this.logPages = [[msg]];
        this.logPageIdx = 0;
        this._displayLogPage(0);
        this._setMovesVisible(false);
    }

    private _buildBattleBackground(width: number, height: number): void {
        if (AssetLoader.has('battle_bg')) {
            const tex = Assets.get('battle_bg');
            if (tex instanceof Texture) {
                const bg = new Sprite(tex);
                bg.width = width;
                bg.height = height;
                this.root.addChild(bg);
            }
        } else {
            // Gradient sky + ground via canvas
            const bgSprite = new Sprite(Texture.from(_buildBattleBgCanvas(width, height)));
            this.root.addChild(bgSprite);
        }

        // Atmosphere: sun glow + horizon brightness
        const atmosphere = new Graphics();
        atmosphere.circle(width * 0.76, height * 0.12, 52).fill({ color: 0xfffbd0, alpha: 0.28 });
        atmosphere.circle(width * 0.76, height * 0.12, 72).fill({ color: 0xffe8a0, alpha: 0.10 });
        this.root.addChild(atmosphere);

        // Horizon glow strip
        const horizonY = Math.floor(height * 0.60);
        const horizonSprite = new Sprite(Texture.from(_buildBattleHorizonCanvas(width)));
        horizonSprite.y = horizonY - 20;
        this.root.addChild(horizonSprite);

        // Pokemon platforms — 3D-looking ellipses with gradient shadow
        const field = new Graphics();
        // Enemy platform
        field.ellipse(width * 0.68, height * 0.44, 82, 22).fill({ color: 0x3a7028, alpha: 0.6 });
        field.ellipse(width * 0.68, height * 0.44, 68, 16).fill({ color: 0x4e9438, alpha: 0.55 });
        field.ellipse(width * 0.68, height * 0.43, 60, 10).fill({ color: 0x62b048, alpha: 0.30 });
        // Player platform
        field.ellipse(width * 0.24, height * 0.73, 100, 28).fill({ color: 0x3a7028, alpha: 0.62 });
        field.ellipse(width * 0.24, height * 0.73, 84, 20).fill({ color: 0x4e9438, alpha: 0.58 });
        field.ellipse(width * 0.24, height * 0.72, 70, 12).fill({ color: 0x62b048, alpha: 0.28 });
        this.root.addChild(field);
    }

    private _buildTrainerPortraitLayer(width: number, height: number): void {
        const layer = new Container();

        const haze = new Graphics();
        haze.rect(0, 0, width, height)
            .fill({ color: 0x061226, alpha: 0.08 });
        layer.addChild(haze);

        const playerTex = this._pickTrainerTexture('player');
        if (playerTex) {
            const playerShadow = new Graphics();
            playerShadow.ellipse(width * 0.12, height * 0.67, 42, 14).fill({ color: 0x000000, alpha: 0.2 });
            layer.addChild(playerShadow);

            const playerSprite = new Sprite(playerTex);
            playerSprite.anchor.set(0.5, 1);
            playerSprite.scale.set(1.95);
            playerSprite.x = width * 0.12;
            playerSprite.y = height * 0.67;
            playerSprite.alpha = 0.94;
            layer.addChild(playerSprite);
        }

        const enemyTex = this._pickTrainerTexture('enemy');
        if (enemyTex) {
            const enemyShadow = new Graphics();
            enemyShadow.ellipse(width * 0.88, height * 0.45, 38, 12).fill({ color: 0x000000, alpha: 0.18 });
            layer.addChild(enemyShadow);

            const enemySprite = new Sprite(enemyTex);
            enemySprite.anchor.set(0.5, 1);
            enemySprite.scale.set(1.85);
            enemySprite.x = width * 0.88;
            enemySprite.y = height * 0.45;
            enemySprite.alpha = 0.9;
            layer.addChild(enemySprite);
        }

        this.root.addChild(layer);
    }

    private _buildBossAuraLayer(width: number, height: number): void {
        const aura = new Graphics();
        aura.rect(0, 0, width, height).fill({ color: 0x1c0d2e, alpha: 0.16 });
        aura.circle(width * 0.73, height * 0.32, 92).fill({ color: 0xffb3a0, alpha: 0.12 });
        aura.circle(width * 0.22, height * 0.64, 76).fill({ color: 0x9ec7ff, alpha: 0.1 });
        aura.rect(0, height * 0.56, width, height * 0.1).fill({ color: 0x6b2946, alpha: 0.1 });
        this.root.addChild(aura);
    }

    private _buildHPPanel(state: PokemonState, x: number, y: number, isPlayer: boolean): HPPanelRefs {
        const panel = new Container();
        panel.x = x;
        panel.y = y;

        // Drop shadow
        const shadow = new Graphics();
        shadow.roundRect(3, 4, 176, 58, 9).fill({ color: 0x000000, alpha: 0.30 });
        panel.addChild(shadow);

        // Main panel body — clean white
        const bg = new Graphics();
        bg.roundRect(0, 0, 176, 58, 8)
            .fill({ color: 0xf2f8ff, alpha: 0.97 })
            .stroke({ color: 0x1a3050, width: 2 });
        panel.addChild(bg);

        // Colored header bar — teal blue (same vibe as Gen 6 UI)
        const header = new Graphics();
        // top rounded portion
        header.roundRect(0, 0, 176, 18, 8).fill({ color: 0x1a6aae });
        // fill the bottom corners of header so it's flat at bottom
        header.rect(0, 10, 176, 8).fill({ color: 0x1a6aae });
        // subtle gloss on header
        header.roundRect(2, 2, 172, 7, 6).fill({ color: 0xffffff, alpha: 0.14 });
        panel.addChild(header);

        // Thin separator line under header
        const sep = new Graphics();
        sep.rect(0, 18, 176, 1).fill({ color: 0x0f4880, alpha: 0.6 });
        panel.addChild(sep);

        const nameStyle = new TextStyle({
            fontFamily: "'Segoe UI', 'Trebuchet MS', Arial, sans-serif",
            fontSize: 11,
            fill: '#ffffff',
            fontWeight: '700',
        });
        const lvStyle = new TextStyle({
            fontFamily: "'Segoe UI', 'Trebuchet MS', Arial, sans-serif",
            fontSize: 10,
            fill: '#d0e8ff',
            fontWeight: '600',
        });
        const hpValueStyle = new TextStyle({
            fontFamily: "'Segoe UI', 'Trebuchet MS', Arial, sans-serif",
            fontSize: 10,
            fill: '#1a3050',
            fontWeight: '600',
        });

        const nameText = new Text({ text: state.baseData.name.toUpperCase(), style: nameStyle });
        nameText.x = 8;
        nameText.y = 3;
        panel.addChild(nameText);

        const levelText = new Text({ text: `Lv.${state.level}`, style: lvStyle });
        levelText.x = 130;
        levelText.y = 4;
        panel.addChild(levelText);

        // HP bar — taller, more modern
        const hpBar = new HPBar(138, 13);
        hpBar.container.x = 22;
        hpBar.container.y = 27;
        hpBar.setPercent(state.currentHP / state.maxHP, true);
        panel.addChild(hpBar.container);

        const hpLabel = new Text({ text: 'HP', style: lvStyle });
        hpLabel.x = 6;
        hpLabel.y = 26;
        hpLabel.style.fill = '#1a6aae';
        panel.addChild(hpLabel);

        const hpText = new Text({ text: `${state.currentHP}/${state.maxHP}`, style: hpValueStyle });
        hpText.x = isPlayer ? 90 : 108;
        hpText.y = 42;
        panel.addChild(hpText);

        this.root.addChild(panel);

        return {
            hpBar,
            nameText,
            levelText,
            hpText,
        };
    }

    private _buildMovesMenu(x: number, y: number, w: number, h: number): void {
        const container = new Container();
        container.x = x;
        container.y = y;
        this.movesMenuContainer = container;
        this.moveButtons = [];

        // Drop shadow
        const shadow = new Graphics();
        shadow.roundRect(3, 4, w, h, 10).fill({ color: 0x000000, alpha: 0.36 });
        container.addChild(shadow);

        // Dark gradient bg via canvas
        const bgSprite = new Sprite(Texture.from(_buildMovesMenuCanvas(w, h)));
        container.addChild(bgSprite);

        // Top gloss
        const gloss = new Graphics();
        gloss.roundRect(2, 2, w - 4, 22, 8).fill({ color: 0xffffff, alpha: 0.05 });
        container.addChild(gloss);

        // Border
        const bg = new Graphics();
        bg.roundRect(0, 0, w, h, 10)
            .stroke({ color: 0x3a6090, width: 1, alpha: 0.7 });
        container.addChild(bg);

        const moves = this.playerState.baseData.learnset;
        for (let i = 0; i < moves.length; i++) {
            const ppCurrent = this.bm.player.currentPP[i] ?? 0;
            const btn = new MoveButton(moves[i], ppCurrent, i, w / 2 - 8, h / 2 - 8);
            btn.container.x = (i % 2) * (w / 2) + 4;
            btn.container.y = Math.floor(i / 2) * (h / 2) + 4;
            container.addChild(btn.container);
            this.moveButtons.push(btn);
        }

        this.root.addChild(container);
        this._highlightMove(0);
    }

    private _rebuildMovesMenu(): void {
        if (this.movesMenuContainer) {
            this.root.removeChild(this.movesMenuContainer);
        }
        const W = this.app.screen.width;
        const H = this.app.screen.height;
        const bottomY = Math.floor(H * 0.65);
        const menuW = Math.floor(W * 0.52);
        this._buildMovesMenu(0, bottomY, menuW, H - bottomY);
    }

    private _buildDialogBox(x: number, y: number, w: number, h: number): void {
        this.dialogContainer = new Container();
        this.dialogContainer.x = x;
        this.dialogContainer.y = y;

        // Drop shadow
        const shadow = new Graphics();
        shadow.roundRect(3, 4, w, h, 10).fill({ color: 0x000000, alpha: 0.30 });
        this.dialogContainer.addChild(shadow);

        // Light gradient panel
        const bgSprite = new Sprite(Texture.from(_buildDialogBgCanvas(w, h)));
        this.dialogContainer.addChild(bgSprite);

        // Top gloss
        const gloss = new Graphics();
        gloss.roundRect(2, 2, w - 4, Math.floor(h * 0.38), 8).fill({ color: 0xffffff, alpha: 0.18 });
        this.dialogContainer.addChild(gloss);

        // Border
        const border = new Graphics();
        border.roundRect(0, 0, w, h, 10).stroke({ color: 0x1a3050, width: 2 });
        border.roundRect(2, 2, w - 4, h - 4, 8).stroke({ color: 0xffffff, width: 1, alpha: 0.20 });
        this.dialogContainer.addChild(border);

        const style = new TextStyle({
            fontFamily: "'Segoe UI', 'Trebuchet MS', Arial, sans-serif",
            fontSize: 13,
            fill: '#142035',
            wordWrap: true,
            wordWrapWidth: w - 20,
            lineHeight: 18,
            fontWeight: '600',
        });
        this.dialogText = new Text({ text: '', style });
        this.dialogText.x = 10;
        this.dialogText.y = 9;
        this.dialogContainer.addChild(this.dialogText);

        const hintStyle = new TextStyle({
            fontFamily: "'Segoe UI', 'Trebuchet MS', Arial, sans-serif",
            fontSize: 10,
            fill: '#4a6a8a',
        });
        this.dialogHintText = new Text({ text: '', style: hintStyle });
        this.dialogHintText.x = 10;
        this.dialogHintText.y = h - 15;
        this.dialogContainer.addChild(this.dialogHintText);
        this._refreshHintText();

        this.root.addChild(this.dialogContainer);
    }

    private _highlightMove(idx: number): void {
        this.moveButtons.forEach((btn, i) => btn.setSelected(i === idx));
    }

    private _setMovesVisible(visible: boolean): void {
        if (this.movesMenuContainer) {
            this.movesMenuContainer.visible = visible;
        }
    }

    private _buildPokemonVisual(pokeId: number, side: 'player' | 'enemy'): Container {
        const container = new Container();

        const shadow = new Graphics();
        shadow.ellipse(0, 0, side === 'enemy' ? 34 : 42, side === 'enemy' ? 10 : 12)
            .fill({ color: 0x000000, alpha: 0.24 });
        container.addChild(shadow);

        const spriteTex = this._getPokemonTexture(pokeId, side);
        if (spriteTex) {
            const sprite = new Sprite(spriteTex);
            sprite.anchor.set(0.5, 1);
            sprite.scale.set(side === 'enemy' ? 1.28 : 1.4);
            sprite.y = -2;
            container.addChild(sprite);
            return container;
        }

        const fallback = this._buildFallbackPokemonShape(pokeId, side);
        fallback.y = -3;
        container.addChild(fallback);
        return container;
    }

    private _getPokemonTexture(pokeId: number, side: 'player' | 'enemy'): Texture | null {
        const alias = side === 'enemy'
            ? `poke_front_${pokeId}`
            : `poke_back_${pokeId}`;
        if (!AssetLoader.has(alias)) return null;
        const tex = Assets.get(alias);
        return tex instanceof Texture ? tex : null;
    }

    private _pickTrainerTexture(side: 'player' | 'enemy'): Texture | null {
        const aliases = side === 'player'
            ? ['trainer_player_hilbert', 'trainer_player_hilda']
            : ['trainer_enemy_cheren', 'trainer_enemy_bianca', 'npc_trainer_1', 'npc_trainer_2'];

        if (aliases.length === 0) return null;
        const seed = side === 'player'
            ? `player-${this.playerState.baseData.id}`
            : `enemy-${this.config.trainerTag ?? this.enemyState.baseData.id}-${this.enemyState.level}`;
        const idx = this._stableHash(seed) % aliases.length;
        const alias = aliases[idx];
        if (!AssetLoader.has(alias)) return null;
        const tex = Assets.get(alias);
        return tex instanceof Texture ? tex : null;
    }

    private _buildFallbackPokemonShape(pokeId: number, side: 'player' | 'enemy'): Graphics {
        const palette: Record<number, number> = {
            1: 0x79bf57,
            4: 0xf39d4f,
            7: 0x6f9ff0,
            16: 0xc9b97f,
            19: 0xb7a27e,
        };
        const color = palette[pokeId] ?? 0xa8adb8;

        const g = new Graphics();
        if (side === 'player') {
            g.ellipse(0, -10, 23, 18).fill(color).stroke({ color: 0x2a2f38, width: 2 });
            g.circle(-7, -26, 5).fill(color).stroke({ color: 0x2a2f38, width: 2 });
            g.circle(7, -24, 5).fill(color).stroke({ color: 0x2a2f38, width: 2 });
        } else {
            g.circle(0, -18, 19).fill(color).stroke({ color: 0x2a2f38, width: 2 });
            g.circle(-8, -34, 5).fill(color).stroke({ color: 0x2a2f38, width: 2 });
            g.circle(8, -34, 5).fill(color).stroke({ color: 0x2a2f38, width: 2 });
            g.circle(-6, -20, 2).fill(0xffffff);
            g.circle(6, -20, 2).fill(0xffffff);
            g.circle(-6, -20, 1).fill(0x1f2b38);
            g.circle(6, -20, 1).fill(0x1f2b38);
        }
        return g;
    }

    private _syncPanels(immediate = false): void {
        this.playerPanel.nameText.text = this.playerState.baseData.name.toUpperCase();
        const pStatus = this._statusTag(this.bm.player);
        this.playerPanel.levelText.text = pStatus
            ? `Nv.${this.playerState.level} ${pStatus}`
            : `Nv.${this.playerState.level}`;
        this.playerPanel.hpText.text = `${this.bm.player.currentHP}/${this.bm.player.maxHP}`;
        this.playerPanel.hpBar.setPercent(this.bm.player.currentHP / Math.max(1, this.bm.player.maxHP), immediate);

        this.enemyPanel.nameText.text = this.enemyState.baseData.name.toUpperCase();
        const eStatus = this._statusTag(this.bm.enemy);
        this.enemyPanel.levelText.text = eStatus
            ? `Nv.${this.enemyState.level} ${eStatus}`
            : `Nv.${this.enemyState.level}`;
        this.enemyPanel.hpText.text = `${this.bm.enemy.currentHP}/${this.bm.enemy.maxHP}`;
        this.enemyPanel.hpBar.setPercent(this.bm.enemy.currentHP / Math.max(1, this.bm.enemy.maxHP), immediate);
        this._refreshMoveButtons();
        this._refreshHintText();
    }

    private _statusTag(state: PokemonState): string {
        switch (state.status) {
            case 'burn': return '[BRN]';
            case 'poison': return '[PSN]';
            case 'paralysis': return '[PAR]';
            case 'sleep': return '[SLP]';
            case 'freeze': return '[FRZ]';
            default: return '';
        }
    }

    private _syncActiveBattleStatusToPartyCache(): void {
        this.partyStatusCache.set(this.playerPartyIndex, {
            status: this.bm.player.status,
            sleepTurns: this.bm.player.sleepTurns,
        });
    }

    private _restoreCachedStatusForPartyIndex(index: number, target: PokemonState): void {
        const cached = this.partyStatusCache.get(index);
        if (!cached) return;
        target.status = cached.status;
        target.sleepTurns = cached.sleepTurns;
    }

    private _clearStatus(target: PokemonState): void {
        target.status = 'none';
        target.sleepTurns = 0;
    }

    private _refreshMoveButtons(): void {
        const moves = this.playerState.baseData.learnset;
        for (let i = 0; i < this.moveButtons.length; i++) {
            const move = moves[i];
            if (!move) continue;
            const currentPP = this.bm.player.currentPP[i] ?? 0;
            this.moveButtons[i].update(move, currentPP);
        }
    }

    private _refreshHintText(): void {
        if (!this.dialogHintText) return;
        const game = Game.getInstance();
        const balls = game.getItemCount('pokeball');
        const great = game.getItemCount('great_ball');
        const ultra = game.getItemCount('ultra_ball');
        const potions = game.getItemCount('potion');
        const superPotions = game.getItemCount('super_potion');
        const fullRestore = game.getItemCount('full_restore');
        const antidote = game.getItemCount('antidote');
        this.dialogHintText.text = `[Z] atacar [V] pocion ${potions} [B] super ${superPotions} [F] full ${fullRestore} [N] antid ${antidote} [C] P/G/U ${balls}/${great}/${ultra} [X] huir`;
    }

    private _consumeBestBall(): { id: ItemId; name: string; mult: number } | null {
        const game = Game.getInstance();
        const order: ItemId[] = ['ultra_ball', 'great_ball', 'pokeball'];
        for (const id of order) {
            if (game.getItemCount(id) <= 0) continue;
            if (!game.tryConsumeItem(id, 1)) continue;
            const def = getItemDef(id);
            return {
                id,
                name: def.name,
                mult: def.catchMult ?? 1,
            };
        }
        return null;
    }

    private _isBossBattle(): boolean {
        return Boolean(this.config.isTrainer && this.config.bossBattle);
    }

    private _stableHash(input: string): number {
        let hash = 0;
        for (let i = 0; i < input.length; i++) {
            hash = (hash * 31 + input.charCodeAt(i)) | 0;
        }
        return Math.abs(hash);
    }

    private _normalizeEnemyTeam(): EnemyTeamMember[] {
        const out: EnemyTeamMember[] = [];
        const raw = this.config.enemyTeam ?? [];

        for (const member of raw) {
            const pokeId = this._safeEnemyPokeId(member?.pokeId ?? 19);
            const level = Math.max(1, Math.min(100, Math.floor(member?.level ?? this.config.enemyLevel)));
            out.push({ pokeId, level });
        }

        if (out.length <= 0) {
            out.push({
                pokeId: this._safeEnemyPokeId(this.config.enemyPokeId),
                level: Math.max(1, Math.min(100, Math.floor(this.config.enemyLevel))),
            });
        }

        if (!this.config.isTrainer) return [out[0]];
        return out.slice(0, 6);
    }

    private _safeEnemyPokeId(id: number): number {
        const safe = Number.isFinite(id) ? Math.floor(id) : 19;
        try {
            getBaseData(safe);
            return safe;
        } catch {
            return 19;
        }
    }

    onExit(): void {
        Game.getInstance().audio.stopBGM();
    }
}

class MoveButton {
    readonly container: Container;
    private readonly bg: Graphics;
    private readonly accent: Graphics;
    private readonly width: number;
    private readonly height: number;
    private readonly nameText: Text;
    private readonly ppText: Text;
    private baseColor: number;
    private currentPP = 0;
    private maxPP = 1;
    private selected = false;
    private moveType = 'Normal';

    constructor(move: MoveData, currentPP: number, _idx: number, width: number, height: number) {
        this.container = new Container();
        this.width = width;
        this.height = height;
        this.baseColor = blendWithDark(typeColors[move.type] ?? 0x8ea2bc, 0.55);

        this.bg = new Graphics();
        this.container.addChild(this.bg);

        this.accent = new Graphics();
        this.container.addChild(this.accent);

        const style = new TextStyle({
            fontFamily: "'Segoe UI', 'Trebuchet MS', Arial, sans-serif",
            fontSize: 11,
            fill: '#ffffff',
            fontWeight: '700',
        });
        const metaStyle = new TextStyle({
            fontFamily: "'Segoe UI', 'Trebuchet MS', Arial, sans-serif",
            fontSize: 9,
            fill: '#d8eaff',
        });

        this.nameText = new Text({ text: move.name.toUpperCase(), style });
        this.nameText.x = 14;
        this.nameText.y = 6;
        this.container.addChild(this.nameText);

        this.ppText = new Text({ text: `PP ${currentPP}/${move.pp}  ${move.type}`, style: metaStyle });
        this.ppText.x = 14;
        this.ppText.y = height - 14;
        this.container.addChild(this.ppText);

        this.update(move, currentPP);
        this.setSelected(false);
    }

    update(move: MoveData, currentPP: number): void {
        this.moveType = move.type;
        this.baseColor = blendWithDark(typeColors[move.type] ?? 0x8ea2bc, 0.55);
        this.currentPP = Math.max(0, currentPP);
        this.maxPP = Math.max(1, move.pp);
        this.nameText.text = move.name.toUpperCase();
        this.ppText.text = `PP ${this.currentPP}/${this.maxPP}  ${move.type}`;
        this.nameText.style.fill = this.currentPP <= 0 ? '#8f96a6' : '#eff6ff';
        this.ppText.style.fill = this.currentPP <= 0 ? '#8f96a6' : '#c6d6ea';
        this._draw();
    }

    setSelected(selected: boolean): void {
        this.selected = selected;
        this._draw();
    }

    private _draw(): void {
        this.bg.clear();
        this.accent.clear();

        const isEmpty = this.currentPP <= 0;
        const baseColor = isEmpty ? 0x2a3a50 : this.baseColor;

        // Background fill
        this.bg.roundRect(0, 0, this.width, this.height, 7)
            .fill(baseColor);

        // Selected state: bright blue overlay + white border
        if (this.selected && !isEmpty) {
            this.bg.roundRect(0, 0, this.width, this.height, 7)
                .fill({ color: 0xffffff, alpha: 0.14 });
            this.bg.roundRect(0, 0, this.width, this.height, 7)
                .stroke({ color: 0xffffff, width: 2 });
        } else {
            this.bg.roundRect(0, 0, this.width, this.height, 7)
                .stroke({ color: isEmpty ? 0x4a5a72 : blendWithLight(this.baseColor, 0.3), width: 1 });
        }

        // Top gloss stripe
        if (!isEmpty) {
            this.bg.roundRect(2, 2, this.width - 4, Math.floor(this.height * 0.38), 5)
                .fill({ color: 0xffffff, alpha: this.selected ? 0.22 : 0.12 });
        }

        // Left accent strip — type color, vivid
        const accentColor = isEmpty ? 0x4a5a72 : (typeColors[this.moveType] ?? 0x8ea2bc);
        this.accent.roundRect(4, 5, 5, this.height - 10, 2).fill(accentColor);
        if (!isEmpty) {
            this.accent.roundRect(4, 5, 5, Math.floor((this.height - 10) * 0.45), 2)
                .fill({ color: 0xffffff, alpha: 0.25 });
        }
    }
}

const typeColors: Record<string, number> = {
    Normal:   0x9a9a7c,
    Fire:     0xe84a18,
    Water:    0x3a7ee8,
    Grass:    0x3cc040,
    Electric: 0xf5c022,
    Poison:   0xa030b0,
    Flying:   0x8878e8,
    Dark:     0x5a4838,
    Rock:     0xb89028,
    Ground:   0xd4a840,
    Ice:      0x50c8d0,
    Dragon:   0x5020e8,
    Psychic:  0xe82878,
    Ghost:    0x604880,
    Bug:      0x80a808,
    Steel:    0x9898b8,
    Fighting: 0xc02820,
    Fairy:    0xe060a0,
};

function blendWithDark(color: number, amount: number): number {
    return blendColor(color, 0x101722, amount);
}

function blendWithLight(color: number, amount: number): number {
    return blendColor(color, 0xffffff, amount);
}

function blendColor(color: number, target: number, amount: number): number {
    const a = Math.max(0, Math.min(1, amount));

    const r1 = (color >> 16) & 0xff;
    const g1 = (color >> 8) & 0xff;
    const b1 = color & 0xff;

    const r2 = (target >> 16) & 0xff;
    const g2 = (target >> 8) & 0xff;
    const b2 = target & 0xff;

    const r = Math.round(r1 + (r2 - r1) * a);
    const g = Math.round(g1 + (g2 - g1) * a);
    const b = Math.round(b1 + (b2 - b1) * a);

    return (r << 16) | (g << 8) | b;
}

// ── Module-level canvas helpers ──────────────────────────────────────────────

function _buildBattleBgCanvas(width: number, height: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    const skyH = Math.floor(height * 0.62);
    // Sky: deep blue at top → lighter at horizon
    const sky = ctx.createLinearGradient(0, 0, 0, skyH);
    sky.addColorStop(0, '#2e5a96');
    sky.addColorStop(0.55, '#4e88c4');
    sky.addColorStop(1, '#88c4e8');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, skyH);

    // Ground: medium green → slightly darker at bottom
    const ground = ctx.createLinearGradient(0, skyH, 0, height);
    ground.addColorStop(0, '#5a9038');
    ground.addColorStop(1, '#406828');
    ctx.fillStyle = ground;
    ctx.fillRect(0, skyH, width, height - skyH);

    return canvas;
}

function _buildBattleHorizonCanvas(width: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = 40;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    const g = ctx.createLinearGradient(0, 0, 0, 40);
    g.addColorStop(0, 'rgba(200, 230, 255, 0)');
    g.addColorStop(0.35, 'rgba(200, 230, 255, 0.16)');
    g.addColorStop(0.65, 'rgba(180, 220, 240, 0.10)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, 40);
    return canvas;
}

function _buildMovesMenuCanvas(width: number, height: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    const r = 10;
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(width - r, 0);
    ctx.quadraticCurveTo(width, 0, width, r);
    ctx.lineTo(width, height - r);
    ctx.quadraticCurveTo(width, height, width - r, height);
    ctx.lineTo(r, height);
    ctx.quadraticCurveTo(0, height, 0, height - r);
    ctx.lineTo(0, r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.closePath();
    ctx.clip();

    const g = ctx.createLinearGradient(0, 0, 0, height);
    g.addColorStop(0, 'rgba(10, 22, 40, 0.97)');
    g.addColorStop(1, 'rgba(14, 30, 54, 0.95)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    return canvas;
}

function _buildDialogBgCanvas(width: number, height: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    const r = 10;
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(width - r, 0);
    ctx.quadraticCurveTo(width, 0, width, r);
    ctx.lineTo(width, height - r);
    ctx.quadraticCurveTo(width, height, width - r, height);
    ctx.lineTo(r, height);
    ctx.quadraticCurveTo(0, height, 0, height - r);
    ctx.lineTo(0, r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.closePath();
    ctx.clip();

    // Light gradient: warm white top → cool light blue-white bottom
    const g = ctx.createLinearGradient(0, 0, 0, height);
    g.addColorStop(0, 'rgba(248, 252, 255, 0.97)');
    g.addColorStop(1, 'rgba(228, 242, 255, 0.97)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    return canvas;
}
