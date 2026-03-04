type Key = string;

/**
 * InputManager - keyboard + gamepad singleton.
 * Call update() once per frame (done by Game).
 *
 * Usage:
 *   if (input.justPressed('KeyZ')) { ... }
 *   if (input.isDown('ArrowLeft')) { ... }
 */
export class InputManager {
    private _pressed = new Set<Key>();
    private _held = new Set<Key>();
    private _released = new Set<Key>();
    private _pendingPressed = new Set<Key>();
    private _pendingReleased = new Set<Key>();

    // Gamepad axis deadzone
    private readonly DEADZONE = 0.30;
    private readonly AXIS_DOMINANCE_EPSILON = 0.10;
    // Gamepad-derived synthetic keys
    private _gpHeld = new Set<Key>();
    private _gpPressed = new Set<Key>();
    private _gpReleased = new Set<Key>();
    private _gpPrev = new Set<Key>();
    private _gpAxisX = 0;
    private _gpAxisY = 0;
    private _lastDirectionKey: Key = 'ArrowDown';

    constructor() {
        window.addEventListener('keydown', (e) => {
            if (!e.repeat) this._pendingPressed.add(e.code);
            this._held.add(e.code);
            this._captureDirectionKey(e.code);
        });
        window.addEventListener('keyup', (e) => {
            this._held.delete(e.code);
            this._pendingReleased.add(e.code);
        });
    }

    /** Call once per render frame */
    update(): void {
        this._pressed = new Set(this._pendingPressed);
        this._released = new Set(this._pendingReleased);
        this._pendingPressed.clear();
        this._pendingReleased.clear();
        this._readGamepad();
    }

    /** True only on the first frame a key is pressed */
    justPressed(key: Key): boolean {
        return this._pressed.has(key) || this._gpPressed.has(key);
    }

    /** True while a key is held down */
    isDown(key: Key): boolean {
        return this._held.has(key) || this._gpHeld.has(key);
    }

    /** True only on the first frame a key is released */
    justReleased(key: Key): boolean {
        return this._released.has(key) || this._gpReleased.has(key);
    }

    /** Convenience: returns {x, y} movement vector from arrow/WASD */
    get moveVector(): { x: number; y: number } {
        let x = 0;
        let y = 0;
        if (this.isDown('ArrowLeft') || this.isDown('KeyA')) x -= 1;
        if (this.isDown('ArrowRight') || this.isDown('KeyD')) x += 1;
        if (this.isDown('ArrowUp') || this.isDown('KeyW')) y -= 1;
        if (this.isDown('ArrowDown') || this.isDown('KeyS')) y += 1;
        return { x, y };
    }

    /**
     * 4-direction movement intent (cardinal only).
     * If both axes are pressed, prefer the last direction key the player hit.
     */
    get moveVector4(): { x: number; y: number } {
        const mv = this.moveVector;
        if (mv.x !== 0 && mv.y !== 0) {
            // If analog stick contributes both axes, prefer dominant axis magnitude.
            const absGpX = Math.abs(this._gpAxisX);
            const absGpY = Math.abs(this._gpAxisY);
            if (absGpX > this.DEADZONE || absGpY > this.DEADZONE) {
                if (absGpX > absGpY + this.AXIS_DOMINANCE_EPSILON) return { x: mv.x, y: 0 };
                if (absGpY > absGpX + this.AXIS_DOMINANCE_EPSILON) return { x: 0, y: mv.y };
            }
            if (this._lastDirectionKey === 'ArrowUp' || this._lastDirectionKey === 'ArrowDown' || this._lastDirectionKey === 'KeyW' || this._lastDirectionKey === 'KeyS') {
                return { x: 0, y: mv.y };
            }
            return { x: mv.x, y: 0 };
        }
        return mv;
    }

    private _readGamepad(): void {
        const nextHeld = new Set<Key>();
        const pads = navigator.getGamepads?.() ?? [];
        this._gpAxisX = 0;
        this._gpAxisY = 0;
        for (const pad of pads) {
            if (!pad) continue;
            // D-pad / left stick -> arrows
            const ax = pad.axes[0] ?? 0;
            const ay = pad.axes[1] ?? 0;
            if (Math.abs(ax) > Math.abs(this._gpAxisX)) this._gpAxisX = ax;
            if (Math.abs(ay) > Math.abs(this._gpAxisY)) this._gpAxisY = ay;
            if (ax < -this.DEADZONE) nextHeld.add('ArrowLeft');
            if (ax > this.DEADZONE) nextHeld.add('ArrowRight');
            if (ay < -this.DEADZONE) nextHeld.add('ArrowUp');
            if (ay > this.DEADZONE) nextHeld.add('ArrowDown');
            // Button 0 (A/Cross) -> Z (confirm)
            if (pad.buttons[0]?.pressed) nextHeld.add('KeyZ');
            // Button 1 (B/Circle) -> X (cancel)
            if (pad.buttons[1]?.pressed) nextHeld.add('KeyX');
            // Start
            if (pad.buttons[9]?.pressed) nextHeld.add('Enter');
        }

        this._gpPressed.clear();
        this._gpReleased.clear();

        for (const key of nextHeld) {
            if (!this._gpPrev.has(key)) {
                this._gpPressed.add(key);
                this._captureDirectionKey(key);
            }
        }
        for (const key of this._gpPrev) {
            if (!nextHeld.has(key)) this._gpReleased.add(key);
        }

        this._gpHeld = nextHeld;
        this._gpPrev = new Set(nextHeld);
    }

    private _captureDirectionKey(code: Key): void {
        if (
            code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight' ||
            code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD'
        ) {
            this._lastDirectionKey = code;
        }
    }
}
