import { cloneStudioState, createInitialStudioState, WORLD_ORDER } from './presets';
import type { PresetDefinition, StudioState } from './types';

const USER_PRESETS_KEY = 'aetheris_studio_user_presets_v1';
const LAST_STATE_KEY = 'aetheris_studio_last_state_v1';

/**
 * Validates and merges a parsed JSON object against a clean StudioState template
 * so imported/saved files never corrupt the audio engine.
 */
export function normalizeStudioState(candidate: unknown): StudioState | null {
  if (!candidate || typeof candidate !== 'object') return null;
  const raw = candidate as Partial<StudioState>;
  if (!raw.channels || !raw.harmony) return null;

  const base = createInitialStudioState();

  for (const worldId of WORLD_ORDER) {
    const incoming = raw.channels[worldId];
    if (!incoming) continue;
    base.channels[worldId] = {
      ...base.channels[worldId],
      ...incoming,
      id: worldId,
      adsr: { ...base.channels[worldId].adsr, ...(incoming.adsr ?? {}) },
      filter: { ...base.channels[worldId].filter, ...(incoming.filter ?? {}) },
      pitch: { ...base.channels[worldId].pitch, ...(incoming.pitch ?? {}) },
      sends: { ...base.channels[worldId].sends, ...(incoming.sends ?? {}) },
      lfo: { ...base.channels[worldId].lfo, ...(incoming.lfo ?? {}) },
    };
  }

  const rawStepCount = Number(raw.harmony.stepCount);
  const validStepCount =
    rawStepCount === 4 || rawStepCount === 5 || rawStepCount === 6 || rawStepCount === 8
      ? rawStepCount
      : base.harmony.stepCount;

  base.harmony = {
    ...base.harmony,
    ...raw.harmony,
    stepCount: validStepCount,
    steps:
      Array.isArray(raw.harmony.steps) && raw.harmony.steps.length >= 4
        ? raw.harmony.steps.map((s) => ({
            degree: Math.max(0, Math.min(6, Number(s.degree) || 0)),
            extension: s.extension ?? 'triad',
          }))
        : base.harmony.steps,
    randomBars: {
      ...(base.harmony.randomBars ?? { enabled: false, minBars: 1, maxBars: 4, rollSeed: 101 }),
      ...(raw.harmony.randomBars ?? {}),
    },
    tension: raw.harmony.tension
      ? {
          ...base.harmony.tension!,
          ...raw.harmony.tension,
          sections:
            Array.isArray(raw.harmony.tension.sections) && raw.harmony.tension.sections.length > 0
              ? raw.harmony.tension.sections
              : base.harmony.tension!.sections,
        }
      : base.harmony.tension,
  };

  if (raw.reverb) {
    base.reverb = { ...base.reverb, ...raw.reverb };
  }
  if (raw.delay) {
    base.delay = { ...base.delay, ...raw.delay };
  }
  if (raw.master) {
    base.master = {
      ...base.master,
      ...raw.master,
      smoothStopSec:
        typeof raw.master.smoothStopSec === 'number'
          ? Math.max(4, Math.min(6, raw.master.smoothStopSec))
          : base.master.smoothStopSec,
      eq: {
        ...(base.master.eq ?? { lowDb: 0, midDb: 0, highDb: 0 }),
        ...(raw.master.eq ?? {}),
      },
      chordBlend: {
        ...(base.master.chordBlend ?? {
          enabled: false,
          decaySec: 3.5,
          transitionTimeSec: 2.0,
          blendPercent: 65,
        }),
        ...(raw.master.chordBlend ?? {}),
      },
    };
  }
  if (raw.roleEnabled) {
    base.roleEnabled = { ...base.roleEnabled!, ...raw.roleEnabled };
  }

  return base;
}

export function loadLastStudioState(): StudioState {
  try {
    const raw = window.localStorage.getItem(LAST_STATE_KEY);
    if (!raw) return createInitialStudioState();
    const parsed = JSON.parse(raw);
    return normalizeStudioState(parsed) ?? createInitialStudioState();
  } catch {
    return createInitialStudioState();
  }
}

export function saveLastStudioState(state: StudioState): void {
  try {
    window.localStorage.setItem(LAST_STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors on autosave
  }
}

export function loadUserPresets(): PresetDefinition[] {
  try {
    const raw = window.localStorage.getItem(USER_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: PresetDefinition[] = [];
    for (const item of parsed) {
      const normalized = normalizeStudioState(item?.state);
      if (item?.id && item?.name && normalized) {
        valid.push({
          id: String(item.id),
          name: String(item.name),
          category: 'usuario',
          description: String(item.description ?? 'Configuración guardada por el usuario'),
          state: normalized,
          createdAt: item.createdAt ? String(item.createdAt) : undefined,
        });
      }
    }
    return valid;
  } catch {
    return [];
  }
}

export function saveUserPreset(name: string, description: string, state: StudioState): PresetDefinition[] {
  const existing = loadUserPresets();
  const next: PresetDefinition = {
    id: `user_${Date.now()}`,
    name: name.trim(),
    category: 'usuario',
    description: description.trim() || `${state.harmony.rootNote} · ${state.harmony.bpm} BPM`,
    state: cloneStudioState(state),
    createdAt: new Date().toISOString(),
  };
  const updated = [next, ...existing];
  window.localStorage.setItem(USER_PRESETS_KEY, JSON.stringify(updated));
  return updated;
}

export function deleteUserPreset(id: string): PresetDefinition[] {
  const existing = loadUserPresets();
  const updated = existing.filter((p) => p.id !== id);
  window.localStorage.setItem(USER_PRESETS_KEY, JSON.stringify(updated));
  return updated;
}

export function serializeStudioConfigToJson(state: StudioState, name = 'Aetheris Config'): string {
  return JSON.stringify(
    {
      app: 'Aetheris',
      version: 1,
      name,
      exportedAt: new Date().toISOString(),
      state,
    },
    null,
    2,
  );
}

export function parseStudioConfigJson(jsonText: string): { state: StudioState; name?: string } | null {
  try {
    const parsed = JSON.parse(jsonText);
    const candidate = parsed?.state ?? parsed;
    const state = normalizeStudioState(candidate);
    if (!state) return null;
    return {
      state,
      name: typeof parsed?.name === 'string' ? parsed.name : undefined,
    };
  } catch {
    return null;
  }
}
