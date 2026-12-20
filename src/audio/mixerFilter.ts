import { createDefaultRoleEnabled, getWorldRole } from './customSounds';
import { WORLD_ORDER } from './presets';
import type { CustomSoundPatch, SonicRole, WorldChannelState, WorldId } from './types';

export type MixerFilterPreset = 'all' | 'active' | 'pads' | 'melodic_textures' | 'custom';

export interface MixerVisibilitySummary {
  visibleWorlds: WorldId[];
  visibleCustomSounds: CustomSoundPatch[];
  visibleCount: number;
  totalCount: number;
  hiddenAudibleCount: number;
}

export function getAllMixerChannelIds(customSounds: readonly CustomSoundPatch[]): string[] {
  return [...WORLD_ORDER.map((id) => `world:${id}`), ...customSounds.map((p) => `custom:${p.id}`)];
}

export function isWorldAudibleInMix(
  worldId: WorldId,
  channels: Record<WorldId, WorldChannelState>,
  roleEnabled: Record<SonicRole, boolean>,
  anySolo: boolean,
): boolean {
  const ch = channels[worldId];
  const role = ch.role ?? getWorldRole(worldId);
  const roleOn = roleEnabled[role] !== false;
  const powered = ch.enabled !== false && roleOn;
  if (!powered || ch.volume <= 0.01) return false;
  return anySolo ? ch.solo : !ch.mute;
}

export function isCustomSoundAudibleInMix(
  patch: CustomSoundPatch,
  roleEnabled: Record<SonicRole, boolean>,
  anySolo: boolean,
): boolean {
  const roleOn = roleEnabled[patch.role] !== false;
  const powered = patch.enabled && roleOn;
  if (!powered || patch.volume <= 0.01) return false;
  return anySolo ? patch.solo : !patch.mute;
}

/**
 * Pure visual filter for the 8-World + Custom Sounds mixer.
 * Never mutates audio parameters — strictly computes which strips to display
 * and how many hidden strips are currently sounding so the user is never surprised.
 */
export function computeMixerVisibility(
  channels: Record<WorldId, WorldChannelState>,
  customSounds: readonly CustomSoundPatch[],
  roleEnabled: Record<SonicRole, boolean> | undefined,
  preset: MixerFilterPreset,
  selectedIds: ReadonlySet<string>,
): MixerVisibilitySummary {
  const roles = roleEnabled ?? createDefaultRoleEnabled();
  const anySolo =
    WORLD_ORDER.some((id) => channels[id].solo) || customSounds.some((p) => p.solo);

  const matchesWorld = (id: WorldId): boolean => {
    const ch = channels[id];
    const role = ch.role ?? getWorldRole(id);
    switch (preset) {
      case 'all':
        return true;
      case 'active':
        return isWorldAudibleInMix(id, channels, roles, anySolo);
      case 'pads':
        return role === 'pad' || role === 'drone';
      case 'melodic_textures':
        return role === 'melodico' || role === 'arpegio' || role === 'textura';
      case 'custom':
      default:
        return selectedIds.has(`world:${id}`);
    }
  };

  const matchesCustom = (patch: CustomSoundPatch): boolean => {
    switch (preset) {
      case 'all':
        return true;
      case 'active':
        return isCustomSoundAudibleInMix(patch, roles, anySolo);
      case 'pads':
        return patch.role === 'pad' || patch.role === 'drone';
      case 'melodic_textures':
        return patch.role === 'melodico' || patch.role === 'arpegio' || patch.role === 'textura';
      case 'custom':
      default:
        return selectedIds.has(`custom:${patch.id}`);
    }
  };

  const visibleWorlds: WorldId[] = [];
  let hiddenAudibleCount = 0;

  for (const id of WORLD_ORDER) {
    if (matchesWorld(id)) {
      visibleWorlds.push(id);
    } else if (isWorldAudibleInMix(id, channels, roles, anySolo)) {
      hiddenAudibleCount += 1;
    }
  }

  const visibleCustomSounds: CustomSoundPatch[] = [];
  for (const patch of customSounds) {
    if (matchesCustom(patch)) {
      visibleCustomSounds.push(patch);
    } else if (isCustomSoundAudibleInMix(patch, roles, anySolo)) {
      hiddenAudibleCount += 1;
    }
  }

  const totalCount = WORLD_ORDER.length + customSounds.length;
  const visibleCount = visibleWorlds.length + visibleCustomSounds.length;

  return {
    visibleWorlds,
    visibleCustomSounds,
    visibleCount,
    totalCount,
    hiddenAudibleCount,
  };
}
