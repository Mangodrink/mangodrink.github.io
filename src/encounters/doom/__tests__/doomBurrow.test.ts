import { describe, expect, it } from 'vitest';
import type { Coordinate } from '../../../types/simulation';
import { doomFloorTiles, isCoveredByRock, tileKey } from '../arena';
import { attack, type DoomRun, type DoomTraceRow, startDoomRun, walk } from '../trace';
import { QUIET, restoreArenaAfterEach, toBurrow, toShield } from './doomTestKit';
import { DOOM_OBSERVED as SEEN } from './fixtures/doomObservations';

restoreArenaAfterEach();

const apart = (a: Coordinate, b: Coordinate) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));

/** A run taken to the tick he burrows, and the rocks that fell as he did. */
function burrowed(seed: number): { run: DoomRun; burrowTick: number; fell: number } {
  const run = startDoomRun({ seed, mechanics: QUIET });
  toShield(run);
  // Any rock thrown before the shield lands within ten ticks; the count after that is the burrow's.
  for (let tick = 0; tick < 10; tick++) run.step();
  const before = run.visuals().rocks.length;
  const burrowTick = toBurrow(run).engineTick;
  // The fallen rocks stand the tick after his burrowed form appears.
  expect(run.visuals().rocks.length).toBe(before);
  run.step();
  return { run, burrowTick, fell: run.visuals().rocks.length - before };
}

/** The ticks his tile changes, from the rows given. */
function moves(rows: readonly DoomTraceRow[]): { tick: number; from: Coordinate; to: Coordinate }[] {
  const out: { tick: number; from: Coordinate; to: Coordinate }[] = [];
  for (let index = 1; index < rows.length; index++) {
    const before = rows[index - 1]!.bossTile;
    const after = rows[index]!.bossTile;
    if (before && after && (before[0] !== after[0] || before[1] !== after[1])) {
      out.push({ tick: rows[index]!.engineTick, from: before, to: after });
    }
  }
  return out;
}

describe('the burrow', () => {
  it('drops 15 or 16 rocks, then runs three times at up to eight tiles a tick, a slam after each', () => {
    const { run, burrowTick, fell } = burrowed(9);
    expect(fell).toBeGreaterThanOrEqual(SEEN.burrowRocks[0]);
    expect(fell).toBeLessThanOrEqual(SEEN.burrowRocks[1]);
    const rows = run.stepUntil((row) => row.phase === 'normal', 120);
    const shots = rows.filter((row) => row.attacks.some((entry) => entry.name === 'dash')).map((row) => row.engineTick);
    const slams = rows.filter((row) => row.attacks.some((entry) => entry.name === 'slam')).map((row) => row.engineTick);
    expect(slams).toHaveLength(SEEN.runsPerBurrow);
    // Each run starts with a step: the first after he burrows, then the first after each slam.
    const moveTicks = moves(rows).map((step) => step.tick);
    const runStarts = [moveTicks[0]!, ...slams.slice(0, -1).map((slam) => moveTicks.find((tick) => tick > slam)!)];
    expect(runStarts[0]! - burrowTick).toBe(SEEN.burrowToFirstRun);
    // He fires as he runs, each shot logged as a 'dash': every second tick on one clock for the whole burrow,
    // on the ticks he moves and the tick after each run's last step, so no such tick on the clock goes unfired.
    const shotTicks = new Set<number>();
    for (const [index, start] of runStarts.entries()) {
      const end = slams[index]!;
      const ran = moveTicks.filter((tick) => tick >= start && tick < end);
      for (const tick of [...ran, ran[ran.length - 1]! + 1]) shotTicks.add(tick);
    }
    expect(shots.length).toBeGreaterThan(0);
    expect(new Set(shots.map((tick) => tick % 2)).size).toBe(1);
    const parity = shots[0]! % 2;
    expect(shots).toEqual([...shotTicks].filter((tick) => tick % 2 === parity).sort((a, b) => a - b));
    for (let index = 1; index < runStarts.length; index++) {
      expect(runStarts[index]! - slams[index - 1]!).toBe(SEEN.slamToNextRun);
    }
    // Eight tiles a tick: a long run covers eight in its first tick, and no tick covers more.
    expect(Math.max(0, ...moves(rows).map((step) => apart(step.from, step.to)))).toBe(SEEN.dashSpeed);
    const flights = rows.flatMap((row) => row.attacks).filter((entry) => entry.name === 'dash');
    expect(flights.every((entry) => entry.impactTick - entry.launchTick === 3)).toBe(true);
  });

  it('tramples a player who stays in his way, once a run, and resets its charge on any hit', () => {
    let checked = false;
    for (let seed = 30; seed <= 60 && !checked; seed++) {
      const { run, burrowTick } = burrowed(seed);
      const rows = run.stepUntil((row) => row.engineTick === burrowTick + SEEN.burrowToFirstRun + 2, 12);
      const trample = rows.flatMap((row) => row.damage).filter((entry) => entry.source === 'DoomTrample');
      if (trample.length === 0) continue;
      checked = true;
      expect(trample).toEqual([{ source: 'DoomTrample', damage: 40, prayedCorrectly: null }]);
      const boss = run.boss()!;
      const [px, py] = run.player.position;
      expect(
        px >= boss.position[0] && px < boss.position[0] + 5 && py >= boss.position[1] && py < boss.position[1] + 5,
      ).toBe(false);
      expect(run.state().charge?.kind).toBe('burrow');
      const hit = run.stepUntil(
        (row) => row.bossHitsplats.length > 0,
        20,
        (last) => (last?.playerShot ? [] : [attack()]),
      );
      expect(run.state().charge?.fireTick).toBe(hit[hit.length - 1]!.engineTick + 20);
    }
    expect(checked).toBe(true);
  });
});

describe('his eye', () => {
  it('is placed three ticks before the run, the way the player stood as that tick began, whatever the player does next', () => {
    const { run, burrowTick } = burrowed(9);
    const runTick = burrowTick + SEEN.burrowToFirstRun;
    const before = [...run.boss()!.position] as Coordinate;
    const [cx, cy] = [before[0] + 2, before[1] + 2];
    // Stood due west of his centre as the eye's tick begins, then due north from the next tick on.
    const stand = (tile: Coordinate) => {
      (run.player as unknown as { position: Coordinate }).position = [...tile] as Coordinate;
      return [walk(tile[0], tile[1])];
    };
    const west: Coordinate = [cx - 6, cy];
    const north: Coordinate = [cx, cy + 6];
    run.stepUntil((row) => row.engineTick === runTick - SEEN.eyeBeforeRun - 1, 10);
    run.step(stand(west));
    run.step(stand(north));
    const ran = run.stepUntil(
      (row) => row.engineTick === runTick,
      6,
      () => stand(north),
    );
    const moved = ran[ran.length - 1]!.bossTile!;
    // West, though the player had stood north of him for the two ticks before he ran.
    expect(moved[1]).toBe(before[1]);
    expect(moved[0]).toBeLessThan(before[0]);
  });

  it('sends him to the edge of the arena square, over its cut corner tiles', () => {
    const run = startDoomRun({ seed: 9, mechanics: QUIET });
    const encounter = run.encounter as unknown as Record<string, unknown>;
    const place = Reflect.get(run.encounter, 'placeEye') as (
      boss: unknown,
      player: unknown,
      burrow: unknown,
      ctx: unknown,
    ) => void;
    const burrow = { path: [] as Coordinate[], destination: null as Coordinate | null, eye: null as Coordinate | null };
    // He stands in the south-west corner's column; the player is due south, past the cut tiles (19,25), (19,26).
    const boss = { position: [19, 32] as Coordinate };
    const player = { position: [21, 27] as Coordinate };
    place.call(encounter, boss, player, burrow, { tickEvents: { emit: () => undefined } });
    expect(burrow.destination).toEqual([19, 25]);
  });
});

describe('the Car Slam', () => {
  /** The same run to the end of his first run, then one choice: where to stand for its slam. */
  function toFirstSlam(seed: number) {
    const { run } = burrowed(seed);
    const rows = run.stepUntil(
      (row) => moves([row]).length === 0 && row.attacks.some((entry) => entry.name === 'dash'),
      40,
    );
    let last = rows[rows.length - 1]!;
    for (let guard = 0; guard < 12; guard++) {
      const next = run.step();
      const still = next.bossTile?.[0] === last.bossTile?.[0] && next.bossTile?.[1] === last.bossTile?.[1];
      last = next;
      if (still) break;
    }
    return { run, end: last };
  }

  /** Floor tiles near the player, free of rocks and of his footprint, and whether a rock covers each. */
  function standings(run: DoomRun, end: DoomTraceRow) {
    const boss = end.bossTile!;
    const centre: Coordinate = [boss[0] + 2, boss[1] + 2];
    const rocks = new Set(run.visuals().rocks.map(([x, y]) => tileKey(x, y)));
    const under = (x: number, y: number) => x >= boss[0] && x < boss[0] + 5 && y >= boss[1] && y < boss[1] + 5;
    return doomFloorTiles()
      .map((key) => key.split(',').map(Number) as Coordinate)
      .filter(([x, y]) => !rocks.has(tileKey(x, y)) && !under(x, y) && apart([x, y], run.player.position) <= 5)
      .map((tile) => ({ tile, covered: isCoveredByRock(centre, tile, rocks) }))
      .sort((a, b) => apart(a.tile, run.player.position) - apart(b.tile, run.player.position));
  }

  it('hits a player in the open and not one standing behind a rock, from the same run', () => {
    let tested = false;
    for (let seed = 1; seed <= 40 && !tested; seed++) {
      const first = toFirstSlam(seed);
      const options = standings(first.run, first.end);
      const behind = options.find((option) => option.covered);
      const open = options.find((option) => !option.covered);
      if (!behind || !open) continue;
      tested = true;
      const slam = (run: DoomRun, tile: Coordinate) => {
        run.step([walk(tile[0], tile[1])]);
        const rows = run.stepUntil((row) => row.attacks.some((entry) => entry.name === 'slam'), 10);
        const landing = run.step();
        return { rows: [...rows, landing], slamTick: rows[rows.length - 1]!.engineTick };
      };
      const covered = slam(first.run, behind.tile);
      const again = toFirstSlam(seed);
      expect(again.end.engineTick).toBe(first.end.engineTick);
      const exposed = slam(again.run, open.tile);
      expect(exposed.slamTick).toBe(covered.slamTick);
      expect(covered.slamTick).toBe(first.end.engineTick - 1 + SEEN.runEndToSlam);
      const slamDamage = (rows: readonly DoomTraceRow[]) =>
        rows.flatMap((row) => row.damage).filter((entry) => entry.source === 'DoomCarSlam');
      expect(slamDamage(covered.rows)).toEqual([]);
      expect(slamDamage(exposed.rows)[0]?.damage).toBeGreaterThanOrEqual(30);
    }
    expect(tested).toBe(true);
  });

  it('crumbles the rocks in reach that no other rock shields, and a rock on his centre stops the whole slam', () => {
    const { run, end } = toFirstSlam(3);
    const boss = end.bossTile!;
    const centre: Coordinate = [boss[0] + 2, boss[1] + 2];
    const before = run.visuals().rocks;
    const rocks = new Set(before.map(([x, y]) => tileKey(x, y)));
    const blocked = rocks.has(tileKey(centre[0], centre[1]));
    run.stepUntil((row) => row.attacks.some((entry) => entry.name === 'slam'), 10);
    expect(run.visuals().rocks).toEqual(before);
    run.step();
    const after = new Set(run.visuals().rocks.map(([x, y]) => tileKey(x, y)));
    for (const [x, y] of before) {
      const key = tileKey(x, y);
      const doomed = blocked
        ? x === centre[0] && y === centre[1]
        : apart([x, y], centre) <= 15 && !isCoveredByRock(centre, [x, y], rocks);
      expect(after.has(key), key).toBe(!doomed);
    }
  });
});

describe('Rockblock', () => {
  it('a rock where his centre stops survives his run, even one long enough to pass over it, and stops the slam', () => {
    let tested = false;
    for (let seed = 1; seed <= 40 && !tested; seed++) {
      const { run } = burrowed(seed);
      // Step to the tick the eye is placed, before he moves.
      const placed = run.stepUntil(() => run.visuals().eye !== null, 20);
      if (run.visuals().eye === null || moves(placed).length > 0) continue;
      const burrow = Reflect.get(run.encounter, 'burrow') as { path: Coordinate[] };
      // Only a run of more than one tick passes his footprint over the eye before he stops on it.
      if (burrow.path.length <= SEEN.dashSpeed) continue;
      const eye = run.visuals().eye!;
      const addRock = Reflect.get(run.encounter, 'addRock') as (tile: Coordinate) => void;
      addRock.call(run.encounter, eye);
      const rows = run.stepUntil((row) => row.attacks.some((entry) => entry.name === 'slam'), 20);
      expect(moves(rows).length).toBeGreaterThan(1);
      const end = rows[rows.length - 1]!.bossTile!;
      expect([end[0] + 2, end[1] + 2]).toEqual(eye);
      expect(run.visuals().rocks).toContainEqual(eye);
      const landing = run.step();
      tested = true;
      // W-S "Rockblock": no hit, and only that rock crumbles.
      expect([...rows, landing].flatMap((row) => row.damage).filter((entry) => entry.source === 'DoomCarSlam')).toEqual(
        [],
      );
      expect(run.visuals().rocks).not.toContainEqual(eye);
    }
    expect(tested).toBe(true);
  });
});
