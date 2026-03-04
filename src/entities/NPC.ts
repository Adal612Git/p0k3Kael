import { Assets, Container, Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js';
import type { Rect } from '../engine/Collision';
import { rectsOverlap } from '../engine/Collision';
import { AssetLoader } from '../engine/AssetLoader';

export interface NPCData {
    id: string;
    x: number;
    y: number;
    name: string;
    /** Key into dialogues.json */
    dialogueKey: string;
    /** Optional alternate dialogue key unlocked by event */
    dialogueAfterEvent?: string;
    dialogueAfterKey?: string;
    /** Optional battle trigger */
    trainer?: boolean;
    enemyPokeId?: number;
    enemyLevel?: number;
}

const FRAME_W = 16;
const FRAME_H = 24;
const INTERACT_RADIUS = 20;
const CIVIL_VARIANT_ALIASES = ['npc_civil_1', 'npc_civil_2', 'npc_civil_3', 'npc_civil_4'] as const;
const TRAINER_VARIANT_ALIASES = ['npc_trainer_1', 'npc_trainer_2'] as const;

export class NPC {
    readonly container: Container;
    readonly data: NPCData;
    private readonly sprite: Sprite;
    private exclamation?: Graphics;
    private _isNear = false;
    private readonly idlePhase: number;
    private idleTime = 0;

    constructor(data: NPCData) {
        this.data = data;
        this.container = new Container();
        this.container.x = data.x;
        this.container.y = data.y;
        this.idlePhase = this._makePhase(data.id);

        const shadow = new Graphics();
        shadow.ellipse(FRAME_W * 0.5, FRAME_H - 2, 5, 2.2).fill({ color: 0x000000, alpha: 0.25 });
        this.container.addChild(shadow);

        this.sprite = this._buildSprite();
        this.container.addChild(this.sprite);

        const tagText = data.name.trim().toUpperCase().slice(0, 8);
        if (tagText.length > 0) {
            const tag = new Container();
            const bg = new Graphics();
            bg.roundRect(-2, -1, Math.max(20, tagText.length * 5.4), 10, 2)
                .fill({ color: 0x0b1320, alpha: 0.72 })
                .stroke({ color: 0xd7e9ff, alpha: 0.4, width: 1 });
            tag.addChild(bg);

            const style = new TextStyle({
                fontFamily: 'monospace',
                fontSize: 7,
                fill: '#e5f2ff',
                fontWeight: 'bold',
            });
            const label = new Text({ text: tagText, style });
            label.x = 1;
            label.y = 0;
            tag.addChild(label);

            tag.x = 1;
            tag.y = -12;
            this.container.addChild(tag);
        }
    }

    update(dt: number): void {
        this.idleTime += dt;
        this.sprite.y = Math.sin(this.idleTime * 2.5 + this.idlePhase) * 0.6;

        if (this.exclamation) {
            const s = 1 + Math.sin(this.idleTime * 8 + this.idlePhase) * 0.08;
            this.exclamation.scale.set(s);
        }
    }

    get bounds(): Rect {
        return {
            x: this.data.x - INTERACT_RADIUS,
            y: this.data.y - INTERACT_RADIUS,
            w: FRAME_W + INTERACT_RADIUS * 2,
            h: FRAME_H + INTERACT_RADIUS * 2,
        };
    }

    get bodyBounds(): Rect {
        return {
            x: this.data.x,
            y: this.data.y,
            w: FRAME_W,
            h: FRAME_H,
        };
    }

    containsPoint(x: number, y: number, padding = 2): boolean {
        const b = this.bodyBounds;
        return (
            x >= b.x - padding &&
            x <= b.x + b.w + padding &&
            y >= b.y - padding &&
            y <= b.y + b.h + padding
        );
    }

    checkProximity(playerBounds: Rect): boolean {
        const near = rectsOverlap(playerBounds, this.bounds);
        if (near !== this._isNear) {
            this._isNear = near;
            this._showExclamation(near);
        }
        return near;
    }

    private _showExclamation(show: boolean): void {
        if (show && !this.exclamation) {
            const g = new Graphics();
            g.roundRect(5, -26, 6, 13, 2)
                .fill(0xfff3a0)
                .stroke({ color: 0x3f3420, width: 1 });
            g.circle(8, -10, 2).fill(0xfff3a0).stroke({ color: 0x3f3420, width: 1 });
            this.exclamation = g;
            this.container.addChild(g);
        } else if (!show && this.exclamation) {
            this.container.removeChild(this.exclamation);
            this.exclamation = undefined;
        }
    }

    private _buildSprite(): Sprite {
        const variantAlias = this._pickVariantAlias();
        if (variantAlias && AssetLoader.has(variantAlias)) {
            const tex = Assets.get(variantAlias);
            if (tex instanceof Texture) {
                return this._buildScaledSprite(tex);
            }
        }

        if (AssetLoader.has('npc_default')) {
            const tex = Assets.get('npc_default');
            if (tex instanceof Texture) {
                return new Sprite(tex);
            }
        }

        const canvas = document.createElement('canvas');
        canvas.width = FRAME_W;
        canvas.height = FRAME_H;
        const ctx = canvas.getContext('2d');
        if (ctx) {
            ctx.fillStyle = '#56a76d';
            ctx.fillRect(2, 8, 12, 14);
            ctx.fillStyle = '#efc58d';
            ctx.fillRect(4, 1, 8, 8);
            ctx.fillStyle = '#664127';
            ctx.fillRect(4, 1, 8, 3);
        }
        return new Sprite(Texture.from(canvas));
    }

    private _pickVariantAlias(): string | null {
        const variants = this.data.trainer ? TRAINER_VARIANT_ALIASES : CIVIL_VARIANT_ALIASES;
        const idx = this._stableHash(this.data.id + this.data.name) % variants.length;
        return variants[idx] ?? null;
    }

    private _buildScaledSprite(texture: Texture): Sprite {
        const sprite = new Sprite(texture);
        const targetHeight = FRAME_H;
        const scale = targetHeight / Math.max(1, texture.height);
        sprite.scale.set(scale);
        const drawW = texture.width * scale;
        sprite.x = Math.round((FRAME_W - drawW) * 0.5);
        sprite.y = Math.round(FRAME_H - texture.height * scale);
        return sprite;
    }

    private _makePhase(id: string): number {
        return Math.abs(this._stableHash(id) % 314) / 50;
    }

    private _stableHash(input: string): number {
        let hash = 0;
        for (let i = 0; i < input.length; i++) {
            hash = (hash * 31 + input.charCodeAt(i)) | 0;
        }
        return Math.abs(hash);
    }
}
