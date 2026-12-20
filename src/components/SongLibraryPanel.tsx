import React, { useMemo, useState } from 'react';
import {
  Download,
  FolderOpen,
  Music,
  RefreshCw,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { formatLiveSongJson } from '../audio/chordsParser';
import { filterSongLibrary, slugifySongFileName } from '../audio/songLibrary';
import type { LiveSong, SongLibraryItem } from '../audio/types';

interface SongLibraryPanelProps {
  songs: SongLibraryItem[];
  activeSongId: string | null;
  currentSong: LiveSong;
  isLoading: boolean;
  isSaving: boolean;
  backendAvailable: boolean;
  onSelectSong: (item: SongLibraryItem) => void;
  onSaveCurrentSong: (customSlug?: string) => void;
  onDeleteSong: (item: SongLibraryItem) => void;
  onRefresh: () => void;
}

export const SongLibraryPanel: React.FC<SongLibraryPanelProps> = ({
  songs,
  activeSongId,
  currentSong,
  isLoading,
  isSaving,
  backendAvailable,
  onSelectSong,
  onSaveCurrentSong,
  onDeleteSong,
  onRefresh,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [keyFilter, setKeyFilter] = useState<string>('ALL');

  const availableKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const item of songs) {
      if (item.song.key) keys.add(item.song.key.trim());
    }
    return Array.from(keys).sort();
  }, [songs]);

  const filteredSongs = useMemo(
    () => filterSongLibrary(songs, searchQuery, keyFilter),
    [songs, searchQuery, keyFilter],
  );

  const handleDownloadJson = (e: React.MouseEvent, item: SongLibraryItem) => {
    e.stopPropagation();
    const json = formatLiveSongJson(item.song);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = item.fileName || `${slugifySongFileName(item.song.title)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section
      aria-label="Carpeta de canciones JSON"
      data-testid="song-library-panel"
      className="bg-[#0F1219] border border-[#1E2433] rounded-lg p-4 md:p-5 space-y-3.5"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#1C2130]">
        <div className="flex items-center gap-2.5 min-w-0">
          <FolderOpen className="w-4 h-4 text-[#E5A94C] shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="font-display text-sm md:text-base font-semibold text-[#F4F6FB] truncate">
              Carpeta de Canciones (<span className="font-mono text-[#E5A94C]">/songs</span>)
            </h2>
            <p className="text-[11px] text-[#8D96AC]">
              {backendAvailable
                ? `${songs.length} archivos .json guardados en la carpeta /songs`
                : `${songs.length} canciones JSON disponibles (modo biblioteca local)`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="save-current-song-folder-btn"
            disabled={isSaving}
            onClick={() => onSaveCurrentSong()}
            title={`Guardar "${currentSong.title}" como ${slugifySongFileName(currentSong.title)}.json en /songs`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-[#E5A94C] text-[#0A0C10] hover:bg-[#EEB964] disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C]"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isSaving ? 'Guardando...' : 'Guardar actual en /songs'}</span>
          </button>

          <button
            type="button"
            data-testid="refresh-songs-folder-btn"
            aria-label="Recargar carpeta de canciones"
            disabled={isLoading}
            onClick={onRefresh}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs text-[#9AA3B8] hover:text-white bg-[#141925] border border-[#232A3C] transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span className="hidden sm:inline">Actualizar</span>
          </button>
        </div>
      </div>

      {/* Search & Key Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-[#788299] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="song-library-search" className="sr-only">
            Buscar canción en la carpeta JSON
          </label>
          <input
            id="song-library-search"
            data-testid="song-library-search-input"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por título, archivo .json, tono, BPM, compás o acorde (ej. Océano, 6/8, Em7)..."
            className="w-full h-9 pl-9 pr-8 rounded-md bg-[#0A0C10] border border-[#232A3C] text-xs text-[#E6E9F0] placeholder:text-[#667085] focus:outline-none focus:border-[#42B8D8]"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Limpiar búsqueda"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#7E879E] hover:text-white"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <label htmlFor="song-library-key-filter" className="text-[11px] text-[#8D96AC] whitespace-nowrap">
            Tono:
          </label>
          <select
            id="song-library-key-filter"
            data-testid="song-library-key-filter"
            value={keyFilter}
            onChange={(e) => setKeyFilter(e.target.value)}
            className="h-9 px-2.5 rounded-md bg-[#0A0C10] border border-[#232A3C] font-mono text-xs text-[#E6E9F0] focus:outline-none focus:border-[#42B8D8]"
          >
            <option value="ALL">Todos ({songs.length})</option>
            {availableKeys.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Results Count when Filtering */}
      {(searchQuery.trim() || keyFilter !== 'ALL') && (
        <div className="flex items-center justify-between text-[11px] text-[#8F98AE]">
          <span data-testid="song-library-count">
            Mostrando {filteredSongs.length} de {songs.length} canciones
          </span>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setKeyFilter('ALL');
            }}
            className="text-[#55CBE8] hover:underline"
          >
            Limpiar filtros
          </button>
        </div>
      )}

      {/* Song Grid */}
      {isLoading && songs.length === 0 ? (
        <div className="py-6 text-center text-xs text-[#8D96AC]">
          Cargando canciones desde /songs...
        </div>
      ) : filteredSongs.length === 0 ? (
        <div
          data-testid="song-library-empty"
          className="py-6 px-4 rounded-md bg-[#0B0E14] border border-[#1B2231] text-center space-y-1.5"
        >
          <p className="text-xs font-medium text-[#C8CFDF]">
            No se encontraron canciones para &ldquo;{searchQuery || keyFilter}&rdquo;.
          </p>
          <p className="text-[11px] text-[#7E879E]">
            Prueba otro término o guarda la canción actual como nuevo archivo .json en /songs.
          </p>
        </div>
      ) : (
        <div
          data-testid="song-library-list"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[260px] overflow-y-auto pr-1"
        >
          {filteredSongs.map((item) => {
            const isSelected =
              activeSongId === item.id ||
              (activeSongId === null && item.song.title === currentSong.title);

            return (
              <div
                key={item.id}
                data-testid={`song-card-${item.id}`}
                className={`rounded-md border transition-all flex items-stretch justify-between gap-2 p-3 ${
                  isSelected
                    ? 'bg-[#152030] border-[#42B8D8]'
                    : 'bg-[#0C0F16] border-[#1E2535] hover:border-[#394764]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectSong(item)}
                  aria-pressed={isSelected}
                  className="flex-1 min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B8D8] rounded"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Music
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isSelected ? 'text-[#55CBE8]' : 'text-[#7E879E]'
                      }`}
                      aria-hidden="true"
                    />
                    <p className="font-display text-sm font-semibold text-[#F4F6FB] truncate">
                      {item.song.title}
                    </p>
                  </div>

                  <p className="font-mono text-[11px] text-[#8F98AE] mt-1">
                    {item.song.key} · {item.song.bpm} BPM · {item.song.timeSignature} ·{' '}
                    {item.song.sections.length} secc.
                  </p>

                  <p className="font-mono text-[10px] text-[#667085] truncate mt-0.5">
                    songs/{item.fileName}
                  </p>
                </button>

                <div className="flex flex-col items-end justify-between gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label={`Descargar ${item.fileName}`}
                    title={`Descargar ${item.fileName}`}
                    onClick={(e) => handleDownloadJson(e, item)}
                    className="p-1.5 rounded text-[#8D96AC] hover:text-white hover:bg-[#192030] transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    data-testid={`delete-song-${item.id}`}
                    aria-label={`Eliminar "${item.song.title}"`}
                    title={`Eliminar ${item.fileName}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteSong(item);
                    }}
                    className="p-1.5 rounded text-[#8D96AC] hover:text-[#F5A8B5] hover:bg-[#2A1720] transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
