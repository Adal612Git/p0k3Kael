import { Assets, Container, Graphics, Rectangle, Sprite, Text, TextStyle, Texture, type Application } from 'pixi.js';
import { Game, type DexEntryStatus } from '../engine/Game';
import type { Scene } from '../engine/SceneManager';
import { Camera } from '../engine/Camera';
import { Player } from '../entities/Player';
import { NPC, type NPCData } from '../entities/NPC';
import { DialogBox } from '../ui/DialogBox';
import { DialogueManager } from '../engine/DialogueManager';
import { parseLDtk } from '../engine/LDtkParser';
import type { TilemapData } from '../engine/LDtkParser';
import { rectsOverlap, type Rect } from '../engine/Collision';
import { BattleScene, type EnemyTeamMember } from './BattleScene';
import { AssetLoader } from '../engine/AssetLoader';
import { getBaseData } from '../data/pokedex';
import { getTrainerTeamTemplate } from '../data/trainerTeams';
import {
    ALL_STONE_IDS,
    SHOP_ITEMS,
    STONE_SHOP_ITEMS,
    TRADE_EVOLUTION_ITEMS,
    getItemDef,
    type ItemId,
} from '../data/items';
import { createNDSOverlay } from '../ui/NDSOverlay';
import type { QuestUpdate } from '../engine/QuestManager';

/** World dimensions in pixels - fallback if map has none */
const DEFAULT_WORLD_W = 480;
const DEFAULT_WORLD_H = 320;
const DEFAULT_MAP_ID = 'pallet_town';
const INTERACT_DISTANCE = 16;
const ENCOUNTER_STEP_PIXELS = 8;
const ENCOUNTER_CHANCE_PER_STEP = 0.12;
const ENCOUNTER_COOLDOWN_SECONDS = 2.0;
const WARP_COOLDOWN_SECONDS = 0.8;
const PARTY_HOTKEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6'] as const;

interface GrassZoneDef extends Rect {
    encounterIds: number[];
    minLevel: number;
    maxLevel: number;
    rate: number;
}

type DexFilterMode = 'all' | 'missing' | 'captured' | 'seen';

interface HealZoneDef extends Rect {}
interface WarpZoneDef extends Rect {
    mapId: string;
    targetX: number;
    targetY: number;
    requireEvent?: string;
    lockedText?: string;
}

interface MapTheme {
    fallbackGround: number;
    fallbackChecker: number;
    grassFill: number;
    grassStroke: number;
    ambientColor: number;
    ambientAlpha: number;
    fxTintColor: number;
    fxTintAlpha: number;
    fxScanlineAlpha: number;
    fxVignetteAlpha: number;
    fxFrameColor: number;
    bgmKey: 'pallet' | 'menu' | 'cinematic';
}

export class OverworldScene implements Scene {
    readonly root: Container;
    private readonly world: Container;
    private readonly mapLayer: Container;
    private player!: Player;
    private npcs: NPC[] = [];
    private camera!: Camera;
    private dialogBox!: DialogBox;
    private currentNPC: NPC | null = null;
    private pendingTrainerBattle = false;

    /** Multi-page dialogue state */
    private dialogPages: string[] = [];
    private dialogPageIndex = 0;

    /** Solid rects from tilemap */
    private solids: Rect[] = [];

    /** World size from tilemap */
    private worldW = DEFAULT_WORLD_W;
    private worldH = DEFAULT_WORLD_H;
    private currentMapId = DEFAULT_MAP_ID;
    private healZones: HealZoneDef[] = [];
    private grassZones: GrassZoneDef[] = [];
    private warpZones: WarpZoneDef[] = [];
    private warpCooldown = 0;
    private warpExitGate: WarpZoneDef | null = null;
    private encounterDistance = 0;
    private encounterCooldown = 0;
    private encounterPending = false;
    private saveTimer = 0;
    private lastSavedMapId = '';
    private lastSavedTileX = Number.NaN;
    private lastSavedTileY = Number.NaN;
    private suppressExitSave = false;
    private readonly _visibilitySaveHandler = (): void => {
        if (!document.hidden) return;
        this._saveWorldNow();
    };
    private readonly _pageHideSaveHandler = (): void => {
        this._saveWorldNow();
    };
    private hud!: Container;
    private hudText!: Text;
    private hudStatusText!: Text;
    private hudQuestText!: Text;
    private hudStatusTimer = 0;
    private partyMenuOpen = false;
    private partyMenuCursor = 0;
    private partyMenu!: Container;
    private partyMenuRows: Text[] = [];
    private partyMenuIcons: Sprite[] = [];
    private shopMenuOpen = false;
    private shopMenu!: Container;
    private shopMenuRows: Text[] = [];
    private shopMenuCursor = 0;
    private shopMenuScroll = 0;
    private shopItemIds: ItemId[] = [...SHOP_ITEMS];
    private systemMenuOpen = false;
    private systemMenu!: Container;
    private systemMenuRows: Text[] = [];
    private systemMenuCursor = 0;
    private dexMenuOpen = false;
    private dexMenu!: Container;
    private dexMenuRows: Text[] = [];
    private dexMenuCursor = 0;
    private dexMenuScroll = 0;
    private dexMenuInfoText!: Text;
    private dexFilteredEntries: DexEntryStatus[] = [];
    private dexFilterMode: DexFilterMode = 'all';
    private dexFilterType = 'ANY';
    private dexFilterZoneOnly = false;
    private dexSearchQuery = '';
    private pokeParkMenuOpen = false;
    private pokeParkMenu!: Container;
    private pokeParkRows: Text[] = [];
    private pokeParkCursor = 0;
    private pokeParkScroll = 0;
    private pokeParkInfoText!: Text;
    private importingGen3Save = false;
    private systemOptionsOpen = false;
    private systemOptionsMenu!: Container;
    private systemOptionsRows: Text[] = [];
    private systemOptionsCursor = 0;
    private systemConfirmOpen = false;
    private systemConfirmMenu!: Container;
    private systemConfirmRows: Text[] = [];
    private systemConfirmMessage!: Text;
    private systemConfirmCursor = 0;
    private systemConfirmAction: 'exit_title' | null = null;
    private readonly systemMenuItems = ['Guardar Partida', 'Opciones', 'Pokedex', 'PokePark', 'Importar .sav GBA', 'Salir al Titulo', 'Cerrar Menu'];
    private readonly partyIconCache = new Map<number, Texture>();
    private screenFx!: Container;

    constructor() {
        this.root = new Container();
        this.world = new Container();
        this.mapLayer = new Container();
        this.world.addChild(this.mapLayer);
        this.root.addChild(this.world);
    }

    async onEnter(app: Application): Promise<void> {
        this.npcs = [];
        this.partyMenuOpen = false;
        this.shopMenuOpen = false;
        this.systemMenuOpen = false;
        this.dexMenuOpen = false;
        this.dexFilterMode = 'all';
        this.dexFilterType = 'ANY';
        this.dexFilterZoneOnly = false;
        this.dexSearchQuery = '';
        this.dexFilteredEntries = [];
        this.pokeParkMenuOpen = false;
        this.systemOptionsOpen = false;
        this.systemConfirmOpen = false;
        this.saveTimer = 0;
        this.lastSavedMapId = '';
        this.lastSavedTileX = Number.NaN;
        this.lastSavedTileY = Number.NaN;
        this.suppressExitSave = false;
        window.removeEventListener('visibilitychange', this._visibilitySaveHandler);
        window.removeEventListener('pagehide', this._pageHideSaveHandler);
        this.root.removeChildren();
        this.root.addChild(this.world);
        this.world.removeChildren();
        this.world.addChild(this.mapLayer);

        const game = Game.getInstance();
        this.pendingTrainerBattle = false;
        const pendingQuestUpdates = game.drainQuestUpdates();
        const savedWorld = game.getWorldPosition();
        const respawnAfterDefeat = game.consumePendingDefeat();
        let mapId = respawnAfterDefeat
            ? DEFAULT_MAP_ID
            : (savedWorld.mapId || DEFAULT_MAP_ID);
        let mapQuestUpdates: QuestUpdate[] = [];

        // 1. Load map data
        let mapData: TilemapData | null = null;
        try {
            const res = await fetch(`/assets/maps/${mapId}.json`);
            if (res.ok) {
                const json = await res.json();
                mapData = parseLDtk(json, 0);
            }
        } catch (e) {
            console.warn(`Could not load ${mapId}.json, trying fallback map.`, e);
        }

        if (!mapData && mapId !== DEFAULT_MAP_ID) {
            mapId = DEFAULT_MAP_ID;
            try {
                const res = await fetch(`/assets/maps/${mapId}.json`);
                if (res.ok) {
                    const json = await res.json();
                    mapData = parseLDtk(json, 0);
                }
            } catch (e) {
                console.warn(`Could not load fallback map ${mapId}.json.`, e);
            }
        }

        this.currentMapId = mapId;
        mapQuestUpdates = game.setEvent(`visit_map_${this.currentMapId}`, false);
        this._refreshShopInventory();
        this.solids = mapData?.solids ?? [];
        this.worldW = mapData ? mapData.cols * mapData.tileWidth : DEFAULT_WORLD_W;
        this.worldH = mapData ? mapData.rows * mapData.tileHeight : DEFAULT_WORLD_H;

        // 2. Determine spawn from map, save state, or defeat fallback
        let spawnX = 100;
        let spawnY = 100;
        if (mapData) {
            const spawn = mapData.entities.find(e => e.type === 'PlayerSpawn');
            if (spawn) {
                spawnX = spawn.x;
                spawnY = spawn.y;
            }
        }
        if (!respawnAfterDefeat && savedWorld.mapId === mapId) {
            spawnX = savedWorld.x;
            spawnY = savedWorld.y;
        }

        this.healZones = (mapData?.entities.filter(e => e.type === 'HealZone') ?? []).map((e) => ({
            x: e.x,
            y: e.y,
            w: e.w || 16,
            h: e.h || 16,
        }));

        if (respawnAfterDefeat) {
            const hz = this.healZones[0];
            if (hz) {
                spawnX = hz.x + Math.floor(hz.w / 2) - 8;
                spawnY = hz.y + Math.floor(hz.h / 2) - 8;
            }
        }
        spawnX = Math.max(0, Math.min(this.worldW - 16, Math.round(spawnX)));
        spawnY = Math.max(0, Math.min(this.worldH - 24, Math.round(spawnY)));

        this.grassZones = (mapData?.entities.filter(e => e.type === 'GrassZone') ?? []).map((e) => {
            const idsRaw = e.fields['encounterIds'];
            const encounterIds = Array.isArray(idsRaw)
                ? idsRaw.map(v => Number(v)).filter(v => Number.isFinite(v))
                : [16, 19];

            const minLevel = Number(e.fields['minLevel'] ?? 2);
            const maxLevel = Number(e.fields['maxLevel'] ?? 5);
            const rate = Number(e.fields['encounterRate'] ?? ENCOUNTER_CHANCE_PER_STEP);

            return {
                x: e.x,
                y: e.y,
                w: e.w || 16,
                h: e.h || 16,
                encounterIds: encounterIds.length > 0 ? encounterIds : [16, 19],
                minLevel: Number.isFinite(minLevel) ? Math.max(1, Math.floor(minLevel)) : 2,
                maxLevel: Number.isFinite(maxLevel) ? Math.max(1, Math.floor(maxLevel)) : 5,
                rate: Number.isFinite(rate) ? Math.max(0, Math.min(1, rate)) : ENCOUNTER_CHANCE_PER_STEP,
            };
        });
        this.warpZones = (mapData?.entities.filter(e => e.type === 'WarpZone') ?? []).map((e) => ({
            x: e.x,
            y: e.y,
            w: e.w || 16,
            h: e.h || 16,
            mapId: String(e.fields['mapId'] ?? DEFAULT_MAP_ID),
            targetX: Number.isFinite(Number(e.fields['targetX'])) ? Number(e.fields['targetX']) : 96,
            targetY: Number.isFinite(Number(e.fields['targetY'])) ? Number(e.fields['targetY']) : 160,
            requireEvent: e.fields['requireEvent'] ? String(e.fields['requireEvent']) : undefined,
            lockedText: e.fields['lockedText'] ? String(e.fields['lockedText']) : undefined,
        }));

        // 2b. Build map visuals (tile layers or fallback background)
        this._buildMapVisuals(mapData);

        // 3. Setup Player
        this.player = new Player(spawnX, spawnY);
        this.world.addChild(this.player.container);
        this._primeWarpExitGate();
        this._saveWorldNow();

        // 4. Setup NPCs from map entities
        const npcEntities = mapData?.entities.filter(e => e.type === 'NPC') ?? [];
        if (npcEntities.length > 0) {
            for (const e of npcEntities) {
                const data: NPCData = {
                    id: String(e.fields['id'] ?? 'npc'),
                    x: e.x,
                    y: e.y,
                    name: String(e.fields['name'] ?? 'NPC'),
                    dialogueKey: String(e.fields['dialogueKey'] ?? ''),
                    dialogueAfterEvent: e.fields['dialogueAfterEvent']
                        ? String(e.fields['dialogueAfterEvent'])
                        : undefined,
                    dialogueAfterKey: e.fields['dialogueAfterKey']
                        ? String(e.fields['dialogueAfterKey'])
                        : undefined,
                    trainer: Boolean(e.fields['trainer'] ?? false),
                    enemyPokeId: Number(e.fields['enemyPokeId'] ?? 19),
                    enemyLevel: Number(e.fields['enemyLevel'] ?? 5),
                };
                const npc = new NPC(data);
                this.npcs.push(npc);
                this.world.addChild(npc.container);
            }
        } else {
            // Fallback hardcoded NPCs (for when map has no entities yet)
            const fallbackNpcs: NPCData[] = [
                { id: 'mom', x: 160, y: 120, name: 'Mom', dialogueKey: 'mom_greeting' },
                { id: 'neighbor', x: 240, y: 180, name: 'Neighbor', dialogueKey: 'neighbor_hint' },
            ];
            for (const data of fallbackNpcs) {
                const npc = new NPC(data);
                this.npcs.push(npc);
                this.world.addChild(npc.container);
            }
        }

        // 5. Setup Camera
        this.camera = new Camera(app.screen.width, app.screen.height);
        this.camera.snapTo(this.world, spawnX, spawnY, this.worldW, this.worldH);

        // 6. Setup DialogBox
        this.dialogBox = new DialogBox(app.screen.width - 40, 80);
        this.dialogBox.setCharDelay(game.getDialogCharDelay());
        this.dialogBox.container.x = 20;
        this.dialogBox.container.y = app.screen.height - 100;
        this.root.addChild(this.dialogBox.container);
        this._buildHUD();
        this._buildPartyMenu();
        this._buildShopMenu();
        this._buildSystemMenu();
        this._buildDexMenu();
        this._buildPokeParkMenu();
        this._buildSystemOptionsMenu();
        this._buildSystemConfirmMenu();
        this._refreshHUD();
        this._buildScreenFX(app);
        this._setHudStatus(`Mapa: ${this._formatMapName(this.currentMapId)}`, 2.5);
        this._announceQuestUpdates([...pendingQuestUpdates, ...mapQuestUpdates]);

        if (respawnAfterDefeat) {
            this._openSystemDialog([
                'Tu equipo fue debilitado...',
                'Regresaste al centro para recuperarte.',
            ]);
        } else {
            if (!this._maybeShowHistoryBrief()) {
                this._maybeShowStoryTutorial();
            }
        }

        // 7. Play BGM based on map context (indoor vs outdoor)
        this._playMapBGM(this.currentMapId);

        window.addEventListener('visibilitychange', this._visibilitySaveHandler);
        window.addEventListener('pagehide', this._pageHideSaveHandler);
    }

    update(dt: number): void {
        const game = Game.getInstance();
        const input = game.input;
        const deferredQuestUpdates = game.drainQuestUpdates();
        if (deferredQuestUpdates.length > 0) {
            this._announceQuestUpdates(deferredQuestUpdates);
        }
        if (this._maybeTriggerEnding()) {
            return;
        }
        this._maybeShowShrineBossVictory();

        // --- Dialog mode ---
        this.dialogBox.update(dt);

        if (this.dialogBox.container.visible) {
            if (input.justPressed('KeyZ')) {
                if (this.dialogBox.isFinished()) {
                    // Advance to next page or close
                    this.dialogPageIndex++;
                    if (this.dialogPageIndex < this.dialogPages.length) {
                        this.dialogBox.show(this.dialogPages[this.dialogPageIndex]);
                    } else {
                        this.dialogBox.hide();
                        const npc = this.currentNPC;
                        this.currentNPC = null;

                        // Trainer battle starts only after player confirms final page.
                        if (npc && this.pendingTrainerBattle) {
                            this.pendingTrainerBattle = false;
                            void this._startTrainerBattle(npc);
                        } else {
                            this.pendingTrainerBattle = false;
                            this.player.locked = false;
                        }
                    }
                } else {
                    // Skip typewriter: show all text immediately
                    this.dialogBox.skipToEnd();
                }
            }
            return; // Block movement during dialogue
        }

        // --- Overworld logic ---
        if (this.encounterCooldown > 0) {
            this.encounterCooldown = Math.max(0, this.encounterCooldown - dt);
        }
        if (this.warpCooldown > 0) {
            this.warpCooldown = Math.max(0, this.warpCooldown - dt);
        }
        if (this.hudStatusTimer > 0) {
            this.hudStatusTimer = Math.max(0, this.hudStatusTimer - dt);
        }

        if (!this.shopMenuOpen && !this.pokeParkMenuOpen && !this.dexMenuOpen && input.justPressed('Tab')) {
            this._setPartyMenuOpen(!this.partyMenuOpen);
        }
        if (!this.partyMenuOpen && !this.shopMenuOpen && !this.pokeParkMenuOpen && !this.dexMenuOpen && input.justPressed('Enter')) {
            this._setSystemMenuOpen(!this.systemMenuOpen);
        }

        if (this.partyMenuOpen) {
            this._updatePartyMenuInput(input);
            this._refreshHUD();
            this._saveWorldProgress(dt);
            return;
        }

        if (this.shopMenuOpen) {
            this._updateShopMenuInput(input);
            this._refreshHUD();
            this._saveWorldProgress(dt);
            return;
        }

        if (this.pokeParkMenuOpen) {
            this._updatePokeParkMenuInput(input);
            this._refreshHUD();
            this._saveWorldProgress(dt);
            return;
        }

        if (this.dexMenuOpen) {
            this._updateDexMenuInput(input);
            this._refreshHUD();
            this._saveWorldProgress(dt);
            return;
        }

        if (this.systemMenuOpen) {
            this._updateSystemMenuInput(input);
            this._refreshHUD();
            this._saveWorldProgress(dt);
            return;
        }

        this._handlePartyHotkeys(input);

        if (this._maybeShowContextTutorials()) {
            return;
        }

        if (input.justPressed('KeyQ')) {
            this._openQuestOverview();
            return;
        }

        const prevX = this.player.x;
        const prevY = this.player.y;
        this.player.update(dt, this.solids);
        const movedDist = Math.hypot(this.player.x - prevX, this.player.y - prevY);

        // Camera follow
        this.camera.follow(this.world, this.player.x, this.player.y, this.worldW, this.worldH);

        // NPC proximity marker (exclamation)
        for (const npc of this.npcs) {
            npc.update(dt);
            npc.checkProximity(this.player.bounds);
        }

        if (this._tryTriggerWarp()) {
            return;
        }

        if (input.justPressed('KeyZ')) {
            const frontNPC = this._getNPCInFront();
            if (frontNPC) {
                this.interactWith(frontNPC);
                return;
            }

            if (this._isPlayerInHealZone()) {
                this._healAtCenter();
                return;
            }
        }

        if (movedDist > 0) {
            this._maybeTriggerWildEncounter(movedDist);
        }

        this._refreshHUD();
        this._saveWorldProgress(dt);
    }

    private interactWith(npc: NPC): void {
        this._setSystemMenuOpen(false);
        this.player.locked = true;
        this.currentNPC = npc;
        this.pendingTrainerBattle = false;
        const game = Game.getInstance();

        const questUpdates = game.setEvent(`talk_npc_${npc.data.id}`, false);
        this._announceQuestUpdates(questUpdates);

        if (this._isShopNPC(npc)) {
            this._setShopMenuOpen(true);
            return;
        }

        if (npc.data.trainer && !this._isTrainerAlreadyDefeated(npc)) {
            const pages = npc.data.dialogueKey
                ? DialogueManager.get(npc.data.dialogueKey)
                : [`${npc.data.name} quiere batallar!`];

            this.pendingTrainerBattle = true;
            this.dialogPages = pages;
            this.dialogPageIndex = 0;
            this.dialogBox.show(pages[0]);
            return;
        }

        if (npc.data.trainer) {
            const conditionalAfter = npc.data.dialogueAfterEvent
                && npc.data.dialogueAfterKey
                && game.hasEvent(npc.data.dialogueAfterEvent)
                && DialogueManager.has(npc.data.dialogueAfterKey)
                ? npc.data.dialogueAfterKey
                : null;
            const defaultAfter = `${npc.data.dialogueKey}_after`;
            const afterKey = conditionalAfter && conditionalAfter.length > 0
                ? conditionalAfter
                : defaultAfter;
            const pages = DialogueManager.has(afterKey)
                ? DialogueManager.get(afterKey)
                : ['Ya combatimos antes. Sigue adelante, Kael.'];

            this.dialogPages = pages;
            this.dialogPageIndex = 0;
            this.dialogBox.show(pages[0]);
            return;
        }

        const dialogueKey = this._resolveNpcDialogueKey(npc);
        const pages = dialogueKey
            ? DialogueManager.get(dialogueKey)
            : ['...'];

        this.dialogPages = pages;
        this.dialogPageIndex = 0;
        this.dialogBox.show(pages[0]);
    }

    private _resolveNpcDialogueKey(npc: NPC): string {
        const game = Game.getInstance();
        const afterEvent = npc.data.dialogueAfterEvent;
        const afterKey = npc.data.dialogueAfterKey;

        if (
            afterEvent
            && afterKey
            && game.hasEvent(afterEvent)
            && DialogueManager.has(afterKey)
        ) {
            return afterKey;
        }
        return npc.data.dialogueKey;
    }

    private _openSystemDialog(pages: string[]): void {
        if (pages.length === 0) return;
        this._setSystemMenuOpen(false);
        this._setPokeParkMenuOpen(false);
        this._setDexMenuOpen(false);
        this.shopMenuOpen = false;
        if (this.shopMenu) this.shopMenu.visible = false;
        this.player.locked = true;
        this.currentNPC = null;
        this.pendingTrainerBattle = false;
        this.dialogPages = pages;
        this.dialogPageIndex = 0;
        this.dialogBox.show(pages[0]);
    }

    private _maybeShowHistoryBrief(): boolean {
        const game = Game.getInstance();
        if (game.progress.mode !== 'history') return false;
        if (game.hasEvent('history_brief_seen')) return false;
        game.setEvent('history_brief_seen', false);
        this._openSystemDialog([
            'History Mode: Kael ya supero las rutas iniciales.',
            'Tu equipo llega con experiencia previa y recursos listos.',
            'Objetivo actual: asegurar Ruinas y abrir el Santuario.',
        ]);
        return true;
    }

    private _maybeShowStoryTutorial(): boolean {
        const game = Game.getInstance();
        if (game.progress.mode !== 'story') return false;

        if (this.currentMapId === 'pallet_town' && !game.hasEvent('tutorial_story_pallet_seen')) {
            game.setEvent('tutorial_story_pallet_seen', false);
            this._openSystemDialog([
                'Bienvenido a Pallet Town. Aqui inicia tu ruta principal.',
                'Usa WASD o flechas para moverte y Z para interactuar con NPCs o zonas.',
                'Enter abre el menu Start: puedes Guardar, ajustar Opciones o volver al titulo.',
                'TAB abre tu equipo, y 1-6 cambia el Pokemon activo al instante.',
            ]);
            return true;
        }

        if (this.currentMapId === 'route_north' && !game.hasEvent('tutorial_story_route_seen')) {
            game.setEvent('tutorial_story_route_seen', false);
            this._openSystemDialog([
                'Ruta Norte: aqui aprendes el flujo de exploracion real.',
                'Q abre resumen de misiones; si un paso se bloquea, revisa el objetivo activo.',
                'Las salidas con requisito muestran mensaje de bloqueo hasta cumplir evento clave.',
                'Mantener Shift te permite correr; gestiona recursos antes de cada tramo largo.',
            ]);
            return true;
        }

        if (this.currentMapId === 'moss_grove' && !game.hasEvent('tutorial_story_grove_seen')) {
            game.setEvent('tutorial_story_grove_seen', false);
            this._openSystemDialog([
                'Moss Grove: zona secundaria de patrulla y entrenamiento medio.',
                'Aqui desbloqueas misiones opcionales y mas recursos para captura.',
                'Si buscas completar Dex con menos friccion, esta zona acelera el progreso.',
            ]);
            return true;
        }

        if (this.currentMapId === 'tide_port' && !game.hasEvent('tutorial_story_port_seen')) {
            game.setEvent('tutorial_story_port_seen', false);
            this._openSystemDialog([
                'Tide Port: nodo logistico secundario.',
                'Completar su cadena de misiones activa un ferry medico y mejora flujo de items.',
                'No es obligatorio para historia principal, pero mejora mucho la experiencia.',
            ]);
            return true;
        }

        if (this.currentMapId === 'signal_tower' && !game.hasEvent('tutorial_story_tower_seen')) {
            game.setEvent('tutorial_story_tower_seen', false);
            this._openSystemDialog([
                'Signal Tower: nodo tecnico del Canon Norte.',
                'Completar su calibracion habilita una quest secundaria de sincronizacion regional.',
                'Si buscas run coherente al 100%, esta zona es clave.',
            ]);
            return true;
        }

        if (this.currentMapId === 'ashen_dojo' && !game.hasEvent('tutorial_story_dojo_seen')) {
            game.setEvent('tutorial_story_dojo_seen', false);
            this._openSystemDialog([
                'Ashen Dojo: tramo tactico de media-alta dificultad.',
                'Aqui entrenas control de ritmo antes de cierre de ruinas y santuario.',
                'Completarlo mejora inventario y reduce friccion del late game.',
            ]);
            return true;
        }

        return false;
    }

    private _maybeShowContextTutorials(): boolean {
        const game = Game.getInstance();
        if (this.dialogBox?.container?.visible) return false;
        if (this.partyMenuOpen || this.shopMenuOpen || this.systemMenuOpen || this.pokeParkMenuOpen) return false;
        if (game.progress.mode !== 'story') return false;

        if (game.hasEvent('talk_npc_merchant') && !game.hasEvent('tutorial_shop_seen')) {
            game.setEvent('tutorial_shop_seen', false);
            this._openSystemDialog([
                'Comercio operativo desbloqueado.',
                'Habla con el Mercader para abrir la tienda y comprar con creditos.',
                'Ciertas evoluciones requieren objetos especificos; revisa inventario y equipo.',
            ]);
            return true;
        }

        if (game.hasEvent('buy_any_item') && !game.hasEvent('tutorial_shop_buy_seen')) {
            game.setEvent('tutorial_shop_buy_seen', false);
            this._openSystemDialog([
                'Compra registrada en bitacora.',
                'En combate usa V/B para curar, y en menu de equipo tambien puedes usar objetos.',
                'Gestionar recursos temprano evita bloqueos en rutas largas.',
            ]);
            return true;
        }

        if (!game.hasEvent('tutorial_evolution_items_seen')) {
            const evoOptionsInParty = game.getParty().some((_, idx) => game.getSuggestedEvolutionItemsForParty(idx).length > 0);
            const hasEvoItem = [...ALL_STONE_IDS, ...TRADE_EVOLUTION_ITEMS]
                .some((itemId) => game.getItemCount(itemId) > 0);
            if (evoOptionsInParty && hasEvoItem) {
                game.setEvent('tutorial_evolution_items_seen', false);
                this._openSystemDialog([
                    'Tutorial de evolucion por objeto:',
                    'Abre equipo con TAB, selecciona un Pokemon y pulsa E para intentar evolucionar.',
                    'Algunas especies ocupan combinaciones (ejemplo: Cable Link + objeto especial).',
                ]);
                return true;
            }
        }

        if (game.hasEvent('visit_map_moss_grove') && !game.hasEvent('tutorial_grove_seen')) {
            game.setEvent('tutorial_grove_seen', false);
            this._openSystemDialog([
                'Tip de zona opcional:',
                'Moss Grove tiene encuentros y entrenadores de nivel medio para farmear sin romper la historia.',
                'Usa este sector para subir capturas o preparar evoluciones antes de ruinas.',
            ]);
            return true;
        }

        if (game.hasEvent('dock_manifest_done') && !game.hasEvent('tutorial_ferry_seen')) {
            game.setEvent('tutorial_ferry_seen', false);
            this._openSystemDialog([
                'Desbloqueo logistico:',
                'El ferry medico de Tide Port ya esta activo.',
                'Puedes usarlo para volver rapido a la clinica y reducir backtracking.',
            ]);
            return true;
        }

        if (game.hasEvent('dojo_trials_done') && !game.hasEvent('tutorial_dojo_rewards_seen')) {
            game.setEvent('tutorial_dojo_rewards_seen', false);
            this._openSystemDialog([
                'Pruebas del dojo completadas.',
                'La tienda ahora desbloquea opciones avanzadas para evolucion y captura.',
                'Si vas por completismo de Dex, revisa inventario y evoluciones por objeto.',
            ]);
            return true;
        }

        return false;
    }

    private _maybeShowShrineBossVictory(): void {
        const game = Game.getInstance();
        if (this.dialogBox?.container?.visible) return;
        if (!game.hasEvent('defeat_trainer_shrine_oracle')) return;
        if (game.hasEvent('scene_shrine_oracle_victory_seen')) return;
        game.setEvent('scene_shrine_oracle_victory_seen', false);
        game.healPartyFull();
        this._openSystemDialog([
            'La energia del Santuario responde a tu victoria.',
            'Nyx reconoce tu dominio tactico. El recinto queda estabilizado.',
            'Tu equipo fue restaurado para la siguiente fase.',
        ]);
    }

    private _maybeTriggerEnding(): boolean {
        const game = Game.getInstance();
        if (this.dialogBox?.container?.visible) return false;
        if (!game.hasEvent('game_completed')) return false;
        if (game.hasEvent('ending_seen')) return false;
        if (game.scenes.isTransitioning) return true;

        game.setEvent('ending_seen', false);
        void this._startEndingScene();
        return true;
    }

    private async _startEndingScene(): Promise<void> {
        this._setSystemMenuOpen(false);
        this._setPartyMenuOpen(false);
        this._setShopMenuOpen(false);
        this._setDexMenuOpen(false);
        this.player.locked = true;

        const mod = await import('./EndingScene');
        await Game.getInstance().scenes.replace(new mod.EndingScene());
    }

    private _openQuestOverview(): void {
        const journal = Game.getInstance()
            .getQuestJournal()
            .filter((q) => q.started)
            .sort((a, b) => {
                if (a.completed !== b.completed) return a.completed ? 1 : -1;
                return a.title.localeCompare(b.title);
            });

        if (journal.length === 0) {
            this._openSystemDialog(['No hay misiones activas por ahora.']);
            return;
        }

        const pages = journal.map((quest, idx) => {
            const done = quest.objectives.filter((o) => o.done).length;
            const total = quest.objectives.length;
            const status = quest.completed ? 'Completada' : `${done}/${total}`;
            const pending = quest.objectives.find((o) => !o.done)?.text ?? 'Sin pendientes';
            const completedTag = quest.completed ? ' [OK]' : '';
            return [
                `[${idx + 1}/${journal.length}] ${quest.title}${completedTag} (${status})`,
                quest.currentObjectiveText,
                `Siguiente: ${pending}`,
            ].join('\n');
        });

        this._openSystemDialog(pages);
    }

    private _openDexOverview(): void {
        this._setDexMenuOpen(true);
    }

    private _isPlayerInHealZone(): boolean {
        return this.healZones.some(zone => rectsOverlap(this.player.bounds, zone));
    }

    private _healAtCenter(): void {
        const game = Game.getInstance();
        game.healPartyFull();
        this._refreshHUD();
        this._setHudStatus('Equipo curado por completo.', 2.0);
        this._openSystemDialog([
            'Tu equipo fue curado por completo.',
            'Suerte en tu aventura!',
        ]);
    }

    private _handlePartyHotkeys(input: Game['input']): void {
        for (let i = 0; i < PARTY_HOTKEYS.length; i++) {
            if (!input.justPressed(PARTY_HOTKEYS[i])) continue;
            this._trySwitchActiveParty(i);
            return;
        }
    }

    private _trySwitchActiveParty(index: number, closeMenu = false): void {
        const game = Game.getInstance();
        const party = game.getParty();
        if (index < 0 || index >= party.length) {
            game.audio.playSFX('deny');
            this._setHudStatus(`No hay Pokemon en ranura ${index + 1}.`);
            return;
        }

        const member = party[index];
        const name = getBaseData(member.pokeId).name;
        if (member.currentHP <= 0) {
            game.audio.playSFX('deny');
            this._setHudStatus(`${name} esta debilitado.`);
            return;
        }

        if (game.progress.activePartyIndex === index) {
            this._setHudStatus(`${name} ya es tu Pokemon activo.`);
            return;
        }

        game.setActivePartyIndex(index);
        game.audio.playSFX('select');
        this._setHudStatus(`${name} al frente (slot ${index + 1}).`);
        if (closeMenu) {
            this._setPartyMenuOpen(false);
        } else {
            this._refreshPartyMenu();
        }
    }

    private _getNPCInFront(): NPC | null {
        const probe = this._getInteractionProbePoint();
        let target: NPC | null = null;
        let bestDist = Infinity;

        for (const npc of this.npcs) {
            if (!npc.containsPoint(probe.x, probe.y)) continue;
            const b = npc.bodyBounds;
            const cx = b.x + b.w / 2;
            const cy = b.y + b.h / 2;
            const d = Math.hypot(cx - probe.x, cy - probe.y);
            if (d < bestDist) {
                bestDist = d;
                target = npc;
            }
        }

        return target;
    }

    private _getInteractionProbePoint(): { x: number; y: number } {
        const b = this.player.bounds;
        let x = b.x + b.w / 2;
        let y = b.y + b.h / 2;

        switch (this.player.facing) {
            case 'up':
                y -= INTERACT_DISTANCE;
                break;
            case 'down':
                y += INTERACT_DISTANCE;
                break;
            case 'left':
                x -= INTERACT_DISTANCE;
                break;
            case 'right':
                x += INTERACT_DISTANCE;
                break;
        }

        return { x, y };
    }

    private _tryTriggerWarp(): boolean {
        this._updateWarpExitGate();
        if (this.warpCooldown > 0) return false;
        const zone = this.warpZones.find((z) => rectsOverlap(this.player.bounds, z));
        if (!zone) return false;
        if (this.warpExitGate === zone) return false;
        if (Game.getInstance().scenes.isTransitioning) return true;

        const game = Game.getInstance();
        if (zone.requireEvent && !game.hasEvent(zone.requireEvent)) {
            this.warpCooldown = 0.35;
            game.audio.playSFX('deny');
            this._setHudStatus(zone.lockedText || 'El paso aun no esta disponible.', 2.2);
            return false;
        }

        this.warpCooldown = WARP_COOLDOWN_SECONDS;
        game.setWorldPosition(zone.mapId, zone.targetX, zone.targetY);
        game.audio.playSFX('confirm');
        this.suppressExitSave = true;
        void game.scenes.replace(new OverworldScene());
        return true;
    }

    private _primeWarpExitGate(): void {
        this.warpExitGate = this.warpZones.find((z) => rectsOverlap(this.player.bounds, z)) ?? null;
    }

    private _updateWarpExitGate(): void {
        if (!this.warpExitGate) return;
        if (!rectsOverlap(this.player.bounds, this.warpExitGate)) {
            this.warpExitGate = null;
        }
    }

    private _maybeTriggerWildEncounter(movedDist: number): void {
        if (this.encounterPending) return;
        if (this.encounterCooldown > 0) return;
        if (Game.getInstance().scenes.isTransitioning) return;
        const zone = this._getActiveGrassZone(this.player.bounds);
        if (!zone) {
            this.encounterDistance = 0;
            return;
        }

        this.encounterDistance += movedDist;

        while (this.encounterDistance >= ENCOUNTER_STEP_PIXELS) {
            this.encounterDistance -= ENCOUNTER_STEP_PIXELS;
            if (Math.random() < zone.rate) {
                void this._startWildEncounter(zone);
                return;
            }
        }
    }

    private _getActiveGrassZone(playerBounds: Rect): GrassZoneDef | null {
        for (const zone of this.grassZones) {
            if (rectsOverlap(playerBounds, zone)) return zone;
        }
        return null;
    }

    private async _startWildEncounter(zone: GrassZoneDef): Promise<void> {
        if (this.encounterPending) return;

        this.encounterPending = true;
        this.encounterDistance = 0;
        this.encounterCooldown = ENCOUNTER_COOLDOWN_SECONDS;

        const game = Game.getInstance();
        const partyIndex = game.getFirstUsablePartyIndex();
        if (partyIndex < 0) {
            game.handleFullDefeat();
            this.encounterPending = false;
            this._openSystemDialog([
                'No te quedan Pokemon en pie.',
                'Volviste al centro para curarte.',
            ]);
            return;
        }

        const active = game.getParty()[partyIndex];
        const baseLevel = active.level;
        const enemyPokeId = this._pickWildEncounterSpecies(zone, baseLevel);
        const minL = Math.min(zone.minLevel, zone.maxLevel);
        const maxL = Math.max(zone.minLevel, zone.maxLevel);
        const minByParty = Math.max(minL, Math.max(1, baseLevel - 3));
        const maxByParty = Math.min(maxL, Math.min(100, baseLevel + 4));
        const safeMin = Math.min(minByParty, maxByParty);
        const safeMax = Math.max(minByParty, maxByParty);
        const enemyLevel = safeMin + Math.floor(Math.random() * (safeMax - safeMin + 1));

        this._saveWorldNow();
        try {
            await game.scenes.push(new BattleScene({
                playerPokeId: active.pokeId,
                playerLevel: active.level,
                playerPartyIndex: partyIndex,
                enemyPokeId,
                enemyLevel,
                isTrainer: false,
            }));
        } finally {
            this.encounterPending = false;
        }
    }

    private _pickWildEncounterSpecies(zone: GrassZoneDef, baseLevel: number): number {
        const game = Game.getInstance();
        const allIds = game.getSupportedPokemonIds().filter((id) => this._isKnownPokedexId(id));
        if (allIds.length <= 0) return 19;

        const dexEntries = game.getDexEntries();
        const missingSet = new Set<number>();
        const unseenSet = new Set<number>();
        for (const entry of dexEntries) {
            if (!entry.captured) missingSet.add(entry.id);
            if (!entry.seen) unseenSet.add(entry.id);
        }
        const trackedId = game.getTrackedDexId();

        const themeIds = zone.encounterIds.filter((id) => this._isKnownPokedexId(id));
        const globalPool = this._getGlobalEncounterPool(allIds, baseLevel, zone);

        let themeWeight = 0.72;
        if (game.hasEvent('pass_route_canyon')) themeWeight = 0.62;
        if (game.hasEvent('shrine_trial_done') || game.hasEvent('game_completed')) themeWeight = 0.54;
        const rareChance = this.currentMapId.includes('ruins') || this.currentMapId.includes('summit')
            ? 0.12
            : 0.07;

        if (trackedId && this._isKnownPokedexId(trackedId)) {
            if (missingSet.has(trackedId) && Math.random() < 0.22) return trackedId;
            if (!missingSet.has(trackedId) && Math.random() < 0.08) return trackedId;
        }

        if (Math.random() < rareChance) {
            return this._pickWeightedEncounterId(allIds, 19, missingSet, unseenSet, trackedId);
        }
        if (themeIds.length > 0 && Math.random() < themeWeight) {
            return this._pickWeightedEncounterId(themeIds, 19, missingSet, unseenSet, trackedId);
        }
        if (globalPool.length > 0) {
            return this._pickWeightedEncounterId(globalPool, 19, missingSet, unseenSet, trackedId);
        }
        if (themeIds.length > 0) {
            return this._pickWeightedEncounterId(themeIds, 19, missingSet, unseenSet, trackedId);
        }
        return this._pickWeightedEncounterId(allIds, 19, missingSet, unseenSet, trackedId);
    }

    private _getGlobalEncounterPool(allIds: number[], baseLevel: number, zone: GrassZoneDef): number[] {
        const maxZoneLevel = Math.max(zone.minLevel, zone.maxLevel);
        const biasTypes = this._getEncounterTypeBias();
        const targetPower = 220 + Math.min(55, Math.max(baseLevel, maxZoneLevel)) * 9;
        const window = 95 + Math.max(baseLevel, maxZoneLevel) * 2;

        const withStats = allIds.map((id) => {
            const d = getBaseData(id);
            const power = d.baseHP + d.baseAtk + d.baseDef + d.baseSAtk + d.baseSDef + d.baseSpd;
            const typeMatch = biasTypes.length <= 0
                || biasTypes.includes(d.type1)
                || (d.type2 ? biasTypes.includes(d.type2) : false);
            return { id, power, typeMatch };
        });

        let pool = withStats
            .filter((row) => row.typeMatch && Math.abs(row.power - targetPower) <= window)
            .map((row) => row.id);
        if (pool.length < 20) {
            pool = withStats
                .filter((row) => Math.abs(row.power - targetPower) <= window + 80)
                .map((row) => row.id);
        }
        if (pool.length < 12) {
            pool = withStats
                .filter((row) => row.typeMatch)
                .map((row) => row.id);
        }
        return pool.length > 0 ? pool : allIds;
    }

    private _getEncounterTypeBias(): string[] {
        if (this.currentMapId.includes('tide') || this.currentMapId.includes('port')) return ['Water', 'Electric', 'Steel', 'Normal'];
        if (this.currentMapId.includes('moss') || this.currentMapId.includes('grove')) return ['Grass', 'Bug', 'Poison', 'Flying'];
        if (this.currentMapId.includes('lakeside')) return ['Water', 'Flying', 'Bug', 'Grass'];
        if (this.currentMapId.includes('canyon')) return ['Rock', 'Ground', 'Fire', 'Fighting'];
        if (this.currentMapId.includes('ruins') || this.currentMapId.includes('shrine')) return ['Ghost', 'Psychic', 'Rock', 'Ground'];
        if (this.currentMapId.includes('summit')) return ['Dragon', 'Ice', 'Flying', 'Psychic'];
        if (this.currentMapId.includes('north')) return ['Normal', 'Flying', 'Bug', 'Grass'];
        return ['Normal', 'Grass', 'Flying', 'Bug', 'Water'];
    }

    private _isKnownPokedexId(id: number): boolean {
        if (!Number.isFinite(id) || id <= 0) return false;
        try {
            getBaseData(id);
            return true;
        } catch {
            return false;
        }
    }

    private _pickRandomId(ids: number[], fallback: number): number {
        if (!ids.length) return fallback;
        return ids[Math.floor(Math.random() * ids.length)] ?? fallback;
    }

    private _pickWeightedEncounterId(
        ids: number[],
        fallback: number,
        missingSet: Set<number>,
        unseenSet: Set<number>,
        trackedId: number | null,
    ): number {
        if (!ids.length) return fallback;

        let total = 0;
        const weights: number[] = [];
        for (const id of ids) {
            let w = 1;
            if (missingSet.has(id)) w *= 2.6;
            if (unseenSet.has(id)) w *= 1.35;
            if (trackedId && id === trackedId) w *= 4.2;
            total += w;
            weights.push(w);
        }
        if (total <= 0) return this._pickRandomId(ids, fallback);

        let roll = Math.random() * total;
        for (let i = 0; i < ids.length; i++) {
            roll -= weights[i] ?? 0;
            if (roll <= 0) return ids[i] ?? fallback;
        }
        return ids[ids.length - 1] ?? fallback;
    }

    private _buildMapVisuals(mapData: TilemapData | null): void {
        this.mapLayer.removeChildren();

        if (!mapData || mapData.layers.length === 0) {
            this._buildFallbackGround(this.worldW, this.worldH);
            return;
        }

        if (!AssetLoader.has('pallet_tiles')) {
            this._buildFallbackGround(this.worldW, this.worldH);
            return;
        }

        const tileset = Assets.get('pallet_tiles');
        if (!(tileset instanceof Texture)) {
            this._buildFallbackGround(this.worldW, this.worldH);
            return;
        }

        for (const layer of mapData.layers) {
            const layerContainer = new Container();
            for (const tile of layer.tiles) {
                const frame = new Rectangle(
                    tile.src[0],
                    tile.src[1],
                    mapData.tileWidth,
                    mapData.tileHeight,
                );

                if (
                    frame.x + frame.width > tileset.width ||
                    frame.y + frame.height > tileset.height
                ) {
                    continue;
                }

                const tileTex = new Texture({ source: tileset.source, frame });
                const sprite = new Sprite(tileTex);

                const flipX = (tile.f & 1) !== 0;
                const flipY = (tile.f & 2) !== 0;

                sprite.scale.x = flipX ? -1 : 1;
                sprite.scale.y = flipY ? -1 : 1;
                sprite.x = tile.px[0] + (flipX ? mapData.tileWidth : 0);
                sprite.y = tile.px[1] + (flipY ? mapData.tileHeight : 0);

                layerContainer.addChild(sprite);
            }
            this.mapLayer.addChild(layerContainer);
        }

        this._drawGrassOverlay();
        this._drawHealOverlay();
        this._drawWarpOverlay();
        this._drawAmbientTint();
    }

    private _buildFallbackGround(width: number, height: number): void {
        const theme = this._getMapTheme();
        const ground = new Graphics();
        ground.rect(0, 0, width, height).fill(theme.fallbackGround);
        this.mapLayer.addChild(ground);

        // Light checker pattern to keep world readable when tile layers are absent.
        const checker = new Graphics();
        const tile = 16;
        for (let y = 0; y < height; y += tile) {
            for (let x = 0; x < width; x += tile) {
                if (((x / tile) + (y / tile)) % 2 === 0) {
                    checker.rect(x, y, tile, tile).fill({ color: theme.fallbackChecker, alpha: 0.45 });
                }
            }
        }
        this.mapLayer.addChild(checker);
        this._drawGrassOverlay();
        this._drawHealOverlay();
        this._drawWarpOverlay();
        this._drawAmbientTint();
    }

    private _drawGrassOverlay(): void {
        if (this.grassZones.length === 0) return;
        const theme = this._getMapTheme();
        const overlay = new Graphics();
        for (const zone of this.grassZones) {
            overlay.rect(zone.x, zone.y, zone.w, zone.h).fill({ color: theme.grassFill, alpha: 0.12 });
            overlay.rect(zone.x, zone.y, zone.w, zone.h).stroke({ color: theme.grassStroke, width: 1, alpha: 0.35 });
        }
        this.mapLayer.addChild(overlay);
    }

    private _drawHealOverlay(): void {
        if (this.healZones.length === 0) return;
        const overlay = new Graphics();
        for (const zone of this.healZones) {
            overlay.rect(zone.x, zone.y, zone.w, zone.h).fill({ color: 0x59b6ff, alpha: 0.22 });
            overlay.rect(zone.x, zone.y, zone.w, zone.h).stroke({ color: 0xd7f1ff, width: 1, alpha: 0.6 });
        }
        this.mapLayer.addChild(overlay);
    }

    private _drawWarpOverlay(): void {
        if (this.warpZones.length === 0) return;
        const game = Game.getInstance();
        const overlay = new Graphics();
        for (const zone of this.warpZones) {
            const locked = Boolean(zone.requireEvent && !game.hasEvent(zone.requireEvent));
            overlay.rect(zone.x, zone.y, zone.w, zone.h).fill({
                color: locked ? 0xff6f6f : 0xffd07a,
                alpha: locked ? 0.11 : 0.09,
            });
            overlay.rect(zone.x, zone.y, zone.w, zone.h).stroke({
                color: locked ? 0xffdede : 0xffefc7,
                width: 1,
                alpha: locked ? 0.52 : 0.45,
            });
        }
        this.mapLayer.addChild(overlay);
    }

    private _drawAmbientTint(): void {
        const theme = this._getMapTheme();
        const tint = new Graphics();
        tint.rect(0, 0, this.worldW, this.worldH).fill({
            color: theme.ambientColor,
            alpha: theme.ambientAlpha,
        });
        this.mapLayer.addChild(tint);
    }

    private _buildHUD(): void {
        this.hud = new Container();

        // Drop shadow
        const shadow = new Graphics();
        shadow.roundRect(3, 4, 460, 72, 10).fill({ color: 0x000000, alpha: 0.36 });
        this.hud.addChild(shadow);

        // Glassmorphism panel — dark navy, semi-transparent
        const bg = new Graphics();
        bg.roundRect(0, 0, 460, 72, 10)
            .fill({ color: 0x091525, alpha: 0.84 })
            .stroke({ color: 0x3a6090, width: 1, alpha: 0.65 });
        this.hud.addChild(bg);

        // Top gloss stripe
        const gloss = new Graphics();
        gloss.roundRect(2, 2, 456, 22, 8).fill({ color: 0xffffff, alpha: 0.05 });
        this.hud.addChild(gloss);

        // Thin left accent bar (teal, like Gen 6 UI)
        const accent = new Graphics();
        accent.roundRect(0, 8, 3, 56, 1).fill({ color: 0x1a9ae0, alpha: 0.85 });
        this.hud.addChild(accent);

        const style = new TextStyle({
            fontFamily: "'Segoe UI', 'Trebuchet MS', Arial, sans-serif",
            fontSize: 12,
            fill: '#eef6ff',
            fontWeight: '700',
        });
        this.hudText = new Text({ text: '', style });
        this.hudText.x = 10;
        this.hudText.y = 6;
        this.hud.addChild(this.hudText);

        const statusStyle = new TextStyle({
            fontFamily: "'Segoe UI', 'Trebuchet MS', Arial, sans-serif",
            fontSize: 11,
            fill: '#7ecaf8',
        });
        this.hudStatusText = new Text({ text: '', style: statusStyle });
        this.hudStatusText.x = 10;
        this.hudStatusText.y = 24;
        this.hud.addChild(this.hudStatusText);

        const questStyle = new TextStyle({
            fontFamily: "'Segoe UI', 'Trebuchet MS', Arial, sans-serif",
            fontSize: 11,
            fill: '#ffe080',
            wordWrap: true,
            wordWrapWidth: 446,
        });
        this.hudQuestText = new Text({ text: '', style: questStyle });
        this.hudQuestText.x = 10;
        this.hudQuestText.y = 42;
        this.hud.addChild(this.hudQuestText);

        this.hud.x = 8;
        this.hud.y = 8;
        this.root.addChild(this.hud);
    }

    private _buildPartyMenu(): void {
        this.partyMenu = new Container();
        this.partyMenu.visible = false;
        this.partyMenu.x = 32;
        this.partyMenu.y = 36;

        // Drop shadow
        const shadow = new Graphics();
        shadow.roundRect(4, 5, 416, 238, 12).fill({ color: 0x000000, alpha: 0.40 });
        this.partyMenu.addChild(shadow);

        // Panel bg
        const bg = new Graphics();
        bg.roundRect(0, 0, 416, 238, 12)
            .fill({ color: 0x080f1e, alpha: 0.96 })
            .stroke({ color: 0x3a6090, width: 1, alpha: 0.65 });
        this.partyMenu.addChild(bg);

        // Top gloss
        const gloss = new Graphics();
        gloss.roundRect(2, 2, 412, 30, 10).fill({ color: 0xffffff, alpha: 0.05 });
        this.partyMenu.addChild(gloss);

        // Header bar
        const headerBar = new Graphics();
        headerBar.roundRect(0, 0, 416, 32, 12).fill({ color: 0x1a5a9a, alpha: 0.8 });
        headerBar.rect(0, 18, 416, 14).fill({ color: 0x1a5a9a, alpha: 0.8 });
        headerBar.roundRect(2, 2, 412, 14, 8).fill({ color: 0xffffff, alpha: 0.08 });
        this.partyMenu.addChild(headerBar);

        const titleStyle = new TextStyle({
            fontFamily: "'Segoe UI', 'Trebuchet MS', Arial, sans-serif",
            fontSize: 13,
            fill: '#e8f4ff',
            fontWeight: '700',
        });
        const title = new Text({ text: 'EQUIPO  (TAB cierra)', style: titleStyle });
        title.x = 10;
        title.y = 8;
        this.partyMenu.addChild(title);

        const rowStyle = new TextStyle({
            fontFamily: "'Segoe UI', 'Trebuchet MS', Arial, sans-serif",
            fontSize: 12,
            fill: '#c8e2ff',
        });

        this.partyMenuRows = [];
        this.partyMenuIcons = [];
        for (let i = 0; i < 6; i++) {
            const rowBg = new Graphics();
            rowBg.roundRect(8, 36 + i * 30, 400, 26, 5)
                .fill({ color: 0x102040, alpha: i % 2 === 0 ? 0.50 : 0.28 });
            this.partyMenu.addChild(rowBg);

            const icon = new Sprite(Texture.EMPTY);
            icon.x = 14;
            icon.y = 38 + i * 30;
            icon.width = 20;
            icon.height = 20;
            this.partyMenu.addChild(icon);

            const row = new Text({ text: '', style: rowStyle });
            row.x = 40;
            row.y = 38 + i * 30;
            this.partyMenu.addChild(row);
            this.partyMenuIcons.push(icon);
            this.partyMenuRows.push(row);
        }

        const hintStyle = new TextStyle({
            fontFamily: "'Segoe UI', 'Trebuchet MS', Arial, sans-serif",
            fontSize: 10,
            fill: '#6a9ac0',
        });
        const hint = new Text({ text: 'W/S mover  Z elegir  V/B usar poción  X cerrar', style: hintStyle });
        hint.x = 12;
        hint.y = 218;
        this.partyMenu.addChild(hint);

        this.root.addChild(this.partyMenu);
    }

    private _buildShopMenu(): void {
        this.shopMenu = new Container();
        this.shopMenu.visible = false;
        this.shopMenu.x = 56;
        this.shopMenu.y = 54;
        const visibleRows = 5;

        const bg = new Graphics();
        bg.roundRect(0, 0, 368, 206, 8)
            .fill({ color: 0x0a1322, alpha: 0.95 })
            .stroke({ color: 0xd3eaff, width: 1, alpha: 0.45 });
        this.shopMenu.addChild(bg);

        const titleStyle = new TextStyle({
            fontFamily: 'monospace',
            fontSize: 12,
            fill: '#fff2c7',
            fontWeight: 'bold',
        });
        const title = new Text({ text: 'TIENDA (Z comprar, X salir)', style: titleStyle });
        title.x = 10;
        title.y = 8;
        this.shopMenu.addChild(title);

        const rowStyle = new TextStyle({
            fontFamily: 'monospace',
            fontSize: 11,
            fill: '#d8ecff',
        });
        this.shopMenuRows = [];
        for (let i = 0; i < visibleRows; i++) {
            const row = new Text({ text: '', style: rowStyle });
            row.x = 12;
            row.y = 36 + i * 30;

            const rowBg = new Graphics();
            rowBg.roundRect(8, 32 + i * 30, 350, 24, 4)
                .fill({ color: 0x11223b, alpha: i % 2 === 0 ? 0.46 : 0.26 });
            this.shopMenu.addChild(rowBg);
            this.shopMenu.addChild(row);
            this.shopMenuRows.push(row);
        }

        const helpStyle = new TextStyle({
            fontFamily: 'monospace',
            fontSize: 10,
            fill: '#9ec0db',
        });
        const help = new Text({ text: 'Arriba/Abajo mover  Z comprar  X cerrar', style: helpStyle });
        help.x = 10;
        help.y = 182;
        this.shopMenu.addChild(help);

        this.root.addChild(this.shopMenu);
    }

    private _buildSystemMenu(): void {
        this.systemMenu = new Container();
        this.systemMenu.visible = false;
        this.systemMenu.x = 134;

        const rowY = 34;
        const rowStep = 28;
        const helpY = rowY + this.systemMenuItems.length * rowStep + 12;
        const menuHeight = helpY + 16;
        this.systemMenu.y = Math.max(8, 320 - menuHeight - 8);

        const bg = new Graphics();
        bg.roundRect(0, 0, 212, menuHeight, 8)
            .fill({ color: 0x091324, alpha: 0.95 })
            .stroke({ color: 0xd6ebff, width: 1, alpha: 0.45 });
        this.systemMenu.addChild(bg);

        const titleStyle = new TextStyle({
            fontFamily: 'monospace',
            fontSize: 12,
            fill: '#fff0c5',
            fontWeight: 'bold',
        });
        const title = new Text({ text: 'MENU START', style: titleStyle });
        title.x = 12;
        title.y = 10;
        this.systemMenu.addChild(title);

        const rowStyle = new TextStyle({
            fontFamily: 'monospace',
            fontSize: 11,
            fill: '#d8ecff',
        });
        this.systemMenuRows = [];
        for (let i = 0; i < this.systemMenuItems.length; i++) {
            const rowBg = new Graphics();
            rowBg.roundRect(10, rowY + i * rowStep, 192, 22, 4)
                .fill({ color: 0x11223b, alpha: i % 2 === 0 ? 0.45 : 0.3 });
            this.systemMenu.addChild(rowBg);

            const row = new Text({ text: '', style: rowStyle });
            row.x = 14;
            row.y = rowY + 4 + i * rowStep;
            this.systemMenuRows.push(row);
            this.systemMenu.addChild(row);
        }

        const helpStyle = new TextStyle({
            fontFamily: 'monospace',
            fontSize: 9,
            fill: '#9ec0db',
        });
        const help = new Text({ text: 'Z confirmar | X/Esc/Enter cerrar', style: helpStyle });
        help.x = 12;
        help.y = helpY;
        this.systemMenu.addChild(help);

        this.root.addChild(this.systemMenu);
    }

    private _buildDexMenu(): void {
        this.dexMenu = new Container();
        this.dexMenu.visible = false;
        this.dexMenu.x = 40;
        this.dexMenu.y = 24;

        const bg = new Graphics();
        bg.roundRect(0, 0, 400, 272, 8)
            .fill({ color: 0x081426, alpha: 0.96 })
            .stroke({ color: 0xd5ebff, width: 1, alpha: 0.5 });
        this.dexMenu.addChild(bg);

        const titleStyle = new TextStyle({
            fontFamily: 'monospace',
            fontSize: 12,
            fill: '#fff2c7',
            fontWeight: 'bold',
        });
        const title = new Text({ text: 'POKEDEX', style: titleStyle });
        title.x = 12;
        title.y = 10;
        this.dexMenu.addChild(title);

        const rowStyle = new TextStyle({
            fontFamily: 'monospace',
            fontSize: 10,
            fill: '#d8ecff',
        });
        this.dexMenuRows = [];
        for (let i = 0; i < 9; i++) {
            const rowBg = new Graphics();
            rowBg.roundRect(10, 38 + i * 22, 380, 18, 4)
                .fill({ color: 0x11223b, alpha: i % 2 === 0 ? 0.45 : 0.3 });
            this.dexMenu.addChild(rowBg);

            const row = new Text({ text: '', style: rowStyle });
            row.x = 14;
            row.y = 41 + i * 22;
            this.dexMenuRows.push(row);
            this.dexMenu.addChild(row);
        }

        const infoStyle = new TextStyle({
            fontFamily: 'monospace',
            fontSize: 9,
            fill: '#9ec0db',
            wordWrap: true,
            wordWrapWidth: 372,
            lineHeight: 12,
        });
        this.dexMenuInfoText = new Text({ text: '', style: infoStyle });
        this.dexMenuInfoText.x = 12;
        this.dexMenuInfoText.y = 240;
        this.dexMenu.addChild(this.dexMenuInfoText);

        this.root.addChild(this.dexMenu);
    }

    private _buildPokeParkMenu(): void {
        this.pokeParkMenu = new Container();
        this.pokeParkMenu.visible = false;
        this.pokeParkMenu.x = 54;
        this.pokeParkMenu.y = 30;

        const bg = new Graphics();
        bg.roundRect(0, 0, 372, 258, 8)
            .fill({ color: 0x081426, alpha: 0.96 })
            .stroke({ color: 0xd5ebff, width: 1, alpha: 0.5 });
        this.pokeParkMenu.addChild(bg);

        const titleStyle = new TextStyle({
            fontFamily: 'monospace',
            fontSize: 12,
            fill: '#fff2c7',
            fontWeight: 'bold',
        });
        const title = new Text({ text: 'POKEPARK', style: titleStyle });
        title.x = 12;
        title.y = 10;
        this.pokeParkMenu.addChild(title);

        const rowStyle = new TextStyle({
            fontFamily: 'monospace',
            fontSize: 10,
            fill: '#d8ecff',
        });
        this.pokeParkRows = [];
        for (let i = 0; i < 8; i++) {
            const rowBg = new Graphics();
            rowBg.roundRect(10, 34 + i * 24, 352, 20, 4)
                .fill({ color: 0x11223b, alpha: i % 2 === 0 ? 0.45 : 0.3 });
            this.pokeParkMenu.addChild(rowBg);

            const row = new Text({ text: '', style: rowStyle });
            row.x = 14;
            row.y = 38 + i * 24;
            this.pokeParkRows.push(row);
            this.pokeParkMenu.addChild(row);
        }

        const infoStyle = new TextStyle({
            fontFamily: 'monospace',
            fontSize: 9,
            fill: '#9ec0db',
            wordWrap: true,
            wordWrapWidth: 348,
            lineHeight: 13,
        });
        this.pokeParkInfoText = new Text({ text: '', style: infoStyle });
        this.pokeParkInfoText.x = 12;
        this.pokeParkInfoText.y = 228;
        this.pokeParkMenu.addChild(this.pokeParkInfoText);

        this.root.addChild(this.pokeParkMenu);
    }

    private _buildSystemOptionsMenu(): void {
        this.systemOptionsMenu = new Container();
        this.systemOptionsMenu.visible = false;
        this.systemOptionsMenu.x = 92;
        this.systemOptionsMenu.y = 74;

        const bg = new Graphics();
        bg.roundRect(0, 0, 296, 152, 8)
            .fill({ color: 0x071224, alpha: 0.96 })
            .stroke({ color: 0xd9ebff, width: 1, alpha: 0.5 });
        this.systemOptionsMenu.addChild(bg);

        const titleStyle = new TextStyle({
            fontFamily: 'monospace',
            fontSize: 12,
            fill: '#fff0c5',
            fontWeight: 'bold',
        });
        const title = new Text({ text: 'OPCIONES [A/D ajustar]', style: titleStyle });
        title.x = 12;
        title.y = 10;
        this.systemOptionsMenu.addChild(title);

        const rowStyle = new TextStyle({
            fontFamily: 'monospace',
            fontSize: 11,
            fill: '#d8ecff',
        });
        this.systemOptionsRows = [];
        for (let i = 0; i < 3; i++) {
            const rowBg = new Graphics();
            rowBg.roundRect(10, 38 + i * 34, 276, 26, 4)
                .fill({ color: 0x11223b, alpha: i % 2 === 0 ? 0.45 : 0.3 });
            this.systemOptionsMenu.addChild(rowBg);

            const row = new Text({ text: '', style: rowStyle });
            row.x = 14;
            row.y = 45 + i * 34;
            this.systemOptionsRows.push(row);
            this.systemOptionsMenu.addChild(row);
        }

        this.root.addChild(this.systemOptionsMenu);
    }

    private _buildSystemConfirmMenu(): void {
        this.systemConfirmMenu = new Container();
        this.systemConfirmMenu.visible = false;
        this.systemConfirmMenu.x = 92;
        this.systemConfirmMenu.y = 94;

        const bg = new Graphics();
        bg.roundRect(0, 0, 296, 116, 8)
            .fill({ color: 0x071224, alpha: 0.96 })
            .stroke({ color: 0xd9ebff, width: 1, alpha: 0.5 });
        this.systemConfirmMenu.addChild(bg);

        const msgStyle = new TextStyle({
            fontFamily: 'monospace',
            fontSize: 11,
            fill: '#d8ecff',
            wordWrap: true,
            wordWrapWidth: 268,
            lineHeight: 16,
        });
        this.systemConfirmMessage = new Text({ text: '', style: msgStyle });
        this.systemConfirmMessage.x = 12;
        this.systemConfirmMessage.y = 12;
        this.systemConfirmMenu.addChild(this.systemConfirmMessage);

        const rowStyle = new TextStyle({
            fontFamily: 'monospace',
            fontSize: 11,
            fill: '#d8ecff',
            fontWeight: 'bold',
        });
        this.systemConfirmRows = [];
        for (let i = 0; i < 2; i++) {
            const rowBg = new Graphics();
            rowBg.roundRect(12 + i * 136, 76, 124, 26, 4)
                .fill({ color: 0x11223b, alpha: 0.45 });
            this.systemConfirmMenu.addChild(rowBg);

            const row = new Text({ text: '', style: rowStyle });
            row.x = 20 + i * 136;
            row.y = 83;
            this.systemConfirmRows.push(row);
            this.systemConfirmMenu.addChild(row);
        }

        this.root.addChild(this.systemConfirmMenu);
    }

    private _isShopNPC(npc: NPC): boolean {
        return npc.data.id === 'merchant';
    }

    private _setSystemMenuOpen(open: boolean): void {
        if (!this.systemMenu) return;
        if (open) {
            this._setPokeParkMenuOpen(false);
            this._setDexMenuOpen(false);
        }
        this.systemOptionsOpen = false;
        this.systemConfirmOpen = false;
        this.systemConfirmAction = null;
        if (this.systemOptionsMenu) this.systemOptionsMenu.visible = false;
        if (this.systemConfirmMenu) this.systemConfirmMenu.visible = false;
        this.systemMenuOpen = open;
        this.systemMenu.visible = open;
        if (open) {
            this.systemMenuCursor = 0;
            this._refreshSystemMenu();
            this.player.locked = true;
            this._setHudStatus('Menu Start abierto.', 1.0);
            return;
        }
        this.player.locked = this.partyMenuOpen || this.shopMenuOpen || this.pokeParkMenuOpen || this.dexMenuOpen;
    }

    private _setDexMenuOpen(open: boolean): void {
        if (!this.dexMenu) return;
        const wasOpen = this.dexMenuOpen;
        if (open) {
            this.systemMenuOpen = false;
            if (this.systemMenu) this.systemMenu.visible = false;
            this.pokeParkMenuOpen = false;
            if (this.pokeParkMenu) this.pokeParkMenu.visible = false;
        }
        this.dexMenuOpen = open;
        this.dexMenu.visible = open;
        this.player.locked = open || this.partyMenuOpen || this.shopMenuOpen || this.systemMenuOpen || this.pokeParkMenuOpen;
        if (!open) {
            if (wasOpen) this._setHudStatus('Pokedex cerrado.', 0.8);
            return;
        }
        this.dexMenuCursor = 0;
        this.dexMenuScroll = 0;
        this._refreshDexMenu();
        this._setHudStatus('Pokedex abierto.', 1.0);
    }

    private _updateDexMenuInput(input: Game['input']): void {
        if (input.justPressed('Escape') || input.justPressed('KeyX') || input.justPressed('Enter')) {
            this._setDexMenuOpen(false);
            return;
        }

        if (input.justPressed('ArrowUp') || input.justPressed('KeyW')) {
            if (this.dexFilteredEntries.length > 0) {
                this.dexMenuCursor = (this.dexMenuCursor - 1 + this.dexFilteredEntries.length) % this.dexFilteredEntries.length;
                this._refreshDexMenu();
            }
            return;
        }
        if (input.justPressed('ArrowDown') || input.justPressed('KeyS')) {
            if (this.dexFilteredEntries.length > 0) {
                this.dexMenuCursor = (this.dexMenuCursor + 1) % this.dexFilteredEntries.length;
                this._refreshDexMenu();
            }
            return;
        }
        if (input.justPressed('ArrowLeft') || input.justPressed('KeyA')) {
            this._stepDexTypeFilter(-1);
            this._refreshDexMenu();
            return;
        }
        if (input.justPressed('ArrowRight') || input.justPressed('KeyD')) {
            this._stepDexTypeFilter(1);
            this._refreshDexMenu();
            return;
        }
        if (input.justPressed('KeyQ')) {
            this._stepDexModeFilter(1);
            this._refreshDexMenu();
            return;
        }
        if (input.justPressed('KeyE')) {
            this._stepDexModeFilter(-1);
            this._refreshDexMenu();
            return;
        }
        if (input.justPressed('KeyC')) {
            this.dexFilterZoneOnly = !this.dexFilterZoneOnly;
            this._refreshDexMenu();
            return;
        }
        if (input.justPressed('KeyF')) {
            this._promptDexSearch();
            this._refreshDexMenu();
            return;
        }
        if (input.justPressed('KeyR')) {
            this.dexSearchQuery = '';
            this._setHudStatus('Busqueda Dex limpiada.', 1.0);
            this._refreshDexMenu();
            return;
        }
        if (input.justPressed('KeyT')) {
            const game = Game.getInstance();
            const entry = this.dexFilteredEntries[this.dexMenuCursor];
            if (!entry) {
                this._setHudStatus('No hay entrada para fijar.', 1.4);
                return;
            }
            const current = game.getTrackedDexId();
            if (current === entry.id) {
                game.setTrackedDexId(null);
                this._setHudStatus('Objetivo Dex desanclado.', 1.2);
            } else {
                game.setTrackedDexId(entry.id);
                this._setHudStatus(`Objetivo Dex fijado: #${String(entry.id).padStart(3, '0')} ${entry.name}.`, 1.8);
            }
            this._refreshDexMenu();
            return;
        }
        if (input.justPressed('KeyZ')) {
            const entry = this.dexFilteredEntries[this.dexMenuCursor];
            if (!entry) {
                this._setHudStatus('No hay entradas con el filtro actual.', 1.6);
                return;
            }
            this._openDexEntryDetail(entry);
        }
    }

    private _refreshDexMenu(): void {
        if (!this.dexMenuRows?.length) return;
        const game = Game.getInstance();
        const entries = game.getDexEntries();
        const typeOptions = this._getDexTypeOptions(entries);
        const trackedId = game.getTrackedDexId();
        const q = this.dexSearchQuery.trim().toLowerCase();
        const numericQuery = /^\d+$/.test(q) ? Number(q) : null;
        if (!typeOptions.includes(this.dexFilterType)) {
            this.dexFilterType = 'ANY';
        }

        const zoneTypes = this._getEncounterTypeBias();
        this.dexFilteredEntries = entries
            .filter((entry) => {
                if (this.dexFilterMode === 'missing' && entry.captured) return false;
                if (this.dexFilterMode === 'captured' && !entry.captured) return false;
                if (this.dexFilterMode === 'seen' && !entry.seen) return false;
                if (this.dexFilterType !== 'ANY' && entry.type1 !== this.dexFilterType && entry.type2 !== this.dexFilterType) {
                    return false;
                }
                if (this.dexFilterZoneOnly && !zoneTypes.includes(entry.type1) && !(entry.type2 && zoneTypes.includes(entry.type2))) {
                    return false;
                }
                if (q.length > 0) {
                    const idMatch = numericQuery !== null
                        ? entry.id === numericQuery || String(entry.id).startsWith(q)
                        : false;
                    const nameMatch = entry.name.toLowerCase().includes(q);
                    if (!idMatch && !nameMatch) return false;
                }
                return true;
            })
            .sort((a, b) => a.id - b.id);

        const visible = this.dexMenuRows.length;
        const maxStart = Math.max(0, this.dexFilteredEntries.length - visible);
        this.dexMenuScroll = Math.max(0, Math.min(this.dexMenuScroll, maxStart));
        this.dexMenuCursor = Math.max(0, Math.min(this.dexMenuCursor, Math.max(0, this.dexFilteredEntries.length - 1)));
        if (this.dexFilteredEntries.length <= 0) {
            this.dexMenuCursor = 0;
            this.dexMenuScroll = 0;
        } else if (this.dexMenuCursor < this.dexMenuScroll) {
            this.dexMenuScroll = this.dexMenuCursor;
        } else if (this.dexMenuCursor >= this.dexMenuScroll + visible) {
            this.dexMenuScroll = this.dexMenuCursor - visible + 1;
        }

        for (let i = 0; i < visible; i++) {
            const idx = this.dexMenuScroll + i;
            const row = this.dexMenuRows[i];
            const entry = this.dexFilteredEntries[idx];
            if (!entry) {
                row.text = '--';
                row.style.fill = '#60778f';
                continue;
            }
            const selected = idx === this.dexMenuCursor;
            const tracked = trackedId === entry.id;
            const status = entry.captured ? 'CAP' : (entry.seen ? 'SEEN' : '----');
            const type = entry.type2 ? `${entry.type1}/${entry.type2}` : entry.type1;
            row.text = `${selected ? '>' : ' '} ${tracked ? '*' : ' '} ${String(entry.id).padStart(3, '0')} ${entry.name} [${status}] ${type}`;
            row.style.fill = selected
                ? '#fff4c1'
                : (entry.captured ? '#d8ecff' : (entry.seen ? '#b9d9ff' : '#7187a3'));
        }

        if (this.dexMenuInfoText) {
            const dex = game.getDexProgress();
            const mode = this._getDexModeLabel(this.dexFilterMode);
            const zone = this.dexFilterZoneOnly ? 'ON' : 'OFF';
            const tracked = trackedId
                ? `#${String(trackedId).padStart(3, '0')}`
                : '-';
            const search = q.length > 0 ? this.dexSearchQuery : '-';
            this.dexMenuInfoText.text = `Vistos ${dex.seen}/${dex.total} | Capturados ${dex.captured}/${dex.total} | Faltan ${dex.missingIds.length} | Lista ${this.dexFilteredEntries.length}\nModo:${mode} tipo:${this.dexFilterType} zona:${zone} buscar:${search} track:${tracked} | W/S mover A/D tipo Q/E modo C zona F buscar R limpiar T fijar Z detalle X cerrar`;
        }
    }

    private _openDexEntryDetail(entry: DexEntryStatus): void {
        const status = entry.captured ? 'Capturado' : (entry.seen ? 'Visto' : 'No registrado');
        const types = entry.type2 ? `${entry.type1}/${entry.type2}` : entry.type1;
        const zoneTypes = this._getEncounterTypeBias().join(', ');
        const tips = entry.captured
            ? 'Ya forma parte de tu registro.\nPuedes entrenarlo, evolucionarlo o moverlo a PokePark.'
            : entry.seen
                ? 'Ya fue visto, falta captura.\nPrueba rutas del mismo bioma y usa mejores Balls.'
                : 'Aun no aparece en tu registro.\nExplora mas zonas, avanza historia y revisa filtros.';
        this._openSystemDialog([
            `#${String(entry.id).padStart(3, '0')} ${entry.name}\nEstado: ${status}\nTipo: ${types}`,
            `${tips}\nBioma actual favorece: ${zoneTypes}\nEn la lista usa T para fijar o quitar objetivo Dex.`,
        ]);
    }

    private _promptDexSearch(): void {
        const raw = window.prompt('Busqueda Dex (ID o nombre). Vacio = limpiar.', this.dexSearchQuery);
        if (raw === null) return;
        const q = raw.trim();
        if (q.length <= 0) {
            this.dexSearchQuery = '';
            this._setHudStatus('Busqueda Dex limpiada.', 1.0);
            return;
        }
        this.dexSearchQuery = q;
        this._setHudStatus(`Busqueda Dex: "${q}".`, 1.2);
    }

    private _stepDexTypeFilter(delta: number): void {
        const entries = Game.getInstance().getDexEntries();
        const options = this._getDexTypeOptions(entries);
        const idx = options.indexOf(this.dexFilterType);
        const base = idx >= 0 ? idx : 0;
        const next = (base + delta + options.length) % options.length;
        this.dexFilterType = options[next];
    }

    private _stepDexModeFilter(delta: number): void {
        const modes: DexFilterMode[] = ['all', 'missing', 'captured', 'seen'];
        const idx = modes.indexOf(this.dexFilterMode);
        const base = idx >= 0 ? idx : 0;
        const next = (base + delta + modes.length) % modes.length;
        this.dexFilterMode = modes[next];
    }

    private _getDexTypeOptions(entries: DexEntryStatus[]): string[] {
        const types = new Set<string>(['ANY']);
        for (const entry of entries) {
            types.add(entry.type1);
            if (entry.type2) types.add(entry.type2);
        }
        const out = [...types];
        const head = out.shift() ?? 'ANY';
        const tail = out.sort((a, b) => a.localeCompare(b));
        return [head, ...tail];
    }

    private _getDexModeLabel(mode: DexFilterMode): string {
        if (mode === 'missing') return 'Faltantes';
        if (mode === 'captured') return 'Capturados';
        if (mode === 'seen') return 'Vistos';
        return 'Todo';
    }

    private _setPokeParkMenuOpen(open: boolean): void {
        if (!this.pokeParkMenu) return;
        const wasOpen = this.pokeParkMenuOpen;
        if (open) {
            this.systemMenuOpen = false;
            if (this.systemMenu) this.systemMenu.visible = false;
            this.dexMenuOpen = false;
            if (this.dexMenu) this.dexMenu.visible = false;
        }
        this.pokeParkMenuOpen = open;
        this.pokeParkMenu.visible = open;
        this.player.locked = open || this.partyMenuOpen || this.shopMenuOpen || this.systemMenuOpen || this.dexMenuOpen;
        if (!open) {
            if (wasOpen) this._setHudStatus('PokePark cerrado.', 0.8);
            return;
        }
        this.pokeParkCursor = 0;
        this.pokeParkScroll = 0;
        this._refreshPokeParkMenu();
        this._setHudStatus('PokePark abierto.', 1.0);
    }

    private _refreshPokeParkMenu(): void {
        if (!this.pokeParkRows?.length) return;
        const game = Game.getInstance();
        const park = game.getPokePark();
        const visible = this.pokeParkRows.length;
        const maxStart = Math.max(0, park.length - visible);
        this.pokeParkScroll = Math.max(0, Math.min(this.pokeParkScroll, maxStart));
        this.pokeParkCursor = Math.max(0, Math.min(this.pokeParkCursor, Math.max(0, park.length - 1)));
        if (park.length <= 0) {
            this.pokeParkCursor = 0;
            this.pokeParkScroll = 0;
        } else if (this.pokeParkCursor < this.pokeParkScroll) {
            this.pokeParkScroll = this.pokeParkCursor;
        } else if (this.pokeParkCursor >= this.pokeParkScroll + visible) {
            this.pokeParkScroll = this.pokeParkCursor - visible + 1;
        }

        for (let i = 0; i < visible; i++) {
            const idx = this.pokeParkScroll + i;
            const row = this.pokeParkRows[i];
            if (idx >= park.length) {
                row.text = `${idx + 1}. -- vacio --`;
                row.style.fill = '#60778f';
                continue;
            }
            const mon = park[idx];
            const selected = idx === this.pokeParkCursor;
            const name = getBaseData(mon.pokeId).name;
            const src = mon.sourceLabel ? ` | ${mon.sourceLabel}` : '';
            row.text = `${selected ? '>' : ' '} ${idx + 1}. ${name} Nv.${mon.level}${src}`;
            row.style.fill = selected ? '#fff4c1' : '#d8ecff';
        }

        if (this.pokeParkInfoText) {
            const cap = game.getPokeParkCapacity();
            this.pokeParkInfoText.text = `Z retirar | C enviar ACTIVO | I importar .sav | X cerrar  (${park.length}/${cap})`;
        }
    }

    private _updatePokeParkMenuInput(input: Game['input']): void {
        const game = Game.getInstance();
        const park = game.getPokePark();
        if (input.justPressed('Escape') || input.justPressed('KeyX') || input.justPressed('Enter')) {
            this._setPokeParkMenuOpen(false);
            return;
        }
        if (input.justPressed('ArrowUp') || input.justPressed('KeyW')) {
            if (park.length > 0) {
                this.pokeParkCursor = (this.pokeParkCursor - 1 + park.length) % park.length;
                this._refreshPokeParkMenu();
            }
            return;
        }
        if (input.justPressed('ArrowDown') || input.justPressed('KeyS')) {
            if (park.length > 0) {
                this.pokeParkCursor = (this.pokeParkCursor + 1) % park.length;
                this._refreshPokeParkMenu();
            }
            return;
        }
        if (input.justPressed('KeyC')) {
            const deposit = game.depositPartyToPokePark(game.progress.activePartyIndex);
            if (!deposit.ok) {
                game.audio.playSFX('deny');
                if (deposit.reason === 'party_minimum') {
                    this._setHudStatus('Debes conservar al menos 1 Pokemon en equipo.', 2.0);
                } else if (deposit.reason === 'pokepark_full') {
                    this._setHudStatus('PokePark lleno.', 1.8);
                } else {
                    this._setHudStatus('No se pudo enviar al PokePark.', 1.8);
                }
            } else {
                game.audio.playSFX('confirm');
                const name = deposit.member ? getBaseData(deposit.member.pokeId).name : 'Pokemon';
                this._setHudStatus(`${name} fue enviado a PokePark.`, 1.8);
            }
            this._refreshPokeParkMenu();
            return;
        }
        if (input.justPressed('KeyI')) {
            void this._importGen3SaveFromPicker();
            return;
        }
        if (input.justPressed('KeyZ')) {
            if (park.length <= 0) {
                game.audio.playSFX('deny');
                this._setHudStatus('PokePark vacio.', 1.6);
                return;
            }
            const withdrawn = game.withdrawPokeParkToParty(this.pokeParkCursor);
            if (!withdrawn.ok) {
                game.audio.playSFX('deny');
                if (withdrawn.reason === 'party_full') {
                    this._setHudStatus('Equipo lleno (6/6).', 1.8);
                } else {
                    this._setHudStatus('No se pudo retirar de PokePark.', 1.8);
                }
            } else {
                game.audio.playSFX('confirm');
                const name = withdrawn.member ? getBaseData(withdrawn.member.pokeId).name : 'Pokemon';
                this._setHudStatus(`${name} se unio al equipo.`, 1.8);
                const nextPark = game.getPokePark();
                if (this.pokeParkCursor >= nextPark.length) {
                    this.pokeParkCursor = Math.max(0, nextPark.length - 1);
                }
            }
            this._refreshPokeParkMenu();
        }
    }

    private async _importGen3SaveFromPicker(): Promise<void> {
        if (this.importingGen3Save) return;
        this.importingGen3Save = true;
        const game = Game.getInstance();
        try {
            const file = await this._pickGen3SaveFile();
            if (!file) {
                this._setHudStatus('Importacion cancelada.', 1.2);
                return;
            }
            const buffer = await file.arrayBuffer();
            const report = game.importGen3SaveToPokePark(buffer, file.name);
            if (!report.ok) {
                game.audio.playSFX('deny');
                this._setHudStatus('No se importaron Pokemon compatibles.', 2.2);
            } else {
                game.audio.playSFX('confirm');
                this._setHudStatus(
                    `Importados ${report.imported} | omitidos: no soportados ${report.skippedUnsupported}, capacidad ${report.skippedCapacity}.`,
                    3.2,
                );
            }
            this._refreshPokeParkMenu();
        } catch (err) {
            console.error('Import .sav failed:', err);
            game.audio.playSFX('deny');
            this._setHudStatus('Error al importar .sav.', 2.0);
        } finally {
            this.importingGen3Save = false;
        }
    }

    private _pickGen3SaveFile(): Promise<File | null> {
        return new Promise((resolve) => {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = '.sav,application/octet-stream';
            input.style.display = 'none';
            document.body.appendChild(input);
            input.addEventListener('change', () => {
                const file = input.files?.[0] ?? null;
                if (input.parentElement) input.parentElement.removeChild(input);
                resolve(file);
            }, { once: true });
            input.click();
        });
    }

    private _updateSystemMenuInput(input: Game['input']): void {
        if (this.systemConfirmOpen) {
            this._updateSystemConfirmInput(input);
            return;
        }
        if (this.systemOptionsOpen) {
            this._updateSystemOptionsInput(input);
            return;
        }
        if (input.justPressed('Escape') || input.justPressed('KeyX') || input.justPressed('Enter')) {
            this._setSystemMenuOpen(false);
            this._setHudStatus('Menu Start cerrado.', 0.8);
            return;
        }
        if (input.justPressed('ArrowUp') || input.justPressed('KeyW')) {
            this.systemMenuCursor = (this.systemMenuCursor - 1 + this.systemMenuItems.length) % this.systemMenuItems.length;
            this._refreshSystemMenu();
            return;
        }
        if (input.justPressed('ArrowDown') || input.justPressed('KeyS')) {
            this.systemMenuCursor = (this.systemMenuCursor + 1) % this.systemMenuItems.length;
            this._refreshSystemMenu();
            return;
        }
        if (input.justPressed('KeyZ')) {
            void this._executeSystemMenuAction();
            this._refreshSystemMenu();
        }
    }

    private _refreshSystemMenu(): void {
        if (!this.systemMenuRows?.length) return;
        for (let i = 0; i < this.systemMenuItems.length; i++) {
            const row = this.systemMenuRows[i];
            const selected = i === this.systemMenuCursor;
            const prefix = selected ? '>' : ' ';
            row.text = `${prefix} ${this.systemMenuItems[i]}`;
            row.style.fill = selected ? '#fff3c2' : '#d8ecff';
        }
    }

    private async _executeSystemMenuAction(): Promise<void> {
        const game = Game.getInstance();
        const selected = this.systemMenuItems[this.systemMenuCursor];
        if (selected === 'Guardar Partida') {
            game.saveNow();
            game.audio.playSFX('confirm');
            const profile = game.getProfileConfig();
            this._setHudStatus(`Partida guardada. Slot ${profile.slot} (${profile.mode.toUpperCase()}).`, 2.0);
            return;
        }
        if (selected === 'Opciones') {
            this._setSystemOptionsOpen(true);
            game.audio.playSFX('select');
            return;
        }
        if (selected === 'Pokedex') {
            game.audio.playSFX('select');
            this._openDexOverview();
            return;
        }
        if (selected === 'PokePark') {
            game.audio.playSFX('select');
            this._setPokeParkMenuOpen(true);
            return;
        }
        if (selected === 'Importar .sav GBA') {
            this._setSystemMenuOpen(false);
            await this._importGen3SaveFromPicker();
            return;
        }
        if (selected === 'Salir al Titulo') {
            this._openSystemConfirm(
                'Salir al titulo?\nSe guardara antes de cerrar.',
                'exit_title',
            );
            return;
        }
        this._setSystemMenuOpen(false);
        this._setHudStatus('Menu Start cerrado.', 0.8);
    }

    private _setSystemOptionsOpen(open: boolean): void {
        this.systemOptionsOpen = open;
        if (this.systemOptionsMenu) this.systemOptionsMenu.visible = open;
        if (!open) return;
        this.systemOptionsCursor = 0;
        this._refreshSystemOptionsMenu();
        this._setHudStatus('Opciones abiertas.', 1.0);
    }

    private _updateSystemOptionsInput(input: Game['input']): void {
        if (!this.systemOptionsOpen) return;
        if (input.justPressed('Escape') || input.justPressed('KeyX') || input.justPressed('Enter')) {
            this._setSystemOptionsOpen(false);
            this._setHudStatus('Opciones cerradas.', 0.8);
            return;
        }
        if (input.justPressed('ArrowUp') || input.justPressed('KeyW')) {
            this.systemOptionsCursor = (this.systemOptionsCursor - 1 + this.systemOptionsRows.length) % this.systemOptionsRows.length;
            this._refreshSystemOptionsMenu();
            return;
        }
        if (input.justPressed('ArrowDown') || input.justPressed('KeyS')) {
            this.systemOptionsCursor = (this.systemOptionsCursor + 1) % this.systemOptionsRows.length;
            this._refreshSystemOptionsMenu();
            return;
        }
        if (input.justPressed('ArrowLeft') || input.justPressed('KeyA')) {
            this._adjustSystemOption(false);
            return;
        }
        if (input.justPressed('ArrowRight') || input.justPressed('KeyD')) {
            this._adjustSystemOption(true);
            return;
        }
        if (input.justPressed('KeyZ')) {
            if (this.systemOptionsCursor === 2) {
                this._setSystemOptionsOpen(false);
                this._setHudStatus('Opciones cerradas.', 0.8);
                return;
            }
            this._adjustSystemOption(true);
        }
    }

    private _refreshSystemOptionsMenu(): void {
        if (!this.systemOptionsRows?.length) return;
        const settings = Game.getInstance().getSettings();
        const values = [
            `Volumen Maestro: ${Math.round(settings.masterVolume * 100)}%`,
            `Velocidad Texto: ${this._formatTextSpeedLabel(settings.textSpeed)}`,
            'Volver',
        ];
        for (let i = 0; i < this.systemOptionsRows.length; i++) {
            const selected = i === this.systemOptionsCursor;
            const prefix = selected ? '>' : ' ';
            const row = this.systemOptionsRows[i];
            row.text = `${prefix} ${values[i]}`;
            row.style.fill = selected ? '#fff3c2' : '#d8ecff';
        }
    }

    private _adjustSystemOption(forward: boolean): void {
        const game = Game.getInstance();
        if (this.systemOptionsCursor === 0) {
            game.adjustMasterVolume(forward ? 0.1 : -0.1);
            game.audio.playSFX('select');
            this._refreshSystemOptionsMenu();
            return;
        }
        if (this.systemOptionsCursor === 1) {
            game.cycleTextSpeed(forward);
            this.dialogBox.setCharDelay(game.getDialogCharDelay());
            game.audio.playSFX('select');
            this._refreshSystemOptionsMenu();
        }
    }

    private _formatTextSpeedLabel(speed: 'slow' | 'normal' | 'fast'): string {
        if (speed === 'slow') return 'Lenta';
        if (speed === 'fast') return 'Rapida';
        return 'Normal';
    }

    private _openSystemConfirm(message: string, action: 'exit_title'): void {
        this.systemConfirmOpen = true;
        this.systemConfirmAction = action;
        this.systemConfirmCursor = 1;
        if (this.systemConfirmMenu) this.systemConfirmMenu.visible = true;
        if (this.systemConfirmMessage) this.systemConfirmMessage.text = message;
        this._refreshSystemConfirmMenu();
        Game.getInstance().audio.playSFX('deny');
    }

    private _closeSystemConfirm(): void {
        this.systemConfirmOpen = false;
        this.systemConfirmAction = null;
        this.systemConfirmCursor = 0;
        if (this.systemConfirmMenu) this.systemConfirmMenu.visible = false;
    }

    private _refreshSystemConfirmMenu(): void {
        if (!this.systemConfirmRows?.length) return;
        const labels = ['SI', 'NO'];
        for (let i = 0; i < this.systemConfirmRows.length; i++) {
            const selected = i === this.systemConfirmCursor;
            const prefix = selected ? '>' : ' ';
            const row = this.systemConfirmRows[i];
            row.text = `${prefix} ${labels[i]}`;
            row.style.fill = selected ? '#fff3c2' : '#d8ecff';
        }
    }

    private _updateSystemConfirmInput(input: Game['input']): void {
        if (!this.systemConfirmOpen) return;
        if (input.justPressed('ArrowLeft') || input.justPressed('KeyA')) {
            this.systemConfirmCursor = 0;
            this._refreshSystemConfirmMenu();
            return;
        }
        if (input.justPressed('ArrowRight') || input.justPressed('KeyD')) {
            this.systemConfirmCursor = 1;
            this._refreshSystemConfirmMenu();
            return;
        }
        if (input.justPressed('Escape') || input.justPressed('KeyX')) {
            this._closeSystemConfirm();
            this._setHudStatus('Accion cancelada.', 0.8);
            return;
        }
        if (input.justPressed('KeyZ') || input.justPressed('Enter')) {
            if (this.systemConfirmCursor === 1) {
                this._closeSystemConfirm();
                this._setHudStatus('Accion cancelada.', 0.8);
                return;
            }
            void this._acceptSystemConfirm();
        }
    }

    private async _acceptSystemConfirm(): Promise<void> {
        const action = this.systemConfirmAction;
        this._closeSystemConfirm();
        if (action === 'exit_title') {
            await this._exitToTitle();
        }
    }

    private async _exitToTitle(): Promise<void> {
        const game = Game.getInstance();
        game.saveNow();
        game.audio.playSFX('confirm');
        this._setHudStatus('Guardando y saliendo al titulo...', 1.2);
        this._setSystemMenuOpen(false);
        const mod = await import('./TitleScene');
        await game.scenes.replace(new mod.TitleScene());
    }

    private _setShopMenuOpen(open: boolean): void {
        if (!this.shopMenu) return;
        if (open) {
            this._setSystemMenuOpen(false);
            this._setPokeParkMenuOpen(false);
            this._setDexMenuOpen(false);
        }
        this.shopMenuOpen = open;
        this.shopMenu.visible = open;
        this.player.locked = open || this.partyMenuOpen || this.systemMenuOpen || this.pokeParkMenuOpen || this.dexMenuOpen;
        if (open) {
            this._refreshShopInventory();
            this.shopMenuCursor = 0;
            this.shopMenuScroll = 0;
            this._refreshShopMenu();
            this._setHudStatus('Tienda abierta.', 1.2);
        } else {
            this.currentNPC = null;
            this._setHudStatus('Tienda cerrada.', 0.8);
        }
    }

    private _updateShopMenuInput(input: Game['input']): void {
        if (input.justPressed('Escape') || input.justPressed('KeyX')) {
            this._setShopMenuOpen(false);
            return;
        }
        if (input.justPressed('ArrowUp') || input.justPressed('KeyW')) {
            this.shopMenuCursor = (this.shopMenuCursor - 1 + this.shopItemIds.length) % this.shopItemIds.length;
            this._refreshShopMenu();
            return;
        }
        if (input.justPressed('ArrowDown') || input.justPressed('KeyS')) {
            this.shopMenuCursor = (this.shopMenuCursor + 1) % this.shopItemIds.length;
            this._refreshShopMenu();
            return;
        }
        if (input.justPressed('KeyZ')) {
            this._buyCurrentShopItem();
            this._refreshShopMenu();
        }
    }

    private _refreshShopMenu(): void {
        if (!this.shopMenuRows?.length) return;
        const game = Game.getInstance();
        const visible = this.shopMenuRows.length;
        if (this.shopItemIds.length <= 0) return;
        const maxStart = Math.max(0, this.shopItemIds.length - visible);
        this.shopMenuScroll = Math.max(0, Math.min(this.shopMenuScroll, maxStart));
        if (this.shopMenuCursor < this.shopMenuScroll) this.shopMenuScroll = this.shopMenuCursor;
        if (this.shopMenuCursor >= this.shopMenuScroll + visible) {
            this.shopMenuScroll = this.shopMenuCursor - visible + 1;
        }

        for (let i = 0; i < visible; i++) {
            const row = this.shopMenuRows[i];
            const idx = this.shopMenuScroll + i;
            const itemId = this.shopItemIds[idx];
            if (!itemId) {
                row.text = '';
                continue;
            }
            const item = getItemDef(itemId);
            const count = game.getItemCount(itemId);
            const affordable = game.getCredits() >= item.price;
            const selected = idx === this.shopMenuCursor;
            const prefix = selected ? '>' : ' ';
            row.text = `${prefix} ${item.name}  $${item.price}  (x${count})`;
            row.style.fill = selected
                ? (affordable ? '#fff4c2' : '#ffb3b3')
                : (affordable ? '#d8ecff' : '#a57777');
        }
    }

    private _buyCurrentShopItem(): void {
        const game = Game.getInstance();
        const itemId = this.shopItemIds[this.shopMenuCursor];
        if (!itemId) {
            game.audio.playSFX('deny');
            return;
        }
        const item = getItemDef(itemId);
        if (!game.spendCredits(item.price)) {
            game.audio.playSFX('deny');
            this._setHudStatus(`Fondos insuficientes para ${item.name}.`, 1.8);
            return;
        }
        const count = game.addItem(itemId, 1);
        const questUpdates = [
            ...game.setEvent('buy_any_item', false),
            ...game.setEvent(`buy_item_${itemId}`, false),
        ];
        this._announceQuestUpdates(questUpdates);
        game.audio.playSFX('confirm');
        this._setHudStatus(`Compraste ${item.name}. Inventario: x${count}`, 1.8);
    }

    private _refreshShopInventory(): void {
        const base = [...SHOP_ITEMS];
        const game = Game.getInstance();
        const midUnlocked = game.hasEvent('visit_map_route_lakeside')
            || game.hasEvent('pass_route_lakeside')
            || game.hasEvent('buy_any_item');
        const lateUnlocked = game.hasEvent('dojo_trials_done')
            || game.hasEvent('shrine_trial_done')
            || game.hasEvent('game_completed');
        if (midUnlocked) {
            const midItems: ItemId[] = [
                'fire_stone',
                'water_stone',
                'thunder_stone',
                'leaf_stone',
                'moon_stone',
                'sun_stone',
                'kings_rock',
                'metal_coat',
                'dragon_scale',
                'up_grade',
            ];
            for (const itemId of midItems) {
                if (!base.includes(itemId)) base.push(itemId);
            }
        }
        if (lateUnlocked) {
            for (const stone of STONE_SHOP_ITEMS) {
                if (!base.includes(stone)) base.push(stone);
            }
            for (const evoItem of TRADE_EVOLUTION_ITEMS) {
                if (!base.includes(evoItem)) base.push(evoItem);
            }
        }
        this.shopItemIds = base;
    }

    private _setPartyMenuOpen(open: boolean): void {
        if (!this.partyMenu) return;
        if (open) {
            this._setSystemMenuOpen(false);
            this._setPokeParkMenuOpen(false);
            this._setDexMenuOpen(false);
        }
        this.partyMenuOpen = open;
        this.partyMenu.visible = open;
        this.player.locked = open || this.shopMenuOpen || this.systemMenuOpen || this.pokeParkMenuOpen || this.dexMenuOpen;
        if (open) {
            this.partyMenuCursor = Game.getInstance().progress.activePartyIndex;
            this._refreshPartyMenu();
            this._setHudStatus('Menu de equipo abierto.', 1.0);
        } else {
            this._setHudStatus('Menu de equipo cerrado.', 0.8);
        }
    }

    private _updatePartyMenuInput(input: Game['input']): void {
        const game = Game.getInstance();
        const partyCount = game.getParty().length;
        if (partyCount <= 0) {
            this._setPartyMenuOpen(false);
            return;
        }

        if (input.justPressed('Escape') || input.justPressed('KeyX')) {
            this._setPartyMenuOpen(false);
            return;
        }
        if (input.justPressed('ArrowUp') || input.justPressed('KeyW')) {
            this.partyMenuCursor = (this.partyMenuCursor - 1 + partyCount) % partyCount;
            this._refreshPartyMenu();
            return;
        }
        if (input.justPressed('ArrowDown') || input.justPressed('KeyS')) {
            this.partyMenuCursor = (this.partyMenuCursor + 1) % partyCount;
            this._refreshPartyMenu();
            return;
        }
        if (input.justPressed('KeyZ')) {
            this._trySwitchActiveParty(this.partyMenuCursor, true);
            return;
        }
        if (input.justPressed('KeyV')) {
            this._tryUsePartyMenuHealingItem('potion');
            return;
        }
        if (input.justPressed('KeyB')) {
            this._tryUsePartyMenuHealingItem('super_potion');
            return;
        }
        if (input.justPressed('KeyF')) {
            this._tryUsePartyMenuHealingItem('full_restore');
            return;
        }
        if (input.justPressed('KeyR')) {
            this._tryUsePartyMenuHealingItem('revive');
            return;
        }
        if (input.justPressed('KeyE')) {
            this._tryUsePartyMenuEvolutionStone();
        }
    }

    private _tryUsePartyMenuHealingItem(itemId: ItemId): void {
        const game = Game.getInstance();
        const party = game.getParty();
        const member = party[this.partyMenuCursor];
        if (!member) {
            game.audio.playSFX('deny');
            this._setHudStatus('No hay Pokemon en esa ranura.', 1.4);
            return;
        }

        const name = getBaseData(member.pokeId).name;
        const result = game.useHealingItemOnParty(this.partyMenuCursor, itemId);
        if (!result.ok) {
            game.audio.playSFX('deny');
            if (result.reason === 'item_missing') {
                this._setHudStatus(`No tienes ${result.item?.name ?? itemId}.`, 1.6);
                return;
            }
            if (result.reason === 'already_full') {
                this._setHudStatus(`${name} ya tiene HP completo.`, 1.6);
                return;
            }
            this._setHudStatus('No puedes usar ese objeto en este momento.', 1.6);
            return;
        }

        const maxHP = game.getPokemonMaxHP(member.pokeId, member.level);
        game.audio.playSFX('confirm');
        this._setHudStatus(
            `${name} recupero ${result.healed} HP con ${result.item.name}. (${result.currentHP}/${maxHP})`,
            2.0,
        );
        this._refreshPartyMenu();
    }

    private _tryUsePartyMenuEvolutionStone(): void {
        const game = Game.getInstance();
        const options = game.getSuggestedEvolutionItemsForParty(this.partyMenuCursor);
        if (options.length <= 0) {
            game.audio.playSFX('deny');
            this._setHudStatus('Ese Pokemon no tiene evolucion por objeto disponible.', 1.8);
            return;
        }

        for (const itemId of options) {
            const result = game.tryUseEvolutionItemOnParty(this.partyMenuCursor, itemId);
            if (!result.ok) continue;
            game.audio.playSFX('confirm');
            this._setHudStatus(
                `${result.fromName} evoluciono a ${result.toName} con ${result.itemName}.`,
                2.8,
            );
            this._refreshPartyMenu();
            return;
        }

        game.audio.playSFX('deny');
        this._setHudStatus('No tienes los objetos de evolucion requeridos.', 1.8);
    }

    private _refreshPartyMenu(): void {
        if (!this.partyMenuRows?.length) return;
        const game = Game.getInstance();
        const party = game.getParty();
        const activeIdx = game.progress.activePartyIndex;

        for (let i = 0; i < this.partyMenuRows.length; i++) {
            const row = this.partyMenuRows[i];
            const icon = this.partyMenuIcons[i];
            if (i >= party.length) {
                row.text = `${i + 1}. -- vacio --`;
                row.style.fill = '#60778f';
                if (icon) icon.visible = false;
                continue;
            }

            const member = party[i];
            const name = getBaseData(member.pokeId).name;
            const maxHP = game.getPokemonMaxHP(member.pokeId, member.level);
            const hpPct = Math.floor((member.currentHP / Math.max(1, maxHP)) * 100);
            const isCursor = i === this.partyMenuCursor;
            const isActive = i === activeIdx;
            const fainted = member.currentHP <= 0;

            const prefix = isCursor ? '>' : ' ';
            const activeTag = isActive ? ' [ACTIVO]' : '';
            const faintTag = fainted ? ' [KO]' : '';
            row.text = `${prefix}${i + 1}. ${name} Nv.${member.level} HP ${member.currentHP}/${maxHP} (${hpPct}%)${activeTag}${faintTag}`;
            row.style.fill = fainted ? '#aa6f77' : (isCursor ? '#fff5bf' : '#d7ecff');
            if (icon) {
                icon.visible = true;
                icon.texture = this._getPartyIconTexture(member.pokeId);
            }
        }
    }

    private _refreshHUD(): void {
        if (!this.hudText) return;
        const game = Game.getInstance();
        const active = game.getActivePartyPokemon();
        const name = getBaseData(active.pokeId).name;
        const maxHP = game.getPokemonMaxHP(active.pokeId, active.level);
        const hpPct = Math.floor((active.currentHP / Math.max(1, maxHP)) * 100);
        const nextXp = game.getXpForNextLevel(active.level);
        const slot = game.progress.activePartyIndex + 1;
        const potions = game.getItemCount('potion');
        const superPotions = game.getItemCount('super_potion');
        const fullRestore = game.getItemCount('full_restore');
        const revive = game.getItemCount('revive');
        const pokeball = game.getItemCount('pokeball');
        const greatBall = game.getItemCount('great_ball');
        const ultraBall = game.getItemCount('ultra_ball');
        this.hudText.text = `${name} Slot ${slot}/${game.getParty().length} Nv.${active.level} HP ${active.currentHP}/${maxHP} (${hpPct}%) XP ${active.xp}/${nextXp} $${game.getCredits()} P${potions}/SP${superPotions}/FR${fullRestore}/R${revive} B${pokeball}/${greatBall}/${ultraBall}`;
        if (this.partyMenuOpen) {
            this.hudStatusText.text = 'Menu equipo: Z activo | V/B/F/R items | E objeto evo.';
            return;
        }
        if (this.shopMenuOpen) {
            this.hudStatusText.text = 'Tienda abierta: compra con Z.';
            return;
        }
        if (this.pokeParkMenuOpen) {
            this.hudStatusText.text = 'PokePark: Z retirar | C enviar activo | I importar .sav';
            return;
        }
        if (this.dexMenuOpen) {
            this.hudStatusText.text = 'Pokedex: W/S mover | A/D tipo | Q/E modo | C zona | F buscar | R limpiar | T objetivo | Z detalle';
            return;
        }
        if (this.systemConfirmOpen) {
            this.hudStatusText.text = 'Confirmacion: usa A/D y Z.';
            return;
        }
        if (this.systemOptionsOpen) {
            this.hudStatusText.text = 'Opciones: A/D ajusta, X cierra.';
            return;
        }
        if (this.systemMenuOpen) {
            this.hudStatusText.text = 'Menu Start: Z confirmar.';
            return;
        }
        const defaultHint = this._isPlayerInHealZone()
            ? 'Zona curacion: Z | Enter menu (Pokedex) | TAB equipo | Q misiones | Shift corre'
            : 'Enter menu (Pokedex) | TAB equipo | 1-6 cambia Pokemon | Z hablar | Q misiones | Shift corre';
        this.hudStatusText.text = this.hudStatusTimer > 0
            ? this.hudStatusText.text
            : defaultHint;

        const activeQuest = game.getActiveQuestSummary();
        const tracked = game.getTrackedDexEntry();
        const trackedText = tracked
            ? `Dex objetivo: #${String(tracked.id).padStart(3, '0')} ${tracked.name} (${tracked.captured ? 'capturado' : (tracked.seen ? 'visto' : 'faltante')})`
            : 'Dex objetivo: ninguno (abrir Pokedex y usar T para fijar)';
        const questText = activeQuest
            ? `Mision: ${activeQuest.title} -> ${activeQuest.objective}`
            : 'Mision: por ahora no hay objetivos pendientes.';
        this.hudQuestText.text = `${questText} | ${trackedText}`;
    }

    private _setHudStatus(message: string, seconds = 1.5): void {
        if (!this.hudStatusText) return;
        this.hudStatusText.text = message;
        this.hudStatusTimer = Math.max(0.25, seconds);
    }

    private _announceQuestUpdates(updates: QuestUpdate[]): void {
        if (!updates.length) return;

        const top = [...updates].reverse().find((u) => u.type === 'reward')
            ?? [...updates].reverse().find((u) => u.type === 'completed')
            ?? updates[updates.length - 1];

        if (top.type === 'started') {
            this._setHudStatus(`Nueva mision: ${top.title}`, 3.2);
            return;
        }
        if (top.type === 'completed') {
            this._setHudStatus(`Completada: ${top.title}`, 3.2);
            return;
        }
        if (top.type === 'reward') {
            this._setHudStatus(top.text, 3.2);
            return;
        }
        this._setHudStatus(`Objetivo: ${top.text}`, 2.8);
    }

    private _isTrainerAlreadyDefeated(npc: NPC): boolean {
        if (!npc.data.trainer) return false;
        return Game.getInstance().hasEvent(`defeat_trainer_${npc.data.id}`);
    }

    private _formatMapName(mapId: string): string {
        return mapId
            .split('_')
            .map((chunk) => chunk.charAt(0).toUpperCase() + chunk.slice(1))
            .join(' ');
    }

    private _buildScreenFX(app: Application): void {
        if (this.screenFx) {
            this.root.removeChild(this.screenFx);
        }
        const theme = this._getMapTheme();
        this.screenFx = createNDSOverlay(app.screen.width, app.screen.height, {
            tintColor: theme.fxTintColor,
            tintAlpha: theme.fxTintAlpha,
            scanlineAlpha: theme.fxScanlineAlpha,
            vignetteAlpha: theme.fxVignetteAlpha,
            frameColor: theme.fxFrameColor,
        });
        this.root.addChild(this.screenFx);
    }

    private _getPartyIconTexture(pokeId: number): Texture {
        const cached = this.partyIconCache.get(pokeId);
        if (cached) return cached;
        let texture: Texture;
        const alias = `poke_front_${pokeId}`;
        if (AssetLoader.has(alias)) {
            texture = Texture.from(`/assets/pokemon/${pokeId}_front.png`);
        } else {
            texture = this._buildFallbackPartyIconTexture(pokeId);
        }
        this.partyIconCache.set(pokeId, texture);
        return texture;
    }

    private _buildFallbackPartyIconTexture(pokeId: number): Texture {
        const canvas = document.createElement('canvas');
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext('2d');
        if (ctx) {
            const hue = Math.abs((pokeId * 37) % 360);
            ctx.fillStyle = '#101a2a';
            ctx.fillRect(0, 0, 24, 24);
            ctx.fillStyle = `hsl(${hue} 58% 54%)`;
            ctx.fillRect(3, 3, 18, 18);
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(8, 8, 8, 8);
            ctx.fillStyle = '#1d2a3f';
            ctx.fillRect(10, 10, 4, 4);
        }
        return Texture.from(canvas);
    }

    private _saveWorldProgress(dt: number): void {
        if (!this.player) return;
        this.saveTimer += dt;
        const tileX = Math.floor((this.player.x + 8) / 16);
        const tileY = Math.floor((this.player.y + 12) / 16);
        const tileChanged = this.currentMapId !== this.lastSavedMapId
            || tileX !== this.lastSavedTileX
            || tileY !== this.lastSavedTileY;
        if (!tileChanged && this.saveTimer < 0.5) return;
        if (tileChanged && this.saveTimer < 0.12) return;
        this._saveWorldNow();
    }

    private _saveWorldNow(): void {
        if (!this.player) return;
        const x = this.player.x;
        const y = this.player.y;
        Game.getInstance().setWorldPosition(this.currentMapId, x, y);
        this.lastSavedMapId = this.currentMapId;
        this.lastSavedTileX = Math.floor((x + 8) / 16);
        this.lastSavedTileY = Math.floor((y + 12) / 16);
        this.saveTimer = 0;
    }

    private _playMapBGM(mapId: string): void {
        const game = Game.getInstance();
        game.audio.playBGM(this._getMapTheme(mapId).bgmKey);
    }

    private _getMapTheme(mapId = this.currentMapId): MapTheme {
        const indoorMaps = new Set(['kael_home', 'ilex_lab', 'field_clinic', 'ruins_shrine', 'signal_tower', 'ashen_dojo']);
        if (indoorMaps.has(mapId)) {
            return {
                fallbackGround: 0x5c5549,
                fallbackChecker: 0x6b6254,
                grassFill: 0x8ab27b,
                grassStroke: 0xd6f5cb,
                ambientColor: 0xffd3a6,
                ambientAlpha: 0.05,
                fxTintColor: 0xffd1ab,
                fxTintAlpha: 0.045,
                fxScanlineAlpha: 0.06,
                fxVignetteAlpha: 0.3,
                fxFrameColor: 0xf0d6bc,
                bgmKey: 'menu',
            };
        }

        if (mapId.includes('tide') || mapId.includes('port')) {
            return {
                fallbackGround: 0x44627a,
                fallbackChecker: 0x4f7088,
                grassFill: 0x5aa08f,
                grassStroke: 0xd2f8f0,
                ambientColor: 0x9fd6ff,
                ambientAlpha: 0.042,
                fxTintColor: 0xa8ddff,
                fxTintAlpha: 0.062,
                fxScanlineAlpha: 0.08,
                fxVignetteAlpha: 0.4,
                fxFrameColor: 0xcfe8ff,
                bgmKey: 'menu',
            };
        }

        if (mapId.includes('moss') || mapId.includes('grove')) {
            return {
                fallbackGround: 0x355e40,
                fallbackChecker: 0x3f6a4a,
                grassFill: 0x4d9057,
                grassStroke: 0xcaf5b9,
                ambientColor: 0x94d8a0,
                ambientAlpha: 0.038,
                fxTintColor: 0xa8dfb3,
                fxTintAlpha: 0.055,
                fxScanlineAlpha: 0.078,
                fxVignetteAlpha: 0.39,
                fxFrameColor: 0xd9f0cf,
                bgmKey: 'pallet',
            };
        }

        if (mapId.includes('canyon') || mapId.includes('ruins')) {
            return {
                fallbackGround: 0x6a5946,
                fallbackChecker: 0x776250,
                grassFill: 0x8e935f,
                grassStroke: 0xf4efbc,
                ambientColor: 0xffcfa0,
                ambientAlpha: 0.04,
                fxTintColor: 0xffc68c,
                fxTintAlpha: 0.055,
                fxScanlineAlpha: 0.075,
                fxVignetteAlpha: 0.41,
                fxFrameColor: 0xe9cfae,
                bgmKey: 'cinematic',
            };
        }

        if (mapId.includes('summit')) {
            return {
                fallbackGround: 0x4a525f,
                fallbackChecker: 0x5a6270,
                grassFill: 0x8ea5be,
                grassStroke: 0xe4eeff,
                ambientColor: 0xc1d8ff,
                ambientAlpha: 0.045,
                fxTintColor: 0xb9d2ff,
                fxTintAlpha: 0.06,
                fxScanlineAlpha: 0.08,
                fxVignetteAlpha: 0.42,
                fxFrameColor: 0xe7f0ff,
                bgmKey: 'cinematic',
            };
        }

        if (mapId.includes('lakeside')) {
            return {
                fallbackGround: 0x3a6f6d,
                fallbackChecker: 0x457f7c,
                grassFill: 0x4f9b7a,
                grassStroke: 0xc3f5de,
                ambientColor: 0x82d9ff,
                ambientAlpha: 0.038,
                fxTintColor: 0x92dcff,
                fxTintAlpha: 0.064,
                fxScanlineAlpha: 0.082,
                fxVignetteAlpha: 0.38,
                fxFrameColor: 0xc4ebff,
                bgmKey: 'pallet',
            };
        }

        return {
            fallbackGround: 0x2f6f4e,
            fallbackChecker: 0x356f55,
            grassFill: 0x4d9652,
            grassStroke: 0xc0ffc7,
            ambientColor: 0x88c7ff,
            ambientAlpha: 0.035,
            fxTintColor: 0x9bd4ff,
            fxTintAlpha: 0.06,
            fxScanlineAlpha: 0.08,
            fxVignetteAlpha: 0.38,
            fxFrameColor: 0xc4ddfb,
            bgmKey: 'pallet',
        };
    }

    private async _startTrainerBattle(npc: NPC): Promise<void> {
        this.dialogBox.hide();
        this.player.locked = false;
        const game = Game.getInstance();
        const partyIndex = game.getFirstUsablePartyIndex();
        if (partyIndex < 0) {
            game.handleFullDefeat();
            this._openSystemDialog([
                'No te quedan Pokemon en pie.',
                'Volviste al centro para curarte.',
            ]);
            return;
        }

        const active = game.getParty()[partyIndex];
        const enemyPokeId = Number.isFinite(npc.data.enemyPokeId) ? Number(npc.data.enemyPokeId) : 19;
        const enemyLevel = Number.isFinite(npc.data.enemyLevel) ? Math.max(2, Number(npc.data.enemyLevel)) : 5;
        const enemyTeam = this._buildTrainerEnemyTeam(npc, active.level);
        this._saveWorldNow();
        await game.scenes.push(new BattleScene({
            playerPokeId: active.pokeId,
            playerLevel: active.level,
            playerPartyIndex: partyIndex,
            enemyPokeId,
            enemyLevel,
            enemyTeam,
            isTrainer: true,
            trainerTag: npc.data.id,
            trainerName: npc.data.name,
            bossBattle: npc.data.id === 'shrine_oracle' || npc.data.id === 'archon_kaelus',
        }));
    }

    private _buildTrainerEnemyTeam(npc: NPC, playerLevel: number): EnemyTeamMember[] {
        const game = Game.getInstance();
        const fallbackId = Number.isFinite(npc.data.enemyPokeId) ? Number(npc.data.enemyPokeId) : 19;
        const anchorId = this._isKnownPokedexId(fallbackId) ? fallbackId : 19;
        const anchorLevelRaw = Number.isFinite(npc.data.enemyLevel) ? Number(npc.data.enemyLevel) : 5;
        const anchorLevel = Math.max(2, Math.min(100, Math.floor(anchorLevelRaw)));
        const isBoss = npc.data.id === 'shrine_oracle' || npc.data.id === 'archon_kaelus';
        const template = getTrainerTeamTemplate(npc.data.id);

        if (template && template.length > 0) {
            const levelFloor = Math.max(2, Math.min(100, playerLevel - 4));
            return template.slice(0, 6).map((entry, idx) => {
                const pokeId = this._isKnownPokedexId(entry.pokeId) ? entry.pokeId : anchorId;
                const adaptive = levelFloor + Math.min(2, Math.floor(idx / 2));
                const lvl = Math.max(2, Math.min(100, Math.max(entry.level, adaptive)));
                return { pokeId, level: lvl };
            });
        }

        let desiredSize = isBoss ? 4 : Math.min(3, Math.max(2, 1 + Math.floor(anchorLevel / 8)));
        if (npc.data.id === 'scout' || npc.data.id === 'rival') desiredSize = Math.min(desiredSize, 2);

        const allIds = game.getSupportedPokemonIds().filter((id) => this._isKnownPokedexId(id));
        if (allIds.length <= 0) {
            return [{ pokeId: anchorId, level: anchorLevel }];
        }

        const anchorData = getBaseData(anchorId);
        const anchorPower = anchorData.baseHP + anchorData.baseAtk + anchorData.baseDef + anchorData.baseSAtk + anchorData.baseSDef + anchorData.baseSpd;
        const typeBias = new Set<string>([
            ...this._getEncounterTypeBias(),
            anchorData.type1,
            ...(anchorData.type2 ? [anchorData.type2] : []),
        ]);

        let pool = allIds.filter((id) => {
            if (id === anchorId) return false;
            const d = getBaseData(id);
            const power = d.baseHP + d.baseAtk + d.baseDef + d.baseSAtk + d.baseSDef + d.baseSpd;
            const typeMatch = typeBias.has(d.type1) || (d.type2 ? typeBias.has(d.type2) : false);
            return typeMatch && Math.abs(power - anchorPower) <= 135;
        });
        if (pool.length < desiredSize - 1) {
            pool = allIds.filter((id) => {
                if (id === anchorId) return false;
                const d = getBaseData(id);
                return typeBias.has(d.type1) || (d.type2 ? typeBias.has(d.type2) : false);
            });
        }
        if (pool.length < desiredSize - 1) {
            pool = allIds.filter((id) => id !== anchorId);
        }

        const scaledBase = Math.max(anchorLevel, Math.min(100, Math.max(2, playerLevel - 2)));
        const team: EnemyTeamMember[] = [{ pokeId: anchorId, level: scaledBase }];
        const used = new Set<number>([anchorId]);

        for (let slot = 1; slot < desiredSize; slot++) {
            const available = pool.filter((id) => !used.has(id));
            const pickFrom = available.length > 0 ? available : pool;
            const pick = this._pickSeededId(
                pickFrom,
                `${npc.data.id}|${npc.data.name}|${this.currentMapId}|${slot}|${scaledBase}`,
                anchorId,
            );
            used.add(pick);
            const delta = isBoss ? Math.min(3, slot) : Math.min(2, Math.floor((slot + 1) / 2));
            const level = Math.max(2, Math.min(100, scaledBase + delta));
            team.push({ pokeId: pick, level });
        }

        return team;
    }

    private _pickSeededId(ids: number[], seed: string, fallback: number): number {
        if (ids.length <= 0) return fallback;
        const idx = this._stableSeedHash(seed) % ids.length;
        return ids[idx] ?? fallback;
    }

    private _stableSeedHash(input: string): number {
        let hash = 0;
        for (let i = 0; i < input.length; i++) {
            hash = (hash * 31 + input.charCodeAt(i)) | 0;
        }
        return Math.abs(hash);
    }

    onExit(): void {
        window.removeEventListener('visibilitychange', this._visibilitySaveHandler);
        window.removeEventListener('pagehide', this._pageHideSaveHandler);
        if (this.suppressExitSave) {
            this.suppressExitSave = false;
            return;
        }
        this._saveWorldNow();
    }
}
