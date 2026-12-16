import { describe, expect, it } from 'vitest';
import { doomArrivalTile, doomFloorTiles, doomSpawnTile, tileKey } from '../arena';
import { DOOM_STARTING_ACID } from '../constants';
import { buildDoomControls, DOOM_ATTACKS_KEY, DOOM_STARTING_ACID_KEY } from '../controls';
import { doomStartingPools } from '../startingAcid';
import { attack, equip, DOOM_FIXTURE_ITEMS as ITEM, pray, startDoomRun, walk } from '../trace';
import { CLEAN, findRun, killDoom, QUIET, restoreArenaAfterEach, SAFE, toT0 } from './doomTestKit';
import { DOOM_OBSERVED as SEEN } from './fixtures/doomObservations';

restoreArenaAfterEach();

describe('delve 8 from its first tick', () => {
  it('opens on tick 1 as a practice start: the arrival tile, no rocks and no Demonic Charge', () => {
    const run = startDoomRun({ seed: 11, mechanics: CLEAN });
    expect(run.state()).toMatchObject({ stage: 'arrival', phase: 'normal', demonicCharge: 0, charge: null });
    expect(run.player.position).toEqual(doomArrivalTile());
    expect(run.visuals()).toMatchObject({ acid: [], rocks: [], hole: null, debris: [] });
    // Nothing is up before T0, and he is targetable on it with delve 8's hitpoints.
    const first = run.step();
    expect(first).toMatchObject({ engineTick: 1, tick: null, bossTile: null });
    const t0 = toT0(run);
    expect(t0).toMatchObject({
      engineTick: SEEN.appearAfterLanding,
      bossTile: doomSpawnTile(),
      bossHp: SEEN.hitpoints,
      bossForm: 14707,
    });
    // His first attack starts six ticks after he appears.
    const rows = run.stepUntil((row) => row.attacks.length > 0, 12);
    expect(rows[rows.length - 1]?.tick).toBe(SEEN.firstAttackAfterT0);
  });

  it('opens by default on the acid delves 6 and 7 left, before the first tick', () => {
    expect(buildDoomControls().defaultMechanicsConfig[DOOM_STARTING_ACID_KEY]).toBe('delve8');
    const run = startDoomRun({ seed: 11 });
    const pools = doomStartingPools('delve8', 11);
    const tiles = (list: readonly (readonly number[])[]) => list.map(([x, y]) => tileKey(x!, y!)).sort();
    expect(tiles(run.visuals().acid)).toEqual(tiles(pools.map((pool) => pool.tile)));
    expect(run.visuals().rocks).toEqual([]);
    // Each pool is drawn turned as the run's seed has it, as one laid in the fight is.
    const turned = new Map(pools.map((pool) => [tileKey(pool.tile[0], pool.tile[1]), pool.rotation]));
    run.visuals().acid.forEach(([x, y], index) => {
      expect(run.visuals().acidRotations?.[index]).toBe(turned.get(tileKey(x, y)));
    });
  });

  it('lays the starting acid from the run seed alone: 18 to 54 pools for delve 8, more for a deep delve, none when off', () => {
    const floor = new Set(doomFloorTiles());
    const [fewest, most] = DOOM_STARTING_ACID.earlier;
    for (let seed = 1; seed <= 200; seed++) {
      const delve8 = doomStartingPools('delve8', seed);
      const deep = doomStartingPools('deep', seed);
      expect(doomStartingPools('none', seed)).toEqual([]);
      expect(doomStartingPools('delve8', seed)).toEqual(delve8);
      for (const list of [delve8, deep]) {
        const keys = list.map(({ tile }) => tileKey(tile[0], tile[1]));
        expect(new Set(keys).size).toBe(keys.length);
        expect(keys.every((key) => floor.has(key))).toBe(true);
        expect(list.every(({ rotation }) => rotation >= 0 && rotation <= 3)).toBe(true);
      }
      expect(delve8.length).toBeLessThanOrEqual(2 * most);
      // A deep delve has delve 8's floor under it: the same two delves, then delve 8's rules four times over.
      expect(deep.slice(0, delve8.length)).toEqual(delve8);
      expect(deep.length).toBeGreaterThan(delve8.length);
    }
    // BL: delve 8 opened on 19, 34, 40 and 53 pools in the normal-mode recordings.
    const counts = Array.from({ length: 200 }, (_, index) => doomStartingPools('delve8', index + 1).length);
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(2 * fewest - 4);
    const mean = counts.reduce((sum, count) => sum + count, 0) / counts.length;
    expect(mean).toBeGreaterThan(30);
    expect(mean).toBeLessThan(42);
  });

  it("takes the starting acid as the run's setup: an edit before the first tick lays it again, a later one does nothing", () => {
    const run = startDoomRun({ seed: 14, mechanics: CLEAN });
    expect(run.visuals().acid).toEqual([]);
    run.engine.setMechanicsConfig({ [DOOM_STARTING_ACID_KEY]: 'deep' });
    expect(run.visuals().acid).toHaveLength(doomStartingPools('deep', 14).length);
    run.engine.setMechanicsConfig({ [DOOM_STARTING_ACID_KEY]: 'delve8' });
    const opening = run.visuals().acid;
    expect(opening).toHaveLength(doomStartingPools('delve8', 14).length);
    run.step();
    run.engine.setMechanicsConfig({ [DOOM_STARTING_ACID_KEY]: 'none' });
    run.step();
    expect(run.visuals().acid).toEqual(opening);
  });

  it('keeps his rolls the same whatever acid the run opens with, and its pools burn as his sprays do', () => {
    const log = (mechanics: Record<string, unknown>) => {
      const run = startDoomRun({ seed: 21, mechanics: { ...SAFE, ...mechanics } });
      const rows = Array.from({ length: 80 }, () => run.step());
      return rows.flatMap((row) => row.attacks.map((entry) => `${row.engineTick}:${entry.name}:${entry.style}`));
    };
    const clean = log({});
    expect(clean.length).toBeGreaterThan(5);
    expect(log({ [DOOM_STARTING_ACID_KEY]: 'delve8' })).toEqual(clean);
    expect(log({ [DOOM_STARTING_ACID_KEY]: 'deep' })).toEqual(clean);

    // Stepping onto a starting pool once the fight is on burns, as a pool he sprayed does.
    let burned = false;
    for (let seed = 1; seed <= 40 && !burned; seed++) {
      const [from] = doomArrivalTile();
      const pool = doomStartingPools('delve8', seed).find(
        ({ tile }) => Math.abs(tile[0] - from) <= 6 && tile[1] <= 33 && tile[1] >= 27,
      );
      if (!pool) continue;
      const run = startDoomRun({
        seed,
        mechanics: { ...SAFE, [DOOM_STARTING_ACID_KEY]: 'delve8', [DOOM_ATTACKS_KEY]: false },
      });
      toT0(run);
      run.step([walk(pool.tile[0], pool.tile[1])]);
      const rows = run.stepUntil((row) => row.playerTile[0] === pool.tile[0] && row.playerTile[1] === pool.tile[1], 12);
      burned = [...rows, run.step()].some((row) => row.damage.some((entry) => entry.source === 'DoomAcidBlood'));
    }
    expect(burned).toBe(true);
  });

  it('attacks every four ticks with projectiles that fly five', () => {
    // Two standard attacks in a row, with larvae off so nothing else is in the log.
    const { rows } = findRun(
      { mechanics: QUIET },
      (_row, all) =>
        all.flatMap((row) => row.attacks).filter((entry) => entry.name === 'standard').length >= 2 &&
        all
          .flatMap((row) => row.attacks)
          .slice(0, 2)
          .every((entry) => entry.name === 'standard'),
      30,
    );
    const [first, second] = rows.flatMap((row) => row.attacks);
    // Compared with the recordings (fixtures/doomObservations.ts), not with the encounter's own constants.
    expect(second!.launchTick - first!.launchTick).toBe(SEEN.attackInterval);
    expect(first!.impactTick - first!.launchTick).toBe(SEEN.standardFlight);
  });

  it('sends melee-style projectiles as well as ranged and magic ones', () => {
    const { rows } = findRun(
      { mechanics: QUIET },
      (row) => row.attacks.some((entry) => entry.name === 'standard' && entry.style === 'melee'),
      40,
    );
    expect(rows[rows.length - 1]!.attacks.some((entry) => entry.style === 'melee')).toBe(true);
  });
});

describe('protection prayers', () => {
  it('the prayer up on the landing tick decides the hit, one tick late does not', () => {
    const scenario = () =>
      findRun(
        { mechanics: QUIET },
        (row) => row.attacks[0]?.name === 'standard' && row.attacks[0].style === 'magic',
        12,
      );
    // On time: Protect from Magic is clicked so that it is up as the projectile lands.
    const onTime = scenario();
    const impact = onTime.rows[onTime.rows.length - 1]!.attacks[0]!.impactTick;
    while (onTime.run.world.tick < impact - 1) onTime.run.step();
    const blocked = onTime.run.step([pray('magic')]);
    expect(blocked.engineTick).toBe(impact);
    expect(blocked.damage).toEqual([{ source: 'DoomOfMokhaiotl', damage: 0, prayedCorrectly: true }]);
    // One tick late: the same click a tick later meets a hit already taken.
    const late = scenario();
    expect(late.seed).toBe(onTime.seed);
    while (late.run.world.tick < impact - 1) late.run.step();
    const taken = late.run.step();
    expect(taken.damage).toHaveLength(1);
    expect(taken.damage[0]).toMatchObject({ source: 'DoomOfMokhaiotl', prayedCorrectly: false });
    // The wrong prayer is no better than none.
    const wrong = scenario();
    while (wrong.run.world.tick < impact - 1) wrong.run.step();
    expect(wrong.run.step([pray('missiles')]).damage[0]).toMatchObject({ prayedCorrectly: false });
  });
});

describe('the Rock Throw', () => {
  it('comes on about half his turns after a standard attack and about one in eleven after a Rock Throw', () => {
    // Forty fights' first 80 ticks: his opening turns, before any shield, with the player out of reach.
    let afterStandard = 0;
    let rocksAfterStandard = 0;
    let afterRock = 0;
    let rocksAfterRock = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const run = startDoomRun({ seed, mechanics: QUIET });
      toT0(run);
      const rows = Array.from({ length: 80 }, () => run.step());
      const turns = rows
        .flatMap((row) => row.attacks)
        .filter((entry) => entry.name === 'standard' || entry.name === 'rock')
        .map((entry) => entry.name);
      for (let index = 1; index < turns.length; index++) {
        if (turns[index - 1] === 'standard') {
          afterStandard += 1;
          if (turns[index] === 'rock') rocksAfterStandard += 1;
        } else {
          afterRock += 1;
          if (turns[index] === 'rock') rocksAfterRock += 1;
        }
      }
    }
    // The delve 8 recordings: 44 of 85 and 4 of 45.
    expect(rocksAfterStandard / afterStandard).toBeGreaterThan(0.38);
    expect(rocksAfterStandard / afterStandard).toBeLessThan(0.62);
    expect(rocksAfterRock).toBeGreaterThan(0);
    expect(rocksAfterRock / afterRock).toBeLessThan(0.3);
  });

  it('throws two rocks three ticks apart; each switches prayers off and lands where the player stood', () => {
    const { run, rows } = findRun(
      { mechanics: QUIET },
      (row, all) =>
        row.attacks[0]?.name === 'rock' && all.every((earlier) => earlier === row || earlier.attacks.length === 0),
      12,
    );
    const throwTick = rows[rows.length - 1]!.engineTick;
    const first = [...run.player.position] as [number, number];
    run.step([pray('magic')]);
    // The first rock shatters: prayers go off, and the player may pray again at once.
    const shatter = run.stepUntil((row) => row.engineTick === throwTick + SEEN.rockPrayerOff);
    expect(shatter[shatter.length - 2]!.playerPrayer).not.toBeNull();
    expect(shatter[shatter.length - 1]!.playerPrayer).toBeNull();
    // Step aside so the second rock has a tile of its own, praying again as you go.
    const second: [number, number] = [first[0] + 2, first[1]];
    run.step([walk(second[0], second[1]), pray('magic')]);
    const land = run.stepUntil((row) => row.engineTick === throwTick + SEEN.secondRockDelay + SEEN.rockLand + 1);
    expect(land.some((row) => row.playerPrayer === null)).toBe(true);
    expect(run.visuals().rocks).toEqual(expect.arrayContaining([first, second]));
    expect(run.visuals().rocks).toHaveLength(2);
    // Each rock fires its own projectiles as it lands.
    const fired = [...shatter, ...land]
      .flatMap((row) => row.attacks)
      .filter((entry) => entry.name === 'rock-projectile');
    expect(fired.length).toBe(2 * SEEN.rockProjectileImpacts.length);
    const firstImpacts = fired.slice(0, SEEN.rockProjectileImpacts.length).map((entry) => entry.impactTick - throwTick);
    expect(firstImpacts).toEqual([...SEEN.rockProjectileImpacts]);
  });

  it('takes three of his attack turns when no melee charge comes with it', () => {
    const { run, rows } = findRun(
      { mechanics: QUIET },
      (row, all) =>
        row.attacks[0]?.name === 'rock' &&
        row.charge === null &&
        all.every((earlier) => earlier === row || earlier.attacks.length === 0),
      12,
    );
    const throwTick = rows[rows.length - 1]!.engineTick;
    const next = run.stepUntil(
      (row) => row.attacks.some((entry) => entry.name !== 'rock-projectile' && entry.name !== 'rock'),
      20,
    );
    expect(run.state().charge).toBeNull();
    expect(next[next.length - 1]!.engineTick).toBe(throwTick + SEEN.rockThrowTurns * SEEN.attackInterval);
  });

  it('misses a player who walks out of the marked tiles, and still leaves the rock behind', () => {
    const { run, rows } = findRun({ mechanics: QUIET }, (row) => row.attacks[0]?.name === 'rock', 12);
    const throwTick = rows[rows.length - 1]!.engineTick;
    run.stepUntil((row) => row.engineTick === throwTick + SEEN.rockPrayerOff);
    const marked = run.visuals().debris.map((mark) => mark.tile);
    const stood = [...run.player.position] as [number, number];
    expect(marked).toContainEqual(stood);
    // Five tiles clear of where it shattered: outside the nine-by-nine the debris falls in.
    const safe: [number, number] = [stood[0] - 5, stood[1]];
    expect(marked).not.toContainEqual(safe);
    run.step([walk(safe[0], safe[1])]);
    const land = run.stepUntil((row) => row.engineTick === throwTick + SEEN.rockLand);
    expect(land.flatMap((row) => row.damage).map((entry) => entry.source)).not.toContain('DoomRockfall');
    expect(run.visuals().rocks).toContainEqual(stood);
  });
});

describe('the melee charge', () => {
  const charging = () => findRun({ mechanics: QUIET }, (row) => row.charge?.kind === 'melee', 60);

  it('starts two ticks after its throw; a melee hit ends it, adds a fifth of the strength bonus, and delays his next attack', () => {
    const { run, rows } = charging();
    const throwTick = rows[rows.length - 1]!.engineTick;
    const charge = run.state().charge!;
    expect(charge.startTick - throwTick).toBe(SEEN.chargeAfterThrow);
    expect(charge.fireTick - charge.startTick).toBe(SEEN.meleeChargeTicks);
    while (run.world.tick < charge.startTick - 1) run.step();
    const hpBefore = run.boss()!.vitals.hp;
    run.step([equip(ITEM.crystalHalberd), attack()]);
    const punish = run.stepUntil((row) => row.charge === null, 8);
    const swing = punish.find(
      (row) => row.playerShot?.target === 'doom-boss' && row.playerWeapon === ITEM.crystalHalberd,
    );
    expect(swing).toBeDefined();
    const endTick = punish[punish.length - 1]!.engineTick;
    // Crystal halberd: +118 Strength, so 23 on top of the hit.
    expect(hpBefore - run.boss()!.vitals.hp).toBeGreaterThanOrEqual(23);
    // The charge ends as the hit lands, before the beam.
    expect(endTick).toBe(swing!.playerShot!.impactTick);
    expect(endTick).toBeLessThan(charge.fireTick);
    // His next attack is counted from the swing, as the recordings count it.
    const next = run.stepUntil((row) => row.attacks.some((entry) => entry.name !== 'rock-projectile'), 20);
    expect(next.flatMap((row) => row.attacks).map((entry) => entry.name)).not.toContain('beam');
    expect(next[next.length - 1]!.engineTick).toBe(swing!.engineTick + SEEN.punishDelay);
  });

  it('ranged hits do nothing while he charges, and the beam then lands for 99', () => {
    const { run } = charging();
    const charge = run.state().charge!;
    run.step([attack()]);
    const rows = run.stepUntil((row) => row.damage.some((entry) => entry.source === 'DoomBeam'), 30);
    const during = rows.filter((row) => row.engineTick >= charge.startTick && row.engineTick < charge.fireTick);
    expect(during.flatMap((row) => row.bossHitsplats).every((amount) => amount === 0)).toBe(true);
    expect(during.flatMap((row) => row.bossHitsplats).length).toBeGreaterThan(0);
    const beam = rows[rows.length - 1]!;
    expect(beam.engineTick).toBe(charge.fireTick + 1);
    expect(beam.damage.find((entry) => entry.source === 'DoomBeam')?.damage).toBe(SEEN.beamDamage);
    const next = run.stepUntil((row) => row.attacks.some((entry) => entry.name !== 'rock-projectile'), 20);
    expect(next[next.length - 1]!.engineTick).toBe(charge.fireTick + SEEN.attackAfterBeam);
  });
});

describe('with his attacks switched off', () => {
  it('he appears and stands idle', () => {
    const run = startDoomRun({ seed: 5, mechanics: { [DOOM_ATTACKS_KEY]: false } });
    const rows = run.stepUntil((row) => row.engineTick === 60);
    expect(rows.flatMap((row) => row.attacks)).toEqual([]);
    expect(rows.flatMap((row) => row.damage)).toEqual([]);
    expect(run.boss()?.vitals.hp).toBe(SEEN.hitpoints);
  });
});

describe('clearing delve 8', () => {
  it('ends the run: the delve time in chat, the burrow hole five ticks on, and the victory', () => {
    const run = startDoomRun({ seed: 9 });
    toT0(run);
    const kill = killDoom(run);
    // The practice tool's kill is made between ticks, so it carries the tick before.
    const killTick = kill.engineTick - 1;
    expect(run.state()).toMatchObject({ stage: 'complete', killTick });
    expect(kill.messages).toEqual([expect.stringMatching(/^Delve level: 8 duration: \d+:\d\d\.\d\d$/)]);
    expect(run.encounter.getOutcome()).toMatchObject({ phase: 'resolving', decisiveTick: killTick });
    const opened = run.stepUntil(() => run.visuals().hole !== null, 12);
    expect(opened[opened.length - 1]!.engineTick).toBe(killTick + SEEN.holeAfterKill);
    expect(run.visuals().hole).toEqual(doomSpawnTile());
    const gone = run.stepUntil((row) => row.bossTile === null, 12);
    expect(gone[gone.length - 1]!.engineTick).toBe(killTick + SEEN.removedAfterKill);
  });
});
