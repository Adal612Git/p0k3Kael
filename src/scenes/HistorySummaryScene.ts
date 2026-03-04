import { Container, Graphics, Text, TextStyle, type Application } from 'pixi.js';
import type { Scene } from '../engine/SceneManager';
import { Game } from '../engine/Game';
import { OverworldScene } from './OverworldScene';
import { createNDSOverlay } from '../ui/NDSOverlay';

const PAGES: string[] = [
    [
        'HISTORY MODE',
        '',
        'Han pasado varias jornadas desde el inicio de la aventura.',
        'Kael ya supero las rutas base, enfrento rivales clave',
        'y aseguro el acceso al Canon Norte.',
    ].join('\n'),
    [
        'Situacion Actual',
        '',
        '- Equipo con experiencia previa.',
        '- Recursos tacticos disponibles.',
        '- Rumbo activo: Ruta de Ruinas.',
        '',
        'Objetivo: abrir el Santuario y escalar a la Cumbre Final.',
    ].join('\n'),
    [
        'Controles Recomendados',
        '',
        'TAB: equipo | Enter: menu Start | Q: misiones',
        'V/B: curacion rapida | Shift: correr',
        '',
        'Presiona Z para comenzar en Ruinas.',
    ].join('\n'),
];

export class HistorySummaryScene implements Scene {
    readonly root: Container;
    private pageText!: Text;
    private hintText!: Text;
    private page = 0;
    private transitioning = false;

    constructor() {
        this.root = new Container();
    }

    async onEnter(app: Application): Promise<void> {
        this.root.removeChildren();
        this.page = 0;
        this.transitioning = false;

        const W = app.screen.width;
        const H = app.screen.height;

        const bg = new Graphics();
        bg.rect(0, 0, W, H).fill(0x070f1a);
        bg.rect(0, 0, W, Math.floor(H * 0.4)).fill({ color: 0x153153, alpha: 0.9 });
        bg.rect(0, Math.floor(H * 0.4), W, Math.ceil(H * 0.6)).fill({ color: 0x4f3a26, alpha: 0.82 });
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
        const title = new Text({ text: 'RESUMEN DE HISTORIA', style: titleStyle });
        title.x = 38;
        title.y = 34;
        this.root.addChild(title);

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
        if (this.transitioning) return;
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
        // Keep BGM transition smooth.
    }

    private _refresh(): void {
        this.pageText.text = PAGES[this.page];
        this.hintText.text = this.page < PAGES.length - 1
            ? `[Z] siguiente  [X] omitir (${this.page + 1}/${PAGES.length})`
            : '[Z] comenzar  [X] omitir';
    }

    private async _startGame(): Promise<void> {
        if (this.transitioning) return;
        this.transitioning = true;
        Game.getInstance().audio.playSFX('confirm');
        await Game.getInstance().scenes.replace(new OverworldScene());
    }
}
