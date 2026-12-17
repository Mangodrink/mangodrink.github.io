import { describe, expect, it, vi } from 'vitest';
import { CombatSystem } from '../../../core/combat/CombatSystem';
import { isEncounterVisualEvent } from '../../../core/events/encounterVisual';
import { doomLarvaState } from '../../../npcs/doom/actors';
import type { Coordinate } from '../../../types/simulation';
import { doomFloorTiles, tileKey } from '../arena';
import { DOOM_BOSS_ID as BOSS, DOOM_MESSAGES, DOOM_SHIELD_HP } from '../constants';
import { DOOM_CLIPS } from '../DoomEncounter';
import {
  attack,
  type DoomRun,
  type DoomTraceRow,
  equip,
  DOOM_FIXTURE_ITEMS as ITEM,
  spec,
  startDoomRun,
  walk,
} from '../trace';
import {
  findRun,
  killDoom,
  QUIET,
  restoreArenaAfterEach,
  SAFE,
  setDoomHp,
  toShield,
  toSurface,
  toT0,
} from './doomTestKit';
import { DOOM_OBSERVED as SEEN } from './fixtures/doomObservations';

restoreArenaAfterEach();

const apart = (a: Coordinate, b: Coordinate) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
/** His centre tile: the middle of his 5 by 5 footprint from (29, 35). */
const CENTRE: Coordinate = [31, 37];
const OWN_HP = Math.floor(SEEN.hitpoints * 0.7);

const shotsAt = (rows: readonly DoomTraceRow[], id: string) =>
  rows.filter((row) => row.playerShot?.target === id).map((row) => row.engineTick);
/** The tick of the player's next shot at the Doom, stepping with the Doom as the target. */
function nextDoomShot(run: DoomRun): number {
  const first = run.step([attack()]);
  if (first.playerShot?.target === BOSS) return first.engineTick;
  const rows = run.stepUntil((row) => row.playerShot?.target === BOSS, 12);
  return rows[rows.length - 1]!.engineTick;
}
/** The bow's own delay: the ticks between two shots running at the Doom. */
function bowDelay(bow: number): number {
  const run = startDoomRun({ seed: 4, mechanics: QUIET });
  run.step([equip(bow)]);
  for (let tick = 0; tick < 6; tick++) run.step();
  const first = nextDoomShot(run);
  return nextDoomShot(run) - first;
}

describe('demonic larvae outside the shield', () => {
  const withLarva = () => findRun({ mechanics: SAFE }, (row) => row.larvae.length > 0, 120);

  it('drop giant, as ranged or magic ones', () => {
    const { run, rows } = withLarva();
    const [larva] = rows[rows.length - 1]!.larvae;
    expect(['range', 'magic']).toContain(larva!.style);
    expect(run.world.getNpc(larva!.id)?.vitals.hp).toBe(4);
  });

  it('one that reaches his centre heals him and hits the player three times as hard, on the same tick, and adds a Demonic Charge', () => {
    const { run } = withLarva();
    const hpBefore = run.boss()!.vitals.hp;
    const rows = run.stepUntil((row) => row.demonicCharge === 1, 80);
    expect(run.boss()!.vitals.hp).toBe(Math.min(SEEN.hitpoints, hpBefore + 30));
    expect(rows[rows.length - 1]!.larvae).toEqual([]);
    // RSP: the player's hit comes with his heal, not after it.
    expect(rows[rows.length - 1]!.damage).toContainEqual({ source: 'DoomLarvaLeak', damage: 3, prayedCorrectly: null });
    // Each stack makes the next one worse.
    const next = run.stepUntil((row) => row.demonicCharge === 2, 400);
    expect(next[next.length - 1]!.damage).toContainEqual({ source: 'DoomLarvaLeak', damage: 6, prayedCorrectly: null });
  });

  it('takes only its own style: a ranged giant falls to two demonbane arrows, a magic one shrugs them off', () => {
    const ranged = findRun({ mechanics: SAFE }, (row) => row.larvae.some((larva) => larva.style === 'range'), 160);
    const target = ranged.rows[ranged.rows.length - 1]!.larvae.find((larva) => larva.style === 'range')!;
    // Demonbane on a larva waives the attack delay, so arrows go out every tick until it dies: two land.
    const first = ranged.run.step([attack({ id: target.id })]);
    const killed = ranged.run.stepUntil(() => !ranged.run.world.getNpc(target.id)?.alive, 20);
    const death = killed[killed.length - 1]!.engineTick;
    const landed = [first, ...killed].filter((row) => row.playerShot !== null && row.playerShot.impactTick <= death);
    expect(landed.length).toBe(2);

    const magic = findRun({ mechanics: SAFE }, (row) => row.larvae.some((larva) => larva.style === 'magic'), 160);
    const other = magic.rows[magic.rows.length - 1]!.larvae.find((larva) => larva.style === 'magic')!;
    magic.run.step([attack({ id: other.id })]);
    const rows = magic.run.stepUntil((row) => row.messages.includes(DOOM_MESSAGES.larvaResists), 12);
    expect(rows[rows.length - 1]!.messages).toContain(DOOM_MESSAGES.larvaResists);
    expect(magic.run.world.getNpc(other.id)?.vitals.hp).toBe(4);
  });
});

describe('attacking a larva', () => {
  /** A run with a giant of `style` alive, the player holding `bow` with no attack delay left to run. */
  function withGiant(style: 'range' | 'magic', bow: number = ITEM.twistedBow) {
    const found = findRun({ mechanics: SAFE }, (row) => row.larvae.some((larva) => larva.style === style), 160);
    const target = found.rows[found.rows.length - 1]!.larvae.find((larva) => larva.style === style)!;
    found.run.step([equip(bow)]);
    // Long enough for whatever delay the bow came in with to run out.
    for (let tick = 0; tick < 6; tick++) found.run.step();
    return { run: found.run, id: target.id };
  }
  it('can be shot every tick whatever delay is running, and the player holds fire once the killing shot is on its way', () => {
    const { run, id } = withGiant('range');
    const first = run.step([attack({ id })]);
    const rows = [first, ...run.stepUntil(() => !run.world.getNpc(id)?.alive, 20)];
    for (let tick = 0; tick < 4; tick++) rows.push(run.step());
    const shots = shotsAt(rows, id);
    // W-S: "may be attacked on attack cooldown". RSP-1164: the Bow of Faerdhinen fired on two ticks running at a
    // 2-hitpoint larva, and no more. A giant has 4, and a bow that is not demonbane takes 1 a shot.
    expect(shots).toEqual([0, 1, 2, 3].map((index) => first.engineTick + index));
    expect(run.world.getNpc(id)?.alive ?? false).toBe(false);
  });

  it('is shot while the delay of a shot at the Doom runs: the tick after it', () => {
    const { run, id } = withGiant('range', ITEM.scorchingBow);
    const doom = nextDoomShot(run);
    const row = run.step([attack({ id })]);
    expect(row.engineTick).toBe(doom + 1);
    expect(row.playerShot?.target).toBe(id);
  });

  it('adds no delay with a demonbane bow: the next shot at the Doom comes when the last one at him allows', () => {
    // BL: after demonbane or Eye attacks on larvae and volatile earth, the next shot at the Doom with the same bow
    // came at the earlier shot's own delay or later, never sooner (46 of 46).
    const delay = bowDelay(ITEM.scorchingBow);
    const { run, id } = withGiant('range', ITEM.scorchingBow);
    const doom = nextDoomShot(run);
    // Two demonbane arrows kill a giant: the ticks after the shot at the Doom.
    const larva = [run.step([attack({ id })]), run.step()];
    expect(shotsAt(larva, id)).toEqual([doom + 1, doom + 2]);
    expect(nextDoomShot(run)).toBe(doom + delay);
  });

  it('lets the next shot go the tick after a demonbane shot at a larva when no delay was running', () => {
    const { run, id } = withGiant('range', ITEM.scorchingBow);
    const larva = run.step([attack({ id })]);
    expect(larva.playerShot?.target).toBe(id);
    expect(nextDoomShot(run)).toBe(larva.engineTick + 1);
  });

  it("adds the bow's own delay with a bow that is not demonbane, from the shot at the larva", () => {
    // W-S: "non-demonbane attacks incur the weapon's attack delay afterwards". BL: a Twisted bow shot at a volatile
    // earth, then the Doom 5 ticks on (3 of 3).
    const delay = bowDelay(ITEM.twistedBow);
    const { run, id } = withGiant('range');
    const doom = nextDoomShot(run);
    const larva = run.step([attack({ id })]);
    expect(larva.engineTick).toBe(doom + 1);
    expect(larva.playerShot?.target).toBe(id);
    expect(nextDoomShot(run)).toBe(larva.engineTick + delay);
  });

  it('does nothing to a larva praying against the style, and such a shot never shortens the delay', () => {
    const adjust = vi.spyOn(CombatSystem.prototype, 'adjustLastAttackDelay');
    try {
      const delay = bowDelay(ITEM.scorchingBow);
      const { run, id } = withGiant('magic', ITEM.scorchingBow);
      const doom = nextDoomShot(run);
      adjust.mockClear();
      // The player may have a step to take first: the first shot at the larva is what counts.
      const rows = [run.step([attack({ id })])];
      while (rows[rows.length - 1]!.playerShot?.target !== id && rows.length < 4) rows.push(run.step());
      const larva = rows[rows.length - 1]!;
      expect(larva.playerShot?.target).toBe(id);
      // Inside the delay the shot at the Doom left.
      expect(larva.engineTick).toBeLessThan(doom + delay);
      // W-L2: "no longer reduces the attack delay", demonbane or not: the later of the two delays stands.
      expect(adjust.mock.calls.map((call) => call[2])).toEqual(['keep-longer']);
      run.stepUntil((row) => row.messages.includes(DOOM_MESSAGES.larvaResists), 12);
      expect(run.world.getNpc(id)?.vitals.hp).toBe(4);
      expect(nextDoomShot(run)).toBeGreaterThanOrEqual(Math.max(doom + delay, larva.engineTick + delay));
    } finally {
      adjust.mockRestore();
    }
  });

  it('waives the delay for demonbane on the right style and leaves it alone for a plain bow', () => {
    const adjust = vi.spyOn(CombatSystem.prototype, 'adjustLastAttackDelay');
    try {
      const demonbane = withGiant('range', ITEM.scorchingBow);
      adjust.mockClear();
      demonbane.run.step([attack({ id: demonbane.id })]);
      expect(adjust.mock.calls.map((call) => call[2])).toEqual(['waive']);

      const plain = withGiant('range');
      adjust.mockClear();
      plain.run.step([attack({ id: plain.id })]);
      expect(adjust.mock.calls).toEqual([]);
    } finally {
      adjust.mockRestore();
    }
  });

  it('crawls one tile over two ticks (RSP: every larva step is a crawl)', () => {
    const { run, rows } = findRun({ mechanics: SAFE }, (row) => row.larvae.length > 0, 120);
    const id = rows[rows.length - 1]!.larvae[0]!.id;
    const start = run.world.getNpc(id)!.position;
    run.stepUntil(() => {
      const at = run.world.getNpc(id)?.position;
      return at !== undefined && (at[0] !== start[0] || at[1] !== start[1]);
    }, 20);
    const larva = run.world.getNpc(id)!;
    expect(larva.crawlMovement).toEqual({
      from: start,
      to: larva.position,
      startTick: expect.any(Number),
    });
  });
});

describe("a larva's 30 ticks (RSP; BL)", () => {
  /** Every larva of a run through a shield phase and the burrow after it: the tick it dropped and the last it was seen. */
  const lives = (seed: number) => {
    const run = startDoomRun({ seed, mechanics: SAFE });
    toShield(run);
    const seen = new Map<string, { dropped: number; last: DoomTraceRow; tile: Coordinate }>();
    const rows: DoomTraceRow[] = [];
    // The shield stands its whole charge, the player idle: larvae drop to its end and are still out as he burrows.
    for (let tick = 0; tick < 90; tick++) {
      const row = run.step();
      rows.push(row);
      for (const larva of row.larvae) {
        const dropped = run.world.getNpc(larva.id)!.spawnTick!;
        seen.set(larva.id, { dropped, last: row, tile: larva.tile });
      }
    }
    return { run, rows, seen };
  };

  it('is all it has: one that has not reached him by then is gone, with no blast and no heal', () => {
    const spent: { dropped: number; last: DoomTraceRow; tile: Coordinate }[] = [];
    for (const seed of [3, 7]) {
      const { rows, seen } = lives(seed);
      const byTick = new Map(rows.map((row) => [row.engineTick, row]));
      for (const life of seen.values()) {
        // None is seen past the tick before its thirtieth.
        expect(life.last.engineTick - life.dropped).toBeLessThan(SEEN.larvaLifetime);
        if (life.last.engineTick - life.dropped !== SEEN.larvaLifetime - 1) continue;
        const gone = byTick.get(life.dropped + SEEN.larvaLifetime);
        if (!gone) continue;
        spent.push(life);
        // Removed on its thirtieth tick, wherever it had got to, and nothing comes of it.
        expect(gone.damage.map((hit) => hit.source)).not.toContain('DoomLarvaExplosion');
        expect(gone.damage.map((hit) => hit.source)).not.toContain('DoomLarvaLeak');
        const after = byTick.get(gone.engineTick + 1);
        expect(after?.damage.map((hit) => hit.source) ?? []).not.toContain('DoomLarvaExplosion');
      }
    }
    // The larvae of a shield left to its beam are out when he burrows, and do not last his runs.
    expect(spent.length).toBeGreaterThan(1);
  });

  it('does not follow him through a burrow: none of a shield phase is left by his second run', () => {
    const { run, rows } = lives(3);
    const burrowed = rows.find((row) => row.bossForm === 14709)!;
    const out = rows.filter((row) => row.engineTick >= burrowed.engineTick + SEEN.larvaLifetime);
    expect(out.length).toBeGreaterThan(0);
    for (const row of out) if (run.state().phase === 'burrow' || row.phase === 'burrow') expect(row.larvae).toEqual([]);
  });
});

describe('Scorching shackles on a larva', () => {
  it('lays its burn, which a larva takes whatever its style, and does not hold it', () => {
    // A playtester's check in the game (policy 29): the special does not bind a larva, and one of another style
    // still burns. Here a giant magic larva, which a bow does nothing to.
    const { run, rows } = findRun(
      { mechanics: SAFE },
      (row) => row.larvae.some((larva) => larva.style === 'magic'),
      160,
    );
    const { id, tile } = rows[rows.length - 1]!.larvae.find((larva) => larva.style === 'magic')!;
    expect(run.world.getNpc(id)!.npcTypeId).toBe(14789);
    const hitpoints = run.world.getNpc(id)!.vitals.hp;
    const energy = run.player.specialAttack.energy;
    run.step([spec(), attack({ id })]);
    const tiles = new Set<string>([String(tile)]);
    const burns: number[] = [];
    for (let tick = 0; tick < 10 && run.world.getNpc(id)?.alive; tick++) {
      run.step();
      const larva = run.world.getNpc(id);
      if (larva?.alive) tiles.add(String(larva.position));
      burns.push(
        ...run.engine
          .getLastTickEvents()
          .filter(
            (event): event is Extract<typeof event, { type: 'hitsplat_spawned' }> =>
              event.type === 'hitsplat_spawned' && event.targetId === id && event.hitsplatType === 'burn',
          )
          .map((event) => event.amount),
      );
    }
    expect(run.player.specialAttack.energy).toBe(energy - 25);
    // It crawls on, a tile every two ticks, through the 21 ticks the engine would have held it.
    expect(tiles.size).toBeGreaterThan(3);
    // And burns: a point a pulse, off its four hitpoints.
    expect(burns.length).toBeGreaterThan(1);
    expect(burns.every((amount) => amount === 1)).toBe(true);
    const left = run.world.getNpc(id);
    if (left?.alive) expect(left.vitals.hp).toBe(hitpoints - burns.length);
  });
});

describe('the demonic shield', () => {
  it('comes up two ticks after the attack turn that finds him under three quarters health', () => {
    const run = startDoomRun({ seed: 4, mechanics: QUIET });
    const shield = toShield(run);
    expect(shield).toMatchObject({ bossForm: 14708, bossHp: DOOM_SHIELD_HP });
    expect(run.state().charge).toMatchObject({
      kind: 'shield',
      startTick: shield.engineTick,
      fireTick: shield.engineTick + 17,
    });
  });

  describe('what a broken shield costs him (BL-D, RSP-1164)', () => {
    /** Breaks the shield `wait` ticks into it and returns the ticks of his shielded and his burrowed form. */
    function breakAfter(run: DoomRun, wait: number): { shielded: number; burrowed: number } {
      const shielded = toShield(run).engineTick;
      // A demonbane arrow now and then keeps his beam from firing while the shield stands.
      let last: DoomTraceRow | null = null;
      for (let tick = 0; tick < wait; tick++) last = run.step(tick % 8 === 0 && !last?.playerShot ? [attack()] : []);
      setDoomHp(run, 2);
      run.stepUntil(
        (row) => row.phase === 'burrow',
        40,
        (row) => (row === null || row.playerShot === null ? [attack()] : []),
      );
      // The player lets him be from here: a walk to their own tile drops the attack.
      const [px, py] = run.player.position;
      const stopped = run.step([walk(px, py)]);
      const rows = [stopped, ...run.stepUntil((row) => row.bossForm === 14709, 10)];
      return { shielded, burrowed: rows.find((row) => row.bossForm === 14709)!.engineTick };
    }

    it.each([
      4, 21, 40,
    ])('one hit two ticks after his burrowed form: 4, and 1 for every two ticks the shield stood (broken %i ticks in)', (wait) => {
      const run = startDoomRun({ seed: 4, mechanics: QUIET });
      const { shielded, burrowed } = breakAfter(run, wait);
      // He is burrowed five ticks after the shield breaks (facts spec): the hit comes seven after it.
      const broke = burrowed - 5;
      const before = run.boss()!.vitals.hp;
      const first = run.step();
      expect(first.bossHitsplats).toEqual([]);
      const hit = run.step();
      const cost = 4 + Math.floor((broke - shielded) / 2);
      expect(hit.engineTick).toBe(broke + 7);
      expect(hit.bossHitsplats).toEqual([cost]);
      expect(run.boss()!.vitals.hp).toBe(before - cost);
      // It sounds as any hit on him does, and sprays no acid: he is burrowed.
      expect(run.engine.getLastTickEvents().filter((event) => event.type === 'doom_struck')).toHaveLength(1);
      const acid = run.visuals().acid.length;
      for (let tick = 0; tick < 3; tick++) expect(run.step().bossHitsplats).toEqual([]);
      expect(run.visuals().acid.length).toBe(acid);
    });

    it('costs him nothing when his beam ends the shield (BL-D: 3 of 3)', () => {
      const run = startDoomRun({ seed: 4, mechanics: QUIET });
      toShield(run);
      // Left alone the charge fires and the shield ends unbroken.
      const rows = run.stepUntil((row) => row.bossForm === 14709, 40);
      expect(rows.some((row) => row.attacks.some((entry) => entry.name === 'beam'))).toBe(true);
      const before = run.boss()!.vitals.hp;
      for (let tick = 0; tick < 6; tick++) expect(run.step().bossHitsplats).toEqual([]);
      expect(run.boss()!.vitals.hp).toBe(before);
    });

    it('never takes his last hitpoint', () => {
      const run = startDoomRun({ seed: 4, mechanics: QUIET });
      breakAfter(run, 21);
      setDoomHp(run, 3);
      run.step();
      const hit = run.step();
      expect(hit.bossHitsplats).toEqual([2]);
      expect(run.boss()!.vitals.hp).toBe(1);
      expect(run.state().phase).toBe('burrow');
    });
  });

  it('resists everything but demonbane, which also restarts his charge', () => {
    const run = startDoomRun({ seed: 4, mechanics: QUIET });
    toShield(run);
    run.step([equip(ITEM.twistedBow), attack()]);
    const plain = run.stepUntil((row) => row.messages.includes(DOOM_MESSAGES.shieldResists), 12);
    expect(plain[plain.length - 1]!.bossHitsplats).toEqual([0]);
    expect(run.boss()!.vitals.hp).toBe(DOOM_SHIELD_HP);
    const fireTick = run.state().charge!.fireTick;
    run.step([equip(ITEM.scorchingBow), attack()]);
    const bane = run.stepUntil((row) => row.bossHitsplats.some((amount) => amount > 0), 12);
    const hit = bane[bane.length - 1]!;
    expect(run.boss()!.vitals.hp).toBeLessThan(DOOM_SHIELD_HP);
    expect(run.state().charge).toMatchObject({
      kind: 'shield',
      startTick: hit.engineTick,
      fireTick: hit.engineTick + 17,
    });
    expect(hit.engineTick + 17).toBeGreaterThan(fireTick);
  });

  it('left to charge, he fires the beam for 99, starts to burrow two ticks on and is burrowed five after that', () => {
    const run = startDoomRun({ seed: 4, mechanics: QUIET });
    const shield = toShield(run);
    const rows = run.stepUntil((row) => row.damage.some((entry) => entry.source === 'DoomBeam'), 30);
    const beam = rows[rows.length - 1]!;
    const fired = shield.engineTick + 17;
    expect(beam.engineTick).toBe(fired + 1);
    expect(beam.damage.find((entry) => entry.source === 'DoomBeam')?.damage).toBe(SEEN.beamDamage);
    // The shield is over, his own health back; he keeps his shielded form while he burrows.
    expect(beam).toMatchObject({ phase: 'burrow', bossForm: 14708, bossHp: OWN_HP });
    const burrowing = run.stepUntil((row) => row.bossForm === 14709, 12);
    expect(burrowing[burrowing.length - 1]!.engineTick).toBe(fired + SEEN.burrowAfterShieldBeam + SEEN.burrowedForm);
    expect(burrowing[burrowing.length - 1]).toMatchObject({ phase: 'burrow', bossHp: OWN_HP });
  });

  it('broken, he starts to burrow that tick and is burrowed five ticks on, with his own health', () => {
    const run = startDoomRun({ seed: 4, mechanics: QUIET });
    toShield(run);
    setDoomHp(run, 2);
    const shooting = run.stepUntil(
      (row) => row.phase === 'burrow',
      40,
      (last) => (last === null || last.playerShot === null ? [attack()] : []),
    );
    // The hit that leaves the shield its last point breaks it.
    const broken = shooting.find((row) => row.phase === 'shield' && row.bossHp === 1)!;
    expect(broken).toBeDefined();
    // Stop shooting, so his own health is what the shield left.
    const [px, py] = run.player.position;
    const rows = run.stepUntil(
      (row) => row.bossForm === 14709,
      10,
      (last) => (last === null ? [walk(px, py)] : []),
    );
    expect(rows[rows.length - 1]!.engineTick).toBe(broken.engineTick + SEEN.burrowedForm);
    // His own health, less any arrow already in flight that landed after the break.
    const after = [...shooting, ...rows].filter((row) => row.engineTick > broken.engineTick);
    const landed = after.flatMap((row) => row.bossHitsplats).reduce((sum, hit) => sum + hit, 0);
    expect(rows[rows.length - 1]).toMatchObject({ phase: 'burrow', bossForm: 14709, bossHp: OWN_HP - landed });
  });

  it('while he burrows nothing of his hurts the player, acid included; it does again once he is burrowed', () => {
    const run = startDoomRun({ seed: 4, mechanics: QUIET });
    toShield(run);
    setDoomHp(run, 2);
    run.stepUntil(
      (row) => row.phase === 'burrow',
      40,
      (last) => (last === null || last.playerShot === null ? [attack()] : []),
    );
    // Acid under the player for the whole burrowing, and on the tile beside it.
    const acid = Reflect.get(run.encounter, 'acid') as Set<string>;
    const [px, py] = run.player.position;
    acid.add(tileKey(px, py));
    acid.add(tileKey(px + 1, py));
    const rows = run.stepUntil((row) => row.bossForm === 14709, 10);
    expect(rows.slice(0, -1).flatMap((row) => row.damage)).toEqual([]);
    // The grace ends as his burrowed form appears: the pool under the player burns again from that tick, and
    // stepping onto the next one hurts on the tick after the step.
    expect(rows[rows.length - 1]!.damage.map((entry) => entry.source)).toEqual(['DoomAcidBlood']);
    run.step([walk(px + 1, py)]);
    expect(run.step().damage.map((entry) => entry.source)).toContain('DoomAcidBlood');
  });

  it('drops larvae of all three styles from one side, the first five ticks after it rises, then every 4 to 6', () => {
    const run = startDoomRun({ seed: 7, mechanics: SAFE });
    const shield = toShield(run);
    const rows = run.stepUntil((row) => row.phase !== 'shield', 18);
    // A giant dropped before the shield and still walking is not one of the shield's.
    const seen = new Set<string>(shield.larvae.map((larva) => larva.id));
    const drops: number[] = [];
    for (const row of rows) {
      for (const larva of row.larvae) {
        if (seen.has(larva.id)) continue;
        seen.add(larva.id);
        drops.push(row.engineTick);
        expect(['range', 'magic', 'melee']).toContain(larva.style);
      }
    }
    expect(drops[0]! - shield.engineTick).toBe(SEEN.shieldFirstLarva);
    for (let index = 1; index < drops.length; index++) {
      const gap = drops[index]! - drops[index - 1]!;
      expect(gap).toBeGreaterThanOrEqual(SEEN.shieldLarvaSpacing[0]);
      expect(gap).toBeLessThanOrEqual(SEEN.shieldLarvaSpacing[1]);
    }
  });

  it('drops them 6 to 12 tiles from him on the floor wherever he stands: off centre, on the side that has room', () => {
    // BL: in 3 of the 6 recorded shield phases with him off the arena's centre the larvae dropped on his eastern
    // side, each the mirror of a western spot that would have been off the floor; none dropped nearer than 6 tiles.
    const floor = new Set(doomFloorTiles());
    // His south-west tile for a centre 10 tiles west of the arena's, 10 east, 10 south, and in its south-west corner.
    const stands: Coordinate[] = [
      [19, 35],
      [39, 35],
      [29, 25],
      [20, 26],
    ];
    const across = new Map<string, number[]>(stands.map((stand) => [String(stand), []]));
    for (const stand of stands) {
      for (let seed = 1; seed <= 6; seed++) {
        // As `toShield`, with him moved as he appears; beside the player his attack turn is a tongue lash.
        const run = startDoomRun({ seed, mechanics: SAFE });
        toT0(run);
        run.boss()!.position = [...stand];
        const attacked = (row: DoomTraceRow) =>
          row.attacks.some((entry) => ['standard', 'rock', 'tongue'].includes(entry.name));
        run.stepUntil(attacked, 40);
        run.stepUntil(attacked, 40);
        setDoomHp(run, Math.floor(run.boss()!.vitals.maxHp * 0.7));
        const shield = run.stepUntil((row) => row.phase === 'shield', 60).at(-1)!;
        expect(shield.bossTile).toEqual(stand);
        const centre: Coordinate = [stand[0] + 2, stand[1] + 2];
        const before = new Set(shield.larvae.map((larva) => larva.id));
        const rows = run.stepUntil((row) => row.phase !== 'shield', 18);
        for (const row of rows)
          for (const larva of row.larvae) {
            if (before.has(larva.id)) continue;
            before.add(larva.id);
            const distance = apart(larva.tile, centre);
            expect(distance, `he at ${stand}, seed ${seed}, larva at ${larva.tile}`).toBeGreaterThanOrEqual(
              SEEN.shieldLarvaDistance[0],
            );
            expect(distance).toBeLessThanOrEqual(SEEN.shieldLarvaDistance[1]);
            expect(floor.has(tileKey(larva.tile[0], larva.tile[1]))).toBe(true);
            across.get(String(stand))!.push(larva.tile[0] - centre[0]);
          }
      }
    }
    // Against the west wall the western sides have no room: they come from his east, or from the north as ever,
    // a tile or two either side of him. Against the east wall, from his west and north as ever.
    const west = across.get('19,35')!;
    expect(Math.min(...west)).toBeGreaterThanOrEqual(-2);
    expect(Math.max(...west)).toBeGreaterThanOrEqual(SEEN.shieldLarvaDistance[0]);
    expect(Math.max(...across.get('39,35')!)).toBeLessThanOrEqual(2);
  });

  it('spaces its larvae 4, 5 or 6 ticks apart, each of the three in turn (BL: 50, 47 and 49 of 146 gaps)', () => {
    const gaps = new Set<number>();
    for (let seed = 1; seed <= 6; seed++) {
      const run = startDoomRun({ seed, mechanics: SAFE });
      const before = new Set(toShield(run).larvae.map((larva) => larva.id));
      const rows = run.stepUntil((row) => row.phase !== 'shield', 18);
      const firsts = new Map<string, number>();
      for (const row of rows)
        for (const larva of row.larvae)
          if (!before.has(larva.id) && !firsts.has(larva.id)) firsts.set(larva.id, row.engineTick);
      const drops = [...firsts.values()];
      for (let index = 1; index < drops.length; index++) gaps.add(drops[index]! - drops[index - 1]!);
    }
    expect([...gaps].sort()).toEqual([4, 5, 6]);
  });

  it('a larva killed beside him takes 100 off the shield', () => {
    // The shield damage, or null where the scenario did not come about. The boss-HP tool keeps the
    // shield whole and demonbane arrows keep his charge restarting until larvae drop; the bow then
    // waits, ready, for a ranged one to come within a tile of his edge.
    const killBeside = (seed: number): number | null => {
      const run = startDoomRun({ seed, mechanics: SAFE });
      toShield(run);
      for (let tick = 0; tick < 200 && run.state().phase === 'shield'; tick++) {
        const larvae = run.world.getNpcs().filter((npc) => npc.id.startsWith('doom-larva-') && npc.alive);
        const ranged = larvae.find(
          (npc) => doomLarvaState(npc)?.style === 'range' && apart(npc.position as Coordinate, CENTRE) <= 3,
        );
        if (ranged) {
          const before = run.boss()!.vitals.hp;
          run.step([attack({ id: ranged.id })]);
          const rows = run.stepUntil(() => !run.world.getNpc(ranged.id)?.alive, 10);
          if (rows.flatMap((row) => row.damage).some((entry) => entry.source === 'DoomLarvaLeak')) return null;
          // RSP: the blast the tick after the kill, and the shield's 100 the tick after that.
          run.step();
          const struck = run.step();
          return struck.phase === 'shield' ? before - run.boss()!.vitals.hp : null;
        }
        if (larvae.length === 0) setDoomHp(run, DOOM_SHIELD_HP);
        const idle = larvae.length === 0 && run.step().playerShot === null;
        if (larvae.length > 0) run.step();
        else if (idle) run.step([attack()]);
      }
      return null;
    };
    const found = Array.from({ length: 40 }, (_, index) => index + 1)
      .map(killBeside)
      .find((damage) => damage !== null);
    expect(found).toBeGreaterThanOrEqual(100);
  });
});

describe('volatile earth and the earthen shield', () => {
  /** A run taken through the shield and the burrow to the tick the volatile earth appears. */
  const toEarth = (seed = 12): { run: DoomRun; surfaced: number; seen: number } => {
    const run = startDoomRun({ seed, mechanics: QUIET });
    const burrow = toSurface(run);
    const surfaced = burrow[burrow.length - 1]!.engineTick;
    const rows = run.stepUntil((row) => row.earth > 0, 20);
    return { run, surfaced, seen: rows[rows.length - 1]!.engineTick };
  };
  const shockwave = (rows: readonly DoomTraceRow[]) =>
    rows.flatMap((row) => row.damage).filter((entry) => entry.source === 'DoomShockwave');

  it('appears six ticks after he surfaces, after the attack he makes five ticks after it', () => {
    const run = startDoomRun({ seed: 12, mechanics: QUIET });
    const burrow = toSurface(run);
    const surfaced = burrow[burrow.length - 1]!.engineTick;
    const rows = run.stepUntil((row) => row.earth > 0, 20);
    const attackAt = rows.find((row) => row.attacks.some((entry) => entry.name !== 'rock-projectile'));
    expect(attackAt!.engineTick - surfaced).toBe(SEEN.attackAfterSurfacing);
    expect(rows[rows.length - 1]!.engineTick - surfaced).toBe(SEEN.earthAfterSurfacing);
    const nodes = rows[rows.length - 1]!.earth;
    expect(nodes).toBeGreaterThanOrEqual(SEEN.earthCount[0]);
    expect(nodes).toBeLessThanOrEqual(SEEN.earthCount[1]);
  });

  it('sends five waves two ticks apart from 21 ticks after it appears, each hitting a player in the open for 30 to 42', () => {
    const { run, seen } = toEarth();
    const after = run.stepUntil((row) => row.engineTick === seen + 34);
    const waves = after
      .filter((row) => row.attacks.some((entry) => entry.name === 'shockwave'))
      .map((row) => row.engineTick - seen);
    expect(waves).toEqual(
      Array.from({ length: SEEN.shockwaves }, (_, index) => SEEN.shockwaveAfterEarth + index * SEEN.shockwaveSpacing),
    );
    const hits = shockwave(after);
    expect(hits).toHaveLength(SEEN.shockwaves);
    for (const hit of hits) {
      expect(hit.damage).toBeGreaterThanOrEqual(30);
      expect(hit.damage).toBeLessThanOrEqual(42);
    }
    expect(run.world.getNpcs().filter((npc) => npc.id.startsWith('doom-earth-'))).toEqual([]);
  });

  it('before the waves he attacks at most three more times, a Rock Throw among them, none in the six ticks before the first; after them, one tick after the last', () => {
    // Thirty fights, so some reach the waves' last turn still owing the throw.
    for (let seed = 12; seed <= 41; seed++) {
      const run = startDoomRun({ seed, mechanics: QUIET });
      const surfaced = toSurface(run).at(-1)!.engineTick;
      const seen = surfaced + SEEN.earthAfterSurfacing;
      const firstWave = seen + SEEN.shockwaveAfterEarth;
      const lastWave = firstWave + (SEEN.shockwaves - 1) * SEEN.shockwaveSpacing;
      const rows = run.stepUntil((row) => row.engineTick === lastWave + 1, 60);
      expect(rows.find((row) => row.earth > 0)?.engineTick, `seed ${seed}`).toBe(seen);
      const turns = rows.flatMap((row) =>
        row.attacks
          .filter((entry) => entry.name === 'standard' || entry.name === 'rock' || entry.name === 'tongue')
          .map((entry) => ({ name: entry.name, tick: row.engineTick })),
      );
      const before = turns.filter((entry) => entry.tick < firstWave);
      // His turns from surfacing: five ticks on, then every four; a Rock Throw takes three of them.
      expect(before[0]?.tick, `seed ${seed}`).toBe(surfaced + SEEN.attackAfterSurfacing);
      expect(
        before.every((entry) => firstWave - entry.tick > SEEN.quietBeforeWaves),
        `seed ${seed}`,
      ).toBe(true);
      expect(before.filter((entry) => entry.tick > seen).length, `seed ${seed}`).toBeLessThanOrEqual(3);
      // The throw is owed unless the player stands beside him, where he licks instead (none in the recordings).
      if (!before.some((entry) => entry.name === 'tongue')) {
        expect(
          before.some((entry) => entry.name === 'rock'),
          `seed ${seed}`,
        ).toBe(true);
      }
      // Nothing on the waves' own ticks; then one tick after the last.
      expect(
        turns.filter((entry) => entry.tick >= firstWave && entry.tick <= lastWave),
        `seed ${seed}`,
      ).toEqual([]);
      expect(turns.find((entry) => entry.tick > lastWave)?.tick, `seed ${seed}`).toBe(lastWave + 1);
    }
  });

  it('two nodes destroyed raise a shield at the second that walks to the first, and under it the waves do nothing', () => {
    const { run } = toEarth();
    const nodes = run.world.getNpcs().filter((npc) => npc.id.startsWith('doom-earth-'));
    const second = [...nodes].sort(
      (a, b) => apart(a.position, run.player.position) - apart(b.position, run.player.position),
    )[0]!;
    const first = nodes.find((node) => apart(node.position, second.position) >= 6)!;
    const firstTile = [...first.position] as Coordinate;
    const secondTile = [...second.position] as Coordinate;
    run.step([attack({ id: first.id })]);
    run.stepUntil(() => !run.world.getNpc(first.id)?.alive, 12);
    run.step([attack({ id: second.id })]);
    const raised = run.stepUntil((row) => row.earthenShield !== null, 12);
    expect(raised[raised.length - 1]!.earthenShield).toEqual([secondTile[0] - 1, secondTile[1] - 1]);
    // J-2025-09-03; RSP: the rest stand on without an Attack option, die the tick after the shield rises and go
    // two ticks after that.
    const rest = run.world.getNpcs().filter((npc) => npc.id.startsWith('doom-earth-') && npc.alive);
    expect(rest.length).toBeGreaterThan(0);
    expect(rest.every((npc) => npc.untargetable === true)).toBe(true);
    const restIds = new Set(rest.map((npc) => npc.id));
    // One tile a tick toward the first node.
    const before = run.step().earthenShield!;
    const dying = run.engine
      .getLastTickEvents()
      .filter(isEncounterVisualEvent)
      .flatMap((event) => event.animations)
      .filter((clip) => restIds.has(clip.actorId));
    expect(new Set(dying.map((clip) => clip.actorId))).toEqual(restIds);
    expect(new Set(dying.map((clip) => clip.clipId))).toEqual(new Set([DOOM_CLIPS.earthDeath]));
    const afterRow = run.step();
    const after = afterRow.earthenShield!;
    expect(afterRow.earth).toBe(rest.length);
    expect(run.step().earth).toBe(0);
    expect(apart(after, before)).toBeLessThanOrEqual(1);
    expect(apart(after, [firstTile[0] - 1, firstTile[1] - 1])).toBeLessThanOrEqual(
      apart(before, [firstTile[0] - 1, firstTile[1] - 1]),
    );
    const follow = (last: DoomTraceRow | null) => {
      const shield = last?.earthenShield ?? after;
      return [walk(shield[0] + 1, shield[1] + 1)];
    };
    const rows = run.stepUntil((row) => row.attacks.some((entry) => entry.name === 'shockwave'), 40, follow);
    expect(rows[rows.length - 2]!.earthenShield).not.toBeNull();
    expect(shockwave(rows)).toEqual([]);
  });

  describe("the shield's cover (W-E; BL-D; RSP)", () => {
    const inside = (tile: Coordinate, shield: Coordinate | null) =>
      shield !== null &&
      tile[0] >= shield[0] &&
      tile[0] <= shield[0] + 2 &&
      tile[1] >= shield[1] &&
      tile[1] <= shield[1] + 2;
    /**
     * A shield raised to be walking as the first wave lands: the node furthest from the player's is shot at once,
     * the player's own `delay` ticks after the earth appears, and the player follows the shield until `until`.
     */
    const walking = (seed: number, delay: number, until: (seen: number) => number) => {
      const { run, seen } = toEarth(seed);
      const nodes = run.world.getNpcs().filter((npc) => npc.id.startsWith('doom-earth-'));
      const second = [...nodes].sort(
        (a, b) => apart(a.position, run.player.position) - apart(b.position, run.player.position),
      )[0]!;
      const first = [...nodes].sort(
        (a, b) => apart(b.position, second.position) - apart(a.position, second.position),
      )[0]!;
      const firstTile = [...first.position] as Coordinate;
      run.step([attack({ id: first.id })]);
      run.stepUntil(() => !run.world.getNpc(first.id)?.alive, 20);
      if (run.engine.currentTick < seen + delay) run.stepUntil((row) => row.engineTick >= seen + delay, 30);
      run.step([attack({ id: second.id })]);
      const raised = run.stepUntil((row) => row.earthenShield !== null, 12);
      let last = raised[raised.length - 1]!;
      const rows = [last];
      while (last.engineTick < until(seen) && last.earthenShield) {
        last = run.step([walk(last.earthenShield[0] + 1, last.earthenShield[1] + 1)]);
        rows.push(last);
      }
      return { run, seen, rows, last, firstTile };
    };
    /** The first of the seeds whose shield is still walking, the player under it, two ticks before the first wave. */
    const scenario = () => {
      for (let seed = 12; seed <= 60; seed++) {
        for (const delay of [10, 12, 8, 14]) {
          const made = walking(seed, delay, (seen) => seen + SEEN.shockwaveAfterEarth - 2);
          const wave = made.seen + SEEN.shockwaveAfterEarth;
          if (made.last.engineTick !== wave - 2 || !inside(made.last.playerTile, made.last.earthenShield)) continue;
          // Still walking for three more ticks, along one line, with open floor two tiles behind the player.
          const shield = made.last.earthenShield!;
          const centre: Coordinate = [shield[0] + 1, shield[1] + 1];
          if (apart(centre, made.firstTile) < 4) continue;
          return { seed, delay, wave };
        }
      }
      throw new Error('no seed walks a shield through the first wave');
    };
    /** The shield's next step: diagonally first, then straight, toward the first node (W-E). */
    const stepOf = (row: DoomTraceRow, firstTile: Coordinate): Coordinate => {
      const shield = row.earthenShield!;
      return [Math.sign(firstTile[0] - (shield[0] + 1)), Math.sign(firstTile[1] - (shield[1] + 1))];
    };
    const glow = (run: DoomRun) => run.visuals().shieldGlow;

    it('holds for the tick after the player last began a tick under it: out of it for one tick, a wave does nothing', () => {
      const { seed, delay, wave } = scenario();
      const { run } = walking(seed, delay, () => wave - 2);
      expect(glow(run)).toBe(true);
      // The tick before the wave: begun under it and, standing still as it walks on, ended outside. The game
      // tints the player on it.
      const before = run.step();
      expect(before.earthenShield).not.toBeNull();
      expect(inside(before.playerTile, before.earthenShield)).toBe(false);
      expect(glow(run)).toBe(true);
      // The wave's tick: begun outside, and still outside. Covered all the same, with no tint.
      const landed = run.step();
      expect(landed.engineTick).toBe(wave);
      expect(landed.attacks.some((entry) => entry.name === 'shockwave')).toBe(true);
      expect(inside(landed.playerTile, landed.earthenShield)).toBe(false);
      expect(shockwave([landed])).toEqual([]);
      expect(glow(run)).toBe(false);
      // The cover is spent: the next wave, two ticks on, hits.
      run.step();
      expect(shockwave([run.step()])).toHaveLength(1);
    });

    it('is gone after two ticks out of it', () => {
      const { seed, delay, wave } = scenario();
      const { run } = walking(seed, delay, () => wave - 3);
      const left = run.step();
      expect(left.engineTick).toBe(wave - 2);
      expect(inside(left.playerTile, left.earthenShield)).toBe(false);
      expect(glow(run)).toBe(true);
      run.step();
      expect(glow(run)).toBe(false);
      const landed = run.step();
      expect(landed.engineTick).toBe(wave);
      expect(landed.earthenShield).not.toBeNull();
      expect(shockwave([landed])).toHaveLength(1);
    });

    it('does not reach a player who steps under it on the tick of the wave (BL-D: 4 of 4 hit)', () => {
      const { seed, delay, wave } = scenario();
      const { run, firstTile } = walking(seed, delay, () => wave - 3);
      // Left behind for a tick, then keeping pace a tile outside it.
      const left = run.step();
      const [dx, dy] = stepOf(left, firstTile);
      const waiting = run.step([walk(left.playerTile[0] + dx, left.playerTile[1] + dy)]);
      expect(waiting.engineTick).toBe(wave - 1);
      expect(inside(waiting.playerTile, waiting.earthenShield)).toBe(false);
      expect(glow(run)).toBe(false);
      const shield = waiting.earthenShield!;
      const landed = run.step([walk(shield[0] + 1, shield[1] + 1)]);
      expect(landed.engineTick).toBe(wave);
      expect(inside(landed.playerTile, landed.earthenShield)).toBe(true);
      expect(shockwave([landed])).toHaveLength(1);
      expect(glow(run)).toBe(false);
      // Under it now as the next tick begins: tinted, and covered from the next wave.
      run.step([walk(landed.earthenShield![0] + 1, landed.earthenShield![1] + 1)]);
      expect(glow(run)).toBe(true);
      const next = run.step([walk(landed.earthenShield![0] + 1, landed.earthenShield![1] + 1)]);
      expect(next.engineTick).toBe(wave + SEEN.shockwaveSpacing);
      expect(shockwave([next])).toEqual([]);
    });

    it('is not given on the tick the shield goes after arriving: stepping under it the tick before is too late', () => {
      // A shield that goes on a wave's tick, two ticks after it stops at the first node, and not on the last wave's.
      const timed = () => {
        for (let seed = 12; seed <= 60; seed++) {
          for (let delay = 0; delay <= 18; delay++) {
            const made = walking(seed, delay, (seen) => seen + 40);
            const first = made.seen + SEEN.shockwaveAfterEarth;
            const gone = made.last.engineTick;
            const waveIndex = (gone - first) / SEEN.shockwaveSpacing;
            if (made.last.earthenShield !== null) continue;
            if (!Number.isInteger(waveIndex) || waveIndex < 0 || waveIndex >= SEEN.shockwaves - 1) continue;
            return { seed, delay, gone };
          }
        }
        throw new Error('no seed stops a shield two ticks before a wave');
      };
      const { seed, delay, gone } = timed();
      const { run, last, firstTile } = walking(seed, delay, () => gone - 4);
      // Wait two tiles out from where it will stop, then step under it on its last full tick.
      const blocked = new Set(run.visuals().rocks.map(([x, y]) => tileKey(x, y)));
      const spots: Coordinate[] = [];
      for (let dx = -2; dx <= 2; dx++)
        for (let dy = -2; dy <= 2; dy++)
          if (Math.max(Math.abs(dx), Math.abs(dy)) === 2) spots.push([firstTile[0] + dx, firstTile[1] + dy]);
      const spot = spots
        .filter(([x, y]) => !blocked.has(tileKey(x, y)))
        .sort((a, b) => apart(a, last.playerTile) - apart(b, last.playerTile))[0]!;
      let row = run.step([walk(spot[0], spot[1])]);
      while (row.engineTick < gone - 2) row = run.step();
      expect(row.playerTile).toEqual(spot);
      expect(inside(row.playerTile, row.earthenShield)).toBe(false);
      const under = run.step([walk(firstTile[0], firstTile[1])]);
      expect(under.engineTick).toBe(gone - 1);
      expect(inside(under.playerTile, under.earthenShield)).toBe(true);
      expect(glow(run)).toBe(false);
      const landed = run.step();
      expect(landed.engineTick).toBe(gone);
      expect(landed.earthenShield).toBeNull();
      expect(shockwave([landed])).toHaveLength(1);
      expect(glow(run)).toBe(false);
    });
  });

  it('a node is shot while the delay of a shot at the Doom runs, and once: the player holds fire on it', () => {
    const { run } = toEarth();
    const node = [...run.world.getNpcs().filter((npc) => npc.id.startsWith('doom-earth-'))].sort(
      (a, b) => apart(a.position, run.player.position) - apart(b.position, run.player.position),
    )[0]!;
    const doom = nextDoomShot(run);
    const rows = [run.step([attack({ id: node.id })])];
    for (let tick = 0; tick < 5; tick++) rows.push(run.step());
    // W-S: volatile earth "may be attacked on attack cooldown". Any hit takes a node, so one shot is all it gets.
    expect(shotsAt(rows, node.id)).toEqual([doom + 1]);
  });

  it.each([
    // W-S: "demonbane attacks ... will not incur any attack delay": the delay of the shot at the Doom runs on.
    { bow: ITEM.scorchingBow, name: 'a demonbane bow adds no delay', from: 'doom' as const },
    // W-S: "Non-demonbane attacks incur the weapon's attack delay afterwards". BL: a Twisted bow at a node, then the
    // Doom 5 ticks on (3 of 3).
    { bow: ITEM.twistedBow, name: 'a plain bow adds its own delay', from: 'node' as const },
  ])('after a shot at a node, $name', ({ bow, from }) => {
    const delay = bowDelay(bow);
    const { run } = toEarth();
    run.step([equip(bow)]);
    for (let tick = 0; tick < 6; tick++) run.step();
    const node = [...run.world.getNpcs().filter((npc) => npc.id.startsWith('doom-earth-'))].sort(
      (a, b) => apart(a.position, run.player.position) - apart(b.position, run.player.position),
    )[0]!;
    const doom = nextDoomShot(run);
    const shot = run.step([attack({ id: node.id })]);
    expect(shot.playerShot?.target).toBe(node.id);
    expect(shot.engineTick).toBe(doom + 1);
    expect(nextDoomShot(run)).toBe((from === 'doom' ? doom : shot.engineTick) + delay);
  });

  it('the shield plays its death clip on its last tick, the tick after it stops at the first node', () => {
    const { run } = toEarth();
    const nodes = run.world.getNpcs().filter((npc) => npc.id.startsWith('doom-earth-'));
    const [first, second] = [...nodes].sort(
      (a, b) => apart(a.position, run.player.position) - apart(b.position, run.player.position),
    );
    run.step([attack({ id: first!.id })]);
    run.stepUntil(() => !run.world.getNpc(first!.id)?.alive, 12);
    run.step([attack({ id: second!.id })]);
    run.stepUntil((row) => row.earthenShield !== null, 12);
    const shieldId = run.world.getNpcs().find((npc) => npc.id.startsWith('doom-earthen-shield-'))!.id;
    const deathClips = () =>
      run.engine
        .getLastTickEvents()
        .filter(isEncounterVisualEvent)
        .flatMap((event) => event.animations)
        .filter((clip) => clip.actorId === shieldId && clip.clipId === DOOM_CLIPS.shieldDeath).length;
    let clipTick: number | null = null;
    for (let tick = 0; tick < 30 && run.world.getNpc(shieldId); tick++) {
      const row = run.step();
      if (deathClips() > 0) {
        expect(clipTick).toBeNull();
        clipTick = row.engineTick;
      }
    }
    expect(clipTick).not.toBeNull();
    // Gone on the next tick.
    expect(run.engine.currentTick).toBe(clipTick! + 1);
  });

  it('the volatile earth left standing despawns with him: its clip on the tick he dies, gone two ticks later', () => {
    const { run } = toEarth();
    const standing = run.world.getNpcs().filter((npc) => npc.id.startsWith('doom-earth-') && npc.alive);
    expect(standing.length).toBeGreaterThan(0);
    const ids = new Set(standing.map((npc) => npc.id));
    const killed = killDoom(run);
    const clips = run.engine
      .getLastTickEvents()
      .filter(isEncounterVisualEvent)
      .flatMap((event) => event.animations)
      .filter((clip) => ids.has(clip.actorId));
    expect(new Set(clips.map((clip) => clip.actorId))).toEqual(ids);
    expect(new Set(clips.map((clip) => clip.clipId))).toEqual(new Set([DOOM_CLIPS.earthDespawn]));
    expect(standing.every((npc) => npc.untargetable === true)).toBe(true);
    expect(run.step().earth).toBe(standing.length);
    expect(run.step().earth).toBe(0);
    expect(run.engine.currentTick).toBe(killed.engineTick + 2);
  });

  it('one node destroyed raises nothing', () => {
    const { run } = toEarth();
    const node = run.world.getNpcs().find((npc) => npc.id.startsWith('doom-earth-'))!;
    run.step([attack({ id: node.id })]);
    const rows = run.stepUntil((row) => row.damage.some((entry) => entry.source === 'DoomShockwave'), 40);
    expect(rows.every((row) => row.earthenShield === null)).toBe(true);
  });
});

describe('acid blood', () => {
  it('is sprayed to one side as he is hit, and burns and envenoms whoever stands in it', () => {
    const run = startDoomRun({ seed: 8, mechanics: QUIET });
    toT0(run);
    run.step([attack()]);
    run.stepUntil((row) => row.acid >= 4, 60);
    const direction = run.state().acidDirection!;
    const acid = run.visuals().acid;
    // The tile just outside his edge on the delve's side has acid from his first hit on (RSP: every spray's first).
    const first = { north: [31, 40], east: [34, 37], south: [31, 34], west: [28, 37] }[direction];
    expect(acid).toContainEqual(first);
    // It falls to that side: nothing reaches behind his far edge.
    for (const [x, y] of acid) {
      if (direction === 'north') expect(y).toBeGreaterThanOrEqual(35);
      if (direction === 'south') expect(y).toBeLessThanOrEqual(39);
      if (direction === 'east') expect(x).toBeGreaterThanOrEqual(29);
      if (direction === 'west') expect(x).toBeLessThanOrEqual(33);
    }
    const outside = acid.find(([x, y]) => x < 29 || x > 33 || y < 35 || y > 39)!;
    expect(outside).toBeDefined();
    run.step([walk(outside[0], outside[1])]);
    const rows = run.stepUntil((row) => row.damage.some((entry) => entry.source === 'DoomAcidBlood'), 30);
    expect(rows[rows.length - 1]!.playerTile).toEqual(outside);
    expect(run.player.poisonState.poisonVarp).toBeGreaterThan(0);
  });
});
