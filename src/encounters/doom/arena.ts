import type { ArenaConfig } from '../../core/arena/ArenaConfig';
import { CollisionFlag } from '../../rs/collision/CollisionFlag';
import { createCollisionMap, overlayCollisionMap } from '../../rs/collision/WalkabilityAnalyzer';
import type { Coordinate } from '../../types/simulation';
import { DOOM_ARENA_CUTS, DOOM_ARRIVAL_TILE, DOOM_FLOOR, DOOM_SIZE, DOOM_SPAWN_TILE } from './constants';

export const tileKey = (x: number, y: number): string => `${x},${y}`;

/** The Doom's south-west tile as delve 8 opens. */
export function doomSpawnTile(): Coordinate {
  return [...DOOM_SPAWN_TILE] as Coordinate;
}

/** Where the player lands on delve 8. */
export function doomArrivalTile(): Coordinate {
  return [...DOOM_ARRIVAL_TILE] as Coordinate;
}

/** Delve 8's floor: the arena rectangle less its cut corner, 623 tiles. */
export function doomFloorTiles(): string[] {
  const cut = new Set(DOOM_ARENA_CUTS.map(([x, y]) => tileKey(x, y)));
  const tiles: string[] = [];
  for (let x = DOOM_FLOOR.minX; x <= DOOM_FLOOR.maxX; x++) {
    for (let y = DOOM_FLOOR.minY; y <= DOOM_FLOOR.maxY; y++) {
      if (!cut.has(tileKey(x, y))) tiles.push(tileKey(x, y));
    }
  }
  return tiles;
}

let placeholder: ArenaConfig | null = null;

/**
 * The arena before the cache bake replaces it, and the one every cache-free test runs on: the floor
 * with no interior collision, which is what the bake of 55_100 yields (`doomArena.cache.test.ts`
 * compares them when the pinned cache is present).
 */
export function doomPlaceholderArena(): ArenaConfig {
  if (placeholder) return placeholder;
  const { minX, maxX, minY, maxY } = DOOM_FLOOR;
  placeholder = {
    bounds: { minX, maxX, minY, maxY, width: maxX - minX + 1, height: maxY - minY + 1 },
    walkableTiles: new Set(doomFloorTiles()),
    collisionMap: null,
  };
  return placeholder;
}

/** Cache 2772: loc 57286 `DOM_ROCK` blocks walking (clip type 1) and not projectiles. */
const ROCK_FLAGS = CollisionFlag.OBJECT;
const COLLISION_MAP_SIZE = 64;

/**
 * `base` with the standing rocks blocked. A null walkable set stays null, and a base with no
 * collision map and no rocks is returned as it is, as the Inferno's pillars do.
 */
export function composeDoomArena(base: ArenaConfig, rocks: readonly Coordinate[]): ArenaConfig {
  if (rocks.length === 0) return base;
  const collisionMap = base.collisionMap
    ? overlayCollisionMap(base.collisionMap)
    : createCollisionMap(COLLISION_MAP_SIZE, COLLISION_MAP_SIZE);
  const walkableTiles = base.walkableTiles ? new Set(base.walkableTiles) : null;
  for (const [x, y] of rocks) {
    if (base.collisionMap) collisionMap.flag(x, y, ROCK_FLAGS);
    walkableTiles?.delete(tileKey(x, y));
  }
  return { bounds: base.bounds, walkableTiles, collisionMap: base.collisionMap ? collisionMap : null };
}

/**
 * The tile a spray of acid falls on, from his south-west tile: `lateral` tiles along the edge that faces
 * `side` (0 to his width less one) and `depth` tiles out from it, 0 being his own edge row ("also under
 * itself"). Simulator policy 6. One rule for the fight's sprays and the acid a run opens with.
 */
export function doomSprayTile(boss: Coordinate, side: Coordinate, lateral: number, depth: number): Coordinate {
  const [vx, vy] = side;
  const edge = vx > 0 || vy > 0 ? DOOM_SIZE - 1 : 0;
  return vx !== 0 ? [boss[0] + edge + vx * depth, boss[1] + lateral] : [boss[0] + lateral, boss[1] + edge + vy * depth];
}

/**
 * Whether a rock stands on the straight line from `from` to `to`, short of `to`: the cover a Car Slam
 * respects (W-S: rocks shielded by another rock survive it, and so does a player behind one). The
 * line visits one tile per step of the longer axis, rounding the other. Simulator policy 10.
 */
export function isCoveredByRock(from: Coordinate, to: Coordinate, rocks: ReadonlySet<string>): boolean {
  const steps = Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]));
  for (let step = 1; step < steps; step++) {
    const x = Math.round(from[0] + ((to[0] - from[0]) * step) / steps);
    const y = Math.round(from[1] + ((to[1] - from[1]) * step) / steps);
    if (rocks.has(tileKey(x, y))) return true;
  }
  return false;
}
