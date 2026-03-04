/**
 * AABB Collision — axis-aligned bounding box resolution.
 *
 * A "rect" is { x, y, w, h } in world pixel space.
 * Solid tiles come from the tilemap's collision layer.
 */

export interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface CollisionResult {
    resolved: { x: number; y: number };
    hitX: boolean;
    hitY: boolean;
}

/**
 * Resolves movement of a mover rect against a list of solid rects.
 * dx / dy are the intended velocity for this frame.
 * Returns the resolved position and collision flags.
 */
export function resolveCollision(
    mover: Rect,
    dx: number,
    dy: number,
    solids: Rect[],
): CollisionResult {
    let nx = mover.x + dx;
    let ny = mover.y + dy;
    let hitX = false;
    let hitY = false;

    // Resolve X first
    const movedX: Rect = { x: nx, y: mover.y, w: mover.w, h: mover.h };
    for (const s of solids) {
        if (overlaps(movedX, s)) {
            nx = dx > 0
                ? s.x - mover.w        // pushed left
                : s.x + s.w;           // pushed right
            hitX = true;
            break;
        }
    }

    // Resolve Y
    const movedY: Rect = { x: nx, y: ny, w: mover.w, h: mover.h };
    for (const s of solids) {
        if (overlaps(movedY, s)) {
            ny = dy > 0
                ? s.y - mover.h        // pushed up
                : s.y + s.h;           // pushed down
            hitY = true;
            break;
        }
    }

    return { resolved: { x: nx, y: ny }, hitX, hitY };
}

function overlaps(a: Rect, b: Rect): boolean {
    return (
        a.x < b.x + b.w &&
        a.x + a.w > b.x &&
        a.y < b.y + b.h &&
        a.y + a.h > b.y
    );
}

/** Check if two rects simply overlap (no resolution) */
export function rectsOverlap(a: Rect, b: Rect): boolean {
    return overlaps(a, b);
}
