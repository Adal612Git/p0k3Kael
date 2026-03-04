import { Assets, Container, Graphics, Sprite, Text, TextStyle, Texture, type Application } from 'pixi.js';
import type { Scene } from '../engine/SceneManager';
import { Game } from '../engine/Game';
import { OverworldScene } from './OverworldScene';
import { createNDSOverlay } from '../ui/NDSOverlay';

const PAGES: string[] = [
    [
        'PROLOGO',
        '',
        'La region Loto atraviesa una fase inestable.',
        'El flujo entre rutas, ruinas y santuario se fragmento',
        'tras anos de expediciones mal coordinadas.',
    ].join('\n'),
    [
        'Tu Rol',
        '',
        'Kael inicia como coordinador de campo y entrenador.',
        'Tu objetivo no es solo ganar batallas:',
        'debes estabilizar zonas, abrir accesos y cerrar la red.',
    ].join('\n'),
    [
        'Controles Base',
        '',
        'WASD/Flechas: mover | Shift: correr | Z: interactuar',
        'Enter: menu Start (Guardar/Opciones/Salir a titulo)',
        'TAB: equipo | 1-6: cambio rapido | Q: misiones activas',
    ].join('\n'),
    [
        'Lectura de Progreso',
        '',
        'Habla con NPCs del pueblo y la ruta inicial.',
        'Ellos explican sistemas clave que no viste antes.',
        '',
        'Presiona Z para comenzar.',
    ].join('\n'),
];

export class StoryIntroScene implements Scene {
    readonly root: Container;
    private pageText!: Text;
    private hintText!: Text;
    private page = 0;
    private starting = false;

    constructor() {
        this.root = new Container();
    }

    async onEnter(app: Application): Promise<void> {
        this.root.removeChildren();
        this.page = 0;
        this.starting = false;

        const W = app.screen.width;
        const H = app.screen.height;

        const bg = new Graphics();
        bg.rect(0, 0, W, H).fill(0x060f1b);
        bg.rect(0, 0, W, Math.floor(H * 0.43)).fill({ color: 0x113355, alpha: 0.9 });
        bg.rect(0, Math.floor(H * 0.43), W, Math.ceil(H * 0.57)).fill({ color: 0x205138, alpha: 0.84 });
        this.root.addChild(bg);

        const panel = new Graphics();
        panel.roundRect(26, 24, W - 52, H - 66, 10)
            .fill({ color: 0x091427, alpha: 0.94 })
            .stroke({ color: 0xd4e8ff, width: 1, alpha: 0.5 });
        this.root.addChild(panel);

        const titleStyle = new TextStyle({
            fontFamily: 'monospace',
            fontSize: 13,
            fill: '#fff2c6',
            fontWeight: 'bold',
        });
        const title = new Text({ text: 'INICIO DE HISTORIA', style: titleStyle });
        title.x = 38;
        title.y = 34;
        this.root.addChild(title);

        this._buildStoryVisuals(W, H);

        const pageStyle = new TextStyle({
            fontFamily: 'monospace',
            fontSize: 11,
            fill: '#deeeff',
            lineHeight: 16,
            wordWrap: true,
            wordWrapWidth: W - 84,
        });
        this.pageText = new Text({ text: '', style: pageStyle });
        this.pageText.x = 38;
        this.pageText.y = 60;
        this.root.addChild(this.pageText);

        const hintStyle = new TextStyle({
            fontFamily: 'monospace',
            fontSize: 10,
            fill: '#a2c6e9',
        });
        this.hintText = new Text({ text: '', style: hintStyle });
        this.hintText.x = 38;
        this.hintText.y = H - 32;
        this.root.addChild(this.hintText);

        const fx = createNDSOverlay(W, H, {
            tintColor: 0x9fd8ff,
            tintAlpha: 0.055,
            scanlineAlpha: 0.08,
            vignetteAlpha: 0.4,
            frameColor: 0xd5eaff,
        });
        this.root.addChild(fx);

        this._refresh();
        Game.getInstance().audio.playBGM('cinematic');
    }

    update(_dt: number): void {
        if (this.starting) return;
        const input = Game.getInstance().input;
        if (input.justPressed('KeyX') || input.justPressed('Escape')) {
            void this._startGame();
            return;
        }
        if (input.justPressed('KeyZ') || input.justPressed('Enter')) {
            if (this.page < PAGES.length - 1) {
                this.page += 1;
                this._refresh();
                return;
            }
            void this._startGame();
        }
    }

    onExit(): void {
        // Smooth transition into overworld.
    }

    private _refresh(): void {
        this.pageText.text = PAGES[this.page];
        this.hintText.text = this.page < PAGES.length - 1
            ? `[Z] siguiente  [X] omitir (${this.page + 1}/${PAGES.length})`
            : '[Z] comenzar  [X] omitir';
    }

    private async _startGame(): Promise<void> {
        if (this.starting) return;
        this.starting = true;
        Game.getInstance().audio.playSFX('confirm');
        await Game.getInstance().scenes.replace(new OverworldScene());
    }

    private _buildStoryVisuals(width: number, height: number): void {
        const layer = new Container();

        const leftTex = this._pickTexture('trainer_player_hilbert');
        if (leftTex) {
            const left = new Sprite(leftTex);
            left.anchor.set(0.5, 1);
            left.scale.set(1.8);
            left.x = 78;
            left.y = height - 58;
            left.alpha = 0.85;
            layer.addChild(left);
        }

        const rightTex = this._pickTexture('trainer_enemy_cheren');
        if (rightTex) {
            const right = new Sprite(rightTex);
            right.anchor.set(0.5, 1);
            right.scale.set(1.7);
            right.x = width - 72;
            right.y = height - 62;
            right.alpha = 0.82;
            layer.addChild(right);
        }

        const glow = new Graphics();
        glow.circle(76, height - 110, 44).fill({ color: 0x8ec2ff, alpha: 0.11 });
        glow.circle(width - 74, height - 110, 42).fill({ color: 0xffd3a0, alpha: 0.1 });
        layer.addChild(glow);

        this.root.addChild(layer);
    }

    private _pickTexture(alias: string): Texture | null {
        try {
            const tex = Assets.get(alias);
            return tex instanceof Texture ? tex : null;
        } catch {
            return null;
        }
    }
}
