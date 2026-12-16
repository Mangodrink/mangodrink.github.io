import type React from 'react';
import { useRef } from 'react';
import type { TilePackPreset } from '../types/tileMarkers';
import { InfoHint } from './ui/InfoHint';
import { OsrsCheckbox } from './ui/OsrsCheckbox';
import { SettingRow } from './ui/SettingRow';

export interface EncounterTilePresetChoices {
  /** The fight's tile packs, as the Tile Markers plugin lists them. */
  readonly presets: readonly TilePackPreset[];
  readonly activeIds: readonly string[];
  readonly onToggle: (presetId: string) => void;
  /** A replay is drawing its recorder's markers, so the choices are shown but not editable. */
  readonly readOnly?: boolean;
}

const PresetRow: React.FC<{
  preset: TilePackPreset;
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
}> = ({ preset, checked, disabled, onToggle }) => {
  const regionRef = useRef<HTMLDivElement>(null);
  // The pack's video stays in the Tile Markers plugin's list: a link here would crowd the row's hint.
  const hint = `${preset.description}. ${preset.markers.length} tiles.`;
  return (
    // Laid out as the setup's other toggles are. No reset: a pack is not part of the saved setup. Not in
    // settings search: the encounter panel is outside the sidebars it covers.
    <SettingRow searchId={null} isModified={false} hideReset onReset={() => undefined}>
      {/* Beside the checkbox, never inside it: OsrsCheckbox renders a <button>, and so does the mark. */}
      <div ref={regionRef} className="mechanics-toggle-info info-hint-region">
        <OsrsCheckbox checked={checked} disabled={disabled} onChange={onToggle} label={preset.name} />
        <InfoHint label={preset.name} text={hint} hoverRegionRef={regionRef} />
      </div>
    </SettingRow>
  );
};

/**
 * The fight's tile packs, chosen from its setup. These are the same choices as the Tile Markers plugin's
 * presets, saved with the markers rather than the setup, so Reset to defaults leaves them alone.
 */
export const EncounterTilePresets: React.FC<{ choices: EncounterTilePresetChoices }> = ({ choices }) => {
  if (choices.presets.length === 0) return null;
  return (
    <fieldset className="encounter-assists encounter-tile-presets">
      <legend className="section-label">Tile markers</legend>
      <div className="mechanics-toggles">
        {choices.presets.map((preset) => (
          <div className="mechanics-toggle-family" key={preset.id}>
            <PresetRow
              preset={preset}
              checked={choices.activeIds.includes(preset.id)}
              disabled={choices.readOnly ?? false}
              onToggle={() => choices.onToggle(preset.id)}
            />
          </div>
        ))}
      </div>
    </fieldset>
  );
};
