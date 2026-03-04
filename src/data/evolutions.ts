import RAW_EVOS from './gen3_evolution_data.json';
import type { ItemId } from './items';

export type EvolutionMethod = 'level' | 'stone' | 'trade' | 'special';

export interface EvolutionRule {
    to: number;
    method: EvolutionMethod;
    minLevel?: number;
    itemId?: ItemId;
    heldItemId?: ItemId;
    rawItem?: string;
    rawHeldItem?: string;
    minHappiness?: number;
    timeOfDay?: 'day' | 'night' | '';
}

type RawRule = {
    to: number;
    trigger: string;
    minLevel?: number;
    item?: string;
    heldItem?: string;
    minHappiness?: number;
    timeOfDay?: string;
};

const ITEM_MAP: Record<string, ItemId | undefined> = {
    'fire-stone': 'fire_stone',
    'water-stone': 'water_stone',
    'thunder-stone': 'thunder_stone',
    'leaf-stone': 'leaf_stone',
    'moon-stone': 'moon_stone',
    'sun-stone': 'sun_stone',
    'ice-stone': 'ice_stone',
    'dawn-stone': 'dawn_stone',
    'dusk-stone': 'dusk_stone',
    'shiny-stone': 'shiny_stone',
    'kings-rock': 'kings_rock',
    'metal-coat': 'metal_coat',
    'dragon-scale': 'dragon_scale',
    'up-grade': 'up_grade',
    'deep-sea-tooth': 'deep_sea_tooth',
    'deep-sea-scale': 'deep_sea_scale',
    'prism-scale': 'prism_scale',
};

const RAW = RAW_EVOS as Record<string, RawRule[]>;

const EVOLUTIONS: Record<number, EvolutionRule[]> = {};
for (const [from, rules] of Object.entries(RAW)) {
    const fromId = Number(from);
    if (!Number.isFinite(fromId)) continue;
    const mapped = (rules ?? [])
        .map((r) => {
            const trigger = r.trigger === 'level'
                ? 'level'
                : r.trigger === 'stone'
                    ? 'stone'
                    : r.trigger === 'trade'
                        ? 'trade'
                        : 'special';
            return {
                to: Number(r.to),
                method: trigger,
                minLevel: Number(r.minLevel ?? 0) || undefined,
                itemId: r.item
                    ? ITEM_MAP[r.item]
                    : (trigger === 'trade' ? 'link_cable' : undefined),
                heldItemId: r.heldItem ? ITEM_MAP[r.heldItem] : undefined,
                rawItem: r.item ? String(r.item) : undefined,
                rawHeldItem: r.heldItem ? String(r.heldItem) : undefined,
                minHappiness: Number(r.minHappiness ?? 0) || undefined,
                timeOfDay: r.timeOfDay === 'day' || r.timeOfDay === 'night'
                    ? r.timeOfDay
                    : '',
            } satisfies EvolutionRule;
        })
        .filter((r) => Number.isFinite(r.to) && r.to > 0);

    if (mapped.length > 0) {
        EVOLUTIONS[fromId] = mapped;
    }
}

export function getEvolutionRules(fromId: number): EvolutionRule[] {
    return EVOLUTIONS[fromId] ? [...EVOLUTIONS[fromId]] : [];
}
