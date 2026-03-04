import { Container, Graphics, Text, TextStyle, type Application } from 'pixi.js';
import type { Scene } from '../engine/SceneManager';
import { Game } from '../engine/Game';
import { createNDSOverlay } from '../ui/NDSOverlay';

const DISCLAIMER_TEXT = 'ESTE JUEGO FUE CREADO POR RICARDO ROMERO CON EL UNICO FIN DE ENTRENERSE A SI MISMO, NO ESTA AUTORIZADO BAJO NINGUN CONCEPTO QUE NADIE JUEGE O LUCRE CON EL JUEGO DE NINGUNA MANERA, TODAS Y CADA UNA DE LAS CREATURAS, TEMATICAS, Y TODO  LO QUE TENGA QUE VER CON POKEMON ES MERAMENTE DE NINTENDO, NO PRETENDO DE NINGUNA FORMA QUE NADIE MAS QUE YO MISMO PUEDA USAR ESTE SISTEMA DADO QUE LO HICE CON MIS CONOCIMIENTOS DE INGENIERIA Y LO HAGO CON EL UNICO FIN DE PASAR UN RATO AGRADABLE, CUALQUIER OTRO USO QUE ALGUIEN MAS QUE NO SEA YO, INDEPENDIENTE DEL QUE SEA, LE DE, ESTA MAL E INCURRE EN RIESGOS LEGALES CONTRA NINTENDO, BAJO SU PROPIO RIESGO';

export class LegalDisclaimerScene implements Scene {
    readonly root: Container;
    private pageText!: Text;
    private hintText!: Text;
    private pages: string[] = [];
    private page = 0;
    private exiting = false;

    constructor() {
        this.root = new Container();
        this.pages = splitByWords(DISCLAIMER_TEXT, 280);
    }

    async onEnter(app: Application): Promise<void> {
        this.root.removeChildren();
        this.page = 0;
        this.exiting = false;

        const W = app.screen.width;
        const H = app.screen.height;

        const bg = new Graphics();
        bg.rect(0, 0, W, H).fill(0x070f1a);
        bg.rect(0, 0, W, Math.floor(H * 0.46)).fill({ color: 0x2f1b4b, alpha: 0.9 });
        bg.rect(0, Math.floor(H * 0.46), W, Math.ceil(H * 0.54)).fill({ color: 0x3f2b17, alpha: 0.85 });
        this.root.addChild(bg);

        const panel = new Graphics();
        panel.roundRect(22, 20, W - 44, H - 56, 10)
            .fill({ color: 0x091325, alpha: 0.95 })
            .stroke({ color: 0xe2edff, width: 1, alpha: 0.52 });
        this.root.addChild(panel);

        const titleStyle = new TextStyle({
            fontFamily: 'monospace',
            fontSize: 13,
            fill: '#ffeebf',
            fontWeight: 'bold',
        });
        const title = new Text({ text: 'AVISO LEGAL', style: titleStyle });
        title.x = 34;
        title.y = 30;
        this.root.addChild(title);

        const bodyStyle = new TextStyle({
            fontFamily: 'monospace',
            fontSize: 10,
            fill: '#deeeff',
            wordWrap: true,
            wordWrapWidth: W - 70,
            lineHeight: 15,
        });
        this.pageText = new Text({ text: '', style: bodyStyle });
        this.pageText.x = 34;
        this.pageText.y = 54;
        this.root.addChild(this.pageText);

        const hintStyle = new TextStyle({
            fontFamily: 'monospace',
            fontSize: 10,
            fill: '#9fc1df',
        });
        this.hintText = new Text({ text: '', style: hintStyle });
        this.hintText.x = 34;
        this.hintText.y = H - 28;
        this.root.addChild(this.hintText);

        const fx = createNDSOverlay(W, H, {
            tintColor: 0x9dd3ff,
            tintAlpha: 0.05,
            scanlineAlpha: 0.08,
            vignetteAlpha: 0.42,
            frameColor: 0xd9ebff,
        });
        this.root.addChild(fx);

        this._refresh();
        Game.getInstance().audio.playBGM('menu');
    }

    update(_dt: number): void {
        if (this.exiting) return;
        const input = Game.getInstance().input;
        if (input.justPressed('KeyZ') || input.justPressed('Enter')) {
            if (this.page < this.pages.length - 1) {
                this.page += 1;
                this._refresh();
                return;
            }
            void this._goToTitle();
            return;
        }
        if (input.justPressed('KeyX') || input.justPressed('Escape')) {
            void this._goToTitle();
        }
    }

    onExit(): void {
        // Smooth transition into title.
    }

    private _refresh(): void {
        const pageText = this.pages[this.page] ?? this.pages[0] ?? '';
        this.pageText.text = pageText;
        this.hintText.text = this.page < this.pages.length - 1
            ? `[Z] siguiente (${this.page + 1}/${this.pages.length})`
            : '[Z] continuar al titulo';
    }

    private async _goToTitle(): Promise<void> {
        if (this.exiting) return;
        this.exiting = true;
        Game.getInstance().audio.playSFX('confirm');
        const mod = await import('./TitleScene');
        await Game.getInstance().scenes.replace(new mod.TitleScene());
    }
}

function splitByWords(text: string, maxChars: number): string[] {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (clean.length <= maxChars) return [clean];

    const out: string[] = [];
    const words = clean.split(' ');
    let current = '';

    for (const word of words) {
        const next = current.length > 0 ? `${current} ${word}` : word;
        if (next.length > maxChars && current.length > 0) {
            out.push(current);
            current = word;
        } else {
            current = next;
        }
    }
    if (current.length > 0) out.push(current);
    return out;
}
