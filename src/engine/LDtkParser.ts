import type { Rect } from '../engine/Collision';

/**
 * LDtkParser — reads an LDtk JSON export and returns a TilemapData.
 * Designed for LDtk 1.5.x "super-simple" export format.
 */

export interface TilemapData {
    tileWidth: number;
    tileHeight: number;
    cols: number;
    rows: number;
    /** Tile GIDs per layer, bottom-to-top render order */
    layers: TileLayer[];
    /** Collision rectangles in pixel space */
    solids: Rect[];
    /** Named entity positions */
    entities: EntityDef[];
}

export interface TileLayer {
    name: string;
    tiles: TileDef[];
    tilesetPath: string;
}

export interface TileDef {
    px: [number, number];   // pixel position
    src: [number, number];  // source in tileset
    f: number;            // flip flags
}

export interface EntityDef {
    type: string;           // e.g. "NPC", "PlayerSpawn", "GrassZone"
    x: number;
    y: number;
    w: number;
    h: number;
    fields: Record<string, unknown>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parseLDtk(json: any, levelIndex = 0): TilemapData {
    const level = json.levels?.[levelIndex] ?? json;
    const pxW: number = level.pxWid;
    const pxH: number = level.pxHei;
    const layers: TileLayer[] = [];
    const solids: Rect[] = [];
    const entities: EntityDef[] = [];

    const tileW: number = json.defaultGridSize ?? 16;
    const tileH: number = json.defaultGridSize ?? 16;

    for (const layer of (level.layerInstances ?? []).reverse()) {
        const id: string = layer.__identifier;

        // --- Tile layers ---
        if (layer.__type === 'Tiles' || layer.__type === 'AutoLayer') {
            const tilesetPath: string = layer.__tilesetRelPath ?? '';
            const tiles: TileDef[] = (layer.gridTiles ?? layer.autoLayerTiles ?? []).map(
                (t: { px: [number, number]; src: [number, number]; f: number }) => ({
                    px: t.px,
                    src: t.src,
                    f: t.f,
                })
            );
            layers.push({ name: id, tiles, tilesetPath });
        }

        // --- Collision layer (IntGrid named "Collisions") ---
        if (layer.__type === 'IntGrid' && id === 'Collisions') {
            const gridSize: number = layer.__gridSize ?? tileW;
            const csvValues: number[] = layer.intGridCsv ?? [];
            const cols = Math.floor(pxW / gridSize);
            csvValues.forEach((v, i) => {
                if (v !== 0) {
                    const col = i % cols;
                    const row = Math.floor(i / cols);
                    solids.push({
                        x: col * gridSize,
                        y: row * gridSize,
                        w: gridSize,
                        h: gridSize,
                    });
                }
            });
        }

        // --- Entity layer ---
        if (layer.__type === 'Entities') {
            for (const e of layer.entityInstances ?? []) {
                const fields: Record<string, unknown> = {};
                for (const f of e.fieldInstances ?? []) {
                    fields[f.__identifier] = f.__value;
                }
                entities.push({
                    type: e.__identifier,
                    x: e.px[0],
                    y: e.px[1],
                    w: e.width,
                    h: e.height,
                    fields,
                });
            }
        }
    }

    return {
        tileWidth: tileW,
        tileHeight: tileH,
        cols: Math.floor(pxW / tileW),
        rows: Math.floor(pxH / tileH),
        layers,
        solids,
        entities,
    };
}
