import { Container, Graphics, Sprite, Text, TextStyle, Texture, type Application } from 'pixi.js';
import type { Scene } from '../engine/SceneManager';
import { Game, type GameMode, type SaveSlotSummary, type TextSpeedSetting } from '../engine/Game';
import { OverworldScene } from './OverworldScene';
import { HistorySummaryScene } from './HistorySummaryScene';
import { StoryIntroScene } from './StoryIntroScene';
import { createNDSOverlay } from '../ui/NDSOverlay';

type MainAction = 'continue' | 'new_story' | 'history_mode' | 'options';
type UIState = 'main' | 'slots' | 'options';
type ConfirmAction =
    | { kind: 'delete_slot'; slot: number; mode: GameMode }
    | { kind: 'overwrite_story'; slot: number };

interface MainOption {
    id: MainAction;
    label: string;
    subtitle: string;
}

const MAIN_OPTIONS: MainOption[] = [
    { id: 'continue', label: 'CONTINUAR', subtitle: 'Carga el ultimo progreso del modo Historia.' },
    { id: 'new_story', label: 'NUEVA PARTIDA', subtitle: 'Inicia historia desde cero en el slot elegido.' },
    { id: 'history_mode', label: 'HISTORY MODE', subtitle: 'Empieza en tramo avanzado con contexto previo.' },
    { id: 'options', label: 'OPCIONES', subtitle: 'Volumen y velocidad de texto.' },
];

export class TitleScene implements Scene {
    readonly root: Container;
    private app!: Application;
    private uiState: UIState = 'main';

    private mainMenu!: Container;
    private mainRows: Text[] = [];
    private mainCursor = 0;
    private hintText!: Text;
    private statusText!: Text;

    private slotMenu!: Container;
    private slotRows: Text[] = [];
    private slotCursor = 0;
    private slotMode: GameMode = 'story';
    private slotAction: MainAction = 'continue';

    private optionsMenu!: Container;
    private optionsRows: Text[] = [];
    private optionsCursor = 0;

    private confirmMenu!: Container;
    private confirmMessageText!: Text;
    private confirmRows: Text[] = [];
    private confirmCursor = 0;
    private confirmOpen = false;
    private pendingConfirm: ConfirmAction | null = null;

    // Modern selection highlight bars (one per menu item)
    private mainRowHighlights: Graphics[] = [];
    private slotRowHighlights: Graphics[] = [];
    private optionsRowHighlights: Graphics[] = [];
    private confirmRowHighlights: Graphics[] = [];

    // Animated Pokemon parade
    private paradeContainer!: Container;
    private paradeItems: ParadeItem[] = [];

    constructor() {
        this.root = new Container();
    }

    async onEnter(app: Application): Promise<void> {
        this.app = app;
        this.root.removeChildren();

        this._buildBackdrop(app.screen.width, app.screen.height);
        this._buildMainMenu();
        this._buildSlotMenu();
        this._buildOptionsMenu();
        this._buildConfirmMenu();
        this._refreshMainMenu();
        this._setStatus('Selecciona una opcion.');

        Game.getInstance().audio.playBGM('menu');
    }

    update(dt: number): void {
        this._tickPokemonParade(dt);
        const input = Game.getInstance().input;
        if (this.confirmOpen) {
            this._updateConfirmInput(input);
            return;
        }

        if (this.uiState === 'main') {
            if (input.justPressed('ArrowUp') || input.justPressed('KeyW')) {
                this.mainCursor = (this.mainCursor - 1 + MAIN_OPTIONS.length) % MAIN_OPTIONS.length;
                this._refreshMainMenu();
                return;
            }
            if (input.justPressed('ArrowDown') || input.justPressed('KeyS')) {
                this.mainCursor = (this.mainCursor + 1) % MAIN_OPTIONS.length;
                this._refreshMainMenu();
                return;
            }
            if (input.justPressed('KeyZ') || input.justPressed('Enter')) {
                const selected = MAIN_OPTIONS[this.mainCursor];
                if (selected.id === 'options') {
                    this.uiState = 'options';
                    this.mainMenu.visible = false;
                    this.slotMenu.visible = false;
                    this.optionsMenu.visible = true;
                    this.optionsCursor = 0;
                    this._refreshOptionsMenu();
                    return;
                }
                this.slotAction = selected.id;
                this.slotMode = selected.id === 'history_mode' ? 'history' : 'story';
                this.slotCursor = Math.max(0, Game.getInstance().getProfileConfig().slot - 1);
                this.uiState = 'slots';
                this.slotMenu.visible = true;
                this.mainMenu.visible = false;
                this.optionsMenu.visible = false;
                this._refreshSlotMenu();
            }
            return;
        }

        if (this.uiState === 'options') {
            if (input.justPressed('Escape') || input.justPressed('KeyX')) {
                this.uiState = 'main';
                this.optionsMenu.visible = false;
                this.mainMenu.visible = true;
                this._setStatus('Selecciona una opcion.');
                this._refreshMainMenu();
                return;
            }
            if (input.justPressed('ArrowUp') || input.justPressed('KeyW')) {
                this.optionsCursor = (this.optionsCursor - 1 + this.optionsRows.length) % this.optionsRows.length;
                this._refreshOptionsMenu();
                return;
            }
            if (input.justPressed('ArrowDown') || input.justPressed('KeyS')) {
                this.optionsCursor = (this.optionsCursor + 1) % this.optionsRows.length;
                this._refreshOptionsMenu();
                return;
            }
            if (input.justPressed('ArrowLeft') || input.justPressed('KeyA')) {
                this._adjustOption(false);
                return;
            }
            if (input.justPressed('ArrowRight') || input.justPressed('KeyD')) {
                this._adjustOption(true);
                return;
            }
            if (input.justPressed('KeyZ') || input.justPressed('Enter')) {
                if (this.optionsCursor === 2) {
                    this.uiState = 'main';
                    this.optionsMenu.visible = false;
                    this.mainMenu.visible = true;
                    this._setStatus('Opciones aplicadas.');
                    this._refreshMainMenu();
                    return;
                }
                this._adjustOption(true);
            }
            return;
        }

        if (input.justPressed('KeyX') || input.justPressed('Escape')) {
            this.uiState = 'main';
            this.slotMenu.visible = false;
            this.optionsMenu.visible = false;
            this.mainMenu.visible = true;
            this._setStatus('Selecciona una opcion.');
            this._refreshMainMenu();
            return;
        }
        if (input.justPressed('ArrowUp') || input.justPressed('KeyW')) {
            this.slotCursor = (this.slotCursor - 1 + 3) % 3;
            this._refreshSlotMenu();
            return;
        }
        if (input.justPressed('ArrowDown') || input.justPressed('KeyS')) {
            this.slotCursor = (this.slotCursor + 1) % 3;
            this._refreshSlotMenu();
            return;
        }
        if (input.justPressed('ArrowLeft') || input.justPressed('KeyA') || input.justPressed('ArrowRight') || input.justPressed('KeyD')) {
            this.slotMode = this.slotMode === 'story' ? 'history' : 'story';
            this._refreshSlotMenu();
            return;
        }
        if (input.justPressed('KeyZ') || input.justPressed('Enter')) {
            void this._confirmSlotAction();
            return;
        }
        if (input.justPressed('KeyC')) {
            this._deleteSelectedSlot();
        }
    }

    onExit(): void {
        // Keep BGM running during transition to overworld.
    }

    private _buildBackdrop(width: number, height: number): void {
        // ── Gradient background canvas ──────────────────────────────────
        const bgSprite = new Sprite(Texture.from(_buildTitleBgCanvas(width, height)));
        this.root.addChild(bgSprite);

        // ── Star particles ──────────────────────────────────────────────
        const stars = new Graphics();
        // Simple LCG seeded random for stable star placement
        let seed = 0x5f3759df;
        for (let i = 0; i < 52; i++) {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            const sx = (seed & 0x1ff) * (width / 512);
            seed = (seed * 1664525 + 1013904223) >>> 0;
            const sy = (seed & 0xff) * ((height * 0.5) / 256);
            const r = i % 5 === 0 ? 1.5 : 1.0;
            const a = 0.35 + (i % 3) * 0.2;
            stars.circle(sx, sy, r).fill({ color: 0xffffff, alpha: a });
        }
        this.root.addChild(stars);

        // ── Pokemon parade layer (behind title text) ──────────────────────
        this._buildPokemonParade(width, height);

        // ── Horizon glow ─────────────────────────────────────────────────
        const horizonY = Math.floor(height * 0.52);
        const horizonGlow = new Sprite(Texture.from(_buildHorizonGlow(width, height)));
        horizonGlow.y = horizonY - 30;
        this.root.addChild(horizonGlow);

        // ── Title text with drop shadow ─────────────────────────────────
        const titleStyle = new TextStyle({
            fontFamily: "'Trebuchet MS', 'Arial Black', Arial, sans-serif",
            fontSize: 34,
            fill: '#f8f0d8',
            fontWeight: 'bold',
            dropShadow: {
                alpha: 0.7,
                angle: Math.PI / 4,
                blur: 6,
                color: '#020a14',
                distance: 4,
            },
        });
        const title = new Text({ text: 'POKEMON MEGA', style: titleStyle });
        title.x = Math.floor(width / 2 - title.width / 2);
        title.y = 22;
        this.root.addChild(title);

        // ── Subtitle with decorative bar ────────────────────────────────
        const barW = 180;
        const barY = 66;
        const barX = Math.floor(width / 2 - barW / 2);
        const bar = new Graphics();
        bar.rect(barX, barY, barW, 1).fill({ color: 0x8ab8e8, alpha: 0.55 });
        this.root.addChild(bar);

        const subStyle = new TextStyle({
            fontFamily: "'Segoe UI', 'Trebuchet MS', Arial, sans-serif",
            fontSize: 13,
            fill: '#a8cce8',
            fontStyle: 'italic',
        });
        const subtitle = new Text({ text: 'La Leyenda de Kael Voss', style: subStyle });
        subtitle.x = Math.floor(width / 2 - subtitle.width / 2);
        subtitle.y = 72;
        this.root.addChild(subtitle);

        const fx = createNDSOverlay(width, height, { vignetteAlpha: 0.32 });
        this.root.addChild(fx);
    }

    private _buildMainMenu(): void {
        this.mainMenu = new Container();
        this.mainMenu.x = 56;
        this.mainMenu.y = 90;

        // Drop shadow
        const shadow = new Graphics();
        shadow.roundRect(4, 5, 368, 188, 10).fill({ color: 0x000000, alpha: 0.38 });
        this.mainMenu.addChild(shadow);

        // Panel bg — dark gradient via canvas
        const panelSprite = new Sprite(Texture.from(_buildDarkPanelCanvas(368, 188, 10)));
        this.mainMenu.addChild(panelSprite);

        // Top gloss stripe
        const gloss = new Graphics();
        gloss.roundRect(2, 2, 364, 46, 8).fill({ color: 0xffffff, alpha: 0.05 });
        this.mainMenu.addChild(gloss);

        // Border
        const border = new Graphics();
        border.roundRect(0, 0, 368, 188, 10).stroke({ color: 0x3a6090, width: 1, alpha: 0.7 });
        border.roundRect(2, 2, 364, 184, 8).stroke({ color: 0xffffff, width: 1, alpha: 0.08 });
        this.mainMenu.addChild(border);

        this.mainRows = [];
        this.mainRowHighlights = [];
        const rowStyle = new TextStyle({
            fontFamily: "'Segoe UI', 'Trebuchet MS', Arial, sans-serif",
            fontSize: 13,
            fill: '#c8e4ff',
            fontWeight: '600',
        });

        for (let i = 0; i < MAIN_OPTIONS.length; i++) {
            // Selection highlight bar
            const hl = new Graphics();
            hl.roundRect(8, 11 + i * 34, 352, 28, 5)
                .fill({ color: 0x1a6ec8, alpha: 0 });
            hl.visible = false;
            this.mainRowHighlights.push(hl);
            this.mainMenu.addChild(hl);

            const row = new Text({ text: '', style: rowStyle });
            row.x = 18;
            row.y = 17 + i * 34;
            this.mainRows.push(row);
            this.mainMenu.addChild(row);
        }

        const hintStyle = new TextStyle({
            fontFamily: "'Segoe UI', 'Trebuchet MS', Arial, sans-serif",
            fontSize: 11,
            fill: '#7ea8c8',
        });
        this.hintText = new Text({ text: '', style: hintStyle });
        this.hintText.x = 14;
        this.hintText.y = 148;
        this.mainMenu.addChild(this.hintText);

        this.statusText = new Text({ text: '', style: hintStyle });
        this.statusText.x = 14;
        this.statusText.y = 166;
        this.mainMenu.addChild(this.statusText);

        this.root.addChild(this.mainMenu);
    }

    private _buildSlotMenu(): void {
        this.slotMenu = new Container();
        this.slotMenu.visible = false;
        this.slotMenu.x = 28;
        this.slotMenu.y = 88;

        // Drop shadow + panel
        const shadow = new Graphics();
        shadow.roundRect(4, 5, 424, 192, 10).fill({ color: 0x000000, alpha: 0.38 });
        this.slotMenu.addChild(shadow);

        const panelSprite = new Sprite(Texture.from(_buildDarkPanelCanvas(424, 192, 10)));
        this.slotMenu.addChild(panelSprite);

        const gloss = new Graphics();
        gloss.roundRect(2, 2, 420, 36, 8).fill({ color: 0xffffff, alpha: 0.05 });
        this.slotMenu.addChild(gloss);

        const border = new Graphics();
        border.roundRect(0, 0, 424, 192, 10).stroke({ color: 0x3a6090, width: 1, alpha: 0.7 });
        this.slotMenu.addChild(border);

        const headerStyle = new TextStyle({
            fontFamily: "'Segoe UI', 'Trebuchet MS', Arial, sans-serif",
            fontSize: 12,
            fill: '#ffe8a0',
            fontWeight: '700',
        });
        const header = new Text({ text: 'SLOTS  [A/D modo]  [C borrar]  [X volver]', style: headerStyle });
        header.x = 12;
        header.y = 10;
        this.slotMenu.addChild(header);

        const rowStyle = new TextStyle({
            fontFamily: "'Segoe UI', 'Trebuchet MS', Arial, sans-serif",
            fontSize: 12,
            fill: '#d0e8ff',
        });
        this.slotRows = [];
        this.slotRowHighlights = [];
        for (let i = 0; i < 3; i++) {
            const hl = new Graphics();
            hl.roundRect(8, 34 + i * 50, 408, 44, 6)
                .fill({ color: 0x1a6ec8, alpha: 0 });
            hl.visible = false;
            this.slotRowHighlights.push(hl);
            this.slotMenu.addChild(hl);

            const rowBg = new Graphics();
            rowBg.roundRect(10, 36 + i * 50, 404, 40, 6)
                .fill({ color: 0x112240, alpha: i % 2 === 0 ? 0.42 : 0.22 });
            this.slotMenu.addChild(rowBg);

            const row = new Text({ text: '', style: rowStyle });
            row.x = 16;
            row.y = 44 + i * 50;
            this.slotRows.push(row);
            this.slotMenu.addChild(row);
        }

        this.root.addChild(this.slotMenu);
    }

    private _buildOptionsMenu(): void {
        this.optionsMenu = new Container();
        this.optionsMenu.visible = false;
        this.optionsMenu.x = 56;
        this.optionsMenu.y = 90;

        const shadow = new Graphics();
        shadow.roundRect(4, 5, 368, 166, 10).fill({ color: 0x000000, alpha: 0.38 });
        this.optionsMenu.addChild(shadow);

        const panelSprite = new Sprite(Texture.from(_buildDarkPanelCanvas(368, 166, 10)));
        this.optionsMenu.addChild(panelSprite);

        const gloss = new Graphics();
        gloss.roundRect(2, 2, 364, 36, 8).fill({ color: 0xffffff, alpha: 0.05 });
        this.optionsMenu.addChild(gloss);

        const border = new Graphics();
        border.roundRect(0, 0, 368, 166, 10).stroke({ color: 0x3a6090, width: 1, alpha: 0.7 });
        this.optionsMenu.addChild(border);

        const titleStyle = new TextStyle({
            fontFamily: "'Segoe UI', 'Trebuchet MS', Arial, sans-serif",
            fontSize: 12,
            fill: '#ffe8a0',
            fontWeight: '700',
        });
        const title = new Text({ text: 'OPCIONES  [A/D ajustar]  [X volver]', style: titleStyle });
        title.x = 12;
        title.y = 10;
        this.optionsMenu.addChild(title);

        const rowStyle = new TextStyle({
            fontFamily: "'Segoe UI', 'Trebuchet MS', Arial, sans-serif",
            fontSize: 12,
            fill: '#d0e8ff',
        });
        this.optionsRows = [];
        this.optionsRowHighlights = [];
        for (let i = 0; i < 3; i++) {
            const hl = new Graphics();
            hl.roundRect(8, 34 + i * 40, 352, 32, 5)
                .fill({ color: 0x1a6ec8, alpha: 0 });
            hl.visible = false;
            this.optionsRowHighlights.push(hl);
            this.optionsMenu.addChild(hl);

            const rowBg = new Graphics();
            rowBg.roundRect(10, 36 + i * 40, 348, 28, 5)
                .fill({ color: 0x112240, alpha: i % 2 === 0 ? 0.42 : 0.22 });
            this.optionsMenu.addChild(rowBg);

            const row = new Text({ text: '', style: rowStyle });
            row.x = 16;
            row.y = 44 + i * 40;
            this.optionsRows.push(row);
            this.optionsMenu.addChild(row);
        }

        this.root.addChild(this.optionsMenu);
    }

    private _buildConfirmMenu(): void {
        this.confirmMenu = new Container();
        this.confirmMenu.visible = false;
        this.confirmMenu.x = 88;
        this.confirmMenu.y = 102;

        const shadow = new Graphics();
        shadow.roundRect(4, 5, 304, 126, 10).fill({ color: 0x000000, alpha: 0.42 });
        this.confirmMenu.addChild(shadow);

        const panelSprite = new Sprite(Texture.from(_buildDarkPanelCanvas(304, 126, 10)));
        this.confirmMenu.addChild(panelSprite);

        const border = new Graphics();
        border.roundRect(0, 0, 304, 126, 10).stroke({ color: 0x4a80b8, width: 1, alpha: 0.75 });
        this.confirmMenu.addChild(border);

        const msgStyle = new TextStyle({
            fontFamily: "'Segoe UI', 'Trebuchet MS', Arial, sans-serif",
            fontSize: 12,
            fill: '#c8e4ff',
            wordWrap: true,
            wordWrapWidth: 278,
            lineHeight: 18,
        });
        this.confirmMessageText = new Text({ text: '', style: msgStyle });
        this.confirmMessageText.x = 14;
        this.confirmMessageText.y = 14;
        this.confirmMenu.addChild(this.confirmMessageText);

        const rowStyle = new TextStyle({
            fontFamily: "'Segoe UI', 'Trebuchet MS', Arial, sans-serif",
            fontSize: 12,
            fill: '#e0f0ff',
            fontWeight: '700',
        });
        this.confirmRows = [];
        this.confirmRowHighlights = [];
        for (let i = 0; i < 2; i++) {
            const hl = new Graphics();
            hl.roundRect(12 + i * 140, 80, 136, 30, 6)
                .fill({ color: 0x1a6ec8, alpha: 0 });
            hl.visible = false;
            this.confirmRowHighlights.push(hl);
            this.confirmMenu.addChild(hl);

            const rowBg = new Graphics();
            rowBg.roundRect(14 + i * 140, 82, 132, 26, 5)
                .fill({ color: 0x112240, alpha: 0.55 });
            this.confirmMenu.addChild(rowBg);

            const row = new Text({ text: '', style: rowStyle });
            row.x = 22 + i * 140;
            row.y = 88;
            this.confirmRows.push(row);
            this.confirmMenu.addChild(row);
        }

        this.root.addChild(this.confirmMenu);
    }

    private _refreshMainMenu(): void {
        for (let i = 0; i < MAIN_OPTIONS.length; i++) {
            const option = MAIN_OPTIONS[i];
            const selected = i === this.mainCursor;

            // Toggle selection highlight bar
            if (this.mainRowHighlights[i]) {
                this.mainRowHighlights[i].visible = selected;
                this.mainRowHighlights[i].clear();
                if (selected) {
                    this.mainRowHighlights[i]
                        .roundRect(8, 11 + i * 34, 352, 28, 5)
                        .fill({ color: 0x1a6ec8, alpha: 0.82 });
                }
            }

            this.mainRows[i].text = `  ${option.label}`;
            this.mainRows[i].style.fill = selected ? '#ffffff' : '#b8d8f8';
        }
        this.hintText.text = MAIN_OPTIONS[this.mainCursor].subtitle;
    }

    private _refreshSlotMenu(): void {
        const game = Game.getInstance();
        const slots = game.listSaveSlots(this.slotMode, 3);
        for (let i = 0; i < slots.length; i++) {
            const selected = i === this.slotCursor;
            const summary = slots[i];
            this.slotRows[i].text = this._formatSlotRow(summary, selected);
            this.slotRows[i].style.fill = selected ? '#ffffff' : '#b8d8f8';

            if (this.slotRowHighlights[i]) {
                this.slotRowHighlights[i].visible = selected;
                this.slotRowHighlights[i].clear();
                if (selected) {
                    this.slotRowHighlights[i]
                        .roundRect(8, 34 + i * 50, 408, 44, 6)
                        .fill({ color: 0x1a6ec8, alpha: 0.78 });
                }
            }
        }
        const actionName = this.slotAction === 'new_story'
            ? 'NUEVA PARTIDA'
            : this.slotAction === 'history_mode'
                ? 'HISTORY MODE'
                : 'CONTINUAR';
        this._setStatus(`Accion: ${actionName} | Modo: ${this.slotMode.toUpperCase()}`);
    }

    private _refreshOptionsMenu(): void {
        if (!this.optionsRows?.length) return;
        const game = Game.getInstance();
        const settings = game.getSettings();
        const volumePct = Math.round(settings.masterVolume * 100);
        const speedLabel = this._formatTextSpeed(settings.textSpeed);
        const values = [
            `VOLUMEN MAESTRO: ${volumePct}%`,
            `VELOCIDAD TEXTO: ${speedLabel}`,
            'VOLVER',
        ];

        for (let i = 0; i < this.optionsRows.length; i++) {
            const selected = i === this.optionsCursor;
            this.optionsRows[i].text = `  ${values[i]}`;
            this.optionsRows[i].style.fill = selected ? '#ffffff' : '#b8d8f8';

            if (this.optionsRowHighlights[i]) {
                this.optionsRowHighlights[i].visible = selected;
                this.optionsRowHighlights[i].clear();
                if (selected) {
                    this.optionsRowHighlights[i]
                        .roundRect(8, 34 + i * 40, 352, 32, 5)
                        .fill({ color: 0x1a6ec8, alpha: 0.78 });
                }
            }
        }
        this._setStatus('Configura experiencia visual y lectura.');
    }

    private _adjustOption(forward: boolean): void {
        const game = Game.getInstance();
        if (this.optionsCursor === 0) {
            game.adjustMasterVolume(forward ? 0.1 : -0.1);
            game.audio.playSFX('select');
            this._refreshOptionsMenu();
            return;
        }
        if (this.optionsCursor === 1) {
            game.cycleTextSpeed(forward);
            game.audio.playSFX('select');
            this._refreshOptionsMenu();
        }
    }

    private _formatTextSpeed(speed: TextSpeedSetting): string {
        if (speed === 'slow') return 'LENTO';
        if (speed === 'fast') return 'RAPIDO';
        return 'NORMAL';
    }

    private _formatSlotRow(summary: SaveSlotSummary, _selected: boolean): string {
        if (!summary.exists) {
            return `  SLOT ${summary.slot}:  [ VACIO ]`;
        }
        const mapName = summary.mapId.split('_').map((chunk) => chunk.charAt(0).toUpperCase() + chunk.slice(1)).join(' ');
        return `  SLOT ${summary.slot}:  ${summary.activeName} Nv.${summary.activeLevel}  |  Equipo ${summary.partySize}  |  $${summary.credits}  |  ${mapName}`;
    }

    private async _confirmSlotAction(): Promise<void> {
        const game = Game.getInstance();
        const slot = this.slotCursor + 1;
        const mode = this.slotMode;

        if (this.slotAction === 'continue') {
            const ok = game.loadProfile(slot, mode);
            if (!ok) {
                this._setStatus('Ese slot no tiene datos. Usa Nueva Partida.');
                game.audio.playSFX('deny');
                return;
            }
            game.audio.playSFX('confirm');
            await game.scenes.replace(new OverworldScene());
            return;
        }

        if (this.slotAction === 'new_story') {
            if (game.hasSaveSlot(slot, 'story')) {
                this._openConfirm(
                    `El Slot ${slot} (STORY) ya tiene partida.\nSe sobrescribira por completo.\nDeseas continuar?`,
                    { kind: 'overwrite_story', slot },
                );
                return;
            }
            game.startNewProfile(slot, 'story');
            game.audio.playSFX('confirm');
            await game.scenes.replace(new StoryIntroScene());
            return;
        }

        if (game.hasSaveSlot(slot, 'history')) {
            game.loadProfile(slot, 'history');
        } else {
            game.startNewProfile(slot, 'history');
        }
        game.audio.playSFX('confirm');
        await game.scenes.replace(new HistorySummaryScene());
    }

    private _deleteSelectedSlot(): void {
        const slot = this.slotCursor + 1;
        const mode = this.slotMode;
        this._openConfirm(
            `Borrar Slot ${slot} (${mode.toUpperCase()})?\nEsta accion no se puede deshacer.`,
            { kind: 'delete_slot', slot, mode },
        );
    }

    private _openConfirm(message: string, action: ConfirmAction): void {
        this.pendingConfirm = action;
        this.confirmOpen = true;
        this.confirmCursor = 1;
        this.confirmMenu.visible = true;
        this.confirmMessageText.text = message;
        this._refreshConfirmRows();
        Game.getInstance().audio.playSFX('deny');
    }

    private _closeConfirm(): void {
        this.confirmOpen = false;
        this.confirmMenu.visible = false;
        this.pendingConfirm = null;
        this.confirmCursor = 0;
    }

    private _refreshConfirmRows(): void {
        if (!this.confirmRows?.length) return;
        const labels = ['  SI', '  NO'];
        for (let i = 0; i < this.confirmRows.length; i++) {
            const selected = i === this.confirmCursor;
            this.confirmRows[i].text = labels[i];
            this.confirmRows[i].style.fill = selected ? '#ffffff' : '#b8d8f8';

            if (this.confirmRowHighlights[i]) {
                this.confirmRowHighlights[i].visible = selected;
                this.confirmRowHighlights[i].clear();
                if (selected) {
                    this.confirmRowHighlights[i]
                        .roundRect(12 + i * 140, 80, 136, 30, 6)
                        .fill({ color: 0x1a6ec8, alpha: 0.80 });
                }
            }
        }
    }

    private _updateConfirmInput(input: Game['input']): void {
        if (!this.confirmOpen) return;
        if (input.justPressed('ArrowLeft') || input.justPressed('KeyA')) {
            this.confirmCursor = 0;
            this._refreshConfirmRows();
            return;
        }
        if (input.justPressed('ArrowRight') || input.justPressed('KeyD')) {
            this.confirmCursor = 1;
            this._refreshConfirmRows();
            return;
        }
        if (input.justPressed('Escape') || input.justPressed('KeyX')) {
            this._closeConfirm();
            this._setStatus('Accion cancelada.');
            return;
        }
        if (input.justPressed('KeyZ') || input.justPressed('Enter')) {
            if (this.confirmCursor === 1) {
                this._closeConfirm();
                this._setStatus('Accion cancelada.');
                return;
            }
            void this._acceptConfirm();
        }
    }

    private async _acceptConfirm(): Promise<void> {
        const game = Game.getInstance();
        const action = this.pendingConfirm;
        this._closeConfirm();
        if (!action) return;

        if (action.kind === 'delete_slot') {
            const deleted = game.deleteSaveSlot(action.slot, action.mode);
            if (!deleted) {
                game.audio.playSFX('deny');
                this._setStatus(`Slot ${action.slot} (${action.mode.toUpperCase()}) ya estaba vacio.`);
                return;
            }
            game.audio.playSFX('confirm');
            this._setStatus(`Slot ${action.slot} (${action.mode.toUpperCase()}) eliminado.`);
            this._refreshSlotMenu();
            return;
        }

        game.startNewProfile(action.slot, 'story');
        game.audio.playSFX('confirm');
        await game.scenes.replace(new StoryIntroScene());
    }

    private _setStatus(text: string): void {
        if (!this.statusText) return;
        this.statusText.text = text;
    }

    // ── Pokemon Parade ────────────────────────────────────────────────────────

    private _buildPokemonParade(w: number, h: number): void {
        this.paradeContainer = new Container();
        this.paradeContainer.eventMode = 'none';
        this.paradeContainer.interactiveChildren = false;
        this.root.addChild(this.paradeContainer);

        this.paradeItems = [];
        // Stagger spawn so they don't all enter at the same time
        const COUNT = 9;
        for (let i = 0; i < COUNT; i++) {
            const item = _spawnParadeItem(w, h, true);
            // Spread them out horizontally at start
            item.x = (w / COUNT) * i + _lcgRand(item.seed + 7) * (w / COUNT);
            item.c.x = item.x;
            this.paradeContainer.addChild(item.c);
            this.paradeItems.push(item);
        }
    }

    private _tickPokemonParade(dt: number): void {
        if (!this.paradeContainer || !this.paradeItems.length) return;
        const w = this.app?.screen?.width ?? 480;
        const h = this.app?.screen?.height ?? 320;

        for (const item of this.paradeItems) {
            item.phase += item.phaseSpeed * dt;

            // Horizontal movement
            item.x += item.speedX * dt * (item.goingRight ? 1 : -1);

            // Vertical bob (sine wave)
            const bob = Math.sin(item.phase) * item.bobAmp;
            const sway = Math.cos(item.phase * 0.55) * item.sideAmp;

            item.c.x = item.x + sway;
            item.c.y = item.baseY + bob;

            // Flip sprite based on direction
            item.c.scale.x = item.goingRight ? Math.abs(item.c.scale.x) : -Math.abs(item.c.scale.x);

            // Respawn when off screen
            const offRight = item.goingRight && item.x > w + 80;
            const offLeft = !item.goingRight && item.x < -80;
            if (offRight || offLeft) {
                const fresh = _spawnParadeItem(w, h, false);
                // Remove old sprite, add new one
                this.paradeContainer.removeChild(item.c);
                item.c = fresh.c;
                item.x = fresh.x;
                item.baseY = fresh.baseY;
                item.speedX = fresh.speedX;
                item.goingRight = fresh.goingRight;
                item.phase = fresh.phase;
                item.phaseSpeed = fresh.phaseSpeed;
                item.bobAmp = fresh.bobAmp;
                item.sideAmp = fresh.sideAmp;
                item.seed = fresh.seed;
                this.paradeContainer.addChild(item.c);
            }
        }
    }
}

// ── Module-level canvas helpers ──────────────────────────────────────────────

function _buildTitleBgCanvas(width: number, height: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    // Night sky: very dark → deep navy → royal blue
    const sky = ctx.createLinearGradient(0, 0, 0, height * 0.56);
    sky.addColorStop(0, '#060d1a');
    sky.addColorStop(0.45, '#0c1e3a');
    sky.addColorStop(1, '#163560');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height * 0.56);

    // Ground: very dark forest → dark green
    const ground = ctx.createLinearGradient(0, height * 0.56, 0, height);
    ground.addColorStop(0, '#091408');
    ground.addColorStop(1, '#152e18');
    ctx.fillStyle = ground;
    ctx.fillRect(0, height * 0.56, width, height * 0.44);

    return canvas;
}

function _buildHorizonGlow(width: number, _height: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = 60;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    const g = ctx.createLinearGradient(0, 0, 0, 60);
    g.addColorStop(0, 'rgba(80, 160, 255, 0)');
    g.addColorStop(0.4, 'rgba(80, 160, 255, 0.12)');
    g.addColorStop(0.6, 'rgba(40, 100, 200, 0.08)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, 60);
    return canvas;
}

function _buildDarkPanelCanvas(width: number, height: number, radius: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    const r = radius;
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

    // Dark gradient: deep navy at top → slightly lighter at bottom
    const g = ctx.createLinearGradient(0, 0, 0, height);
    g.addColorStop(0, 'rgba(8, 18, 36, 0.96)');
    g.addColorStop(1, 'rgba(12, 26, 50, 0.94)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);

    return canvas;
}

// ── Pokemon Parade system ─────────────────────────────────────────────────────

interface ParadeItem {
    c: Container;
    x: number;
    baseY: number;
    speedX: number;
    goingRight: boolean;
    phase: number;
    phaseSpeed: number;
    bobAmp: number;
    sideAmp: number;
    seed: number;
}

// 12 archetypes: each tuple is [hexColor, cssColor, zone]
// zone 'ground'=walks below, 'sky'=floats above
const _PARADE_TYPES: Array<{ hex: number; css: string; zone: 'ground' | 'sky' }> = [
    { hex: 0xff88b8, css: '#ff88b8', zone: 'ground' }, // 0 round+ears  (Clefairy-ish)
    { hex: 0xe85818, css: '#e85818', zone: 'ground' }, // 1 biped+flame (Charmander-ish)
    { hex: 0x3a80e8, css: '#3a80e8', zone: 'ground' }, // 2 biped+shell (Squirtle-ish)
    { hex: 0x30c040, css: '#30c040', zone: 'ground' }, // 3 quad+bulb   (Bulbasaur-ish)
    { hex: 0xf5c022, css: '#f5c022', zone: 'ground' }, // 4 mouse+tail  (Pikachu-ish)
    { hex: 0x90a8e8, css: '#90a8e8', zone: 'sky'    }, // 5 bird+wings  (Pidgey-ish)
    { hex: 0xb030c8, css: '#b030c8', zone: 'ground' }, // 6 ghost round (Gengar-ish)
    { hex: 0x708060, css: '#708060', zone: 'ground' }, // 7 big round   (Snorlax-ish)
    { hex: 0xe03080, css: '#e03080', zone: 'sky'    }, // 8 slim biped  (Mewtwo-ish)
    { hex: 0x4020e8, css: '#4020e8', zone: 'sky'    }, // 9 dragon cute (Dragonite-ish)
    { hex: 0x20b8a0, css: '#20b8a0', zone: 'ground' }, // 10 frog squat (Poliwrath-ish)
    { hex: 0xd8a820, css: '#d8a820', zone: 'ground' }, // 11 horse long (Rapidash-ish)
];

/** Simple LCG pseudo-random: reproducible per seed, returns 0..1 */
function _lcgRand(seed: number): number {
    const s = (seed * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
}

/** Build one parade item. seeded=true spreads them across screen initially. */
function _spawnParadeItem(screenW: number, screenH: number, seeded: boolean): ParadeItem {
    // Use time-based seed for random variety each game load
    const seed = Math.floor(Math.random() * 0xffffff);
    const r1 = _lcgRand(seed);
    const r2 = _lcgRand(seed + 1);
    const r3 = _lcgRand(seed + 2);
    const r4 = _lcgRand(seed + 3);
    const r5 = _lcgRand(seed + 4);

    const typeIdx = Math.floor(r1 * _PARADE_TYPES.length);
    const pType = _PARADE_TYPES[typeIdx];
    const goingRight = r2 < 0.5;
    const scale = 0.85 + r3 * 1.15;  // 0.85 .. 2.0 → creates depth

    // Ground Pokemon: 58-78% height. Sky Pokemon: 10-28% height
    const groundY = screenH * (0.58 + r4 * 0.20);
    const skyY    = screenH * (0.10 + r4 * 0.18);
    const baseY   = pType.zone === 'sky' ? skyY : groundY;

    // Speed varies: small/fast vs large/slow
    const speedX = (28 + r5 * 48) / scale;  // faster when small

    // Start position: off the appropriate edge (or random if seeded)
    const startX = seeded
        ? -60 + r2 * (screenW + 120)
        : goingRight ? -70 : screenW + 70;

    // Build the silhouette sprite
    const size = Math.round(52 * scale);
    const tex = Texture.from(_buildSilhouetteCanvas(typeIdx, size));
    const spr = new Sprite(tex);
    spr.anchor.set(0.5, 1);
    spr.alpha = 0.52 + r3 * 0.25;  // 0.52..0.77

    // Wrap in container (for scale flip)
    const c = new Container();
    c.addChild(spr);
    c.scale.x = goingRight ? 1 : -1;
    c.x = startX;
    c.y = baseY;

    return {
        c,
        x: startX,
        baseY,
        speedX,
        goingRight,
        phase: r1 * Math.PI * 2,
        phaseSpeed: pType.zone === 'sky' ? (1.8 + r2 * 1.4) : (1.2 + r3 * 0.8),
        bobAmp: pType.zone === 'sky' ? (8 + r4 * 12) : (3 + r5 * 5),
        sideAmp: pType.zone === 'sky' ? (4 + r2 * 8) : 0,
        seed,
    };
}

/** Draw a Pokemon-archetype silhouette on a canvas of the given size */
function _buildSilhouetteCanvas(typeIdx: number, size: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    const t = _PARADE_TYPES[typeIdx % _PARADE_TYPES.length];
    ctx.fillStyle = t.css;
    ctx.strokeStyle = t.css;
    const s = size;

    // Helper — filled ellipse
    const ell = (cx: number, cy: number, rx: number, ry: number, rot = 0): void => {
        ctx.beginPath();
        ctx.ellipse(cx * s, cy * s, rx * s, ry * s, rot, 0, Math.PI * 2);
        ctx.fill();
    };
    // Helper — arc stroke (tail/wings)
    const arc = (cx: number, cy: number, r: number, a0: number, a1: number, w: number): void => {
        ctx.beginPath();
        ctx.arc(cx * s, cy * s, r * s, a0, a1);
        ctx.lineWidth = w * s;
        ctx.stroke();
    };

    switch (typeIdx % _PARADE_TYPES.length) {
        case 0: // Round+ears (Clefairy/Jigglypuff)
            ell(0.50, 0.65, 0.28, 0.22);          // body
            ell(0.50, 0.36, 0.25, 0.26);           // head
            ell(0.32, 0.12, 0.08, 0.14, -0.35);    // left ear
            ell(0.68, 0.12, 0.08, 0.14, 0.35);     // right ear
            ell(0.50, 0.08, 0.06, 0.06);            // curl
            break;

        case 1: // Upright biped+flame tail (Charmander)
            ell(0.44, 0.64, 0.17, 0.22, 0.15);    // body
            ell(0.44, 0.32, 0.20, 0.20);           // head
            ell(0.26, 0.60, 0.08, 0.12, 0.5);     // left arm
            ell(0.62, 0.60, 0.08, 0.12, -0.5);    // right arm
            arc(0.72, 0.74, 0.16, -Math.PI * 0.7, Math.PI * 0.05, 0.09); // tail curve
            ell(0.82, 0.48, 0.10, 0.10);           // flame
            ell(0.82, 0.42, 0.07, 0.08);           // flame tip
            break;

        case 2: // Biped+shell (Squirtle)
            ctx.fillStyle = _darkenCss(t.css, 0.72); // shell slightly darker
            ell(0.50, 0.60, 0.25, 0.20);           // shell
            ctx.fillStyle = t.css;
            ell(0.50, 0.55, 0.18, 0.16);           // belly
            ell(0.50, 0.28, 0.22, 0.22);           // head
            arc(0.70, 0.74, 0.12, -Math.PI * 0.5, Math.PI * 0.7, 0.08); // curly tail
            break;

        case 3: // Quadruped+bulb (Bulbasaur)
            ell(0.50, 0.68, 0.34, 0.22);           // body
            ell(0.50, 0.44, 0.22, 0.24);           // bulb (on back)
            ell(0.26, 0.46, 0.18, 0.18);           // head
            ell(0.22, 0.30, 0.06, 0.10, -0.3);    // ear
            break;

        case 4: // Mouse+lightning tail (Pikachu)
            ell(0.46, 0.62, 0.20, 0.18);           // body
            ell(0.46, 0.34, 0.20, 0.20);           // head
            ell(0.32, 0.14, 0.06, 0.15, -0.2);    // left ear
            ell(0.60, 0.14, 0.06, 0.15, 0.2);     // right ear
            // Lightning bolt tail — zigzag via 3 lines
            ctx.beginPath();
            ctx.moveTo(s * 0.66, s * 0.58);
            ctx.lineTo(s * 0.82, s * 0.44);
            ctx.lineTo(s * 0.72, s * 0.38);
            ctx.lineTo(s * 0.90, s * 0.24);
            ctx.lineWidth = s * 0.10;
            ctx.stroke();
            break;

        case 5: // Bird+wings (Pidgey/Swellow)
            ell(0.50, 0.55, 0.18, 0.22);           // body
            ell(0.50, 0.28, 0.14, 0.16);           // head
            ell(0.50, 0.22, 0.06, 0.05);           // beak-ish
            ell(0.22, 0.52, 0.22, 0.10, 0.35);    // left wing
            ell(0.78, 0.52, 0.22, 0.10, -0.35);   // right wing
            ell(0.50, 0.80, 0.06, 0.10);           // tail
            break;

        case 6: // Ghost+round (Gengar)
            ell(0.50, 0.50, 0.32, 0.34);           // big round body
            ell(0.32, 0.20, 0.09, 0.13, -0.3);    // left spike ear
            ell(0.68, 0.20, 0.09, 0.13, 0.3);     // right spike ear
            // wavy bottom — three lobe bumps
            ell(0.26, 0.78, 0.12, 0.09);
            ell(0.50, 0.82, 0.14, 0.10);
            ell(0.74, 0.78, 0.12, 0.09);
            break;

        case 7: // Big round (Snorlax)
            ell(0.50, 0.66, 0.38, 0.28);           // giant belly body
            ell(0.50, 0.32, 0.28, 0.26);           // large head
            ell(0.32, 0.20, 0.07, 0.07);           // left ear
            ell(0.68, 0.20, 0.07, 0.07);           // right ear
            ell(0.24, 0.76, 0.10, 0.08, 0.5);     // left arm nub
            ell(0.76, 0.76, 0.10, 0.08, -0.5);    // right arm nub
            break;

        case 8: // Tall slim biped+long tail (Mewtwo)
            ell(0.46, 0.62, 0.15, 0.26);           // torso
            ell(0.46, 0.28, 0.18, 0.18);           // head
            ell(0.26, 0.60, 0.08, 0.14, 0.4);     // left arm
            ell(0.66, 0.60, 0.08, 0.14, -0.4);    // right arm
            arc(0.72, 0.80, 0.20, -Math.PI * 0.7, Math.PI * 0.1, 0.08); // tail arc
            arc(0.76, 0.56, 0.10, Math.PI * 0.1, -Math.PI * 0.5, 0.07); // tail curl
            break;

        case 9: // Cute dragon (Dragonite/Togekiss-ish flying)
            ell(0.50, 0.56, 0.24, 0.26);           // round body
            ell(0.50, 0.26, 0.20, 0.20);           // head
            ell(0.32, 0.14, 0.06, 0.10, -0.3);    // left horn
            ell(0.68, 0.14, 0.06, 0.10, 0.3);     // right horn
            ell(0.18, 0.50, 0.18, 0.10, 0.5);     // left wing
            ell(0.82, 0.50, 0.18, 0.10, -0.5);    // right wing
            ell(0.72, 0.78, 0.07, 0.12, 0.3);     // tail
            break;

        case 10: // Frog squat (Poliwrath/Politoed-ish)
            ell(0.50, 0.58, 0.28, 0.26);           // round body
            ell(0.50, 0.28, 0.22, 0.22);           // head
            ell(0.24, 0.74, 0.12, 0.08, 0.5);     // left leg
            ell(0.76, 0.74, 0.12, 0.08, -0.5);    // right leg
            ell(0.24, 0.56, 0.08, 0.10, 0.3);     // left arm
            ell(0.76, 0.56, 0.08, 0.10, -0.3);    // right arm
            break;

        case 11: // Long horse (Rapidash/Ponyta-ish)
            ell(0.46, 0.60, 0.28, 0.18, 0.2);     // body
            ell(0.22, 0.36, 0.14, 0.18);           // head+neck
            ell(0.22, 0.18, 0.05, 0.10);           // ear
            ell(0.30, 0.18, 0.04, 0.09);           // ear 2
            // Legs
            ell(0.30, 0.80, 0.05, 0.12);
            ell(0.42, 0.82, 0.05, 0.12);
            ell(0.58, 0.80, 0.05, 0.12);
            ell(0.70, 0.78, 0.05, 0.12);
            // Mane/tail
            ell(0.72, 0.48, 0.08, 0.20, 0.5);
            break;
    }

    return canvas;
}

function _darkenCss(css: string, amount: number): string {
    // Parse hex or use darker blue as fallback
    const match = css.match(/^#([0-9a-f]{6})$/i);
    if (!match) return css;
    const n = parseInt(match[1], 16);
    const r = Math.round(((n >> 16) & 0xff) * amount);
    const g = Math.round(((n >> 8) & 0xff) * amount);
    const b = Math.round((n & 0xff) * amount);
    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}
