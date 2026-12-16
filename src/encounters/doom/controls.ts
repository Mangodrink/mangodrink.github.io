import type { EncounterControls } from '../../core/encounters/types';
import { DOOM_STARTING_ACID } from './constants';

/** What kind of start this is (policy 1), wherever the encounter is described. */
export const DOOM_DESCRIPTION =
  'Delve 8 from its first tick, with a full loadout, no Demonic Charge and the acid delves 6 and 7 leave on the floor. A real run reaches it with the supplies and charge that delves 1 to 7 left.';

/** Mechanics key: the Doom's attacks. Off, he stands idle: nothing is thrown, charged or spawned. */
export const DOOM_ATTACKS_KEY = 'doomAttacks';
/** Mechanics key: demonic larvae. Off, none drop, in or out of the shield phase. */
export const DOOM_LARVAE_KEY = 'doomLarvae';
/** Mechanics key: the acid on the floor as the run opens (simulator policy 23). */
export const DOOM_STARTING_ACID_KEY = 'doomStartingAcid';

/**
 * `none`: a clean floor. `delve8`: what delves 6 and 7 leave, as delve 8 opens in the game. `deep`: as a deep
 * delve opens (`DOOM_STARTING_ACID.deepDelve`).
 */
export type DoomStartingAcid = 'none' | 'delve8' | 'deep';
export const DOOM_STARTING_ACID_DEFAULT: DoomStartingAcid = 'delve8';

/** The setting as stored; anything else reads as the default. */
export function doomStartingAcidOf(value: unknown): DoomStartingAcid {
  return value === 'none' || value === 'delve8' || value === 'deep' ? value : DOOM_STARTING_ACID_DEFAULT;
}

export function buildDoomControls(): EncounterControls {
  return {
    defaultMechanicsConfig: {
      infiniteHealth: false,
      [DOOM_ATTACKS_KEY]: true,
      [DOOM_LARVAE_KEY]: true,
      [DOOM_STARTING_ACID_KEY]: DOOM_STARTING_ACID_DEFAULT,
    },
    mechanicsToggles: [
      {
        key: DOOM_STARTING_ACID_KEY,
        label: 'Starting acid',
        setup: true,
        choices: [
          { value: 'none', label: 'None' },
          { value: 'delve8', label: 'Delve 8' },
          { value: 'deep', label: 'Deep delve' },
        ],
        info: `The acid already on the floor for the next attempt. Delve 8 opens as it does in the game, on what delves 6 and 7 left. Deep delve opens as delve ${DOOM_STARTING_ACID.deepDelve} does. Where it lies is drawn afresh each run.`,
        // The run's start: nothing to change once the fight is on.
        visibleInPractice: () => false,
      },
      { key: DOOM_ATTACKS_KEY, label: 'Doom attacks' },
      { key: DOOM_LARVAE_KEY, label: 'Demonic larvae' },
    ],
    debugActions: [],
  };
}
