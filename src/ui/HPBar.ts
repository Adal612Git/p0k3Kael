import { Container, Graphics } from 'pixi.js';

export class HPBar {
    readonly container: Container;
    private readonly bg: Graphics;
    private readonly fill: Graphics;
    private percent: number = 1;
    private targetPercent: number = 1;
    private w: number;
    private h: number;

    constructor(width: number, height: number) {
        this.w = width;
        this.h = height;
        this.container = new Container();

        // Background track — deep charcoal with subtle border
        this.bg = new Graphics();
        this.bg.roundRect(0, 0, width, height, 4)
            .fill(0x1a2533)
            .stroke({ color: 0x0c1420, width: 2 });
        // Inner shadow line at top
        this.bg.roundRect(2, 2, width - 4, 1, 0)
            .fill({ color: 0x000000, alpha: 0.35 });
        this.container.addChild(this.bg);

        this.fill = new Graphics();
        this.container.addChild(this.fill);
        this._redrawFill();
    }

    setPercent(p: number, immediate = false): void {
        this.targetPercent = Math.max(0, Math.min(1, p));
        if (immediate) {
            this.percent = this.targetPercent;
            this._redrawFill();
        }
    }

    update(dt: number): void {
        if (this.percent !== this.targetPercent) {
            const dir = this.targetPercent > this.percent ? 1 : -1;
            this.percent += dir * dt * 0.6;
            if ((dir > 0 && this.percent > this.targetPercent) || (dir < 0 && this.percent < this.targetPercent)) {
                this.percent = this.targetPercent;
            }
            this._redrawFill();
        }
    }

    private _redrawFill(): void {
        this.fill.clear();
        if (this.percent <= 0) return;

        // Vivid 3DS-era colors: bright green / amber / vivid red
        const color = this.percent > 0.5
            ? 0x1dd45e   // vivid green
            : (this.percent > 0.2 ? 0xffc200 : 0xf03c3c);  // amber or vivid red

        const fillW = Math.max(2, (this.w - 4) * this.percent);

        // Glow halo — slightly expanded at low alpha
        this.fill.roundRect(1, 1, fillW + 2, this.h - 2, 3)
            .fill({ color, alpha: 0.20 });

        // Main fill bar
        this.fill.roundRect(2, 2, fillW, this.h - 4, 2).fill(color);

        // Top gloss highlight — crisp white stripe on upper portion
        if (fillW > 4) {
            const hlH = Math.max(2, Math.floor((this.h - 4) * 0.42));
            this.fill.roundRect(2, 2, fillW, hlH, 2)
                .fill({ color: 0xffffff, alpha: 0.26 });
        }
    }
}
