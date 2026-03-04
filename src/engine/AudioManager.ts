import { Howl, Howler } from 'howler';

interface SoundEntry {
    howl: Howl;
    id?: number;
}

/**
 * AudioManager - wraps Howler.js for BGM + SFX.
 * BGM supports fade-in/fade-out.
 */
export class AudioManager {
    private bgm: Map<string, SoundEntry> = new Map();
    private sfx: Map<string, Howl> = new Map();
    private currentBGM: string | null = null;

    constructor() {
        this._register();
    }

    /** Master volume 0..1 */
    setVolume(v: number): void {
        Howler.volume(v);
    }

    playBGM(key: string, loop = true, fadeMs = 800): void {
        if (this.currentBGM === key) return;
        this.stopBGM(fadeMs / 2);

        const entry = this.bgm.get(key);
        if (!entry) { console.warn(`BGM not found: ${key}`); return; }

        entry.id = entry.howl.play();
        entry.howl.loop(loop, entry.id);
        entry.howl.volume(0, entry.id);
        entry.howl.fade(0, 0.8, fadeMs, entry.id);
        this.currentBGM = key;
    }

    stopBGM(fadeMs = 800): void {
        if (!this.currentBGM) return;
        const entry = this.bgm.get(this.currentBGM);
        if (entry?.id !== undefined) {
            entry.howl.fade(0.8, 0, fadeMs, entry.id);
            const id = entry.id;
            setTimeout(() => entry.howl.stop(id), fadeMs);
        }
        this.currentBGM = null;
    }

    playSFX(key: string): void {
        const howl = this.sfx.get(key);
        if (!howl) { console.warn(`SFX not found: ${key}`); return; }
        howl.play();
    }

    private _register(): void {
        // Prefer local wav placeholders, keep ogg/mp3 for real assets.
        const bgms: [string, string][] = [
            ['pallet', '/assets/audio/bgm_pallet.ogg'],
            ['battle', '/assets/audio/bgm_battle.ogg'],
            ['menu', '/assets/audio/bgm_menu.ogg'],
            ['cinematic', '/assets/audio/bgm_cinematic.ogg'],
        ];
        for (const [key, src] of bgms) {
            const wav = src.replace('.ogg', '.wav');
            this.bgm.set(key, {
                howl: new Howl({
                    src: [wav, src, src.replace('.ogg', '.mp3')],
                    loop: true,
                    volume: 0.8,
                    preload: false,
                }),
            });
        }

        const sfxs: [string, string][] = [
            ['step', '/assets/audio/sfx_step.ogg'],
            ['select', '/assets/audio/sfx_select.ogg'],
            ['confirm', '/assets/audio/sfx_confirm.ogg'],
            ['deny', '/assets/audio/sfx_deny.ogg'],
            ['battle_start', '/assets/audio/sfx_battle_start.ogg'],
            ['hit', '/assets/audio/sfx_hit.ogg'],
        ];
        for (const [key, src] of sfxs) {
            const wav = src.replace('.ogg', '.wav');
            this.sfx.set(key, new Howl({ src: [wav, src, src.replace('.ogg', '.mp3')], preload: false }));
        }
    }
}
