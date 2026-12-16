/**
 * The two Doom of Mokhaiotl sets, the Wiki's Max Ranged and Budget tabs, played on delve 8 with the
 * pinned cache's real item stats: the worn weapon and ammunition hurt him from the arrival tile, each
 * punish weapon ends a melee charge, and every switch the tabs carry attacks. The cache-free suites
 * use a fixture loadout; this one uses the presets the configurer offers, as `npm run setup` leaves them.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { isDoomSnapshot } from '../../../core/encounters/snapshot';
import type { SimulationEngine } from '../../../core/SimulationEngine';
import { EQUIPMENT_PRESETS } from '../../../data/playerPresets';
import type { ObjTypeLoader } from '../../../rs/config/objtype/ObjTypeLoader';
import { loadCacheLoaders, REAL_CACHE_TEST_TIMEOUT_MS, skipWithoutRealCache } from '../../../test/helpers/real-cache';
import { createDefaultStats } from '../../../types/playerState';
import { PrayerType } from '../../../types/simulation';
import { createSimulationEngineForNewRun } from '../../simulationEngineFactory';
import { DOOM_BOSS_ID } from '../constants';
import { DOOM_ATTACKS_KEY } from '../controls';
import type { DoomPublicState } from '../snapshot';
import { restoreArenaAfterEach, SAFE } from './doomTestKit';

restoreArenaAfterEach();

type Loadout = 'maxRanged' | 'budget';

function doom(engine: SimulationEngine): DoomPublicState {
  const snapshot = engine.getEncounterSnapshot();
  if (!isDoomSnapshot(snapshot)) throw new TypeError('Not a Doom run');
  return snapshot.state;
}

const bossHp = (engine: SimulationEngine) => engine.getState().npcs.find((npc) => npc.id === DOOM_BOSS_ID)?.hp ?? 0;

describe.skipIf(skipWithoutRealCache('pinned'))('the Doom sets on delve 8 (pinned cache)', () => {
  let objTypeLoader: ObjTypeLoader;
  beforeAll(async () => {
    ({ objTypeLoader } = await loadCacheLoaders('pinned'));
  }, REAL_CACHE_TEST_TIMEOUT_MS);

  function newRun(loadout: Loadout, attacks: boolean, combatSeed = 0x10ad): SimulationEngine {
    const preset = EQUIPMENT_PRESETS.doom![loadout]!;
    return createSimulationEngineForNewRun({
      // A clean floor: acid underfoot would take rolls from the stream the weapons' own hits are drawn from.
      encounterConfig: { kind: 'doom', mechanics: { ...SAFE, [DOOM_ATTACKS_KEY]: attacks } },
      objTypeLoader,
      enableIntro: false,
      stats: createDefaultStats(),
      inventory: preset.inventory,
      equipment: preset.equipment,
      combatSupplies: preset.supplies!,
      attackStylePerCategory: {},
      combatSeed,
    });
  }

  function toFight(engine: SimulationEngine): void {
    for (let tick = 0; tick < 12 && doom(engine).stage !== 'fight'; tick++)
      engine.advanceTick(engine.getState().playerPosition);
    expect(doom(engine).stage).toBe('fight');
  }

  /** Equips the item in inventory slot `slot` (0-based) as the equipment panel does. */
  function wield(engine: SimulationEngine, slot: number): number {
    const item = engine.getState().inventory[slot]!.id;
    const equipSlot = engine.getItemEquipSlot(item);
    expect(equipSlot, `item ${item}`).not.toBeNull();
    engine.applyAction({ type: 'equipFromInventory', inventoryIndex: slot, itemId: item, slot: equipSlot! });
    return item;
  }

  /** Damage dealt to him in `ticks` from where the player stands, with whatever is wielded. */
  function damageIn(engine: SimulationEngine, ticks: number): number {
    const before = bossHp(engine);
    engine.applyAction({ type: 'attackTarget', targetId: DOOM_BOSS_ID });
    for (let tick = 0; tick < ticks; tick++) engine.advanceTick(engine.getState().playerPosition);
    return before - bossHp(engine);
  }

  it.each(['maxRanged', 'budget'] as const)('%s: the worn weapon hurts him from the arrival tile', (loadout) => {
    const engine = newRun(loadout, false);
    toFight(engine);
    expect(damageIn(engine, 20)).toBeGreaterThan(0);
  });

  it.each([
    ['maxRanged', 5, 'Zaryte crossbow, ruby bolts (e) from the quiver'],
    ['maxRanged', 2, 'Scorching bow'],
    ['maxRanged', 1, 'Purging staff, autocasting Superior Demonbane'],
    ['maxRanged', 0, 'Emberlight'],
    ['budget', 2, 'Toxic blowpipe'],
    ['budget', 1, 'Purging staff, autocasting Superior Demonbane'],
    ['budget', 0, 'Emberlight'],
  ] as const)('%s: the switch in slot %i attacks (%s)', (loadout, slot, _weapon) => {
    const engine = newRun(loadout, false);
    toFight(engine);
    wield(engine, slot);
    expect(damageIn(engine, 24)).toBeGreaterThan(0);
  });

  it.each([
    ['maxRanged', 4, 'Scythe of Vitur'],
    ['maxRanged', 6, 'Noxious halberd'],
    ['budget', 4, 'Crystal halberd'],
  ] as const)('%s: the punish weapon in slot %i ends a melee charge before it fires (%s)', (loadout, slot, _weapon) => {
    for (let seed = 1; seed <= 40; seed++) {
      const engine = newRun(loadout, true, seed);
      toFight(engine);
      engine.applyAction({ type: 'protectionPrayer', prayer: PrayerType.ProtectRange });
      for (let tick = 0; tick < 80 && doom(engine).charge?.kind !== 'melee'; tick++) {
        engine.advanceTick(engine.getState().playerPosition);
      }
      const charge = doom(engine).charge;
      if (charge?.kind !== 'melee') continue;
      wield(engine, slot);
      engine.applyAction({ type: 'attackTarget', targetId: DOOM_BOSS_ID });
      for (let tick = 0; tick < 12 && doom(engine).charge !== null; tick++) {
        engine.advanceTick(engine.getState().playerPosition);
      }
      expect(doom(engine).charge).toBeNull();
      expect(engine.currentTick).toBeLessThan(charge.fireTick);
      return;
    }
    throw new Error('No melee charge came in 40 runs');
  });
});
