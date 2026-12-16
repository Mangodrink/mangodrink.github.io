import { describe, expect, it } from 'vitest';
import { canCastSpell } from '../../core/combat/runeAvailability';
import { getDefaultLoadout } from '../../hooks/encounterLoadoutStorage';
import { findEquipmentCatalogItem } from '../equipmentCatalog';
import { describeWeaponVerificationGaps } from '../equipmentSupport';
import { findInventoryItem } from '../inventoryItemCatalog';
import { EQUIPMENT_PRESETS } from '../playerPresets';

// The Doom of Mokhaiotl sets are the Inventory setups tabs of
// https://oldschool.runescape.wiki/w/Doom_of_Mokhaiotl/Strategies?oldid=15434940, slot for slot (see
// playerPresets.ts). Slots below are the page's, numbered 1 to 28 left to right, top to bottom.
const presets = EQUIPMENT_PRESETS.doom!;
const REAL_KEYS = ['maxRanged', 'budget'] as const;

const ITEM = {
  emberlight: 29589,
  purgingStaff: 29594,
  scorchingBow: 29591,
  twistedBow: 20997,
  zarytecrossbow: 26374,
  scythe: 22325,
  noxiousHalberd: 29796,
  crystalHalberd: 23987,
  toxicBlowpipe: 12926,
  bookOfTheDead: 25818,
  divineRanging: 23733,
  ranging: 2444,
  anglerfish: 13441,
  brew: 6685,
  restore: 3024,
  antiVenom: 29824,
  pendantOfAtes: 29893,
  runePouch: 27281,
} as const;
/** The page's own pictures, which attack as if unarmed in the simulator and are replaced in place. */
const UNSUPPORTED = { darklight: 6746, slayersStaffE: 21255, holyWater: 732, rosewoodBlowpipe: 31583 } as const;

/** The page's slot `n` (1 to 28). */
const slot = (key: (typeof REAL_KEYS)[number], n: number) => presets[key]!.inventory[n - 1]?.id ?? null;

describe('Doom of Mokhaiotl sets', () => {
  it("offers the Wiki's Max Ranged first, as the page does, so it is the default; then Budget and the fallback", () => {
    expect(Object.keys(presets)).toEqual([...REAL_KEYS, 'naked']);
    expect(presets.maxRanged!.name).toBe('Max Ranged (Wiki)');
    expect(presets.budget!.name).toBe('Budget (Wiki)');
    expect(presets.naked!.isFallback).toBe(true);
    expect(getDefaultLoadout('doom').equipment).toEqual(presets.maxRanged!.equipment);
    expect(getDefaultLoadout('doom').inventory).toEqual(presets.maxRanged!.inventory);
  });

  it.each(REAL_KEYS)('%s has cataloged items and weapons that attack, fits 28 slots and is usable at 99', (key) => {
    const preset = presets[key]!;
    expect(preset.inventory).toHaveLength(28);
    for (const [part, id] of Object.entries(preset.equipment)) {
      expect(findEquipmentCatalogItem(id as number), `equipment ${part} (${id})`).toBeDefined();
    }
    for (const item of preset.inventory) {
      if (item) expect(findInventoryItem(item.id) ?? findEquipmentCatalogItem(item.id), `${item.id}`).toBeDefined();
    }
    for (const ammo of [preset.supplies?.equippedAmmo, preset.supplies?.quiverAmmo, preset.supplies?.blowpipe]) {
      if (ammo) expect(findEquipmentCatalogItem(ammo.id), `ammo ${ammo.id}`).toBeDefined();
    }
    const weapons = [preset.equipment.weapon, ...preset.inventory.map((item) => item?.id)].filter(
      (id): id is number => id !== undefined && findEquipmentCatalogItem(id)?.slot === 'weapon',
    );
    for (const weapon of weapons) {
      expect(describeWeaponVerificationGaps(weapon), `weapon ${weapon}`).not.toContain('Attacks as if unarmed.');
    }
    for (const id of Object.values(UNSUPPORTED)) expect(weapons.includes(id), `unsupported ${id}`).toBe(false);
    for (const [stat, required] of Object.entries(preset.requirements ?? {})) {
      expect(required, `requires ${required} ${stat}`).toBeLessThanOrEqual(99);
    }
  });

  it.each(
    REAL_KEYS,
  )("%s keeps the page's supplies in the page's slots, with the demonbane answers and the pouch", (key) => {
    const preset = presets[key]!;
    for (let n = 13; n <= 19; n++) expect(slot(key, n), `slot ${n}`).toBe(ITEM.brew);
    for (let n = 20; n <= 24; n++) expect(slot(key, n), `slot ${n}`).toBe(ITEM.restore);
    expect([slot(key, 4), slot(key, 8), slot(key, 12)]).toEqual([ITEM.divineRanging, ITEM.ranging, ITEM.ranging]);
    expect([slot(key, 25), slot(key, 28)]).toEqual([ITEM.antiVenom, ITEM.runePouch]);
    // Slots 1 and 2: the page's Darklight and Slayer's staff (e), as Emberlight and the Purging staff.
    expect([slot(key, 1), slot(key, 2)]).toEqual([ITEM.emberlight, ITEM.purgingStaff]);
    expect(preset.supplies?.spellbook).toBe('arceuus');
    expect(preset.supplies?.selectedSpell).toBe('Superior Demonbane');
    const context = {
      equipment: { ...preset.equipment, weapon: ITEM.purgingStaff },
      inventory: preset.inventory,
      runePouch: preset.supplies?.runePouch ?? null,
      magicLevel: 99,
    };
    expect(canCastSpell('Superior Demonbane', context)).toBe(true);
    expect(canCastSpell('Death Charge', context)).toBe(true);
  });

  it("Max Ranged: the page's set, with the Twisted bow worn for delve 8 and the crossbow in its slot", () => {
    const preset = presets.maxRanged!;
    expect(preset.equipment).toMatchObject({ weapon: ITEM.twistedBow, ring: 25975, boots: 31097, hands: 26235 });
    expect(preset.equipment.shield).toBeUndefined();
    expect(preset.supplies).toMatchObject({ equippedAmmo: { id: 33595 }, quiverAmmo: { id: 9242 } });
    expect([slot('maxRanged', 3), slot('maxRanged', 5), slot('maxRanged', 6), slot('maxRanged', 7)]).toEqual([
      ITEM.scorchingBow,
      ITEM.scythe,
      ITEM.zarytecrossbow,
      ITEM.noxiousHalberd,
    ]);
    expect([9, 10, 11].map((n) => slot('maxRanged', n))).toEqual([ITEM.anglerfish, ITEM.anglerfish, ITEM.anglerfish]);
    // The Book of the Dead lands in the first empty slot as the crossbow comes off; the waystone's stays empty.
    expect([slot('maxRanged', 26), slot('maxRanged', 27)]).toEqual([ITEM.bookOfTheDead, null]);
  });

  it("Budget: the page's set as pictured, the Toxic blowpipe standing in for the Rosewood blowpipe", () => {
    const preset = presets.budget!;
    expect(preset.equipment).toMatchObject({ weapon: ITEM.scorchingBow, head: 11664, cape: 22109, amulet: 19547 });
    expect(preset.supplies).toMatchObject({ equippedAmmo: { id: 21326 }, blowpipe: { id: 25849 } });
    expect([3, 5, 6].map((n) => slot('budget', n))).toEqual([
      ITEM.toxicBlowpipe,
      ITEM.crystalHalberd,
      ITEM.bookOfTheDead,
    ]);
    expect([7, 9, 10, 11].map((n) => slot('budget', n))).toEqual(Array(4).fill(ITEM.anglerfish));
    // The house tablet's slot stays empty; the Pendant of Ates keeps its place.
    expect([slot('budget', 26), slot('budget', 27)]).toEqual([null, ITEM.pendantOfAtes]);
  });
});
