import type { Container } from 'pixi.js';

/**
 * Camera — follows a target container with smooth lerp.
 * viewWidth/viewHeight should match the PixiJS renderer size (480 x 320).
 */
export class Camera {
    viewWidth: number;
    viewHeight: number;

    /** How fast the camera catches up to the target (0..1) */
    lerpFactor: number = 0.12;

    private _x: number = 0;
    private _y: number = 0;

    constructor(viewWidth: number, viewHeight: number) {
        this.viewWidth = viewWidth;
        this.viewHeight = viewHeight;
    }

    /**
     * Call once per frame.
     * @param world   The world Container whose position will be offset.
     * @param targetX Target center X in world space.
     * @param targetY Target center Y in world space.
     * @param worldW  World width  in pixels (for clamping).
     * @param worldH  World height in pixels (for clamping).
     */
    follow(
        world: Container,
        targetX: number,
        targetY: number,
        worldW: number,
        worldH: number,
    ): void {
        const destX = targetX - this.viewWidth / 2;
        const destY = targetY - this.viewHeight / 2;

        // Lerp
        this._x += (destX - this._x) * this.lerpFactor;
        this._y += (destY - this._y) * this.lerpFactor;

        // Clamp to world bounds
        this._x = Math.max(0, Math.min(this._x, worldW - this.viewWidth));
        this._y = Math.max(0, Math.min(this._y, worldH - this.viewHeight));

        world.x = -Math.round(this._x);
        world.y = -Math.round(this._y);
    }

    /** Snap the camera immediately to a position (e.g. on scene enter) */
    snapTo(world: Container, targetX: number, targetY: number, worldW: number, worldH: number): void {
        this._x = Math.max(0, Math.min(targetX - this.viewWidth / 2, worldW - this.viewWidth));
        this._y = Math.max(0, Math.min(targetY - this.viewHeight / 2, worldH - this.viewHeight));
        world.x = -Math.round(this._x);
        world.y = -Math.round(this._y);
    }
}
