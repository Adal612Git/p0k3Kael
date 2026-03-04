import RAW_DEX from './gen3_pokedex_data.json';

export interface MoveData {
    name: string;
    type: string;
    category: 'physical' | 'special' | 'status';
    power: number;
    pp: number;
    accuracy: number;
}

export interface PokemonBaseData {
    id: number;
    name: string;
    type1: string;
    type2?: string;
    baseHP: number;
    baseAtk: number;
    baseDef: number;
    baseSAtk: number;
    baseSDef: number;
    baseSpd: number;
    catchRate: number;
    learnset: MoveData[];
}

interface RawDexEntry {
    id: number;
    name: string;
    type1: string;
    type2?: string;
    baseHP: number;
    baseAtk: number;
    baseDef: number;
    baseSAtk: number;
    baseSDef: number;
    baseSpd: number;
    catchRate: number;
}

export const MOVES: Record<string, MoveData> = {
    tackle: { name: 'Tackle', type: 'Normal', category: 'physical', power: 40, pp: 35, accuracy: 100 },
    quick_attack: { name: 'Quick Attack', type: 'Normal', category: 'physical', power: 40, pp: 30, accuracy: 100 },
    slash: { name: 'Slash', type: 'Normal', category: 'physical', power: 70, pp: 20, accuracy: 100 },
    bite: { name: 'Bite', type: 'Dark', category: 'physical', power: 60, pp: 25, accuracy: 100 },
    ember: { name: 'Ember', type: 'Fire', category: 'special', power: 40, pp: 25, accuracy: 100 },
    flame_wheel: { name: 'Flame Wheel', type: 'Fire', category: 'physical', power: 60, pp: 25, accuracy: 100 },
    water_gun: { name: 'Water Gun', type: 'Water', category: 'special', power: 40, pp: 25, accuracy: 100 },
    bubble_beam: { name: 'BubbleBeam', type: 'Water', category: 'special', power: 65, pp: 20, accuracy: 100 },
    vine_whip: { name: 'Vine Whip', type: 'Grass', category: 'physical', power: 45, pp: 25, accuracy: 100 },
    razor_leaf: { name: 'Razor Leaf', type: 'Grass', category: 'physical', power: 55, pp: 25, accuracy: 95 },
    thunder_shock: { name: 'ThunderShock', type: 'Electric', category: 'special', power: 40, pp: 30, accuracy: 100 },
    spark: { name: 'Spark', type: 'Electric', category: 'physical', power: 65, pp: 20, accuracy: 100 },
    confusion: { name: 'Confusion', type: 'Psychic', category: 'special', power: 50, pp: 25, accuracy: 100 },
    psybeam: { name: 'Psybeam', type: 'Psychic', category: 'special', power: 65, pp: 20, accuracy: 100 },
    gust: { name: 'Gust', type: 'Flying', category: 'special', power: 40, pp: 35, accuracy: 100 },
    wing_attack: { name: 'Wing Attack', type: 'Flying', category: 'physical', power: 60, pp: 35, accuracy: 100 },
    rock_throw: { name: 'Rock Throw', type: 'Rock', category: 'physical', power: 50, pp: 15, accuracy: 90 },
    mud_slap: { name: 'Mud-Slap', type: 'Ground', category: 'special', power: 20, pp: 10, accuracy: 100 },
    karate_chop: { name: 'Karate Chop', type: 'Fighting', category: 'physical', power: 50, pp: 25, accuracy: 100 },
    poison_sting: { name: 'Poison Sting', type: 'Poison', category: 'physical', power: 15, pp: 35, accuracy: 100 },
    bug_bite: { name: 'Bug Bite', type: 'Bug', category: 'physical', power: 60, pp: 20, accuracy: 100 },
    metal_claw: { name: 'Metal Claw', type: 'Steel', category: 'physical', power: 50, pp: 35, accuracy: 95 },
    twister: { name: 'Twister', type: 'Dragon', category: 'special', power: 40, pp: 20, accuracy: 100 },
    powder_snow: { name: 'Powder Snow', type: 'Ice', category: 'special', power: 40, pp: 25, accuracy: 100 },
    lick: { name: 'Lick', type: 'Ghost', category: 'physical', power: 30, pp: 30, accuracy: 100 },
    growl: { name: 'Growl', type: 'Normal', category: 'status', power: 0, pp: 40, accuracy: 100 },
    leer: { name: 'Leer', type: 'Normal', category: 'status', power: 0, pp: 30, accuracy: 100 },
    tail_whip: { name: 'Tail Whip', type: 'Normal', category: 'status', power: 0, pp: 30, accuracy: 100 },
    string_shot: { name: 'String Shot', type: 'Bug', category: 'status', power: 0, pp: 40, accuracy: 95 },
    harden: { name: 'Harden', type: 'Normal', category: 'status', power: 0, pp: 30, accuracy: 100 },
    agility: { name: 'Agility', type: 'Psychic', category: 'status', power: 0, pp: 30, accuracy: 100 },
    hypnosis: { name: 'Hypnosis', type: 'Psychic', category: 'status', power: 0, pp: 20, accuracy: 60 },
};

const TYPE_ATTACKS: Record<string, MoveData[]> = {
    Normal: [MOVES.tackle, MOVES.quick_attack, MOVES.slash],
    Fire: [MOVES.ember, MOVES.flame_wheel],
    Water: [MOVES.water_gun, MOVES.bubble_beam],
    Grass: [MOVES.vine_whip, MOVES.razor_leaf],
    Electric: [MOVES.thunder_shock, MOVES.spark],
    Psychic: [MOVES.confusion, MOVES.psybeam],
    Flying: [MOVES.gust, MOVES.wing_attack],
    Rock: [MOVES.rock_throw],
    Ground: [MOVES.mud_slap],
    Fighting: [MOVES.karate_chop],
    Poison: [MOVES.poison_sting],
    Bug: [MOVES.bug_bite],
    Steel: [MOVES.metal_claw],
    Dragon: [MOVES.twister],
    Ice: [MOVES.powder_snow],
    Ghost: [MOVES.lick],
    Dark: [MOVES.bite],
};

const TYPE_STATUS: Record<string, MoveData[]> = {
    Normal: [MOVES.growl, MOVES.leer, MOVES.tail_whip],
    Bug: [MOVES.string_shot],
    Rock: [MOVES.harden],
    Steel: [MOVES.harden],
    Psychic: [MOVES.hypnosis, MOVES.agility],
};

function pushUnique(out: MoveData[], move: MoveData): void {
    if (!out.find((m) => m.name === move.name)) out.push(move);
}

function chooseTypeStatus(type: string | undefined, seed = 0): MoveData | null {
    if (!type) return null;
    const pool = TYPE_STATUS[type] ?? [];
    if (pool.length <= 0) return null;
    const idx = Math.abs(Math.floor(seed)) % pool.length;
    return pool[idx] ?? pool[0] ?? null;
}

function chooseTypeAttack(type: string | undefined, entry: RawDexEntry): MoveData | null {
    if (!type) return null;
    const pool = TYPE_ATTACKS[type];
    if (!pool || pool.length <= 0) return null;
    if (pool.length === 1) return pool[0];

    const offensive = Math.max(entry.baseAtk, entry.baseSAtk);
    if (offensive >= 95) return pool[Math.min(1, pool.length - 1)];
    return pool[0];
}

function buildLearnset(entry: RawDexEntry): MoveData[] {
    const out: MoveData[] = [];
    pushUnique(out, MOVES.tackle);

    const typeStatus = chooseTypeStatus(entry.type1, entry.id) ?? chooseTypeStatus(entry.type2, entry.id + 7) ?? MOVES.growl;
    pushUnique(out, typeStatus);

    const mainMove = chooseTypeAttack(entry.type1, entry) ?? MOVES.quick_attack;
    pushUnique(out, mainMove);

    const secondMove = chooseTypeAttack(entry.type2, entry) ?? MOVES.bite;
    pushUnique(out, secondMove);

    if (out.length < 4) pushUnique(out, MOVES.quick_attack);
    if (out.length < 4) pushUnique(out, MOVES.leer);
    return out.slice(0, 4);
}

const RAW_LIST = RAW_DEX as RawDexEntry[];

export const POKEDEX: Record<number, PokemonBaseData> = Object.fromEntries(
    RAW_LIST.map((entry) => [
        entry.id,
        {
            id: entry.id,
            name: entry.name,
            type1: entry.type1,
            type2: entry.type2,
            baseHP: entry.baseHP,
            baseAtk: entry.baseAtk,
            baseDef: entry.baseDef,
            baseSAtk: entry.baseSAtk,
            baseSDef: entry.baseSDef,
            baseSpd: entry.baseSpd,
            catchRate: entry.catchRate,
            learnset: buildLearnset(entry),
        } satisfies PokemonBaseData,
    ]),
);

export function getBaseData(id: number): PokemonBaseData {
    const data = POKEDEX[id];
    if (!data) throw new Error(`Unknown Pokemon id: ${id}`);
    return data;
}

export function getAllPokedexIds(): number[] {
    return Object.keys(POKEDEX).map((k) => Number(k)).sort((a, b) => a - b);
}
