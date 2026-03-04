import fs from 'node:fs';
import path from 'node:path';

const TILE = 16;
const W = 30;
const H = 20;

const T = {
    grassA: [0, 0],
    grassB: [16, 0],
    path: [32, 0],
    stone: [48, 0],
    water: [64, 0],
    waterDeep: [80, 0],
    treeTop: [96, 0],
    trunk: [112, 0],
    roof: [128, 0],
    wall: [144, 0],
    door: [160, 0],
    flowers: [176, 0],
    sign: [192, 0],
    fence: [208, 0],
    rock: [224, 0],
    marker: [240, 0],
};

function makeLayer(name) {
    return {
        __identifier: name,
        __type: 'Tiles',
        __tilesetRelPath: '../tilesets/pallet.png',
        gridTiles: [],
    };
}

function setTile(layer, x, y, src) {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    layer.gridTiles.push({ px: [x * TILE, y * TILE], src, f: 0 });
}

function idx(x, y) {
    return y * W + x;
}

function setSolid(solids, x, y, value = 1) {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    solids[idx(x, y)] = value;
}

function fillRect(layer, x, y, w, h, src) {
    for (let yy = y; yy < y + h; yy++) {
        for (let xx = x; xx < x + w; xx++) {
            setTile(layer, xx, yy, src);
        }
    }
}

function makeEntity(type, x, y, w, h, fields = {}) {
    return {
        __identifier: type,
        px: [x, y],
        width: w,
        height: h,
        fieldInstances: Object.entries(fields).map(([k, v]) => ({
            __identifier: k,
            __value: v,
        })),
    };
}

function house(decor, solids, x, y, w, h) {
    const doorX = x + Math.floor(w / 2);
    const doorY = y + h - 1;
    for (let yy = 0; yy < h; yy++) {
        for (let xx = 0; xx < w; xx++) {
            const tx = x + xx;
            const ty = y + yy;
            if (yy === 0) {
                setTile(decor, tx, ty, T.roof);
                setSolid(solids, tx, ty, 1);
                continue;
            }
            if (tx === doorX && ty === doorY) {
                setTile(decor, tx, ty, T.door);
                setSolid(solids, tx, ty, 0);
                continue;
            }
            setTile(decor, tx, ty, T.wall);
            setSolid(solids, tx, ty, 1);
        }
    }
    return { doorX, doorY };
}

function buildTown() {
    const ground = makeLayer('Ground');
    const decor = makeLayer('Decor');
    const solids = Array(W * H).fill(0);

    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            setTile(ground, x, y, (x + y) % 2 === 0 ? T.grassA : T.grassB);
        }
    }

    // Main cross roads
    for (let x = 0; x < W; x++) setTile(ground, x, 12, T.path);
    for (let y = 1; y < H; y++) {
        setTile(ground, 14, y, T.path);
        setTile(ground, 15, y, T.path);
    }

    // Central plaza
    fillRect(ground, 11, 10, 8, 5, T.stone);
    setTile(decor, 10, 12, T.sign);
    setTile(decor, 19, 12, T.sign);

    // Lake area
    fillRect(ground, 23, 2, 6, 5, T.water);
    fillRect(ground, 24, 3, 4, 3, T.waterDeep);
    for (let y = 2; y <= 6; y++) {
        for (let x = 23; x <= 28; x++) setSolid(solids, x, y, 1);
    }

    const h1 = house(decor, solids, 3, 5, 5, 4);
    const h2 = house(decor, solids, 19, 6, 6, 4);
    const h3 = house(decor, solids, 11, 14, 7, 4);

    // Decorative clutter
    [[6, 11], [7, 11], [9, 13], [20, 11], [25, 12], [21, 15]].forEach(([x, y]) => setTile(decor, x, y, T.flowers));
    [[26, 10], [22, 14], [4, 15]].forEach(([x, y]) => setTile(decor, x, y, T.rock));
    for (let x = 22; x <= 29; x++) setTile(decor, x, 7, T.fence);
    for (let y = 2; y <= 6; y++) setTile(decor, 22, y, T.fence);

    // Borders with north opening
    const northOpen = new Set([13, 14, 15, 16]);
    const southOpen = new Set([13, 14, 15, 16]);
    for (let x = 0; x < W; x++) {
        setTile(decor, x, 0, T.treeTop);
        setTile(decor, x, 1, T.trunk);
        if (!northOpen.has(x)) {
            setSolid(solids, x, 0, 1);
            setSolid(solids, x, 1, 1);
        }

        setTile(decor, x, 18, T.treeTop);
        setTile(decor, x, 19, T.trunk);
        if (!southOpen.has(x)) {
            setSolid(solids, x, 18, 1);
            setSolid(solids, x, 19, 1);
        }
    }

    for (let y = 0; y < H; y++) {
        if (y < 18) {
            setTile(decor, 0, y, y % 2 === 0 ? T.treeTop : T.trunk);
            setTile(decor, 1, y, y % 2 === 0 ? T.treeTop : T.trunk);
            setTile(decor, 28, y, y % 2 === 0 ? T.treeTop : T.trunk);
            setTile(decor, 29, y, y % 2 === 0 ? T.treeTop : T.trunk);
        }
        setSolid(solids, 0, y, 1);
        setSolid(solids, 1, y, 1);
        setSolid(solids, 28, y, 1);
        setSolid(solids, 29, y, 1);
    }

    const entities = [
        makeEntity('PlayerSpawn', 224, 272, 16, 16),
        makeEntity('HealZone', 208, 256, 48, 32),
        makeEntity('GrassZone', 208, 32, 224, 96, { encounterIds: [16, 19, 1, 7], minLevel: 2, maxLevel: 6, encounterRate: 0.11 }),

        // Town exits / interiors
        makeEntity('WarpZone', 208, 0, 64, 16, { mapId: 'route_north', targetX: 224, targetY: 288 }),
        makeEntity('WarpZone', h1.doorX * 16, h1.doorY * 16, 16, 16, { mapId: 'kael_home', targetX: 224, targetY: 256 }),
        makeEntity('WarpZone', h2.doorX * 16, h2.doorY * 16, 16, 16, { mapId: 'ilex_lab', targetX: 224, targetY: 256 }),
        makeEntity('WarpZone', h3.doorX * 16, h3.doorY * 16, 16, 16, { mapId: 'field_clinic', targetX: 224, targetY: 256 }),

        makeEntity('NPC', 80, 192, 16, 24, { id: 'mom', name: 'Lina', dialogueKey: 'mom_home', trainer: false }),
        makeEntity('NPC', 152, 176, 16, 24, { id: 'prof', name: 'Profesor Ilex', dialogueKey: 'prof_intro', trainer: false }),
        makeEntity('NPC', 272, 176, 16, 24, { id: 'merchant', name: 'Mercader', dialogueKey: 'merchant_tips', trainer: false }),
        makeEntity('NPC', 208, 120, 16, 24, {
            id: 'guard',
            name: 'Guardia',
            dialogueKey: 'guard_route_hint',
            dialogueAfterEvent: 'defeat_trainer_rival',
            dialogueAfterKey: 'guard_route_hint_after_rival',
            trainer: false,
        }),
        makeEntity('NPC', 240, 96, 16, 24, { id: 'rival', name: 'Nero', dialogueKey: 'rival_challenge', trainer: true, enemyPokeId: 4, enemyLevel: 7 }),
        makeEntity('NPC', 128, 96, 16, 24, { id: 'kid', name: 'Milo', dialogueKey: 'kid_tutorial', trainer: false }),
        makeEntity('NPC', 64, 224, 16, 24, { id: 'healer', name: 'Nurse Aya', dialogueKey: 'nurse_hint', trainer: false }),
        makeEntity('NPC', 320, 208, 16, 24, { id: 'tourist', name: 'Ira', dialogueKey: 'tourist_flavor', trainer: false }),
        makeEntity('NPC', 192, 224, 16, 24, { id: 'briefing_officer', name: 'Oficial Taren', dialogueKey: 'briefing_officer', trainer: false }),
        makeEntity('NPC', 256, 224, 16, 24, { id: 'save_clerk', name: 'Mara', dialogueKey: 'save_clerk', trainer: false }),
    ];

    return {
        pxWid: W * TILE,
        pxHei: H * TILE,
        defaultGridSize: TILE,
        layerInstances: [
            { __identifier: 'Entities', __type: 'Entities', entityInstances: entities },
            { __identifier: 'Collisions', __type: 'IntGrid', __gridSize: TILE, intGridCsv: solids },
            decor,
            ground,
        ],
    };
}

function buildRouteNorth() {
    const ground = makeLayer('Ground');
    const decor = makeLayer('Decor');
    const solids = Array(W * H).fill(0);

    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            setTile(ground, x, y, (x + y) % 2 === 0 ? T.grassA : T.grassB);
        }
    }

    for (let y = 0; y < H; y++) {
        setTile(ground, 14, y, T.path);
        setTile(ground, 15, y, T.path);
        if (y % 2 === 0) setTile(ground, 14, y, T.marker);
    }

    fillRect(ground, 4, 5, 4, 12, T.water);
    fillRect(ground, 5, 5, 2, 12, T.waterDeep);
    for (let y = 5; y <= 16; y++) {
        for (let x = 4; x <= 7; x++) setSolid(solids, x, y, 1);
    }

    fillRect(ground, 20, 3, 5, 4, T.stone);
    for (let y = 3; y <= 6; y++) for (let x = 20; x <= 24; x++) setSolid(solids, x, y, 1);

    const southOpen = new Set([13, 14, 15, 16]);
    const northOpen = new Set([13, 14, 15, 16]);
    for (let x = 0; x < W; x++) {
        setTile(decor, x, 0, T.treeTop);
        setTile(decor, x, 1, T.trunk);
        if (!northOpen.has(x)) {
            setSolid(solids, x, 0, 1);
            setSolid(solids, x, 1, 1);
        }
        setTile(decor, x, 18, T.treeTop);
        setTile(decor, x, 19, T.trunk);
        if (!southOpen.has(x)) {
            setSolid(solids, x, 18, 1);
            setSolid(solids, x, 19, 1);
        }
    }

    for (let y = 0; y < H; y++) {
        setTile(decor, 0, y, y % 2 === 0 ? T.treeTop : T.trunk);
        setTile(decor, 1, y, y % 2 === 0 ? T.treeTop : T.trunk);
        setTile(decor, 28, y, y % 2 === 0 ? T.treeTop : T.trunk);
        setTile(decor, 29, y, y % 2 === 0 ? T.treeTop : T.trunk);
        setSolid(solids, 0, y, 1);
        setSolid(solids, 1, y, 1);
        setSolid(solids, 28, y, 1);
        setSolid(solids, 29, y, 1);
    }

    [[10, 9], [11, 9], [12, 10], [18, 12], [19, 12], [20, 13], [24, 10]].forEach(([x, y]) => setTile(decor, x, y, T.flowers));
    [[9, 4], [18, 7], [25, 15]].forEach(([x, y]) => setTile(decor, x, y, T.sign));
    for (let x = 9; x <= 12; x++) setTile(decor, x, 6, T.fence);

    const entities = [
        makeEntity('PlayerSpawn', 224, 272, 16, 16),
        makeEntity('WarpZone', 208, 304, 64, 16, { mapId: 'pallet_town', targetX: 224, targetY: 24 }),
        makeEntity('WarpZone', 208, 0, 64, 16, {
            mapId: 'route_lakeside',
            targetX: 224,
            targetY: 288,
            requireEvent: 'defeat_trainer_scout',
            lockedText: 'El guardia no te deja pasar aun. Vence al Scout Reo.',
        }),
        makeEntity('WarpZone', 80, 80, 32, 16, {
            mapId: 'moss_grove',
            targetX: 224,
            targetY: 272,
            requireEvent: 'defeat_trainer_scout',
            lockedText: 'Primero valida Ruta Norte con Scout Reo.',
        }),
        makeEntity('GrassZone', 32, 64, 160, 192, { encounterIds: [16, 19, 1, 7], minLevel: 3, maxLevel: 8, encounterRate: 0.14 }),
        makeEntity('GrassZone', 272, 128, 144, 96, { encounterIds: [16, 19, 1, 4], minLevel: 5, maxLevel: 9, encounterRate: 0.15 }),

        makeEntity('NPC', 208, 160, 16, 24, { id: 'scout', name: 'Scout Reo', dialogueKey: 'route_scout_battle', trainer: true, enemyPokeId: 7, enemyLevel: 8 }),
        makeEntity('NPC', 272, 96, 16, 24, { id: 'bugboy', name: 'Beni', dialogueKey: 'route_bugboy_battle', trainer: true, enemyPokeId: 16, enemyLevel: 7 }),
        makeEntity('NPC', 144, 112, 16, 24, { id: 'ranger', name: 'Ranger Uma', dialogueKey: 'route_ranger_tip', trainer: false }),
        makeEntity('NPC', 128, 240, 16, 24, { id: 'fisher', name: 'Pescador Nilo', dialogueKey: 'route_fisher_story', trainer: false }),
        makeEntity('NPC', 240, 48, 16, 24, { id: 'hiker', name: 'Rudo', dialogueKey: 'route_hiker_flavor', trainer: false }),
        makeEntity('NPC', 304, 176, 16, 24, { id: 'camper', name: 'Eli', dialogueKey: 'route_camper_tip', trainer: false }),
        makeEntity('NPC', 80, 112, 16, 24, { id: 'trail_warden', name: 'Nara', dialogueKey: 'north_trail_warden', trainer: false }),
        makeEntity('NPC', 224, 48, 16, 24, {
            id: 'north_gate',
            name: 'Vika',
            dialogueKey: 'route_gate_lock',
            dialogueAfterEvent: 'defeat_trainer_scout',
            dialogueAfterKey: 'route_gate_lock_open',
            trainer: false,
        }),
        makeEntity('NPC', 176, 224, 16, 24, { id: 'route_instructor', name: 'Instructor Ren', dialogueKey: 'route_instructor', trainer: false }),
        makeEntity('NPC', 256, 224, 16, 24, { id: 'quest_runner', name: 'Dara', dialogueKey: 'quest_runner', trainer: false }),
    ];

    return {
        pxWid: W * TILE,
        pxHei: H * TILE,
        defaultGridSize: TILE,
        layerInstances: [
            { __identifier: 'Entities', __type: 'Entities', entityInstances: entities },
            { __identifier: 'Collisions', __type: 'IntGrid', __gridSize: TILE, intGridCsv: solids },
            decor,
            ground,
        ],
    };
}

function buildRouteLakeside() {
    const ground = makeLayer('Ground');
    const decor = makeLayer('Decor');
    const solids = Array(W * H).fill(0);

    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            setTile(ground, x, y, (x + y) % 2 === 0 ? T.grassA : T.grassB);
        }
    }

    for (let y = 0; y < H; y++) {
        setTile(ground, 14, y, T.path);
        setTile(ground, 15, y, T.path);
    }
    for (let x = 8; x <= 22; x++) {
        setTile(ground, x, 9, T.path);
    }

    fillRect(ground, 3, 3, 10, 7, T.water);
    fillRect(ground, 5, 4, 6, 5, T.waterDeep);
    for (let y = 3; y <= 9; y++) {
        for (let x = 3; x <= 12; x++) setSolid(solids, x, y, 1);
    }

    fillRect(ground, 20, 4, 6, 4, T.stone);
    for (let y = 4; y <= 7; y++) {
        for (let x = 20; x <= 25; x++) setSolid(solids, x, y, 1);
    }

    for (let x = 17; x <= 25; x++) {
        setTile(decor, x, 14, T.fence);
        setSolid(solids, x, 14, 1);
    }
    [[18, 15], [22, 15], [24, 16], [19, 17]].forEach(([x, y]) => {
        setTile(decor, x, y, T.flowers);
    });

    const southOpen = new Set([13, 14, 15, 16]);
    const northOpen = new Set([13, 14, 15, 16]);
    for (let x = 0; x < W; x++) {
        setTile(decor, x, 0, T.treeTop);
        setTile(decor, x, 1, T.trunk);
        if (!northOpen.has(x)) {
            setSolid(solids, x, 0, 1);
            setSolid(solids, x, 1, 1);
        }

        setTile(decor, x, 18, T.treeTop);
        setTile(decor, x, 19, T.trunk);
        if (!southOpen.has(x)) {
            setSolid(solids, x, 18, 1);
            setSolid(solids, x, 19, 1);
        }
    }

    for (let y = 0; y < H; y++) {
        setTile(decor, 0, y, y % 2 === 0 ? T.treeTop : T.trunk);
        setTile(decor, 1, y, y % 2 === 0 ? T.treeTop : T.trunk);
        setTile(decor, 28, y, y % 2 === 0 ? T.treeTop : T.trunk);
        setTile(decor, 29, y, y % 2 === 0 ? T.treeTop : T.trunk);
        setSolid(solids, 0, y, 1);
        setSolid(solids, 1, y, 1);
        setSolid(solids, 28, y, 1);
        setSolid(solids, 29, y, 1);
    }

    [[10, 12], [11, 12], [12, 12], [8, 14], [9, 14], [10, 14], [23, 11], [24, 11]].forEach(([x, y]) => {
        setTile(decor, x, y, T.flowers);
    });
    [[6, 13], [14, 5], [22, 12], [26, 10]].forEach(([x, y]) => {
        setTile(decor, x, y, T.rock);
    });
    [[7, 11], [16, 8], [23, 9]].forEach(([x, y]) => {
        setTile(decor, x, y, T.sign);
    });

    const entities = [
        makeEntity('PlayerSpawn', 224, 272, 16, 16),
        makeEntity('WarpZone', 208, 304, 64, 16, { mapId: 'route_north', targetX: 224, targetY: 24 }),
        makeEntity('WarpZone', 208, 0, 64, 16, {
            mapId: 'route_canyon',
            targetX: 224,
            targetY: 288,
            requireEvent: 'defeat_trainer_ace_mila',
            lockedText: 'Mila bloquea el paso. Demuestra tu nivel en combate.',
        }),
        makeEntity('WarpZone', 336, 112, 32, 16, {
            mapId: 'tide_port',
            targetX: 224,
            targetY: 272,
        }),
        makeEntity('GrassZone', 48, 48, 176, 208, { encounterIds: [16, 19, 1, 7], minLevel: 6, maxLevel: 10, encounterRate: 0.16 }),
        makeEntity('GrassZone', 224, 160, 160, 96, { encounterIds: [16, 19, 4, 7], minLevel: 7, maxLevel: 11, encounterRate: 0.17 }),

        makeEntity('NPC', 224, 128, 16, 24, { id: 'ace_mila', name: 'Ace Mila', dialogueKey: 'lakeside_ace_battle', trainer: true, enemyPokeId: 4, enemyLevel: 10 }),
        makeEntity('NPC', 128, 176, 16, 24, { id: 'botanist', name: 'Lio', dialogueKey: 'lakeside_botanist', trainer: false }),
        makeEntity('NPC', 288, 224, 16, 24, { id: 'angler', name: 'Dane', dialogueKey: 'lakeside_angler', trainer: false }),
        makeEntity('NPC', 160, 80, 16, 24, { id: 'signer', name: 'Mina', dialogueKey: 'lakeside_signer', trainer: false }),
        makeEntity('NPC', 336, 128, 16, 24, { id: 'harbor_broker', name: 'Tess', dialogueKey: 'lakeside_harbor_broker', trainer: false }),
        makeEntity('NPC', 224, 48, 16, 24, {
            id: 'ridge_guard',
            name: 'Rho',
            dialogueKey: 'lakeside_ridge_guard',
            dialogueAfterEvent: 'defeat_trainer_ace_mila',
            dialogueAfterKey: 'lakeside_ridge_guard_open',
            trainer: false,
        }),
    ];

    return {
        pxWid: W * TILE,
        pxHei: H * TILE,
        defaultGridSize: TILE,
        layerInstances: [
            { __identifier: 'Entities', __type: 'Entities', entityInstances: entities },
            { __identifier: 'Collisions', __type: 'IntGrid', __gridSize: TILE, intGridCsv: solids },
            decor,
            ground,
        ],
    };
}

function buildMossGrove() {
    const ground = makeLayer('Ground');
    const decor = makeLayer('Decor');
    const solids = Array(W * H).fill(0);

    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            setTile(ground, x, y, (x + y) % 2 === 0 ? T.grassA : T.grassB);
        }
    }

    for (let y = 2; y < H; y++) {
        setTile(ground, 14, y, T.path);
        setTile(ground, 15, y, T.path);
    }
    for (let x = 6; x <= 23; x++) setTile(ground, x, 10, T.path);

    fillRect(ground, 3, 4, 7, 5, T.water);
    fillRect(ground, 20, 13, 6, 4, T.water);
    fillRect(ground, 21, 14, 4, 2, T.waterDeep);
    for (let y = 4; y <= 8; y++) for (let x = 3; x <= 9; x++) setSolid(solids, x, y, 1);
    for (let y = 13; y <= 16; y++) for (let x = 20; x <= 25; x++) setSolid(solids, x, y, 1);

    for (let x = 0; x < W; x++) {
        setTile(decor, x, 0, T.treeTop);
        setTile(decor, x, 1, T.trunk);
        setTile(decor, x, 18, T.treeTop);
        setTile(decor, x, 19, T.trunk);
        if (x < 13 || x > 16) {
            setSolid(solids, x, 0, 1);
            setSolid(solids, x, 1, 1);
            setSolid(solids, x, 18, 1);
            setSolid(solids, x, 19, 1);
        }
    }

    for (let y = 0; y < H; y++) {
        setTile(decor, 0, y, y % 2 === 0 ? T.treeTop : T.trunk);
        setTile(decor, 1, y, y % 2 === 0 ? T.treeTop : T.trunk);
        setTile(decor, 28, y, y % 2 === 0 ? T.treeTop : T.trunk);
        setTile(decor, 29, y, y % 2 === 0 ? T.treeTop : T.trunk);
        setSolid(solids, 0, y, 1);
        setSolid(solids, 1, y, 1);
        setSolid(solids, 28, y, 1);
        setSolid(solids, 29, y, 1);
    }

    [[6, 11], [8, 11], [10, 12], [22, 9], [23, 9], [24, 10], [17, 15], [12, 6]].forEach(([x, y]) => setTile(decor, x, y, T.flowers));
    [[7, 14], [11, 8], [18, 8], [24, 12], [14, 4]].forEach(([x, y]) => setTile(decor, x, y, T.rock));
    [[13, 3], [15, 3], [14, 16], [5, 10], [25, 10]].forEach(([x, y]) => setTile(decor, x, y, T.sign));
    for (let x = 18; x <= 24; x++) setTile(decor, x, 11, T.fence);

    const entities = [
        makeEntity('PlayerSpawn', 224, 272, 16, 16),
        makeEntity('WarpZone', 208, 304, 64, 16, { mapId: 'route_north', targetX: 96, targetY: 96 }),
        makeEntity('WarpZone', 208, 0, 64, 16, {
            mapId: 'route_ruins',
            targetX: 96,
            targetY: 272,
            requireEvent: 'pass_route_canyon',
            lockedText: 'La senda profunda requiere pase completo del Canon.',
        }),
        makeEntity('GrassZone', 32, 48, 176, 192, { encounterIds: [10, 13, 16, 43, 1], minLevel: 7, maxLevel: 12, encounterRate: 0.17 }),
        makeEntity('GrassZone', 224, 48, 176, 192, { encounterIds: [11, 14, 19, 43, 4], minLevel: 8, maxLevel: 13, encounterRate: 0.18 }),
        makeEntity('NPC', 192, 176, 16, 24, { id: 'grove_ranger', name: 'Ranger Sio', dialogueKey: 'grove_ranger', trainer: false }),
        makeEntity('NPC', 144, 128, 16, 24, { id: 'grove_scout', name: 'Scout Venn', dialogueKey: 'grove_scout_battle', trainer: true, enemyPokeId: 13, enemyLevel: 10 }),
        makeEntity('NPC', 240, 128, 16, 24, { id: 'grove_twin', name: 'Twin Leda', dialogueKey: 'grove_twin_battle', trainer: true, enemyPokeId: 43, enemyLevel: 11 }),
        makeEntity('NPC', 224, 80, 16, 24, { id: 'grove_elder', name: 'Elder Ivo', dialogueKey: 'grove_elder', trainer: false }),
        makeEntity('NPC', 288, 208, 16, 24, { id: 'grove_scholar', name: 'Scholar Mirel', dialogueKey: 'grove_scholar', trainer: false }),
        makeEntity('NPC', 96, 208, 16, 24, { id: 'grove_forager', name: 'Forager Tem', dialogueKey: 'grove_forager', trainer: false }),
    ];

    return {
        pxWid: W * TILE,
        pxHei: H * TILE,
        defaultGridSize: TILE,
        layerInstances: [
            { __identifier: 'Entities', __type: 'Entities', entityInstances: entities },
            { __identifier: 'Collisions', __type: 'IntGrid', __gridSize: TILE, intGridCsv: solids },
            decor,
            ground,
        ],
    };
}

function buildTidePort() {
    const ground = makeLayer('Ground');
    const decor = makeLayer('Decor');
    const solids = Array(W * H).fill(0);

    fillRect(ground, 0, 0, W, H, T.stone);
    fillRect(ground, 0, 12, W, 8, T.path);
    fillRect(ground, 2, 2, 12, 8, T.water);
    fillRect(ground, 3, 3, 10, 6, T.waterDeep);
    fillRect(ground, 16, 2, 12, 7, T.water);
    fillRect(ground, 17, 3, 10, 5, T.waterDeep);
    for (let y = 2; y <= 9; y++) for (let x = 2; x <= 13; x++) setSolid(solids, x, y, 1);
    for (let y = 2; y <= 8; y++) for (let x = 16; x <= 27; x++) setSolid(solids, x, y, 1);

    fillRect(decor, 4, 10, 4, 2, T.wall);
    fillRect(decor, 22, 10, 4, 2, T.wall);
    for (let y = 10; y <= 11; y++) {
        for (let x = 4; x <= 7; x++) setSolid(solids, x, y, 1);
        for (let x = 22; x <= 25; x++) setSolid(solids, x, y, 1);
    }

    for (let x = 0; x < W; x++) {
        setTile(decor, x, 0, T.roof);
        setTile(decor, x, 1, T.wall);
        setTile(decor, x, 18, T.wall);
        setTile(decor, x, 19, T.roof);
        setSolid(solids, x, 0, 1);
        setSolid(solids, x, 1, 1);
        if (x < 13 || x > 16) {
            setSolid(solids, x, 18, 1);
            setSolid(solids, x, 19, 1);
        }
    }

    for (let y = 0; y < H; y++) {
        setTile(decor, 0, y, T.wall);
        setTile(decor, 1, y, T.wall);
        setTile(decor, 28, y, T.wall);
        setTile(decor, 29, y, T.wall);
        setSolid(solids, 0, y, 1);
        setSolid(solids, 1, y, 1);
        setSolid(solids, 28, y, 1);
        setSolid(solids, 29, y, 1);
    }

    for (let x = 8; x <= 21; x++) setTile(decor, x, 9, T.fence);
    [[10, 11], [12, 11], [18, 11], [20, 11], [14, 14], [15, 14]].forEach(([x, y]) => setTile(decor, x, y, T.flowers));
    [[9, 13], [21, 13], [6, 14], [23, 14], [14, 8], [15, 8]].forEach(([x, y]) => setTile(decor, x, y, T.sign));

    const entities = [
        makeEntity('PlayerSpawn', 224, 272, 16, 16),
        makeEntity('WarpZone', 208, 304, 64, 16, { mapId: 'route_lakeside', targetX: 336, targetY: 128 }),
        makeEntity('WarpZone', 96, 176, 48, 32, {
            mapId: 'field_clinic',
            targetX: 224,
            targetY: 208,
            requireEvent: 'dock_manifest_done',
            lockedText: 'El ferry medico se activa cuando cierres el manifiesto del puerto.',
        }),
        makeEntity('GrassZone', 288, 208, 112, 64, { encounterIds: [98, 90, 116, 60, 72], minLevel: 10, maxLevel: 15, encounterRate: 0.16 }),
        makeEntity('NPC', 224, 176, 16, 24, { id: 'port_dockmaster', name: 'Dockmaster Rei', dialogueKey: 'port_dockmaster', trainer: false }),
        makeEntity('NPC', 176, 208, 16, 24, { id: 'port_mechanic', name: 'Mecanica Asha', dialogueKey: 'port_mechanic', trainer: false }),
        makeEntity('NPC', 272, 208, 16, 24, { id: 'port_courier', name: 'Courier Galo', dialogueKey: 'port_courier_battle', trainer: true, enemyPokeId: 129, enemyLevel: 13 }),
        makeEntity('NPC', 128, 144, 16, 24, { id: 'port_medic', name: 'Medica Soli', dialogueKey: 'port_medic', trainer: false }),
        makeEntity('NPC', 320, 224, 16, 24, { id: 'port_angler', name: 'Ari', dialogueKey: 'port_angler', trainer: false }),
    ];

    return {
        pxWid: W * TILE,
        pxHei: H * TILE,
        defaultGridSize: TILE,
        layerInstances: [
            { __identifier: 'Entities', __type: 'Entities', entityInstances: entities },
            { __identifier: 'Collisions', __type: 'IntGrid', __gridSize: TILE, intGridCsv: solids },
            decor,
            ground,
        ],
    };
}

function buildRouteCanyon() {
    const ground = makeLayer('Ground');
    const decor = makeLayer('Decor');
    const solids = Array(W * H).fill(0);

    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const src = (x + y) % 3 === 0 ? T.stone : T.path;
            setTile(ground, x, y, src);
        }
    }

    fillRect(ground, 2, 2, 8, 5, T.rock);
    fillRect(ground, 20, 12, 7, 5, T.rock);
    for (let y = 2; y <= 6; y++) for (let x = 2; x <= 9; x++) setSolid(solids, x, y, 1);
    for (let y = 12; y <= 16; y++) for (let x = 20; x <= 26; x++) setSolid(solids, x, y, 1);

    for (let y = 0; y < H; y++) {
        setTile(decor, 0, y, y % 2 === 0 ? T.wall : T.trunk);
        setTile(decor, 1, y, y % 2 === 0 ? T.wall : T.trunk);
        setTile(decor, 28, y, y % 2 === 0 ? T.wall : T.trunk);
        setTile(decor, 29, y, y % 2 === 0 ? T.wall : T.trunk);
        setSolid(solids, 0, y, 1);
        setSolid(solids, 1, y, 1);
        setSolid(solids, 28, y, 1);
        setSolid(solids, 29, y, 1);
    }

    const southOpen = new Set([13, 14, 15, 16]);
    const northOpen = new Set([13, 14, 15, 16]);
    for (let x = 0; x < W; x++) {
        setTile(decor, x, 0, T.treeTop);
        setTile(decor, x, 1, T.trunk);
        setTile(decor, x, 18, T.treeTop);
        setTile(decor, x, 19, T.trunk);
        if (!northOpen.has(x)) {
            setSolid(solids, x, 0, 1);
            setSolid(solids, x, 1, 1);
        }
        if (!southOpen.has(x)) {
            setSolid(solids, x, 18, 1);
            setSolid(solids, x, 19, 1);
        }
    }

    fillRect(ground, 9, 7, 12, 6, T.grassA);
    [[9, 7], [10, 8], [12, 9], [14, 10], [17, 9], [20, 8], [19, 12], [11, 12]].forEach(([x, y]) => {
        setTile(decor, x, y, T.flowers);
    });
    [[6, 10], [23, 8], [24, 9], [7, 14], [22, 5]].forEach(([x, y]) => {
        setTile(decor, x, y, T.sign);
    });

    const entities = [
        makeEntity('PlayerSpawn', 224, 272, 16, 16),
        makeEntity('WarpZone', 208, 304, 64, 16, { mapId: 'route_lakeside', targetX: 224, targetY: 24 }),
        makeEntity('WarpZone', 208, 0, 64, 16, {
            mapId: 'route_ruins',
            targetX: 224,
            targetY: 288,
            requireEvent: 'pass_route_canyon',
            lockedText: 'El acceso a las ruinas sigue cerrado. Completa el pase del canon.',
        }),
        makeEntity('WarpZone', 64, 224, 48, 16, {
            mapId: 'signal_tower',
            targetX: 224,
            targetY: 256,
        }),
        makeEntity('GrassZone', 144, 96, 176, 96, { encounterIds: [16, 19, 4, 7], minLevel: 9, maxLevel: 13, encounterRate: 0.18 }),
        makeEntity('NPC', 240, 144, 16, 24, { id: 'canyon_warden', name: 'Warden Sol', dialogueKey: 'canyon_warden_battle', trainer: true, enemyPokeId: 7, enemyLevel: 12 }),
        makeEntity('NPC', 176, 208, 16, 24, { id: 'canyon_guide', name: 'Pia', dialogueKey: 'canyon_guide_tip', trainer: false }),
        makeEntity('NPC', 96, 160, 16, 24, { id: 'canyon_researcher', name: 'Noe', dialogueKey: 'canyon_researcher', trainer: false }),
        makeEntity('NPC', 224, 48, 16, 24, {
            id: 'canyon_gate_keeper',
            name: 'Kora',
            dialogueKey: 'canyon_gate_lock',
            dialogueAfterEvent: 'pass_route_canyon',
            dialogueAfterKey: 'canyon_gate_open',
            trainer: false,
        }),
    ];

    return {
        pxWid: W * TILE,
        pxHei: H * TILE,
        defaultGridSize: TILE,
        layerInstances: [
            { __identifier: 'Entities', __type: 'Entities', entityInstances: entities },
            { __identifier: 'Collisions', __type: 'IntGrid', __gridSize: TILE, intGridCsv: solids },
            decor,
            ground,
        ],
    };
}

function buildRouteRuins() {
    const ground = makeLayer('Ground');
    const decor = makeLayer('Decor');
    const solids = Array(W * H).fill(0);

    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const src = (x + y) % 4 <= 1 ? T.stone : T.path;
            setTile(ground, x, y, src);
        }
    }

    for (let y = 0; y < H; y++) {
        setTile(ground, 14, y, T.path);
        setTile(ground, 15, y, T.path);
    }
    for (let x = 6; x <= 23; x++) {
        setTile(ground, x, 8, T.path);
    }

    fillRect(ground, 4, 3, 7, 4, T.rock);
    fillRect(ground, 19, 4, 7, 4, T.rock);
    fillRect(decor, 11, 11, 8, 3, T.wall);
    fillRect(decor, 12, 10, 6, 1, T.roof);

    for (let y = 3; y <= 6; y++) for (let x = 4; x <= 10; x++) setSolid(solids, x, y, 1);
    for (let y = 4; y <= 7; y++) for (let x = 19; x <= 25; x++) setSolid(solids, x, y, 1);
    for (let y = 10; y <= 13; y++) for (let x = 11; x <= 18; x++) setSolid(solids, x, y, 1);

    fillRect(ground, 3, 12, 6, 5, T.grassA);
    fillRect(ground, 21, 12, 6, 5, T.grassA);

    [[6, 11], [8, 9], [22, 9], [23, 11], [14, 15], [15, 15], [16, 15]].forEach(([x, y]) => {
        setTile(decor, x, y, T.flowers);
    });
    [[5, 9], [9, 10], [20, 10], [24, 10], [18, 6], [11, 16]].forEach(([x, y]) => {
        setTile(decor, x, y, T.sign);
    });

    const southOpen = new Set([13, 14, 15, 16]);
    const northOpen = new Set([13, 14, 15, 16]);
    for (let x = 0; x < W; x++) {
        setTile(decor, x, 0, T.treeTop);
        setTile(decor, x, 1, T.trunk);
        setTile(decor, x, 18, T.treeTop);
        setTile(decor, x, 19, T.trunk);
        if (!northOpen.has(x)) {
            setSolid(solids, x, 0, 1);
            setSolid(solids, x, 1, 1);
        }
        if (!southOpen.has(x)) {
            setSolid(solids, x, 18, 1);
            setSolid(solids, x, 19, 1);
        }
    }

    for (let y = 0; y < H; y++) {
        setTile(decor, 0, y, y % 2 === 0 ? T.wall : T.trunk);
        setTile(decor, 1, y, y % 2 === 0 ? T.wall : T.trunk);
        setTile(decor, 28, y, y % 2 === 0 ? T.wall : T.trunk);
        setTile(decor, 29, y, y % 2 === 0 ? T.wall : T.trunk);
        setSolid(solids, 0, y, 1);
        setSolid(solids, 1, y, 1);
        setSolid(solids, 28, y, 1);
        setSolid(solids, 29, y, 1);
    }

    const entities = [
        makeEntity('PlayerSpawn', 224, 272, 16, 16),
        makeEntity('WarpZone', 208, 304, 64, 16, { mapId: 'route_canyon', targetX: 224, targetY: 24 }),
        makeEntity('WarpZone', 208, 0, 64, 16, {
            mapId: 'ruins_shrine',
            targetX: 224,
            targetY: 256,
            requireEvent: 'pass_ruins_depth',
            lockedText: 'La puerta antigua sigue sellada. Termina la investigacion de ruinas.',
        }),
        makeEntity('WarpZone', 336, 208, 48, 16, {
            mapId: 'ashen_dojo',
            targetX: 224,
            targetY: 256,
        }),
        makeEntity('GrassZone', 48, 192, 96, 80, { encounterIds: [16, 19, 4, 7], minLevel: 11, maxLevel: 15, encounterRate: 0.18 }),
        makeEntity('GrassZone', 304, 192, 96, 80, { encounterIds: [16, 19, 4, 7], minLevel: 12, maxLevel: 16, encounterRate: 0.2 }),

        makeEntity('NPC', 176, 128, 16, 24, { id: 'ruins_sage', name: 'Sage Orik', dialogueKey: 'ruins_sage_battle', trainer: true, enemyPokeId: 4, enemyLevel: 14 }),
        makeEntity('NPC', 256, 128, 16, 24, { id: 'ruins_sentinel', name: 'Sentinel Voss', dialogueKey: 'ruins_sentinel_battle', trainer: true, enemyPokeId: 7, enemyLevel: 15 }),
        makeEntity('NPC', 224, 176, 16, 24, {
            id: 'archivist',
            name: 'Archivista Lyra',
            dialogueKey: 'ruins_archivist',
            dialogueAfterEvent: 'pass_ruins_depth',
            dialogueAfterKey: 'ruins_archivist_after',
            trainer: false,
        }),
        makeEntity('NPC', 112, 224, 16, 24, { id: 'relic_hunter', name: 'Bran', dialogueKey: 'ruins_relic_hunter', trainer: false }),
        makeEntity('NPC', 320, 224, 16, 24, { id: 'ruins_scout', name: 'Nia', dialogueKey: 'ruins_scout_tip', trainer: false }),
    ];

    return {
        pxWid: W * TILE,
        pxHei: H * TILE,
        defaultGridSize: TILE,
        layerInstances: [
            { __identifier: 'Entities', __type: 'Entities', entityInstances: entities },
            { __identifier: 'Collisions', __type: 'IntGrid', __gridSize: TILE, intGridCsv: solids },
            decor,
            ground,
        ],
    };
}

function buildRuinsShrine() {
    const ground = makeLayer('Ground');
    const decor = makeLayer('Decor');
    const solids = Array(W * H).fill(0);

    fillRect(ground, 0, 0, W, H, T.stone);
    for (let y = 2; y < H; y += 2) {
        for (let x = 2; x < W - 2; x += 4) {
            setTile(ground, x, y, T.marker);
        }
    }

    for (let x = 0; x < W; x++) {
        setTile(decor, x, 0, T.roof);
        setTile(decor, x, 1, T.wall);
        setTile(decor, x, 18, T.wall);
        setTile(decor, x, 19, T.roof);
        setSolid(solids, x, 0, 1);
        setSolid(solids, x, 1, 1);
        setSolid(solids, x, 18, 1);
        setSolid(solids, x, 19, 1);
    }

    for (let y = 0; y < H; y++) {
        setTile(decor, 0, y, T.wall);
        setTile(decor, 1, y, T.wall);
        setTile(decor, 28, y, T.wall);
        setTile(decor, 29, y, T.wall);
        setSolid(solids, 0, y, 1);
        setSolid(solids, 1, y, 1);
        setSolid(solids, 28, y, 1);
        setSolid(solids, 29, y, 1);
    }

    fillRect(decor, 11, 4, 8, 3, T.wall);
    fillRect(decor, 12, 3, 6, 1, T.roof);
    for (let y = 3; y <= 6; y++) for (let x = 11; x <= 18; x++) setSolid(solids, x, y, 1);

    fillRect(decor, 6, 10, 4, 2, T.wall);
    fillRect(decor, 20, 10, 4, 2, T.wall);
    for (let y = 10; y <= 11; y++) {
        for (let x = 6; x <= 9; x++) setSolid(solids, x, y, 1);
        for (let x = 20; x <= 23; x++) setSolid(solids, x, y, 1);
    }

    setTile(decor, 14, 18, T.door);
    setTile(decor, 15, 18, T.door);
    setSolid(solids, 14, 18, 0);
    setSolid(solids, 15, 18, 0);
    setSolid(solids, 14, 19, 0);
    setSolid(solids, 15, 19, 0);

    [[14, 8], [15, 8], [13, 9], [16, 9], [12, 12], [17, 12]].forEach(([x, y]) => setTile(decor, x, y, T.flowers));
    [[8, 8], [22, 8], [14, 14], [15, 14]].forEach(([x, y]) => setTile(decor, x, y, T.sign));

    const entities = [
        makeEntity('PlayerSpawn', 224, 272, 16, 16),
        makeEntity('WarpZone', 224, 304, 32, 16, { mapId: 'route_ruins', targetX: 224, targetY: 24 }),
        makeEntity('WarpZone', 208, 112, 64, 16, {
            mapId: 'final_summit',
            targetX: 224,
            targetY: 272,
            requireEvent: 'shrine_trial_done',
            lockedText: 'El altar sigue inactivo. Supera la Prueba del Oraculo.',
        }),
        makeEntity('HealZone', 192, 128, 96, 48),
        makeEntity('NPC', 224, 128, 16, 24, {
            id: 'shrine_keeper',
            name: 'Keeper Elun',
            dialogueKey: 'shrine_keeper',
            dialogueAfterEvent: 'defeat_trainer_shrine_oracle',
            dialogueAfterKey: 'shrine_keeper_after_oracle',
            trainer: false,
        }),
        makeEntity('NPC', 160, 192, 16, 24, { id: 'shrine_acolyte', name: 'Acolito Zen', dialogueKey: 'shrine_acolyte', trainer: false }),
        makeEntity('NPC', 256, 192, 16, 24, {
            id: 'shrine_oracle',
            name: 'Oracle Nyx',
            dialogueKey: 'shrine_oracle_battle',
            trainer: true,
            enemyPokeId: 4,
            enemyLevel: 16,
        }),
    ];

    return {
        pxWid: W * TILE,
        pxHei: H * TILE,
        defaultGridSize: TILE,
        layerInstances: [
            { __identifier: 'Entities', __type: 'Entities', entityInstances: entities },
            { __identifier: 'Collisions', __type: 'IntGrid', __gridSize: TILE, intGridCsv: solids },
            decor,
            ground,
        ],
    };
}

function buildFinalSummit() {
    const ground = makeLayer('Ground');
    const decor = makeLayer('Decor');
    const solids = Array(W * H).fill(0);

    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const src = (x + y) % 3 === 0 ? T.stone : T.path;
            setTile(ground, x, y, src);
        }
    }

    for (let y = 0; y < H; y++) {
        setTile(ground, 14, y, T.path);
        setTile(ground, 15, y, T.path);
        if (y % 2 === 0) {
            setTile(ground, 14, y, T.marker);
            setTile(ground, 15, y, T.marker);
        }
    }

    fillRect(ground, 4, 4, 7, 5, T.rock);
    fillRect(ground, 19, 4, 7, 5, T.rock);
    for (let y = 4; y <= 8; y++) {
        for (let x = 4; x <= 10; x++) setSolid(solids, x, y, 1);
        for (let x = 19; x <= 25; x++) setSolid(solids, x, y, 1);
    }

    fillRect(decor, 10, 2, 10, 2, T.roof);
    fillRect(decor, 11, 4, 8, 2, T.wall);
    for (let y = 2; y <= 5; y++) {
        for (let x = 10; x <= 19; x++) setSolid(solids, x, y, 1);
    }

    fillRect(decor, 6, 12, 4, 3, T.wall);
    fillRect(decor, 20, 12, 4, 3, T.wall);
    for (let y = 12; y <= 14; y++) {
        for (let x = 6; x <= 9; x++) setSolid(solids, x, y, 1);
        for (let x = 20; x <= 23; x++) setSolid(solids, x, y, 1);
    }

    [[12, 10], [13, 11], [14, 12], [15, 12], [16, 11], [17, 10], [14, 8], [15, 8]].forEach(([x, y]) => {
        setTile(decor, x, y, T.flowers);
    });
    [[8, 10], [21, 10], [12, 15], [17, 15], [14, 6], [15, 6]].forEach(([x, y]) => {
        setTile(decor, x, y, T.sign);
    });

    const southOpen = new Set([13, 14, 15, 16]);
    for (let x = 0; x < W; x++) {
        setTile(decor, x, 0, T.roof);
        setTile(decor, x, 1, T.wall);
        setTile(decor, x, 18, T.wall);
        setTile(decor, x, 19, T.roof);
        setSolid(solids, x, 0, 1);
        setSolid(solids, x, 1, 1);
        if (!southOpen.has(x)) {
            setSolid(solids, x, 18, 1);
            setSolid(solids, x, 19, 1);
        }
    }

    for (let y = 0; y < H; y++) {
        setTile(decor, 0, y, T.wall);
        setTile(decor, 1, y, T.wall);
        setTile(decor, 28, y, T.wall);
        setTile(decor, 29, y, T.wall);
        setSolid(solids, 0, y, 1);
        setSolid(solids, 1, y, 1);
        setSolid(solids, 28, y, 1);
        setSolid(solids, 29, y, 1);
    }

    setSolid(solids, 14, 18, 0);
    setSolid(solids, 15, 18, 0);
    setSolid(solids, 14, 19, 0);
    setSolid(solids, 15, 19, 0);
    setTile(decor, 14, 18, T.door);
    setTile(decor, 15, 18, T.door);

    const entities = [
        makeEntity('PlayerSpawn', 224, 272, 16, 16),
        makeEntity('WarpZone', 224, 304, 32, 16, { mapId: 'ruins_shrine', targetX: 224, targetY: 128 }),
        makeEntity('HealZone', 192, 240, 96, 32),
        makeEntity('NPC', 224, 224, 16, 24, { id: 'summit_herald', name: 'Heraldo Iris', dialogueKey: 'summit_herald', trainer: false }),
        makeEntity('NPC', 224, 144, 16, 24, {
            id: 'archon_kaelus',
            name: 'Archon Kaelus',
            dialogueKey: 'archon_kaelus_battle',
            dialogueAfterEvent: 'defeat_trainer_archon_kaelus',
            dialogueAfterKey: 'archon_kaelus_battle_after',
            trainer: true,
            enemyPokeId: 19,
            enemyLevel: 20,
        }),
    ];

    return {
        pxWid: W * TILE,
        pxHei: H * TILE,
        defaultGridSize: TILE,
        layerInstances: [
            { __identifier: 'Entities', __type: 'Entities', entityInstances: entities },
            { __identifier: 'Collisions', __type: 'IntGrid', __gridSize: TILE, intGridCsv: solids },
            decor,
            ground,
        ],
    };
}

function buildInterior(mapId, returnMapId, returnX, returnY, options) {
    const ground = makeLayer('Ground');
    const decor = makeLayer('Decor');
    const solids = Array(W * H).fill(0);

    fillRect(ground, 0, 0, W, H, options.floorTile);

    for (let x = 0; x < W; x++) {
        setTile(decor, x, 0, T.roof);
        setTile(decor, x, 1, T.wall);
        setSolid(solids, x, 0, 1);
        setSolid(solids, x, 1, 1);
    }
    for (let y = 0; y < H; y++) {
        setTile(decor, 0, y, T.wall);
        setTile(decor, 1, y, T.wall);
        setTile(decor, 28, y, T.wall);
        setTile(decor, 29, y, T.wall);
        setSolid(solids, 0, y, 1);
        setSolid(solids, 1, y, 1);
        setSolid(solids, 28, y, 1);
        setSolid(solids, 29, y, 1);
    }

    for (let x = 2; x <= 27; x++) {
        setTile(decor, x, 18, T.wall);
        setTile(decor, x, 19, T.roof);
        setSolid(solids, x, 18, 1);
        setSolid(solids, x, 19, 1);
    }

    // Door opening
    setTile(decor, 14, 18, T.door);
    setTile(decor, 15, 18, T.door);
    setSolid(solids, 14, 18, 0);
    setSolid(solids, 15, 18, 0);
    setSolid(solids, 14, 19, 0);
    setSolid(solids, 15, 19, 0);

    // Furniture blocks
    for (const box of options.blocks) {
        fillRect(decor, box.x, box.y, box.w, box.h, box.tile ?? T.wall);
        for (let y = box.y; y < box.y + box.h; y++) {
            for (let x = box.x; x < box.x + box.w; x++) setSolid(solids, x, y, 1);
        }
    }

    for (const deco of options.decors) {
        setTile(decor, deco.x, deco.y, deco.tile);
    }

    const entities = [
        makeEntity('PlayerSpawn', 224, 272, 16, 16),
        makeEntity('WarpZone', 224, 304, 32, 16, { mapId: returnMapId, targetX: returnX, targetY: returnY }),
        ...(options.healZone ? [makeEntity('HealZone', options.healZone.x, options.healZone.y, options.healZone.w, options.healZone.h)] : []),
        ...options.npcs.map((n) => makeEntity('NPC', n.x, n.y, 16, 24, n.fields)),
    ];

    return {
        id: mapId,
        data: {
            pxWid: W * TILE,
            pxHei: H * TILE,
            defaultGridSize: TILE,
            layerInstances: [
                { __identifier: 'Entities', __type: 'Entities', entityInstances: entities },
                { __identifier: 'Collisions', __type: 'IntGrid', __gridSize: TILE, intGridCsv: solids },
                decor,
                ground,
            ],
        },
    };
}

function buildAllMaps() {
    const maps = [];
    maps.push({ id: 'pallet_town', data: buildTown() });
    maps.push({ id: 'route_north', data: buildRouteNorth() });
    maps.push({ id: 'route_lakeside', data: buildRouteLakeside() });
    maps.push({ id: 'moss_grove', data: buildMossGrove() });
    maps.push({ id: 'tide_port', data: buildTidePort() });
    maps.push({ id: 'route_canyon', data: buildRouteCanyon() });
    maps.push({ id: 'route_ruins', data: buildRouteRuins() });
    maps.push({ id: 'ruins_shrine', data: buildRuinsShrine() });
    maps.push({ id: 'final_summit', data: buildFinalSummit() });

    maps.push(buildInterior('kael_home', 'pallet_town', 80, 144, {
        floorTile: T.path,
        blocks: [
            { x: 4, y: 4, w: 5, h: 2, tile: T.wall },
            { x: 20, y: 4, w: 5, h: 2, tile: T.wall },
            { x: 13, y: 9, w: 4, h: 2, tile: T.wall },
        ],
        decors: [
            { x: 6, y: 7, tile: T.flowers },
            { x: 22, y: 7, tile: T.sign },
            { x: 12, y: 12, tile: T.rock },
        ],
        npcs: [
            { x: 176, y: 128, fields: { id: 'mom_house', name: 'Lina', dialogueKey: 'mom_house_inside', trainer: false } },
            { x: 112, y: 176, fields: { id: 'brother', name: 'Niko', dialogueKey: 'brother_flavor', trainer: false } },
        ],
    }));

    maps.push(buildInterior('ilex_lab', 'pallet_town', 352, 160, {
        floorTile: T.stone,
        blocks: [
            { x: 5, y: 4, w: 20, h: 2, tile: T.wall },
            { x: 8, y: 9, w: 4, h: 2, tile: T.wall },
            { x: 18, y: 9, w: 4, h: 2, tile: T.wall },
        ],
        decors: [
            { x: 13, y: 7, tile: T.sign },
            { x: 16, y: 7, tile: T.sign },
            { x: 14, y: 12, tile: T.rock },
        ],
        npcs: [
            { x: 224, y: 112, fields: { id: 'lab_assist', name: 'Asistente Vea', dialogueKey: 'lab_assistant', trainer: false } },
            { x: 144, y: 176, fields: { id: 'student', name: 'Taro', dialogueKey: 'lab_student', trainer: false } },
        ],
    }));

    maps.push(buildInterior('field_clinic', 'pallet_town', 224, 288, {
        floorTile: T.stone,
        healZone: { x: 192, y: 112, w: 96, h: 48 },
        blocks: [
            { x: 10, y: 4, w: 10, h: 2, tile: T.wall },
            { x: 6, y: 9, w: 4, h: 2, tile: T.wall },
            { x: 20, y: 9, w: 4, h: 2, tile: T.wall },
        ],
        decors: [
            { x: 14, y: 6, tile: T.sign },
            { x: 8, y: 12, tile: T.flowers },
            { x: 22, y: 12, tile: T.flowers },
        ],
        npcs: [
            { x: 224, y: 128, fields: { id: 'nurse_clinic', name: 'Nurse Aya', dialogueKey: 'clinic_nurse', trainer: false } },
            { x: 160, y: 192, fields: { id: 'patient', name: 'Rin', dialogueKey: 'clinic_patient', trainer: false } },
        ],
    }));

    maps.push(buildInterior('signal_tower', 'route_canyon', 128, 224, {
        floorTile: T.stone,
        blocks: [
            { x: 6, y: 4, w: 6, h: 2, tile: T.wall },
            { x: 18, y: 4, w: 6, h: 2, tile: T.wall },
            { x: 12, y: 8, w: 6, h: 2, tile: T.wall },
        ],
        decors: [
            { x: 8, y: 7, tile: T.sign },
            { x: 21, y: 7, tile: T.sign },
            { x: 14, y: 12, tile: T.marker },
            { x: 15, y: 12, tile: T.marker },
            { x: 12, y: 14, tile: T.flowers },
            { x: 17, y: 14, tile: T.flowers },
        ],
        npcs: [
            { x: 224, y: 120, fields: { id: 'tower_operator', name: 'Operadora Nera', dialogueKey: 'tower_operator', trainer: false } },
            {
                x: 176,
                y: 184,
                fields: {
                    id: 'tower_cadet',
                    name: 'Cadete Flux',
                    dialogueKey: 'tower_cadet_battle',
                    dialogueAfterEvent: 'defeat_trainer_tower_cadet',
                    dialogueAfterKey: 'tower_cadet_battle_after',
                    trainer: true,
                    enemyPokeId: 43,
                    enemyLevel: 14,
                },
            },
            { x: 272, y: 176, fields: { id: 'tower_analyst', name: 'Analista Eon', dialogueKey: 'tower_analyst', trainer: false } },
        ],
    }));

    maps.push(buildInterior('ashen_dojo', 'route_ruins', 304, 208, {
        floorTile: T.path,
        healZone: { x: 192, y: 96, w: 96, h: 32 },
        blocks: [
            { x: 4, y: 4, w: 8, h: 2, tile: T.wall },
            { x: 18, y: 4, w: 8, h: 2, tile: T.wall },
            { x: 11, y: 10, w: 8, h: 2, tile: T.wall },
        ],
        decors: [
            { x: 6, y: 7, tile: T.marker },
            { x: 23, y: 7, tile: T.marker },
            { x: 12, y: 13, tile: T.sign },
            { x: 17, y: 13, tile: T.sign },
            { x: 14, y: 15, tile: T.flowers },
            { x: 15, y: 15, tile: T.flowers },
        ],
        npcs: [
            {
                x: 176,
                y: 176,
                fields: {
                    id: 'dojo_apprentice',
                    name: 'Aprendiz Kio',
                    dialogueKey: 'dojo_apprentice_battle',
                    dialogueAfterEvent: 'defeat_trainer_dojo_apprentice',
                    dialogueAfterKey: 'dojo_apprentice_battle_after',
                    trainer: true,
                    enemyPokeId: 4,
                    enemyLevel: 15,
                },
            },
            {
                x: 224,
                y: 128,
                fields: {
                    id: 'dojo_master',
                    name: 'Maestra Ryn',
                    dialogueKey: 'dojo_master_battle',
                    dialogueAfterEvent: 'defeat_trainer_dojo_master',
                    dialogueAfterKey: 'dojo_master_battle_after',
                    trainer: true,
                    enemyPokeId: 7,
                    enemyLevel: 17,
                },
            },
            { x: 272, y: 176, fields: { id: 'dojo_medic', name: 'Medica Sae', dialogueKey: 'dojo_medic', trainer: false } },
        ],
    }));

    return maps;
}

function writeMaps() {
    const outDir = path.join(process.cwd(), 'public', 'assets', 'maps');
    fs.mkdirSync(outDir, { recursive: true });
    for (const map of buildAllMaps()) {
        fs.writeFileSync(path.join(outDir, `${map.id}.json`), JSON.stringify(map.data, null, 2));
    }
    console.log('maps generated:', buildAllMaps().map((m) => m.id).join(', '));
}

writeMaps();
