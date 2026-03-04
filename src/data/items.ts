export type ItemId =
    | 'potion' | 'super_potion' | 'full_restore'
    | 'antidote' | 'revive' | 'rare_candy'
    | 'pokeball' | 'great_ball' | 'ultra_ball'
    | 'fire_stone' | 'water_stone' | 'thunder_stone'
    | 'leaf_stone' | 'moon_stone' | 'sun_stone' | 'ice_stone'
    | 'dawn_stone' | 'dusk_stone' | 'shiny_stone'
    | 'link_cable' | 'kings_rock' | 'metal_coat'
    | 'dragon_scale' | 'up_grade' | 'deep_sea_tooth'
    | 'deep_sea_scale' | 'prism_scale';

export interface ItemDef {
    id: ItemId;
    name: string;
    description: string;
    price: number;
    healAmount?: number;
    fullHeal?: boolean;
    revive?: boolean;
    levelUp?: boolean;
    captureBall?: boolean;
    catchMult?: number;
    evolutionStone?: boolean;
    evolutionItem?: boolean;
}

export const ITEMS: Record<ItemId, ItemDef> = {
    potion: {
        id: 'potion',
        name: 'Pocion',
        description: 'Cura 20 HP a un Pokemon.',
        price: 60,
        healAmount: 20,
    },
    super_potion: {
        id: 'super_potion',
        name: 'Super Pocion',
        description: 'Cura 50 HP a un Pokemon.',
        price: 140,
        healAmount: 50,
    },
    full_restore: {
        id: 'full_restore',
        name: 'Cura Total',
        description: 'Restaura HP completo a un Pokemon.',
        price: 400,
        fullHeal: true,
    },
    antidote: {
        id: 'antidote',
        name: 'Antidoto',
        description: 'Cura envenenamiento (estado no implementado aun).',
        price: 40,
    },
    revive: {
        id: 'revive',
        name: 'Revivir',
        description: 'Revive a un Pokemon con 50% de HP.',
        price: 300,
        revive: true,
    },
    rare_candy: {
        id: 'rare_candy',
        name: 'Caramelo Raro',
        description: 'Sube nivel en 1.',
        price: 0,
        levelUp: true,
    },
    pokeball: {
        id: 'pokeball',
        name: 'Poke Ball',
        description: 'Captura Pokemon salvajes.',
        price: 120,
        captureBall: true,
        catchMult: 1,
    },
    great_ball: {
        id: 'great_ball',
        name: 'Super Ball',
        description: 'Captura con mejor eficacia (x1.5).',
        price: 300,
        captureBall: true,
        catchMult: 1.5,
    },
    ultra_ball: {
        id: 'ultra_ball',
        name: 'Ultra Ball',
        description: 'Captura con alta eficacia (x2).',
        price: 600,
        captureBall: true,
        catchMult: 2,
    },
    fire_stone: {
        id: 'fire_stone',
        name: 'Piedra Fuego',
        description: 'Evoluciona ciertas especies.',
        price: 750,
        evolutionStone: true,
        evolutionItem: true,
    },
    water_stone: {
        id: 'water_stone',
        name: 'Piedra Agua',
        description: 'Evoluciona ciertas especies.',
        price: 750,
        evolutionStone: true,
        evolutionItem: true,
    },
    thunder_stone: {
        id: 'thunder_stone',
        name: 'Piedra Trueno',
        description: 'Evoluciona ciertas especies.',
        price: 750,
        evolutionStone: true,
        evolutionItem: true,
    },
    leaf_stone: {
        id: 'leaf_stone',
        name: 'Piedra Hoja',
        description: 'Evoluciona ciertas especies.',
        price: 750,
        evolutionStone: true,
        evolutionItem: true,
    },
    moon_stone: {
        id: 'moon_stone',
        name: 'Piedra Lunar',
        description: 'Evoluciona ciertas especies.',
        price: 750,
        evolutionStone: true,
        evolutionItem: true,
    },
    sun_stone: {
        id: 'sun_stone',
        name: 'Piedra Solar',
        description: 'Evoluciona ciertas especies.',
        price: 900,
        evolutionStone: true,
        evolutionItem: true,
    },
    ice_stone: {
        id: 'ice_stone',
        name: 'Piedra Hielo',
        description: 'Evoluciona especies con afinidad de hielo.',
        price: 1000,
        evolutionStone: true,
        evolutionItem: true,
    },
    dawn_stone: {
        id: 'dawn_stone',
        name: 'Piedra Alba',
        description: 'Activa evoluciones de alba.',
        price: 1100,
        evolutionStone: true,
        evolutionItem: true,
    },
    dusk_stone: {
        id: 'dusk_stone',
        name: 'Piedra Ocaso',
        description: 'Activa evoluciones nocturnas.',
        price: 1100,
        evolutionStone: true,
        evolutionItem: true,
    },
    shiny_stone: {
        id: 'shiny_stone',
        name: 'Piedra Dia',
        description: 'Piedra de brillo intenso para evoluciones especiales.',
        price: 1200,
        evolutionStone: true,
        evolutionItem: true,
    },
    link_cable: {
        id: 'link_cable',
        name: 'Cable Link',
        description: 'Catalizador para evoluciones por intercambio.',
        price: 1200,
        evolutionItem: true,
    },
    kings_rock: {
        id: 'kings_rock',
        name: 'Roca del Rey',
        description: 'Requisito para ciertas evoluciones por intercambio.',
        price: 1400,
        evolutionItem: true,
    },
    metal_coat: {
        id: 'metal_coat',
        name: 'Revest. Metal',
        description: 'Requisito metalico para evoluciones por intercambio.',
        price: 1500,
        evolutionItem: true,
    },
    dragon_scale: {
        id: 'dragon_scale',
        name: 'Escama Dragon',
        description: 'Objeto raro usado en intercambio evolutivo.',
        price: 1500,
        evolutionItem: true,
    },
    up_grade: {
        id: 'up_grade',
        name: 'Up-Grade',
        description: 'Modulo de mejora usado en intercambio.',
        price: 1700,
        evolutionItem: true,
    },
    deep_sea_tooth: {
        id: 'deep_sea_tooth',
        name: 'Colmillo Marino',
        description: 'Catalizador de evolucion marina.',
        price: 1600,
        evolutionItem: true,
    },
    deep_sea_scale: {
        id: 'deep_sea_scale',
        name: 'Escama Marina',
        description: 'Catalizador de evolucion marina.',
        price: 1600,
        evolutionItem: true,
    },
    prism_scale: {
        id: 'prism_scale',
        name: 'Escama Prisma',
        description: 'Escama luminosa para evolucion por intercambio.',
        price: 1800,
        evolutionItem: true,
    },
};

export const SHOP_ITEMS: ItemId[] = [
    'potion',
    'super_potion',
    'full_restore',
    'antidote',
    'pokeball',
    'great_ball',
    'ultra_ball',
    'revive',
    'link_cable',
];

export const STONE_SHOP_ITEMS: ItemId[] = [
    'fire_stone',
    'water_stone',
    'thunder_stone',
    'leaf_stone',
    'moon_stone',
    'sun_stone',
    'ice_stone',
    'dawn_stone',
    'dusk_stone',
    'shiny_stone',
];

export const ALL_STONE_IDS: ItemId[] = STONE_SHOP_ITEMS;

export const TRADE_EVOLUTION_ITEMS: ItemId[] = [
    'link_cable',
    'kings_rock',
    'metal_coat',
    'dragon_scale',
    'up_grade',
    'deep_sea_tooth',
    'deep_sea_scale',
    'prism_scale',
];

export function getItemDef(itemId: ItemId): ItemDef {
    return ITEMS[itemId];
}
