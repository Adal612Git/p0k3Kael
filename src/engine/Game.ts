import type { Scene } from './SceneManager';
import { SceneManager } from './SceneManager';
import { InputManager } from './InputManager';
import { AssetLoader } from './AssetLoader';
import { AudioManager } from './AudioManager';
import { Application } from 'pixi.js';
import { getAllPokedexIds, getBaseData } from '../data/pokedex';
import {
    QuestManager,
    type QuestJournalEntry,
    type QuestRewardDef,
    type QuestStateMap,
    type QuestUpdate,
} from './QuestManager';
import {
    ALL_STONE_IDS,
    TRADE_EVOLUTION_ITEMS,
    getItemDef,
    type ItemId,
    type ItemDef,
} from '../data/items';
import { parseGen3Save, type Gen3MonSource } from './Gen3SaveImporter';
import { getEvolutionRules, type EvolutionRule } from '../data/evolutions';

const SAVE_KEY_LEGACY = 'pokemon_mega_progress_v2';
const SAVE_KEY_PREFIX = 'pokemon_mega_progress_v3';
const SAVE_BACKUP_KEY_PREFIX = 'pokemon_mega_progress_v3_backup';
const PROFILE_META_KEY = 'pokemon_mega_profile_meta_v1';
const SETTINGS_KEY = 'pokemon_mega_settings_v1';
const MAX_PARTY_SIZE = 6;
const MAX_SAVE_SLOTS = 3;
const MAX_POKEPARK_SIZE = 420;

export type GameMode = 'story' | 'history';
export type TextSpeedSetting = 'slow' | 'normal' | 'fast';

export interface GameSettings {
    masterVolume: number;
    textSpeed: TextSpeedSetting;
}

export interface SaveSlotSummary {
    slot: number;
    mode: GameMode;
    exists: boolean;
    mapId: string;
    updatedAt: number;
    activeName: string;
    activeLevel: number;
    partySize: number;
    credits: number;
}

export interface PartyPokemon {
    uid: string;
    pokeId: number;
    level: number;
    xp: number;
    currentHP: number;
    nickname?: string;
}

export interface PokeParkPokemon extends PartyPokemon {
    importedAt: number;
    source?: Gen3MonSource | 'local';
    sourceLabel?: string;
}

export interface WorldState {
    mapId: string;
    x: number;
    y: number;
}

export interface PlayerFlags {
    pendingDefeat: boolean;
    events: Record<string, boolean>;
}

export interface PlayerProgress {
    version: 2;
    mode?: GameMode;
    updatedAt?: number;
    starterPokeId: number;
    level: number;
    xp: number;
    party: PartyPokemon[];
    activePartyIndex: number;
    credits: number;
    inventory: Record<string, number>;
    pokePark: PokeParkPokemon[];
    world: WorldState;
    flags: PlayerFlags;
    quests: QuestStateMap;
}

export interface XpGainResult {
    gained: number;
    levelsGained: number;
    newLevel: number;
    xpIntoLevel: number;
    xpForNextLevel: number;
    evolutions: string[];
}

export interface DexProgress {
    total: number;
    seen: number;
    captured: number;
    seenPercent: number;
    capturedPercent: number;
    missingIds: number[];
}

export interface DexEntryStatus {
    id: number;
    name: string;
    type1: string;
    type2?: string;
    seen: boolean;
    captured: boolean;
}

export type CaptureResult =
    | { ok: true; member: PartyPokemon; storedIn: 'party' | 'pokepark' }
    | { ok: false; reason: 'party_full' };

export type UseItemResult =
    | { ok: true; healed: number; currentHP: number; remaining: number; item: ItemDef }
    | { ok: false; reason: 'item_missing' | 'not_healing_item' | 'target_missing' | 'already_full'; item?: ItemDef };

export interface PokeParkTransferResult {
    ok: boolean;
    reason?: 'invalid_index' | 'party_full' | 'party_minimum' | 'pokepark_full';
    member?: PartyPokemon;
}

export interface Gen3ImportResult {
    ok: boolean;
    imported: number;
    skippedUnsupported: number;
    skippedCapacity: number;
    invalidEntries: number;
    totalCandidates: number;
}

export interface StoneEvolutionResult {
    ok: boolean;
    reason?: 'no_rule' | 'item_missing' | 'invalid_index';
    fromName?: string;
    toName?: string;
    itemName?: string;
}

export class Game {
    private static _instance: Game;
    readonly app: Application;
    readonly scenes: SceneManager;
    readonly input: InputManager;
    readonly audio: AudioManager;
    progress: PlayerProgress;
    private settings: GameSettings;
    private saveSlot = 1;
    private saveMode: GameMode = 'story';
    private pendingQuestUpdates: QuestUpdate[] = [];
    private readonly _visibilitySaveHandler = (): void => {
        if (document.hidden) this.saveNow();
    };
    private readonly _pageHideSaveHandler = (): void => {
        this.saveNow();
    };

    private constructor(app: Application) {
        this.app = app;
        this.input = new InputManager();
        this.audio = new AudioManager();
        this.settings = this._loadSettings();
        this.audio.setVolume(this.settings.masterVolume);
        this.scenes = new SceneManager(app);
        this._loadProfileMeta();
        this._migrateLegacySaveIfNeeded();
        this.progress = this._loadProgress();
        window.addEventListener('visibilitychange', this._visibilitySaveHandler);
        window.addEventListener('pagehide', this._pageHideSaveHandler);
    }

    static getInstance(): Game {
        return Game._instance;
    }

    static async create(): Promise<Game> {
        const app = new Application();
        await app.init({
            width: 480,
            height: 320,
            backgroundColor: 0x000000,
            antialias: false,
            roundPixels: true,
            resolution: Math.min(window.devicePixelRatio, 2),
            autoDensity: true,
        });

        // Scale canvas to fill window while keeping 3:2 ratio
        document.body.appendChild(app.canvas as HTMLCanvasElement);
        resizeCanvas(app);
        window.addEventListener('resize', () => resizeCanvas(app));

        const game = new Game(app);
        Game._instance = game;
        return game;
    }

    async loadAssets(): Promise<void> {
        await AssetLoader.loadAll();
    }

    async start(firstScene: Scene): Promise<void> {
        await this.scenes.push(firstScene);
        this.app.ticker.add(() => {
            if (this.scenes.isTransitioning) return;
            const dt = this.app.ticker.deltaMS / 1000; // seconds
            this.input.update();
            this.scenes.current?.update(dt);
        });
    }

    getProfileConfig(): { slot: number; mode: GameMode } {
        return { slot: this.saveSlot, mode: this.saveMode };
    }

    getSettings(): GameSettings {
        return { ...this.settings };
    }

    setMasterVolume(volume: number): void {
        const next = Math.max(0, Math.min(1, Number(volume) || 0));
        this.settings.masterVolume = next;
        this.audio.setVolume(next);
        this._saveSettings();
    }

    adjustMasterVolume(delta: number): void {
        this.setMasterVolume(this.settings.masterVolume + delta);
    }

    setTextSpeed(speed: TextSpeedSetting): void {
        this.settings.textSpeed = speed;
        this._saveSettings();
    }

    cycleTextSpeed(forward = true): TextSpeedSetting {
        const order: TextSpeedSetting[] = ['slow', 'normal', 'fast'];
        const current = order.indexOf(this.settings.textSpeed);
        const idx = current >= 0 ? current : 1;
        const next = forward
            ? order[(idx + 1) % order.length]
            : order[(idx - 1 + order.length) % order.length];
        this.settings.textSpeed = next;
        this._saveSettings();
        return next;
    }

    getDialogCharDelay(): number {
        if (this.settings.textSpeed === 'slow') return 0.05;
        if (this.settings.textSpeed === 'fast') return 0.015;
        return 0.03;
    }

    listSaveSlots(mode: GameMode, maxSlots = MAX_SAVE_SLOTS): SaveSlotSummary[] {
        const out: SaveSlotSummary[] = [];
        for (let slot = 1; slot <= maxSlots; slot++) {
            out.push(this._readSlotSummary(slot, mode));
        }
        return out;
    }

    hasSaveSlot(slot: number, mode: GameMode): boolean {
        return this._readSlotSummary(slot, mode).exists;
    }

    deleteSaveSlot(slot: number, mode: GameMode): boolean {
        const safeSlot = this._clampSlot(slot);
        const key = this._getSaveKey(safeSlot, mode);
        const backupKey = this._getBackupSaveKey(safeSlot, mode);
        try {
            const exists = window.localStorage.getItem(key) !== null || window.localStorage.getItem(backupKey) !== null;
            if (!exists) return false;
            window.localStorage.removeItem(key);
            window.localStorage.removeItem(backupKey);
            if (this.saveSlot === safeSlot && this.saveMode === mode) {
                this.progress = this._createDefaultProgress(mode);
            }
            return true;
        } catch {
            return false;
        }
    }

    loadProfile(slot: number, mode: GameMode): boolean {
        const safeSlot = this._clampSlot(slot);
        this.saveSlot = safeSlot;
        this.saveMode = mode;
        this._saveProfileMeta();

        const exists = this.hasSaveSlot(safeSlot, mode);
        if (!exists) return false;
        this.progress = this._loadProgress();
        return true;
    }

    startNewProfile(slot: number, mode: GameMode): void {
        this.saveSlot = this._clampSlot(slot);
        this.saveMode = mode;
        this._saveProfileMeta();
        this.progress = this._createDefaultProgress(mode);
        this._saveProgress();
    }

    saveNow(): void {
        this._ensurePartyIntegrity();
        this._saveProgress();
    }

    getParty(): readonly PartyPokemon[] {
        return this.progress.party;
    }

    getPokemonMaxHP(pokeId: number, level: number): number {
        const base = getBaseData(pokeId);
        return Math.floor(((2 * base.baseHP * level) / 100) + level + 10);
    }

    getActivePartyPokemon(): PartyPokemon {
        this._ensurePartyIntegrity();
        return this.progress.party[this.progress.activePartyIndex];
    }

    getFirstUsablePartyIndex(): number {
        this._ensurePartyIntegrity();
        for (let i = 0; i < this.progress.party.length; i++) {
            if (this.progress.party[i].currentHP > 0) return i;
        }
        return -1;
    }

    setActivePartyIndex(index: number): void {
        this._ensurePartyIntegrity();
        if (index < 0 || index >= this.progress.party.length) return;
        this.progress.activePartyIndex = index;
        this._syncLegacyFields();
        this._saveProgress();
    }

    updatePartyPokemonHP(index: number, currentHP: number): void {
        this._ensurePartyIntegrity();
        const member = this.progress.party[index];
        if (!member) return;
        const maxHP = this.getPokemonMaxHP(member.pokeId, member.level);
        member.currentHP = Math.max(0, Math.min(maxHP, Math.floor(currentHP)));
        this._syncLegacyFields();
        this._saveProgress();
    }

    healPartyFull(): void {
        this._ensurePartyIntegrity();
        for (const member of this.progress.party) {
            member.currentHP = this.getPokemonMaxHP(member.pokeId, member.level);
        }
        const usable = this.getFirstUsablePartyIndex();
        if (usable >= 0) this.progress.activePartyIndex = usable;
        this._syncLegacyFields();
        this._saveProgress();
    }

    gainPartyXp(index: number, amount: number): XpGainResult {
        this._ensurePartyIntegrity();
        const member = this.progress.party[index];
        if (!member) {
            return { gained: 0, levelsGained: 0, newLevel: 1, xpIntoLevel: 0, xpForNextLevel: this.getXpForNextLevel(1), evolutions: [] };
        }

        const gained = Math.max(0, Math.floor(amount));
        if (gained <= 0) {
            return {
                gained: 0,
                levelsGained: 0,
                newLevel: member.level,
                xpIntoLevel: member.xp,
                xpForNextLevel: this.getXpForNextLevel(member.level),
                evolutions: [],
            };
        }

        member.xp += gained;
        let levelsGained = 0;
        const evolutions: string[] = [];
        while (member.level < 100) {
            const needed = this.getXpForNextLevel(member.level);
            if (member.xp < needed) break;
            member.xp -= needed;
            const fromBeforeLevel = member.pokeId;
            member.level += 1;
            levelsGained += 1;
            const evo = this._tryApplyLevelEvolution(member, fromBeforeLevel);
            if (evo) evolutions.push(evo);
        }

        if (levelsGained > 0) {
            // Usability: reward level-ups with full heal for the member.
            member.currentHP = this.getPokemonMaxHP(member.pokeId, member.level);
        } else {
            member.currentHP = Math.min(member.currentHP, this.getPokemonMaxHP(member.pokeId, member.level));
        }

        this._syncLegacyFields();
        this._saveProgress();
        return {
            gained,
            levelsGained,
            newLevel: member.level,
            xpIntoLevel: member.xp,
            xpForNextLevel: this.getXpForNextLevel(member.level),
            evolutions,
        };
    }

    getXpForNextLevel(level: number): number {
        // Light progression curve for prototype pace.
        return Math.max(15, Math.floor(20 + level * 12));
    }

    capturePokemon(pokeId: number, level: number, nickname?: string): CaptureResult {
        this._ensurePartyIntegrity();
        const safePokeId = this._safePokeId(pokeId);
        const safeLevel = Math.max(1, Math.min(100, Math.floor(level)));
        const member: PartyPokemon = {
            uid: this._newUid(),
            pokeId: safePokeId,
            level: safeLevel,
            xp: 0,
            currentHP: this.getPokemonMaxHP(safePokeId, safeLevel),
            nickname,
        };
        if (this.progress.party.length < MAX_PARTY_SIZE) {
            this.progress.party.push(member);
            this._markCapturedPokemon(member.pokeId);
            this._saveProgress();
            return { ok: true, member, storedIn: 'party' };
        }
        if (this.progress.pokePark.length >= MAX_POKEPARK_SIZE) {
            return { ok: false, reason: 'party_full' };
        }
        const parked: PokeParkPokemon = {
            ...member,
            importedAt: Date.now(),
            source: 'local',
            sourceLabel: 'Captura transferida',
        };
        this.progress.pokePark.push(parked);
        this._markCapturedPokemon(member.pokeId);
        this._saveProgress();
        return { ok: true, member, storedIn: 'pokepark' };
    }

    getSupportedPokemonIds(): number[] {
        return getAllPokedexIds();
    }

    registerSeenPokemon(pokeId: number): void {
        this._ensurePartyIntegrity();
        if (this._markSeenPokemon(pokeId)) {
            this._saveProgress();
        }
    }

    registerCapturedPokemon(pokeId: number): void {
        this._ensurePartyIntegrity();
        if (this._markCapturedPokemon(pokeId)) {
            this._saveProgress();
        }
    }

    getDexEntries(): DexEntryStatus[] {
        this._ensurePartyIntegrity();
        const supported = this.getSupportedPokemonIds()
            .filter((id) => Number.isFinite(id) && id > 0)
            .sort((a, b) => a - b);
        const { seenSet, capturedSet } = this._buildDexSets(supported);
        return supported.map((id) => {
            const base = getBaseData(id);
            return {
                id,
                name: base.name,
                type1: base.type1,
                type2: base.type2,
                seen: seenSet.has(id),
                captured: capturedSet.has(id),
            };
        });
    }

    getTrackedDexId(): number | null {
        this._ensurePartyIntegrity();
        for (const [key, value] of Object.entries(this.progress.flags.events)) {
            if (!value) continue;
            if (!key.startsWith('dex_track_')) continue;
            const id = Number(key.slice('dex_track_'.length));
            if (Number.isFinite(id) && id > 0) return id;
        }
        return null;
    }

    getTrackedDexEntry(): DexEntryStatus | null {
        const id = this.getTrackedDexId();
        if (!id) return null;
        const found = this.getDexEntries().find((entry) => entry.id === id);
        return found ?? null;
    }

    setTrackedDexId(pokeId: number | null): void {
        this._ensurePartyIntegrity();
        let changed = false;
        for (const key of Object.keys(this.progress.flags.events)) {
            if (!key.startsWith('dex_track_')) continue;
            if (this.progress.flags.events[key]) changed = true;
            delete this.progress.flags.events[key];
        }
        if (pokeId && Number.isFinite(pokeId) && pokeId > 0) {
            const id = this._safePokeId(pokeId);
            this.progress.flags.events[`dex_track_${id}`] = true;
            changed = true;
        }
        if (changed) this._saveProgress();
    }

    getDexProgress(): DexProgress {
        this._ensurePartyIntegrity();
        const supported = this.getSupportedPokemonIds()
            .filter((id) => Number.isFinite(id) && id > 0)
            .sort((a, b) => a - b);
        const { seenSet, capturedSet } = this._buildDexSets(supported);

        const missingIds = supported.filter((id) => !capturedSet.has(id));
        const total = supported.length;
        const seen = seenSet.size;
        const captured = capturedSet.size;

        return {
            total,
            seen,
            captured,
            seenPercent: total > 0 ? Math.floor((seen * 100) / total) : 0,
            capturedPercent: total > 0 ? Math.floor((captured * 100) / total) : 0,
            missingIds,
        };
    }

    tryUseEvolutionItemOnParty(index: number, evoItemId: ItemId): StoneEvolutionResult {
        this._ensurePartyIntegrity();
        const member = this.progress.party[index];
        if (!member) return { ok: false, reason: 'invalid_index' };
        const itemDef = getItemDef(evoItemId);
        const allowed = Boolean(
            itemDef.evolutionStone
            || itemDef.evolutionItem
            || ALL_STONE_IDS.includes(evoItemId)
            || TRADE_EVOLUTION_ITEMS.includes(evoItemId),
        );
        if (!allowed) return { ok: false, reason: 'no_rule' };

        const rules = this._getValidEvolutionRules(member.pokeId).filter((r) => {
            if (r.method !== 'stone' && r.method !== 'trade') return false;
            return r.itemId === evoItemId || r.heldItemId === evoItemId;
        });
        const rule = rules[0];
        if (!rule) return { ok: false, reason: 'no_rule' };

        const requiredItems = new Set<ItemId>();
        if (rule.itemId) requiredItems.add(rule.itemId);
        if (rule.heldItemId) requiredItems.add(rule.heldItemId);
        requiredItems.add(evoItemId);

        for (const req of requiredItems) {
            if (this.getItemCount(req) <= 0) return { ok: false, reason: 'item_missing' };
        }
        for (const req of requiredItems) {
            if (!this.tryConsumeItem(req, 1)) return { ok: false, reason: 'item_missing' };
        }

        const fromName = getBaseData(member.pokeId).name;
        this._applyEvolution(member, rule.to);
        const toName = getBaseData(member.pokeId).name;
        this._saveProgress();
        return {
            ok: true,
            fromName,
            toName,
            itemName: itemDef.name,
        };
    }

    tryUseEvolutionStoneOnParty(index: number, stoneId: ItemId): StoneEvolutionResult {
        return this.tryUseEvolutionItemOnParty(index, stoneId);
    }

    getSuggestedEvolutionItemsForParty(index: number): ItemId[] {
        this._ensurePartyIntegrity();
        const member = this.progress.party[index];
        if (!member) return [];
        const out = new Set<ItemId>();
        for (const rule of this._getValidEvolutionRules(member.pokeId)) {
            if (rule.method !== 'stone' && rule.method !== 'trade') continue;
            if (rule.itemId) out.add(rule.itemId);
            if (rule.heldItemId) out.add(rule.heldItemId);
        }
        return [...out];
    }

    getSuggestedEvolutionStonesForParty(index: number): ItemId[] {
        return this.getSuggestedEvolutionItemsForParty(index).filter((id) => ALL_STONE_IDS.includes(id));
    }

    getPokePark(): readonly PokeParkPokemon[] {
        this._ensurePartyIntegrity();
        return this.progress.pokePark;
    }

    getPokeParkCapacity(): number {
        return MAX_POKEPARK_SIZE;
    }

    depositPartyToPokePark(index: number): PokeParkTransferResult {
        this._ensurePartyIntegrity();
        if (index < 0 || index >= this.progress.party.length) {
            return { ok: false, reason: 'invalid_index' };
        }
        if (this.progress.party.length <= 1) {
            return { ok: false, reason: 'party_minimum' };
        }
        if (this.progress.pokePark.length >= MAX_POKEPARK_SIZE) {
            return { ok: false, reason: 'pokepark_full' };
        }

        const member = this.progress.party[index];
        const parked: PokeParkPokemon = {
            uid: this._newUid(),
            pokeId: member.pokeId,
            level: member.level,
            xp: member.xp,
            currentHP: member.currentHP,
            nickname: member.nickname,
            importedAt: Date.now(),
            source: 'local',
            sourceLabel: 'Equipo local',
        };
        this.progress.pokePark.push(parked);
        this.progress.party.splice(index, 1);

        if (this.progress.activePartyIndex >= this.progress.party.length) {
            this.progress.activePartyIndex = this.progress.party.length - 1;
        } else if (index < this.progress.activePartyIndex) {
            this.progress.activePartyIndex -= 1;
        } else if (index === this.progress.activePartyIndex) {
            this.progress.activePartyIndex = Math.max(0, this.progress.activePartyIndex - 1);
        }

        this._syncLegacyFields();
        this._saveProgress();
        return { ok: true, member };
    }

    withdrawPokeParkToParty(index: number): PokeParkTransferResult {
        this._ensurePartyIntegrity();
        if (index < 0 || index >= this.progress.pokePark.length) {
            return { ok: false, reason: 'invalid_index' };
        }
        if (this.progress.party.length >= MAX_PARTY_SIZE) {
            return { ok: false, reason: 'party_full' };
        }

        const parked = this.progress.pokePark[index];
        const maxHP = this.getPokemonMaxHP(parked.pokeId, parked.level);
        const partyMember: PartyPokemon = {
            uid: this._newUid(),
            pokeId: parked.pokeId,
            level: parked.level,
            xp: parked.xp,
            currentHP: Math.max(1, Math.min(maxHP, parked.currentHP)),
            nickname: parked.nickname,
        };
        this.progress.party.push(partyMember);
        this.progress.pokePark.splice(index, 1);

        this._syncLegacyFields();
        this._saveProgress();
        return { ok: true, member: partyMember };
    }

    importGen3SaveToPokePark(rawSave: ArrayBuffer, sourceLabel = 'import.sav'): Gen3ImportResult {
        this._ensurePartyIntegrity();
        const parsed = parseGen3Save(rawSave);
        let imported = 0;
        let skippedUnsupported = 0;
        let skippedCapacity = 0;

        for (const mon of parsed.mons) {
            if (this.progress.pokePark.length >= MAX_POKEPARK_SIZE) {
                skippedCapacity += 1;
                continue;
            }
            try {
                getBaseData(mon.pokeId);
            } catch {
                skippedUnsupported += 1;
                continue;
            }

            const level = Math.max(1, Math.min(100, Math.floor(mon.level || 1)));
            const maxHP = this.getPokemonMaxHP(mon.pokeId, level);
            const sourceTag = mon.source === 'party'
                ? `Party #${mon.sourceIndex + 1}`
                : `PC #${mon.sourceIndex + 1}`;
            const stored: PokeParkPokemon = {
                uid: this._newUid(),
                pokeId: mon.pokeId,
                level,
                xp: 0,
                currentHP: maxHP,
                nickname: mon.nickname,
                importedAt: Date.now(),
                source: mon.source,
                sourceLabel: `${sourceLabel} | ${sourceTag}`,
            };
            this.progress.pokePark.push(stored);
            this._markCapturedPokemon(stored.pokeId);
            imported += 1;
        }

        if (imported > 0) {
            this._saveProgress();
        }

        return {
            ok: imported > 0,
            imported,
            skippedUnsupported,
            skippedCapacity,
            invalidEntries: parsed.invalidEntries,
            totalCandidates: parsed.mons.length,
        };
    }

    getWorldPosition(): WorldState {
        return { ...this.progress.world };
    }

    getCredits(): number {
        this._ensurePartyIntegrity();
        return this.progress.credits;
    }

    addCredits(amount: number): void {
        this._ensurePartyIntegrity();
        if (!Number.isFinite(amount)) return;
        const n = Math.max(0, Math.floor(amount));
        if (n <= 0) return;
        this.progress.credits += n;
        this._saveProgress();
    }

    spendCredits(amount: number): boolean {
        this._ensurePartyIntegrity();
        if (!Number.isFinite(amount)) return false;
        const n = Math.max(0, Math.floor(amount));
        if (n <= 0) return true;
        if (this.progress.credits < n) return false;
        this.progress.credits -= n;
        this._saveProgress();
        return true;
    }

    getInventory(): Record<string, number> {
        this._ensurePartyIntegrity();
        return { ...this.progress.inventory };
    }

    getItemCount(itemId: ItemId): number {
        this._ensurePartyIntegrity();
        return Math.max(0, Math.floor(this.progress.inventory[itemId] || 0));
    }

    addItem(itemId: ItemId, amount: number): number {
        this._ensurePartyIntegrity();
        const n = Math.max(0, Math.floor(amount));
        if (n <= 0) return this.getItemCount(itemId);
        this.progress.inventory[itemId] = this.getItemCount(itemId) + n;
        this._saveProgress();
        return this.progress.inventory[itemId];
    }

    tryConsumeItem(itemId: ItemId, amount = 1): boolean {
        this._ensurePartyIntegrity();
        const n = Math.max(1, Math.floor(amount));
        const current = this.getItemCount(itemId);
        if (current < n) return false;
        this.progress.inventory[itemId] = current - n;
        this._saveProgress();
        return true;
    }

    useHealingItemOnParty(index: number, itemId: ItemId, allowFullHealAtMaxHP = false): UseItemResult {
        this._ensurePartyIntegrity();
        const item = getItemDef(itemId);
        if (!item.healAmount && !item.fullHeal && !item.revive) {
            return { ok: false, reason: 'not_healing_item', item };
        }
        if (this.getItemCount(itemId) <= 0) {
            return { ok: false, reason: 'item_missing', item };
        }
        const member = this.progress.party[index];
        if (!member) {
            return { ok: false, reason: 'target_missing', item };
        }
        const maxHP = this.getPokemonMaxHP(member.pokeId, member.level);
        const beforeHP = member.currentHP;

        if (item.revive) {
            if (member.currentHP > 0) {
                return { ok: false, reason: 'already_full', item };
            }
            member.currentHP = Math.max(1, Math.floor(maxHP * 0.5));
        } else if (item.fullHeal) {
            if (member.currentHP >= maxHP && !allowFullHealAtMaxHP) {
                return { ok: false, reason: 'already_full', item };
            }
            member.currentHP = maxHP;
        } else {
            if (member.currentHP <= 0) {
                return { ok: false, reason: 'already_full', item };
            }
            if (member.currentHP >= maxHP) {
                return { ok: false, reason: 'already_full', item };
            }
            member.currentHP = Math.min(maxHP, member.currentHP + (item.healAmount ?? 0));
        }

        this.tryConsumeItem(itemId, 1);
        this._syncLegacyFields();
        this._saveProgress();
        return {
            ok: true,
            healed: member.currentHP - beforeHP,
            currentHP: member.currentHP,
            remaining: this.getItemCount(itemId),
            item,
        };
    }

    getQuestJournal(): QuestJournalEntry[] {
        this._ensurePartyIntegrity();
        return QuestManager.getJournal(this.progress.flags.events, this.progress.quests);
    }

    getActiveQuestSummary(): { title: string; objective: string } | null {
        this._ensurePartyIntegrity();
        return QuestManager.getActiveQuestSummary(this.progress.flags.events, this.progress.quests);
    }

    hasEvent(eventId: string): boolean {
        this._ensurePartyIntegrity();
        return Boolean(this.progress.flags.events[eventId]);
    }

    setEvent(eventId: string, queueUpdates = true): QuestUpdate[] {
        this._ensurePartyIntegrity();
        if (!eventId) return [];
        if (this.progress.flags.events[eventId]) return [];

        const updates = QuestManager.applyEvent(eventId, this.progress.flags.events, this.progress.quests);
        this._applyQuestRewards(updates);
        if (queueUpdates && updates.length > 0) {
            this.pendingQuestUpdates.push(...updates);
        }
        this._saveProgress();
        return updates;
    }

    drainQuestUpdates(): QuestUpdate[] {
        if (this.pendingQuestUpdates.length <= 0) return [];
        const out = [...this.pendingQuestUpdates];
        this.pendingQuestUpdates.length = 0;
        return out;
    }

    setWorldPosition(mapId: string, x: number, y: number): void {
        this.progress.world = {
            mapId,
            x: Math.round(x),
            y: Math.round(y),
        };
        this._saveProgress();
    }

    setPendingDefeat(value: boolean): void {
        this.progress.flags.pendingDefeat = value;
        this._saveProgress();
    }

    consumePendingDefeat(): boolean {
        const pending = this.progress.flags.pendingDefeat;
        if (pending) {
            this.progress.flags.pendingDefeat = false;
            this._saveProgress();
        }
        return pending;
    }

    handleFullDefeat(): void {
        this.healPartyFull();
        this.setPendingDefeat(true);
    }

    private _createDefaultProgress(mode = this.saveMode): PlayerProgress {
        if (mode === 'history') {
            const leadA: PartyPokemon = {
                uid: this._newUid(),
                pokeId: 4,
                level: 13,
                xp: 0,
                currentHP: this.getPokemonMaxHP(4, 13),
            };
            const leadB: PartyPokemon = {
                uid: this._newUid(),
                pokeId: 7,
                level: 12,
                xp: 0,
                currentHP: this.getPokemonMaxHP(7, 12),
            };
            return {
                version: 2,
                mode,
                updatedAt: Date.now(),
                starterPokeId: leadA.pokeId,
                level: leadA.level,
                xp: leadA.xp,
                party: [leadA, leadB],
                activePartyIndex: 0,
                credits: 420,
                inventory: { potion: 5, pokeball: 8, super_potion: 3 },
                pokePark: [],
                world: { mapId: 'route_ruins', x: 224, y: 272 },
                flags: {
                    pendingDefeat: false,
                    events: {
                        talk_npc_mom: true,
                        visit_map_ilex_lab: true,
                        talk_npc_lab_assist: true,
                        visit_map_route_north: true,
                        defeat_trainer_scout: true,
                        visit_map_field_clinic: true,
                        talk_npc_nurse_clinic: true,
                        visit_map_route_lakeside: true,
                        defeat_trainer_ace_mila: true,
                        visit_map_route_canyon: true,
                        defeat_trainer_canyon_warden: true,
                        pass_route_lakeside: true,
                        pass_route_canyon: true,
                    },
                },
                quests: {},
            };
        }

        const starter: PartyPokemon = {
            uid: this._newUid(),
            pokeId: 4,
            level: 5,
            xp: 0,
            currentHP: this.getPokemonMaxHP(4, 5),
        };
        return {
            version: 2,
            mode,
            updatedAt: Date.now(),
            starterPokeId: starter.pokeId,
            level: starter.level,
            xp: starter.xp,
            party: [starter],
            activePartyIndex: 0,
            credits: 0,
            inventory: { potion: 2, pokeball: 5, super_potion: 0 },
            pokePark: [],
            world: { mapId: 'pallet_town', x: 96, y: 160 },
            flags: { pendingDefeat: false, events: {} },
            quests: {},
        };
    }

    private _loadProgress(): PlayerProgress {
        const fallback = this._createDefaultProgress(this.saveMode);
        try {
            const mainKey = this._getSaveKey(this.saveSlot, this.saveMode);
            const backupKey = this._getBackupSaveKey(this.saveSlot, this.saveMode);
            const rawMain = window.localStorage.getItem(mainKey);
            const rawBackup = window.localStorage.getItem(backupKey);
            if (!rawMain && !rawBackup) return fallback;
            if (rawMain) {
                try {
                    const loaded = this._loadProgressFromRaw(rawMain, fallback);
                    this._saveProgressObject(loaded);
                    return loaded;
                } catch {
                    // continue to backup
                }
            }
            if (rawBackup) {
                const loaded = this._loadProgressFromRaw(rawBackup, fallback);
                this._saveProgressObject(loaded);
                return loaded;
            }
            return fallback;
        } catch {
            return fallback;
        }
    }

    private _loadProgressFromRaw(raw: string, fallback: PlayerProgress): PlayerProgress {
        const parsed = JSON.parse(raw) as Partial<PlayerProgress> & {
            starterPokeId?: number;
            level?: number;
            xp?: number;
        };
        const migrated = this._migrateToV2(parsed, fallback);
        this._sanitizeProgress(migrated);
        return migrated;
    }

    private _migrateToV2(
        parsed: Partial<PlayerProgress> & { starterPokeId?: number; level?: number; xp?: number },
        fallback: PlayerProgress,
    ): PlayerProgress {
        const progress: PlayerProgress = {
            version: 2,
            mode: (parsed.mode === 'history' ? 'history' : parsed.mode === 'story' ? 'story' : fallback.mode),
            updatedAt: Number((parsed as { updatedAt?: number }).updatedAt ?? fallback.updatedAt ?? Date.now()),
            starterPokeId: Number(parsed.starterPokeId ?? fallback.starterPokeId),
            level: Number(parsed.level ?? fallback.level),
            xp: Number(parsed.xp ?? fallback.xp),
            party: Array.isArray(parsed.party) ? parsed.party as PartyPokemon[] : [],
            activePartyIndex: Number(parsed.activePartyIndex ?? 0),
            credits: Number((parsed as { credits?: number }).credits ?? fallback.credits),
            inventory: (parsed as { inventory?: Record<string, number> }).inventory
                ? (parsed as { inventory?: Record<string, number> }).inventory as Record<string, number>
                : { ...fallback.inventory },
            pokePark: Array.isArray((parsed as { pokePark?: unknown[] }).pokePark)
                ? (parsed as { pokePark?: PokeParkPokemon[] }).pokePark as PokeParkPokemon[]
                : [...fallback.pokePark],
            world: parsed.world
                ? {
                    mapId: String(parsed.world.mapId ?? fallback.world.mapId),
                    x: Number(parsed.world.x ?? fallback.world.x),
                    y: Number(parsed.world.y ?? fallback.world.y),
                }
                : { ...fallback.world },
            flags: parsed.flags
                ? {
                    pendingDefeat: Boolean(parsed.flags.pendingDefeat),
                    events: parsed.flags.events && typeof parsed.flags.events === 'object'
                        ? parsed.flags.events as Record<string, boolean>
                        : {},
                }
                : { pendingDefeat: false, events: {} },
            quests: (parsed.quests && typeof parsed.quests === 'object')
                ? parsed.quests as QuestStateMap
                : {},
        };

        if (progress.party.length === 0) {
            const pokeId = this._safePokeId(progress.starterPokeId);
            const level = Math.max(1, Math.min(100, Math.floor(progress.level || 5)));
            progress.party.push({
                uid: this._newUid(),
                pokeId,
                level,
                xp: Math.max(0, Math.floor(progress.xp || 0)),
                currentHP: this.getPokemonMaxHP(pokeId, level),
            });
            progress.activePartyIndex = 0;
        }

        return progress;
    }

    private _sanitizeProgress(progress: PlayerProgress): void {
        progress.mode = progress.mode === 'history' ? 'history' : 'story';
        progress.updatedAt = Number.isFinite(progress.updatedAt) ? Math.floor(progress.updatedAt as number) : Date.now();
        progress.party = progress.party
            .map((m) => {
                const pokeId = this._safePokeId(Number(m.pokeId));
                const level = Math.max(1, Math.min(100, Math.floor(Number(m.level) || 1)));
                const xp = Math.max(0, Math.floor(Number(m.xp) || 0));
                const maxHP = this.getPokemonMaxHP(pokeId, level);
                const currentHP = Math.max(0, Math.min(maxHP, Math.floor(Number(m.currentHP) || maxHP)));
                return {
                    uid: m.uid ? String(m.uid) : this._newUid(),
                    pokeId,
                    level,
                    xp,
                    currentHP,
                    nickname: m.nickname ? String(m.nickname) : undefined,
                } satisfies PartyPokemon;
            })
            .slice(0, MAX_PARTY_SIZE);

        if (progress.party.length === 0) {
            const starter = this._createDefaultProgress().party[0];
            progress.party.push(starter);
        }

        progress.activePartyIndex = Math.max(0, Math.min(progress.party.length - 1, Math.floor(progress.activePartyIndex || 0)));
        progress.credits = Number.isFinite(progress.credits) ? Math.max(0, Math.floor(progress.credits)) : 0;
        progress.inventory = progress.inventory && typeof progress.inventory === 'object'
            ? Object.fromEntries(Object.entries(progress.inventory).map(([id, qty]) => [id, Math.max(0, Math.floor(Number(qty) || 0))]))
            : {};
        for (const id of ['potion', 'super_potion', 'pokeball']) {
            if (!Number.isFinite(progress.inventory[id])) progress.inventory[id] = 0;
        }
        progress.pokePark = Array.isArray(progress.pokePark)
            ? progress.pokePark
                .map((m) => {
                    const pokeId = this._safePokeId(Number(m.pokeId));
                    const level = Math.max(1, Math.min(100, Math.floor(Number(m.level) || 1)));
                    const xp = Math.max(0, Math.floor(Number(m.xp) || 0));
                    const maxHP = this.getPokemonMaxHP(pokeId, level);
                    const currentHP = Math.max(1, Math.min(maxHP, Math.floor(Number(m.currentHP) || maxHP)));
                    return {
                        uid: m.uid ? String(m.uid) : this._newUid(),
                        pokeId,
                        level,
                        xp,
                        currentHP,
                        nickname: m.nickname ? String(m.nickname) : undefined,
                        importedAt: Number.isFinite(m.importedAt) ? Math.floor(m.importedAt) : Date.now(),
                        source: m.source === 'party' || m.source === 'pc' || m.source === 'local' ? m.source : undefined,
                        sourceLabel: m.sourceLabel ? String(m.sourceLabel) : undefined,
                    } satisfies PokeParkPokemon;
                })
                .slice(0, MAX_POKEPARK_SIZE)
            : [];
        progress.world.mapId = progress.world.mapId || 'pallet_town';
        progress.world.x = Number.isFinite(progress.world.x) ? Math.round(progress.world.x) : 96;
        progress.world.y = Number.isFinite(progress.world.y) ? Math.round(progress.world.y) : 160;

        progress.flags = {
            pendingDefeat: Boolean(progress.flags?.pendingDefeat),
            events: progress.flags?.events && typeof progress.flags.events === 'object'
                ? Object.fromEntries(
                    Object.entries(progress.flags.events).map(([k, v]) => [k, Boolean(v)]),
                )
                : {},
        };

        progress.quests = progress.quests && typeof progress.quests === 'object'
            ? progress.quests
            : {};

        QuestManager.ensureState(progress.flags.events, progress.quests);
        for (const mon of progress.party) {
            const id = this._safePokeId(mon.pokeId);
            progress.flags.events[`dex_seen_${id}`] = true;
            progress.flags.events[`dex_captured_${id}`] = true;
        }
        for (const mon of progress.pokePark) {
            const id = this._safePokeId(mon.pokeId);
            progress.flags.events[`dex_seen_${id}`] = true;
            progress.flags.events[`dex_captured_${id}`] = true;
        }
        this._syncLegacyFields(progress);
    }

    private _ensurePartyIntegrity(): void {
        this._sanitizeProgress(this.progress);
    }

    private _buildDexSets(supported: number[]): { seenSet: Set<number>; capturedSet: Set<number> } {
        const supportedSet = new Set<number>(supported);
        const seenSet = new Set<number>();
        const capturedSet = new Set<number>();

        for (const id of supported) {
            if (this.progress.flags.events[`dex_seen_${id}`]) seenSet.add(id);
            if (this.progress.flags.events[`dex_captured_${id}`]) {
                capturedSet.add(id);
                seenSet.add(id);
            }
        }

        // Backward compatibility with old saves that predate dex flags.
        for (const mon of this.progress.party) {
            const id = this._safePokeId(mon.pokeId);
            if (!supportedSet.has(id)) continue;
            seenSet.add(id);
            capturedSet.add(id);
        }
        for (const mon of this.progress.pokePark) {
            const id = this._safePokeId(mon.pokeId);
            if (!supportedSet.has(id)) continue;
            seenSet.add(id);
            capturedSet.add(id);
        }

        return { seenSet, capturedSet };
    }

    private _markSeenPokemon(pokeId: number): boolean {
        const id = this._safePokeId(pokeId);
        const key = `dex_seen_${id}`;
        if (this.progress.flags.events[key]) return false;
        this.progress.flags.events[key] = true;
        return true;
    }

    private _markCapturedPokemon(pokeId: number): boolean {
        const id = this._safePokeId(pokeId);
        const seenChanged = this._markSeenPokemon(id);
        const key = `dex_captured_${id}`;
        if (this.progress.flags.events[key]) return seenChanged;
        this.progress.flags.events[key] = true;
        return true;
    }

    private _getValidEvolutionRules(fromId: number): EvolutionRule[] {
        return getEvolutionRules(fromId)
            .filter((rule) => {
                if (!Number.isFinite(rule.to) || rule.to <= 0) return false;
                if ((rule.method === 'stone' || rule.method === 'trade') && !rule.itemId && !rule.heldItemId) {
                    return false;
                }
                try {
                    getBaseData(rule.to);
                    return true;
                } catch {
                    return false;
                }
            });
    }

    private _tryApplyLevelEvolution(member: PartyPokemon, fromBeforeLevel: number): string | null {
        const rules = this._getValidEvolutionRules(member.pokeId)
            .filter((r) => {
                if (r.method !== 'level') return false;
                if ((r.minLevel ?? 1) > member.level) return false;
                if (r.minHappiness) {
                    const requiredLevel = this._happinessRuleLevelGate(r.minHappiness);
                    if (member.level < requiredLevel) return false;
                }
                if (r.timeOfDay === 'day' || r.timeOfDay === 'night') {
                    const hour = new Date().getHours();
                    const isDay = hour >= 6 && hour < 18;
                    if (r.timeOfDay === 'day' && !isDay) return false;
                    if (r.timeOfDay === 'night' && isDay) return false;
                }
                return true;
            });
        const rule = rules[0];
        if (!rule) return null;
        const fromName = getBaseData(member.pokeId).name;
        this._applyEvolution(member, rule.to);
        const toName = getBaseData(member.pokeId).name;
        const bonus = this._tryApplyCompanionSpecialEvolution(fromBeforeLevel, member);
        return bonus
            ? `${fromName} evoluciono a ${toName}! ${bonus}`
            : `${fromName} evoluciono a ${toName}!`;
    }

    private _happinessRuleLevelGate(minHappiness: number): number {
        // We do not model hidden friendship yet; use a deterministic level gate by rule strictness.
        return Math.max(8, Math.ceil(minHappiness / 8));
    }

    private _tryApplyCompanionSpecialEvolution(fromBeforeLevel: number, member: PartyPokemon): string | null {
        // Nincada -> Ninjask can also create Shedinja when there is free capacity and a Pokeball.
        if (fromBeforeLevel !== 290 || member.pokeId !== 291) return null;
        const specialRule = this._getValidEvolutionRules(fromBeforeLevel)
            .find((r) => r.method === 'special' && r.to === 292);
        if (!specialRule) return null;
        if (this.getItemCount('pokeball') <= 0) return null;
        if (this.progress.party.length >= MAX_PARTY_SIZE && this.progress.pokePark.length >= MAX_POKEPARK_SIZE) {
            return null;
        }
        if (!this.tryConsumeItem('pokeball', 1)) return null;

        const shedinja: PartyPokemon = {
            uid: this._newUid(),
            pokeId: 292,
            level: member.level,
            xp: 0,
            currentHP: this.getPokemonMaxHP(292, member.level),
        };
        if (this.progress.party.length < MAX_PARTY_SIZE) {
            this.progress.party.push(shedinja);
            return 'Una carcasa vacia tomo forma: Shedinja se unio a tu equipo.';
        }

        const parked: PokeParkPokemon = {
            ...shedinja,
            importedAt: Date.now(),
            source: 'local',
            sourceLabel: 'Evolucion especial (Shedinja)',
        };
        this.progress.pokePark.push(parked);
        return 'Una carcasa vacia tomo forma: Shedinja fue enviado a PokePark.';
    }

    private _applyEvolution(member: PartyPokemon, toId: number): void {
        member.pokeId = this._safePokeId(toId);
        const maxHP = this.getPokemonMaxHP(member.pokeId, member.level);
        member.currentHP = Math.max(1, Math.min(maxHP, member.currentHP));
    }

    private _safePokeId(id: number): number {
        try {
            getBaseData(id);
            return id;
        } catch {
            return 19;
        }
    }

    private _syncLegacyFields(progress = this.progress): void {
        const active = progress.party[progress.activePartyIndex] ?? progress.party[0];
        progress.starterPokeId = active.pokeId;
        progress.level = active.level;
        progress.xp = active.xp;
    }

    private _saveProgress(): void {
        this._saveProgressObject(this.progress);
    }

    private _applyQuestRewards(updates: QuestUpdate[]): void {
        const completed = updates.filter((u) => u.type === 'completed');
        for (const completion of completed) {
            const rewardMarker = `reward_quest_${completion.questId}`;
            if (this.progress.flags.events[rewardMarker]) continue;

            const reward = QuestManager.getRewardForQuest(completion.questId);
            if (!reward) {
                this.progress.flags.events[rewardMarker] = true;
                continue;
            }

            const rewardText = this._applySingleQuestReward(reward);
            const title = QuestManager.getQuestTitle(completion.questId);
            updates.push({
                type: 'reward',
                questId: completion.questId,
                title,
                text: reward.message || rewardText,
            });
            this.progress.flags.events[rewardMarker] = true;
        }
    }

    private _applySingleQuestReward(reward: QuestRewardDef): string {
        const parts: string[] = [];
        if (reward.xp && reward.xp > 0) {
            const idx = this.getFirstUsablePartyIndex();
            const target = idx >= 0 ? idx : this.progress.activePartyIndex;
            const xp = this.gainPartyXp(target, reward.xp);
            parts.push(`+${xp.gained} EXP`);
        }

        if (reward.credits && reward.credits > 0) {
            this.addCredits(reward.credits);
            parts.push(`+${Math.floor(reward.credits)} credits`);
        }

        if (reward.items && typeof reward.items === 'object') {
            for (const [itemIdRaw, qtyRaw] of Object.entries(reward.items)) {
                const itemId = itemIdRaw as ItemId;
                const qty = Math.max(0, Math.floor(Number(qtyRaw) || 0));
                if (qty <= 0) continue;
                try {
                    const item = getItemDef(itemId);
                    this.addItem(itemId, qty);
                    parts.push(`+${qty} ${item.name}`);
                } catch {
                    // ignore unknown reward item ids
                }
            }
        }

        if (reward.healParty) {
            this.healPartyFull();
            parts.push('equipo curado');
        }

        if (reward.unlockEvent) {
            this.progress.flags.events[reward.unlockEvent] = true;
            parts.push('paso desbloqueado');
        }

        if (parts.length <= 0) return 'Recompensa aplicada.';
        return `Recompensa: ${parts.join(' | ')}`;
    }

    private _saveProgressObject(progress: PlayerProgress): void {
        try {
            progress.mode = this.saveMode;
            progress.updatedAt = Date.now();
            const json = JSON.stringify(progress);
            window.localStorage.setItem(this._getSaveKey(this.saveSlot, this.saveMode), json);
            window.localStorage.setItem(this._getBackupSaveKey(this.saveSlot, this.saveMode), json);
        } catch {
            // Ignore storage failures in sandboxed/private modes.
        }
    }

    private _readSlotSummary(slot: number, mode: GameMode): SaveSlotSummary {
        const safeSlot = this._clampSlot(slot);
        const key = this._getSaveKey(safeSlot, mode);
        const backupKey = this._getBackupSaveKey(safeSlot, mode);
        const fallback = this._createDefaultProgress(mode);
        try {
            const raw = window.localStorage.getItem(key) ?? window.localStorage.getItem(backupKey);
            if (!raw) {
                return {
                    slot: safeSlot,
                    mode,
                    exists: false,
                    mapId: '-',
                    updatedAt: 0,
                    activeName: '-',
                    activeLevel: 0,
                    partySize: 0,
                    credits: 0,
                };
            }
            const parsed = JSON.parse(raw) as Partial<PlayerProgress> & {
                starterPokeId?: number;
                level?: number;
                xp?: number;
            };
            const migrated = this._migrateToV2(parsed, fallback);
            this._sanitizeProgress(migrated);
            const active = migrated.party[migrated.activePartyIndex] ?? migrated.party[0];
            const activeName = active ? getBaseData(active.pokeId).name : '-';
            return {
                slot: safeSlot,
                mode,
                exists: true,
                mapId: migrated.world.mapId,
                updatedAt: migrated.updatedAt || 0,
                activeName,
                activeLevel: active?.level ?? 0,
                partySize: migrated.party.length,
                credits: migrated.credits,
            };
        } catch {
            return {
                slot: safeSlot,
                mode,
                exists: false,
                mapId: '-',
                updatedAt: 0,
                activeName: '-',
                activeLevel: 0,
                partySize: 0,
                credits: 0,
            };
        }
    }

    private _clampSlot(slot: number): number {
        return Math.max(1, Math.min(MAX_SAVE_SLOTS, Math.floor(slot || 1)));
    }

    private _getSaveKey(slot: number, mode: GameMode): string {
        return `${SAVE_KEY_PREFIX}_${mode}_s${this._clampSlot(slot)}`;
    }

    private _getBackupSaveKey(slot: number, mode: GameMode): string {
        return `${SAVE_BACKUP_KEY_PREFIX}_${mode}_s${this._clampSlot(slot)}`;
    }

    private _loadProfileMeta(): void {
        try {
            const raw = window.localStorage.getItem(PROFILE_META_KEY);
            if (!raw) return;
            const parsed = JSON.parse(raw) as { slot?: number; mode?: string };
            this.saveSlot = this._clampSlot(parsed.slot ?? 1);
            this.saveMode = parsed.mode === 'history' ? 'history' : 'story';
        } catch {
            this.saveSlot = 1;
            this.saveMode = 'story';
        }
    }

    private _saveProfileMeta(): void {
        try {
            window.localStorage.setItem(PROFILE_META_KEY, JSON.stringify({
                slot: this.saveSlot,
                mode: this.saveMode,
            }));
        } catch {
            // Ignore storage failures in sandboxed/private modes.
        }
    }

    private _createDefaultSettings(): GameSettings {
        return {
            masterVolume: 0.8,
            textSpeed: 'normal',
        };
    }

    private _sanitizeSettings(settings: GameSettings): GameSettings {
        const masterVolume = Math.max(0, Math.min(1, Number(settings.masterVolume) || 0.8));
        const textSpeed = settings.textSpeed === 'slow' || settings.textSpeed === 'fast'
            ? settings.textSpeed
            : 'normal';
        return { masterVolume, textSpeed };
    }

    private _loadSettings(): GameSettings {
        const fallback = this._createDefaultSettings();
        try {
            const raw = window.localStorage.getItem(SETTINGS_KEY);
            if (!raw) return fallback;
            const parsed = JSON.parse(raw) as Partial<GameSettings>;
            const merged: GameSettings = {
                masterVolume: parsed.masterVolume ?? fallback.masterVolume,
                textSpeed: (parsed.textSpeed as TextSpeedSetting) ?? fallback.textSpeed,
            };
            return this._sanitizeSettings(merged);
        } catch {
            return fallback;
        }
    }

    private _saveSettings(): void {
        try {
            this.settings = this._sanitizeSettings(this.settings);
            window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
        } catch {
            // Ignore storage failures in sandboxed/private modes.
        }
    }

    private _migrateLegacySaveIfNeeded(): void {
        try {
            const legacy = window.localStorage.getItem(SAVE_KEY_LEGACY);
            if (!legacy) return;
            const targetKey = this._getSaveKey(1, 'story');
            const target = window.localStorage.getItem(targetKey);
            if (target) return;
            window.localStorage.setItem(targetKey, legacy);
        } catch {
            // Ignore storage failures in sandboxed/private modes.
        }
    }

    private _newUid(): string {
        return `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e8).toString(36)}`;
    }
}

function resizeCanvas(app: Application): void {
    const canvas = app.canvas as HTMLCanvasElement;
    const scaleX = window.innerWidth / 480;
    const scaleY = window.innerHeight / 320;
    const rawScale = Math.min(scaleX, scaleY);
    // Keep integer upscaling when possible for stable pixel-art movement.
    const scale = rawScale >= 1 ? Math.max(1, Math.floor(rawScale)) : rawScale;
    canvas.style.width = `${480 * scale}px`;
    canvas.style.height = `${320 * scale}px`;
    canvas.style.position = 'absolute';
    canvas.style.left = `${(window.innerWidth - 480 * scale) / 2}px`;
    canvas.style.top = `${(window.innerHeight - 320 * scale) / 2}px`;
    canvas.style.imageRendering = 'pixelated';
    canvas.style.transform = 'translateZ(0)';
    app.renderer.resolution = Math.min(window.devicePixelRatio, 2);
}
