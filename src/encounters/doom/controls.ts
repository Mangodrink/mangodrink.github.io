import type { EncounterControls } from '../../core/encounters/types';

/** Mechanics key: the Doom's attacks. Off, he stands idle: nothing is thrown, charged or spawned. */
export const DOOM_ATTACKS_KEY = 'doomAttacks';
/** Mechanics key: demonic larvae. Off, none drop, in or out of the shield phase. */
export const DOOM_LARVAE_KEY = 'doomLarvae';

export function buildDoomControls(): EncounterControls {
  return {
    defaultMechanicsConfig: {
      infiniteHealth: false,
      [DOOM_ATTACKS_KEY]: true,
      [DOOM_LARVAE_KEY]: true,
    },
    mechanicsToggles: [
      { key: DOOM_ATTACKS_KEY, label: 'Doom attacks' },
      { key: DOOM_LARVAE_KEY, label: 'Demonic larvae' },
    ],
    debugActions: [],
  };
}
