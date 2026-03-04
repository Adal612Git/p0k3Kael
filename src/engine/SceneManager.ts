import { Container, type Application } from 'pixi.js';

export interface Scene {
    /** Called once when the scene is pushed onto the stack */
    onEnter(app: Application): Promise<void>;
    /** Called every frame */
    update(dt: number): void;
    /** Called once when the scene is popped */
    onExit(): void;
    /** The scene's root display container */
    readonly root: Container;
}

export class SceneManager {
    private readonly app: Application;
    private readonly stack: Scene[] = [];
    private _transitioning = false;

    constructor(app: Application) {
        this.app = app;
    }

    get current(): Scene | undefined {
        return this.stack[this.stack.length - 1];
    }

    get isTransitioning(): boolean {
        return this._transitioning;
    }

    async push(scene: Scene): Promise<void> {
        if (this._transitioning) return;

        this._transitioning = true;
        const prev = this.current;
        try {
            if (prev) {
                this.app.stage.removeChild(prev.root);
            }
            this.stack.push(scene);
            await scene.onEnter(this.app);
            this.app.stage.addChild(scene.root);
        } catch (err) {
            // Roll back partially pushed scene on failure.
            if (this.current === scene) {
                this.stack.pop();
                this.app.stage.removeChild(scene.root);
            }
            if (prev) {
                this.app.stage.addChild(prev.root);
            }
            throw err;
        } finally {
            this._transitioning = false;
        }
    }

    async pop(): Promise<void> {
        if (this._transitioning) return;

        this._transitioning = true;
        try {
            const top = this.stack.pop();
            if (top) {
                top.onExit();
                this.app.stage.removeChild(top.root);
            }
            const prev = this.current;
            if (prev) {
                this.app.stage.addChild(prev.root);
            }
        } finally {
            this._transitioning = false;
        }
    }

    async replace(scene: Scene): Promise<void> {
        if (this._transitioning) return;

        this._transitioning = true;
        try {
            const top = this.stack.pop();
            if (top) {
                top.onExit();
                this.app.stage.removeChild(top.root);
            }

            const prev = this.current;
            if (prev) {
                this.app.stage.removeChild(prev.root);
            }

            this.stack.push(scene);
            await scene.onEnter(this.app);
            this.app.stage.addChild(scene.root);
        } catch (err) {
            if (this.current === scene) {
                this.stack.pop();
                this.app.stage.removeChild(scene.root);
            }
            const fallback = this.current;
            if (fallback) {
                this.app.stage.addChild(fallback.root);
            }
            throw err;
        } finally {
            this._transitioning = false;
        }
    }
}
