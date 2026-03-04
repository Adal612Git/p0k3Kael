import { Container, Sprite, Texture } from 'pixi.js';

export interface NDSOverlayOptions {
    tintColor?: number;
    tintAlpha?: number;
    /** @deprecated No longer renders scanlines — kept for API compatibility */
    scanlineAlpha?: number;
    vignetteAlpha?: number;
    /** @deprecated Frame removed for modern look — kept for API compatibility */
    frameColor?: number;
}

/**
 * Modern ambient screen overlay (3DS/HD era):
 * - Warm center bloom (subtle)
 * - Soft vignette (edges only, much gentler than before)
 * No scanlines, no LCD frame.
 */
export function createNDSOverlay(
    width: number,
    height: number,
    options: NDSOverlayOptions = {},
): Container {
    // Scale down old vignette values — old defaults were 0.34-0.45, modern target is ~0.15
    const rawVignette = options.vignetteAlpha ?? 0.36;
    const vignetteAlpha = Math.min(0.22, rawVignette * 0.48);

    const root = new Container();
    root.eventMode = 'none';
    root.interactiveChildren = false;

    // Warm ambient center bloom
    const bloom = new Sprite(Texture.from(_buildBloomCanvas(width, height)));
    root.addChild(bloom);

    // Soft vignette (only darkens edges)
    const vignette = new Sprite(Texture.from(_buildVignetteCanvas(width, height, vignetteAlpha)));
    root.addChild(vignette);

    return root;
}

function _buildBloomCanvas(width: number, height: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    // Subtle warm white glow at center-upper area
    const gx = width * 0.5;
    const gy = height * 0.42;
    const r0 = Math.min(width, height) * 0.06;
    const r1 = Math.min(width, height) * 0.72;
    const g = ctx.createRadialGradient(gx, gy, r0, gx, gy, r1);
    g.addColorStop(0, 'rgba(255, 252, 235, 0.10)');
    g.addColorStop(0.28, 'rgba(240, 248, 255, 0.05)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');

    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    return canvas;
}

function _buildVignetteCanvas(width: number, height: number, alpha: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    const radius = Math.max(width, height) * 0.84;
    const g = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        Math.min(width, height) * 0.24,
        width * 0.5,
        height * 0.5,
        radius,
    );
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(0,0,0,${alpha})`);

    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    return canvas;
}
