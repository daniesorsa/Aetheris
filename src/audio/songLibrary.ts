import { invoke } from '@tauri-apps/api/core';
import { formatLiveSongJson, parseLiveSongJson } from './chordsParser';
import type { LiveSong, SongLibraryItem } from './types';

const LOCAL_SONGS_STORAGE_KEY = 'aetheris_local_songs_folder_v1';

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/**
 * Strips accents and unsafe characters to produce a clean, filesystem-safe JSON filename slug.
 */
export function slugifySongFileName(input: string): string {
  const normalized = input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\.json$/i, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);

  return normalized || 'cancion';
}

function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Accent-insensitive multi-field search across the /songs JSON folder library.
 * Searches title, filename, key, BPM, time signature, section names, and chord symbols.
 */
export function filterSongLibrary(
  items: readonly SongLibraryItem[],
  query: string,
  keyFilter = 'ALL',
): SongLibraryItem[] {
  const cleanQuery = normalizeSearchText(query);
  const tokens = cleanQuery ? cleanQuery.split(/\s+/).filter(Boolean) : [];
  const cleanKeyFilter = keyFilter && keyFilter !== 'ALL' ? keyFilter.trim().toUpperCase() : '';

  return items.filter((item) => {
    if (cleanKeyFilter) {
      const songKey = item.song.key.trim().toUpperCase();
      if (songKey !== cleanKeyFilter) return false;
    }

    if (tokens.length === 0) return true;

    const sectionText = item.song.sections
      .map((s) => `${s.name} ${s.type} ${s.chords.map((c) => c.chord).join(' ')}`)
      .join(' ');

    const haystack = normalizeSearchText(
      [
        item.song.title,
        item.fileName,
        item.id,
        item.song.key,
        `${item.song.bpm} bpm`,
        item.song.timeSignature,
        sectionText,
      ].join(' '),
    );

    return tokens.every((tok) => haystack.includes(tok));
  });
}

// Static Vite bundle of /songs/*.json so the folder works seamlessly even in static builds
// or when running without the Express backend.
function loadBundledFolderSongs(): SongLibraryItem[] {
  try {
    const globFn = (
      import.meta as unknown as {
        glob?: (
          pattern: string,
          opts: { eager: true; import: 'default' },
        ) => Record<string, unknown>;
      }
    ).glob;
    if (typeof globFn !== 'function') return [];

    const modules = globFn('/songs/*.json', { eager: true, import: 'default' });
    const items: SongLibraryItem[] = [];
    for (const [filePath, rawObj] of Object.entries(modules)) {
      const fileName = filePath.split('/').pop() ?? 'cancion.json';
      const id = fileName.replace(/\.json$/i, '');
      const { song } = parseLiveSongJson(JSON.stringify(rawObj));
      if (song) {
        items.push({
          id,
          fileName,
          song,
          source: 'folder',
        });
      }
    }
    return items.sort((a, b) => a.song.title.localeCompare(b.song.title, 'es'));
  } catch {
    return [];
  }
}

function loadLocalFallbackSongs(): SongLibraryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_SONGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Array<{
      id?: string;
      fileName?: string;
      song?: unknown;
      updatedAt?: string;
    }>;
    if (!Array.isArray(parsed)) return [];
    const items: SongLibraryItem[] = [];
    for (const entry of parsed) {
      if (!entry?.id || !entry?.song) continue;
      const { song } = parseLiveSongJson(JSON.stringify(entry.song));
      if (song) {
        items.push({
          id: entry.id,
          fileName: entry.fileName || `${entry.id}.json`,
          song,
          source: 'local',
          updatedAt: entry.updatedAt,
        });
      }
    }
    return items;
  } catch {
    return [];
  }
}

function saveLocalFallbackSongs(items: SongLibraryItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_SONGS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

function mergeFallbackLibrary(): SongLibraryItem[] {
  const bundled = loadBundledFolderSongs();
  const local = loadLocalFallbackSongs();
  const map = new Map<string, SongLibraryItem>();
  for (const item of bundled) map.set(item.id, item);
  for (const item of local) map.set(item.id, item);
  return Array.from(map.values()).sort((a, b) => a.song.title.localeCompare(b.song.title, 'es'));
}

type RawBackendSongEntry = {
  id: string;
  fileName: string;
  song: unknown;
  updatedAt?: string;
};

function parseBackendSongEntries(entries: readonly RawBackendSongEntry[]): SongLibraryItem[] {
  const items: SongLibraryItem[] = [];
  for (const rawItem of entries) {
    const { song } = parseLiveSongJson(JSON.stringify(rawItem.song));
    if (song) {
      items.push({
        id: rawItem.id,
        fileName: rawItem.fileName,
        song,
        source: 'folder',
        updatedAt: rawItem.updatedAt,
      });
    }
  }
  items.sort((a, b) => a.song.title.localeCompare(b.song.title, 'es'));
  return items;
}

export async function fetchSongLibrary(): Promise<{
  songs: SongLibraryItem[];
  backendAvailable: boolean;
}> {
  if (isTauriRuntime()) {
    try {
      const data = await invoke<{ songs?: RawBackendSongEntry[] }>('list_songs');
      return {
        songs: parseBackendSongEntries(data.songs ?? []),
        backendAvailable: true,
      };
    } catch {
      return { songs: mergeFallbackLibrary(), backendAvailable: false };
    }
  }

  try {
    const res = await fetch('/api/songs', {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      songs?: RawBackendSongEntry[];
    };
    return {
      songs: parseBackendSongEntries(data.songs ?? []),
      backendAvailable: true,
    };
  } catch {
    return { songs: mergeFallbackLibrary(), backendAvailable: false };
  }
}

export async function saveSongToLibrary(
  song: LiveSong,
  preferredId?: string,
): Promise<{ item: SongLibraryItem; persistedToDisk: boolean }> {
  const slug = slugifySongFileName(preferredId || song.title);
  const serialized = JSON.parse(formatLiveSongJson(song));

  if (isTauriRuntime()) {
    try {
      const data = await invoke<{ item: RawBackendSongEntry }>('save_song', {
        id: slug,
        song: serialized,
      });
      const { song: normalized } = parseLiveSongJson(JSON.stringify(data.item.song));
      return {
        item: {
          id: data.item.id,
          fileName: data.item.fileName,
          song: normalized ?? song,
          source: 'folder',
          updatedAt: data.item.updatedAt,
        },
        persistedToDisk: true,
      };
    } catch {
      const item: SongLibraryItem = {
        id: slug,
        fileName: `${slug}.json`,
        song,
        source: 'local',
        updatedAt: new Date().toISOString(),
      };
      const existing = loadLocalFallbackSongs().filter((x) => x.id !== slug);
      saveLocalFallbackSongs([item, ...existing]);
      return { item, persistedToDisk: false };
    }
  }

  try {
    const res = await fetch('/api/songs', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        id: slug,
        song: serialized,
      }),
    });
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || `Error ${res.status}`);
    }
    const data = (await res.json()) as {
      item: RawBackendSongEntry;
    };
    const { song: normalized } = parseLiveSongJson(JSON.stringify(data.item.song));
    return {
      item: {
        id: data.item.id,
        fileName: data.item.fileName,
        song: normalized ?? song,
        source: 'folder',
        updatedAt: data.item.updatedAt,
      },
      persistedToDisk: true,
    };
  } catch {
    // Graceful local fallback when running as static build without Node API
    const item: SongLibraryItem = {
      id: slug,
      fileName: `${slug}.json`,
      song,
      source: 'local',
      updatedAt: new Date().toISOString(),
    };
    const existing = loadLocalFallbackSongs().filter((x) => x.id !== slug);
    saveLocalFallbackSongs([item, ...existing]);
    return { item, persistedToDisk: false };
  }
}

export async function deleteSongFromLibrary(
  id: string,
): Promise<{ deleted: boolean; persistedToDisk: boolean }> {
  const safeId = slugifySongFileName(id);

  if (isTauriRuntime()) {
    try {
      await invoke<{ deletedId: string }>('delete_song', { id: safeId });
      return { deleted: true, persistedToDisk: true };
    } catch {
      const existing = loadLocalFallbackSongs();
      const filtered = existing.filter((x) => x.id !== safeId);
      saveLocalFallbackSongs(filtered);
      return { deleted: existing.length !== filtered.length, persistedToDisk: false };
    }
  }

  try {
    const res = await fetch(`/api/songs/${encodeURIComponent(safeId)}`, {
      method: 'DELETE',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { deleted: true, persistedToDisk: true };
  } catch {
    const existing = loadLocalFallbackSongs();
    const filtered = existing.filter((x) => x.id !== safeId);
    saveLocalFallbackSongs(filtered);
    return { deleted: existing.length !== filtered.length, persistedToDisk: false };
  }
}
