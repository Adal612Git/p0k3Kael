import fs from 'node:fs';
import path from 'node:path';

const MAX_ID = 386;
const API = 'https://pokeapi.co/api/v2';
const CONCURRENCY = 12;

async function pooledMap(items, worker, concurrency = CONCURRENCY) {
    const out = new Array(items.length);
    let idx = 0;
    async function runner() {
        while (true) {
            const i = idx++;
            if (i >= items.length) return;
            out[i] = await worker(items[i], i);
        }
    }
    const jobs = Array.from({ length: Math.max(1, concurrency) }, () => runner());
    await Promise.all(jobs);
    return out;
}

function toTitle(input) {
    return input
        .split('-')
        .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
        .join(' ');
}

function mapTrigger(name) {
    if (name === 'level-up') return 'level';
    if (name === 'use-item') return 'stone';
    if (name === 'trade') return 'trade';
    if (name === 'shed') return 'special';
    return 'special';
}

async function fetchJson(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
    return await res.json();
}

function parseEvolutionChain(chain, outMap) {
    const fromId = Number(chain?.species?.url?.split('/').filter(Boolean).pop() ?? 0);
    for (const next of chain?.evolves_to ?? []) {
        const toId = Number(next?.species?.url?.split('/').filter(Boolean).pop() ?? 0);
        const details = Array.isArray(next.evolution_details) ? next.evolution_details : [];
        if (fromId > 0 && toId > 0) {
            const parsedRules = details.length > 0 ? details : [{}];
            for (const d of parsedRules) {
                const triggerRaw = d?.trigger?.name ?? 'level-up';
                const rule = {
                    to: toId,
                    trigger: mapTrigger(triggerRaw),
                    minLevel: Number(d?.min_level ?? 0) || undefined,
                    item: d?.item?.name ?? undefined,
                    heldItem: d?.held_item?.name ?? undefined,
                    minHappiness: Number(d?.min_happiness ?? 0) || undefined,
                    timeOfDay: d?.time_of_day ? String(d.time_of_day) : undefined,
                };
                if (!outMap[fromId]) outMap[fromId] = [];
                outMap[fromId].push(rule);
            }
        }
        parseEvolutionChain(next, outMap);
    }
}

async function main() {
    const ids = Array.from({ length: MAX_ID }, (_, i) => i + 1);
    console.log(`Fetching Gen3 species data for 1..${MAX_ID}...`);

    const rows = await pooledMap(ids, async (id) => {
        const [pokemon, species] = await Promise.all([
            fetchJson(`${API}/pokemon/${id}`),
            fetchJson(`${API}/pokemon-species/${id}`),
        ]);

        const stat = (name) => Number(pokemon.stats.find((s) => s.stat.name === name)?.base_stat ?? 50);
        const orderedTypes = [...pokemon.types]
            .sort((a, b) => a.slot - b.slot)
            .map((t) => toTitle(t.type.name));

        return {
            id,
            name: toTitle(pokemon.name),
            type1: orderedTypes[0] ?? 'Normal',
            type2: orderedTypes[1] || undefined,
            baseHP: stat('hp'),
            baseAtk: stat('attack'),
            baseDef: stat('defense'),
            baseSAtk: stat('special-attack'),
            baseSDef: stat('special-defense'),
            baseSpd: stat('speed'),
            catchRate: Number(species.capture_rate ?? 45),
            evolutionChainUrl: species.evolution_chain?.url ?? null,
        };
    });

    const chainUrls = [...new Set(rows.map((r) => r.evolutionChainUrl).filter(Boolean))];
    console.log(`Fetching ${chainUrls.length} evolution chains...`);

    const evoMap = {};
    await pooledMap(chainUrls, async (url) => {
        const chain = await fetchJson(url);
        parseEvolutionChain(chain.chain, evoMap);
        return null;
    }, 8);

    const dexOut = rows.map((r) => {
        const { evolutionChainUrl, ...clean } = r;
        return clean;
    });

    const outDex = path.join(process.cwd(), 'src', 'data', 'gen3_pokedex_data.json');
    const outEvo = path.join(process.cwd(), 'src', 'data', 'gen3_evolution_data.json');
    fs.writeFileSync(outDex, JSON.stringify(dexOut, null, 2));
    fs.writeFileSync(outEvo, JSON.stringify(evoMap, null, 2));
    console.log(`Wrote ${outDex}`);
    console.log(`Wrote ${outEvo}`);
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
