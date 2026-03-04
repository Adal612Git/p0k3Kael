import { Assets, Container, Graphics, Rectangle, Sprite, Texture } from 'pixi.js';
import { Game } from '../engine/Game';
import type { Rect } from '../engine/Collision';
import { resolveCollision } from '../engine/Collision';
import { AssetLoader } from '../engine/AssetLoader';

export type Direction = 'up' | 'down' | 'left' | 'right';

const WALK_SPEED = 80;  // px/sec
const RUN_SPEED = 112;  // px/sec
const TILE_SIZE = 16;
const FRAME_W = 16;  // spritesheet frame width
const FRAME_H = 24;  // spritesheet frame height
const WALK_FRAME_SECONDS = 0.10;
const RUN_FRAME_SECONDS = 0.075;
const WALK_FRAME_COUNT = 4;
const WALK_FRAME_ORDER = [0, 1, 2, 3] as const;
const WALK_ACCEL = 1450;
const WALK_DECEL = 2200;
const MIN_VELOCITY = 3;

const DIRECTION_ROW: Record<Direction, number> = {
    down: 0,
    left: 1,
    right: 2,
    up: 3,
};

/**
 * Player (Kael) — handles movement, animation, tile-based interaction trigger.
 */
export class Player {
    readonly container: Container;
    private readonly sprite: Sprite;
    private readonly frames: Record<Direction, Texture[]>;
    private animTimer = 0;
    private animFrame = 0;
    private running = false;
    facing: Direction = 'down';
    x: number;
    y: number;

    /** Whether the player is currently in dialogue or menu (blocks movement) */
    locked = false;

    /** Called when player presses Z near an NPC — passes NPC id */
    onInteract?: (npcId: string) => void;

    private stepTimer = 0;
    private velocityX = 0;
    private velocityY = 0;

    constructor(startX: number, startY: number) {
        this.x = startX;
        this.y = startY;
        this.container = new Container();

        this.frames = this._buildFramesFromAssets();
        this.sprite = new Sprite(this.frames.down[0]);
        this.sprite.roundPixels = true;

        const shadow = new Graphics();
        shadow.ellipse(FRAME_W * 0.5, FRAME_H - 2, 5, 2.4).fill({ color: 0x000000, alpha: 0.3 });

        this.container.addChild(shadow);
        this.container.addChild(this.sprite);
        this._syncPosition();
    }

    get bounds(): Rect {
        return { x: this.x, y: this.y + FRAME_H - TILE_SIZE, w: TILE_SIZE, h: TILE_SIZE };
    }

    update(dt: number, solids: Rect[]): void {
        if (this.locked) {
            this.velocityX = 0;
            this.velocityY = 0;
            return;
        }

        const game = Game.getInstance();
        const input = game.input;
        const mv = input.moveVector4;
        this.running = input.isDown('ShiftLeft') || input.isDown('ShiftRight');
        const speed = this.running ? RUN_SPEED : WALK_SPEED;
        const frameSeconds = this.running ? RUN_FRAME_SECONDS : WALK_FRAME_SECONDS;
        const dtSafe = Math.max(0, Math.min(dt, 1 / 24));

        const targetVx = mv.x * speed;
        const targetVy = mv.y * speed;
        const ax = (mv.x !== 0 ? WALK_ACCEL : WALK_DECEL) * dtSafe;
        const ay = (mv.y !== 0 ? WALK_ACCEL : WALK_DECEL) * dtSafe;
        this.velocityX = this._approach(this.velocityX, targetVx, ax);
        this.velocityY = this._approach(this.velocityY, targetVy, ay);
        if (mv.x !== 0) this.velocityY = 0;
        if (mv.y !== 0) this.velocityX = 0;
        if (Math.abs(this.velocityX) < MIN_VELOCITY) this.velocityX = 0;
        if (Math.abs(this.velocityY) < MIN_VELOCITY) this.velocityY = 0;

        const dx = this.velocityX * dtSafe;
        const dy = this.velocityY * dtSafe;
        const moving = Math.abs(this.velocityX) > 0 || Math.abs(this.velocityY) > 0;

        if (moving) {
            if (mv.x < 0) this.facing = 'left';
            else if (mv.x > 0) this.facing = 'right';
            else if (mv.y < 0) this.facing = 'up';
            else this.facing = 'down';

            const result = resolveCollision(this.bounds, dx, dy, solids);
            this.x = result.resolved.x;
            this.y = result.resolved.y - (FRAME_H - TILE_SIZE);
            if (result.hitX) this.velocityX = 0;
            if (result.hitY) this.velocityY = 0;

            // Step SFX every ~0.3s
            this.stepTimer += dtSafe;
            if (this.stepTimer > (this.running ? 0.20 : 0.28)) {
                this.stepTimer = 0;
                game.audio.playSFX('step');
            }

            this.animTimer += dtSafe;
            if (this.animTimer >= frameSeconds) {
                this.animTimer -= frameSeconds;
                this.animFrame = (this.animFrame + 1) % WALK_FRAME_COUNT;
            }
        } else {
            this.stepTimer = 0;
            this.animTimer = 0;
            this.animFrame = 0;
        }

        this._updateAnimation(moving);
        this._syncPosition();
    }

    private _syncPosition(): void {
        this.container.x = Math.round(this.x);
        this.container.y = Math.round(this.y);
    }

    private _updateAnimation(moving: boolean): void {
        // Use the right-facing strip and mirror it for left to avoid sheet row mismatch.
        const frameDirection: Direction = this.facing === 'left' ? 'right' : this.facing;
        const frames = this.frames[frameDirection];
        const frameIndex = moving
            ? (WALK_FRAME_ORDER[this.animFrame] ?? 0)
            : 0;
        const fallback = this.frames.right;
        this.sprite.texture = frames[frameIndex] ?? frames[0] ?? fallback[frameIndex] ?? fallback[0];
        this.sprite.y = 0;
        this.sprite.scale.x = this.facing === 'right' ? -1 : 1;
        this.sprite.x = this.facing === 'right' ? FRAME_W : 0;
    }

    private _buildFramesFromAssets(): Record<Direction, Texture[]> {
        if (AssetLoader.has('kael_walk')) {
            const sheet = Assets.get('kael_walk');
            if (sheet instanceof Texture) {
                return this._sliceWalkSheet(sheet);
            }
        }
        return this._buildFallbackFrames();
    }

    private _sliceWalkSheet(sheet: Texture): Record<Direction, Texture[]> {
        const result = this._emptyFrameMap();
        const rows = Math.max(1, Math.floor(sheet.height / FRAME_H));
        const cols = Math.max(1, Math.floor(sheet.width / FRAME_W));
        const columnPattern = this._buildColumnPattern(cols);

        for (const direction of Object.keys(DIRECTION_ROW) as Direction[]) {
            const preferred = DIRECTION_ROW[direction];
            const row = preferred < rows ? preferred : Math.max(0, rows - 1);
            for (let i = 0; i < columnPattern.length; i++) {
                const col = columnPattern[i];
                const frame = new Rectangle(
                    col * FRAME_W,
                    row * FRAME_H,
                    FRAME_W,
                    FRAME_H,
                );
                result[direction].push(new Texture({ source: sheet.source, frame }));
            }
        }
        return result;
    }

    private _buildFallbackFrames(): Record<Direction, Texture[]> {
        const palette: Record<Direction, string> = {
            down: '#4569c9',
            left: '#5a78d9',
            right: '#3d61bf',
            up: '#4d70cf',
        };

        const result = this._emptyFrameMap();
        for (const direction of Object.keys(palette) as Direction[]) {
            for (let i = 0; i < WALK_FRAME_COUNT; i++) {
                const canvas = document.createElement('canvas');
                canvas.width = FRAME_W;
                canvas.height = FRAME_H;
                const ctx = canvas.getContext('2d');
                if (!ctx) continue;

                const bodyOffset = i % 2 === 0 ? 0 : 1;
                ctx.fillStyle = palette[direction];
                ctx.fillRect(2, 8 + bodyOffset, 12, 13);
                ctx.fillStyle = '#f0c58b';
                ctx.fillRect(4, 1, 8, 8);
                ctx.fillStyle = '#1e1e2d';
                ctx.fillRect(4, 1, 8, 3);
                ctx.fillStyle = '#232342';
                ctx.fillRect(2, 22, 5, 2);
                ctx.fillRect(9, 22, 5, 2);

                result[direction].push(Texture.from(canvas));
            }
        }
        return result;
    }

    private _emptyFrameMap(): Record<Direction, Texture[]> {
        return {
            down: [],
            left: [],
            right: [],
            up: [],
        };
    }

    private _buildColumnPattern(cols: number): number[] {
        if (cols >= 4) return [0, 1, 2, 3];
        if (cols === 3) return [0, 1, 2, 1];
        if (cols === 2) return [0, 1, 0, 1];
        return [0, 0, 0, 0];
    }

    private _approach(current: number, target: number, maxDelta: number): number {
        if (current < target) return Math.min(target, current + maxDelta);
        if (current > target) return Math.max(target, current - maxDelta);
        return target;
    }
}
