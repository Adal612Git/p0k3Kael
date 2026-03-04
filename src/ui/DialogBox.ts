import { Container, Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js';

// Modern sans-serif stack (Segoe UI on Windows, Trebuchet MS fallback)
const FONT_UI = "'Segoe UI', 'Trebuchet MS', Arial, sans-serif";

export class DialogBox {
    readonly container: Container;
    private readonly bg: Container;
    private readonly textField: Text;
    private _fullText: string = '';
    private displayedText: string = '';
    private charIndex: number = 0;
    private textTimer: number = 0;
    private speed: number = 0.03; // sec per char

    constructor(width: number, height: number) {
        this.container = new Container();
        this.container.visible = false;

        // ── Background panel ────────────────────────────────────────────
        this.bg = new Container();

        // Drop shadow
        const shadow = new Graphics();
        shadow.roundRect(4, 5, width, height, 10)
            .fill({ color: 0x000000, alpha: 0.32 });
        this.bg.addChild(shadow);

        // Main panel — light gradient via canvas texture
        const panelSprite = new Sprite(Texture.from(_buildPanelCanvas(width, height)));
        this.bg.addChild(panelSprite);

        // Top gloss
        const gloss = new Graphics();
        gloss.roundRect(2, 2, width - 4, Math.floor(height * 0.38), 8)
            .fill({ color: 0xffffff, alpha: 0.14 });
        this.bg.addChild(gloss);

        // Border — outer dark
        const border = new Graphics();
        border.roundRect(0, 0, width, height, 10)
            .stroke({ color: 0x1a3a5c, width: 2 });
        // Inner highlight
        border.roundRect(2, 2, width - 4, height - 4, 8)
            .stroke({ color: 0xffffff, width: 1, alpha: 0.22 });
        this.bg.addChild(border);

        this.container.addChild(this.bg);

        // ── Text ──────────────────────────────────────────────────────────
        const style = new TextStyle({
            fontFamily: FONT_UI,
            fontSize: 14,
            fill: '#1a2e44',
            wordWrap: true,
            wordWrapWidth: width - 36,
            lineHeight: 20,
            fontWeight: '600',
        });

        this.textField = new Text({ text: '', style });
        this.textField.x = 18;
        this.textField.y = 14;
        this.container.addChild(this.textField);
    }

    get fullText(): string {
        return this._fullText;
    }

    show(text: string): void {
        this._fullText = text;
        this.displayedText = '';
        this.charIndex = 0;
        this.textTimer = 0;
        this.container.visible = true;
        this.updateText();
    }

    /** Skip typewriter — reveal all text immediately */
    skipToEnd(): void {
        this.charIndex = this._fullText.length;
        this.updateText();
    }

    hide(): void {
        this.container.visible = false;
    }

    setCharDelay(secondsPerChar: number): void {
        this.speed = Math.max(0.005, Math.min(0.2, Number(secondsPerChar) || 0.03));
    }

    update(dt: number): void {
        if (!this.container.visible || this.charIndex >= this._fullText.length) return;

        this.textTimer += dt;
        if (this.textTimer >= this.speed) {
            this.textTimer = 0;
            this.charIndex++;
            this.updateText();
        }
    }

    isFinished(): boolean {
        return this.charIndex >= this._fullText.length;
    }

    private updateText(): void {
        this.displayedText = this._fullText.substring(0, this.charIndex);
        this.textField.text = this.displayedText;
    }
}

function _buildPanelCanvas(width: number, height: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    // Clip to rounded rect
    ctx.beginPath();
    const r = 10;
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

    // Gradient: warm white at top → cool light blue-white at bottom
    const g = ctx.createLinearGradient(0, 0, 0, height);
    g.addColorStop(0, 'rgba(250, 252, 255, 0.97)');
    g.addColorStop(1, 'rgba(228, 242, 255, 0.96)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);

    return canvas;
}
