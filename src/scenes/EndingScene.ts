import { Container, Graphics, Text, TextStyle, type Application } from 'pixi.js';
import type { Scene } from '../engine/SceneManager';
import { Game } from '../engine/Game';
import { getBaseData } from '../data/pokedex';
import { createNDSOverlay } from '../ui/NDSOverlay';

const PAGES = [
    [
        'OPERACION COMPLETADA',
        '',
        'La Cumbre Final fue asegurada.',
        'El registro estrategico queda cerrado a tu favor.',
    ].join('\n'),
    [
        'Reconocimiento',
        '',
        'Kael consolido la red de rutas, ruinas y santuario.',
        'La region queda estable bajo tu supervision.',
    ].join('\n'),
    [
        'Gracias por jugar',
        '',
        'POKEMON MEGA - La Leyenda de Kael Voss',
        '',
        'Presiona Z para volver al titulo.',
    ].join('\n'),
];

export class EndingScene implements Scene {
    readonly root: Container;
    private pageText!: Text;
    private hintText!: Text;
    private page = 0;
    private exiting = false;

    constructor() {
        this.root = new Container();
    }

    async onEnter(app: Application): Promise<void> {
        this.root.removeChildren();
        this.page = 0;
        this.exiting = false;

        const W = app.screen.width;
        const H = app.screen.height;

        const bg = new Graphics();
        bg.rect(0, 0, W, H).fill(0x060b14);
        bg.rect(0, 0, W, Math.floor(H * 0.5)).fill({ color: 0x19345b, alpha: 0.88 });
        bg.rect(0, Math.floor(H * 0.5), W, Math.ceil(H * 0.5)).fill({ color: 0x543924, alpha: 0.84 });
        this.root.addChild(bg);

        const panel = new Graphics();
        panel.roundRect(28, 26, W - 56, H - 62, 10)
            .fill({ color: 0x091223, alpha: 0.94 })
            .stroke({ color: 0xd4e8ff, width: 1, alpha: 0.48 });
        this.root.addChild(panel);

        const titleStyle = new TextStyle({
            fontFamily: 'monospace',
            fontSize: 13,
            fill: '#ffecc3',
            fontWeight: 'bold',
        });
        const title = new Text({ text: 'ENDING', style: titleStyle });
        title.x = 40;
        title.y = 36;
        this.root.addChild(title);

        const pageStyle = new TextStyle({
            fontFamily: 'monospace',
            fontSize: 11,
            fill: '#dfedff',
            lineHeight: 16,
            wordWrap: true,
            wordWrapWidth: W - 90,
        });
        this.pageText = new Text({ text: '', style: pageStyle });
        this.pageText.x = 40;
        this.pageText.y = 64;
        this.root.addChild(this.pageText);

        const hintStyle = new TextStyle({
            fontFamily: 'monospace',
            fontSize: 10,
            fill: '#9ec4e9',
        });
        this.hintText = new Text({ text: '', style: hintStyle });
        this.hintText.x = 40;
        this.hintText.y = H - 32;
        this.root.addChild(this.hintText);

        const game = Game.getInstance();
        const lead = game.getActivePartyPokemon();
        const leadName = getBaseData(lead.pokeId).name;
        const badge = new Text({
            text: `Lider final: ${leadName} Nv.${lead.level}  |  Creditos: $${game.getCredits()}`,
            style: hintStyle,
        });
        badge.x = 40;
        badge.y = H - 48;
        this.root.addChild(badge);

        const fx = createNDSOverlay(W, H, {
            tintColor: 0xa2d6ff,
            tintAlpha: 0.05,
            scanlineAlpha: 0.08,
            vignetteAlpha: 0.42,
            frameColor: 0xd7ecff,
        });
        this.root.addChild(fx);

        this._refresh();
        game.audio.playBGM('cinematic');
    }

    update(_dt: number): void {
        if (this.exiting) return;
        const input = Game.getInstance().input;
        if (input.justPressed('KeyX') || input.justPressed('Escape')) {
            void this._exitToTitle();
            return;
        }
        if (input.justPressed('KeyZ') || input.justPressed('Enter')) {
            if (this.page < PAGES.length - 1) {
                this.page += 1;
                this._refresh();
                return;
            }
            void this._exitToTitle();
        }
    }

    onExit(): void {
        // Keep audio transition smooth to title scene.
    }

    private _refresh(): void {
        this.pageText.text = PAGES[this.page];
        this.hintText.text = this.page < PAGES.length - 1
            ? `[Z] siguiente  [X] omitir (${this.page + 1}/${PAGES.length})`
            : '[Z] volver al titulo';
    }

    private async _exitToTitle(): Promise<void> {
        if (this.exiting) return;
        this.exiting = true;
        const game = Game.getInstance();
        game.saveNow();
        game.audio.playSFX('confirm');
        const mod = await import('./TitleScene');
        await game.scenes.replace(new mod.TitleScene());
    }
}
