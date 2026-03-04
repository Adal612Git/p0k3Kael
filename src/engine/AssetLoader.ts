import { Assets } from 'pixi.js';

const BUILTIN_SPRITE_IDS = [1, 4, 7, 16, 19];

interface AssetDef {
    alias: string;
    src: string;
}

interface BundleDef {
    name: string;
    assets: AssetDef[];
}

const BUNDLES: BundleDef[] = [
    {
        name: 'overworld',
        assets: [
            { alias: 'kael_walk', src: '/assets/sprites/kael_walk.png' },
            { alias: 'pallet_tiles', src: '/assets/tilesets/pallet.png' },
            { alias: 'pallet_map', src: '/assets/maps/pallet_town.json' },
            { alias: 'route_north_map', src: '/assets/maps/route_north.json' },
            { alias: 'route_lakeside_map', src: '/assets/maps/route_lakeside.json' },
            { alias: 'moss_grove_map', src: '/assets/maps/moss_grove.json' },
            { alias: 'tide_port_map', src: '/assets/maps/tide_port.json' },
            { alias: 'route_canyon_map', src: '/assets/maps/route_canyon.json' },
            { alias: 'route_ruins_map', src: '/assets/maps/route_ruins.json' },
            { alias: 'signal_tower_map', src: '/assets/maps/signal_tower.json' },
            { alias: 'ashen_dojo_map', src: '/assets/maps/ashen_dojo.json' },
            { alias: 'ruins_shrine_map', src: '/assets/maps/ruins_shrine.json' },
            { alias: 'final_summit_map', src: '/assets/maps/final_summit.json' },
            { alias: 'kael_home_map', src: '/assets/maps/kael_home.json' },
            { alias: 'ilex_lab_map', src: '/assets/maps/ilex_lab.json' },
            { alias: 'field_clinic_map', src: '/assets/maps/field_clinic.json' },
            { alias: 'npc_default', src: '/assets/sprites/npc_default.png' },
            { alias: 'npc_civil_1', src: '/assets/sprites/trainers/youngster-gen6.png' },
            { alias: 'npc_civil_2', src: '/assets/sprites/trainers/lass-gen6.png' },
            { alias: 'npc_civil_3', src: '/assets/sprites/trainers/bugcatcher-gen6.png' },
            { alias: 'npc_civil_4', src: '/assets/sprites/trainers/hiker-gen6.png' },
            { alias: 'npc_trainer_1', src: '/assets/sprites/trainers/acetrainer-gen6.png' },
            { alias: 'npc_trainer_2', src: '/assets/sprites/trainers/acetrainerf-gen6.png' },
            { alias: 'trainer_player_hilbert', src: '/assets/sprites/trainers/hilbert-masters.png' },
            { alias: 'trainer_player_hilda', src: '/assets/sprites/trainers/hilda-masters.png' },
            { alias: 'trainer_enemy_cheren', src: '/assets/sprites/trainers/cheren-masters.png' },
            { alias: 'trainer_enemy_bianca', src: '/assets/sprites/trainers/bianca-masters.png' },
        ],
    },
    {
        name: 'battle',
        assets: [
            ...BUILTIN_SPRITE_IDS.flatMap((pokeId) => {
                return [
                    { alias: `poke_front_${pokeId}`, src: `/assets/pokemon/${pokeId}_front.png` },
                    { alias: `poke_back_${pokeId}`, src: `/assets/pokemon/${pokeId}_back.png` },
                ] as AssetDef[];
            }),
            { alias: 'battle_bg', src: '/assets/ui/battle_bg.png' },
            { alias: 'font_main', src: '/assets/fonts/pokemon_classic.fnt' },
        ],
    },
    {
        name: 'ui',
        assets: [
            { alias: 'hp_bar_bg', src: '/assets/ui/hp_bar_bg.png' },
            { alias: 'hp_bar_fill', src: '/assets/ui/hp_bar_fill.png' },
            { alias: 'dialog_box', src: '/assets/ui/dialog_box.png' },
        ],
    },
];

/**
 * AssetLoader - centralizes all asset loading.
 * It tolerates missing files in /public by filtering unavailable assets first.
 */
export class AssetLoader {
    private static _initialized = false;
    private static _availableBundles = new Set<string>();
    private static _availableAliases = new Set<string>();
    private static _missingAssets: AssetDef[] = [];

    static async loadAll(): Promise<void> {
        await this._ensureInitialized();
        await this._loadBundleIfAvailable('overworld');
    }

    static async loadBattleAssets(): Promise<void> {
        await this._ensureInitialized();
        await this._loadBundleIfAvailable('battle');
        await this._loadBundleIfAvailable('ui');
    }

    static has(alias: string): boolean {
        return this._availableAliases.has(alias);
    }

    static getMissingAssets(): AssetDef[] {
        return [...this._missingAssets];
    }

    private static async _ensureInitialized(): Promise<void> {
        if (this._initialized) return;

        const filteredBundles: BundleDef[] = [];

        for (const bundle of BUNDLES) {
            const checks = await Promise.all(
                bundle.assets.map(async (asset) => ({
                    asset,
                    ok: await this._assetExists(asset.src),
                })),
            );

            const availableAssets = checks.filter(c => c.ok).map(c => c.asset);
            const missingAssets = checks.filter(c => !c.ok).map(c => c.asset);

            for (const a of availableAssets) this._availableAliases.add(a.alias);
            this._missingAssets.push(...missingAssets);

            if (availableAssets.length > 0) {
                filteredBundles.push({ name: bundle.name, assets: availableAssets });
                this._availableBundles.add(bundle.name);
            }
        }

        await Assets.init({ manifest: { bundles: filteredBundles } });

        if (this._missingAssets.length > 0) {
            const summary = this._missingAssets.map(a => a.src).join(', ');
            console.warn(`[AssetLoader] Missing assets skipped: ${summary}`);
        }

        this._initialized = true;
    }

    private static async _loadBundleIfAvailable(name: string): Promise<void> {
        if (!this._availableBundles.has(name)) return;
        try {
            await Assets.loadBundle(name);
        } catch (err) {
            console.warn(`[AssetLoader] Failed to load bundle "${name}"`, err);
        }
    }

    private static async _assetExists(src: string): Promise<boolean> {
        try {
            const head = await fetch(src, { method: 'HEAD', cache: 'no-store' });
            if (head.ok) return true;
            // Some servers disallow HEAD but still serve GET.
            if (head.status === 405 || head.status === 501) {
                const get = await fetch(src, { method: 'GET', cache: 'no-store' });
                return get.ok;
            }
            return false;
        } catch {
            return false;
        }
    }
}
