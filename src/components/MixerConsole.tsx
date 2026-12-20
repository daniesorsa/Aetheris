import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Filter, Power, Sliders } from 'lucide-react';
import { createDefaultRoleEnabled, getWorldRole, SONIC_ROLES } from '../audio/customSounds';
import { formatDb } from '../audio/dsp';
import {
  computeMixerVisibility,
  getAllMixerChannelIds,
  isCustomSoundAudibleInMix,
  isWorldAudibleInMix,
  type MixerFilterPreset,
} from '../audio/mixerFilter';
import { WORLD_ORDER } from '../audio/presets';
import type { CustomSoundPatch, SonicRole, WorldChannelState, WorldId } from '../audio/types';

interface MixerConsoleProps {
  channels: Record<WorldId, WorldChannelState>;
  selectedWorld: WorldId;
  customSounds?: CustomSoundPatch[];
  roleEnabled?: Record<SonicRole, boolean>;
  onSelectWorld: (id: WorldId) => void;
  onUpdateChannel: (id: WorldId, updater: (ch: WorldChannelState) => WorldChannelState) => void;
  onUpdateCustomSound?: (id: string, updater: (p: CustomSoundPatch) => CustomSoundPatch) => void;
  onEditCustomSound?: (patch: CustomSoundPatch) => void;
}

const QUICK_FILTER_PRESETS: readonly { id: Exclude<MixerFilterPreset, 'custom'>; label: string }[] = [
  { id: 'all', label: 'Todos' },
  { id: 'active', label: 'Solo activos (sonando)' },
  { id: 'pads', label: 'Solo Pads' },
  { id: 'melodic_textures', label: 'Solo Melódicos/Texturas' },
];

function formatPan(pan: number): string {
  if (Math.abs(pan) < 0.04) return 'C';
  const pct = Math.round(Math.abs(pan) * 100);
  return pan < 0 ? `L${pct}` : `R${pct}`;
}

function getRoleShortLabel(role: SonicRole): string {
  return SONIC_ROLES.find((r) => r.id === role)?.shortLabel ?? 'Pad';
}

export const MixerConsole: React.FC<MixerConsoleProps> = ({
  channels,
  selectedWorld,
  customSounds = [],
  roleEnabled,
  onSelectWorld,
  onUpdateChannel,
  onUpdateCustomSound,
  onEditCustomSound,
}) => {
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterPreset, setFilterPreset] = useState<MixerFilterPreset>('all');
  const [customSelectedIds, setCustomSelectedIds] = useState<string[]>(() =>
    getAllMixerChannelIds(customSounds),
  );
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!filterOpen) return;
    const onOutside = (e: PointerEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setFilterOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFilterOpen(false);
    };
    window.addEventListener('pointerdown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('pointerdown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [filterOpen]);

  const roles = roleEnabled ?? createDefaultRoleEnabled();
  const anySolo =
    WORLD_ORDER.some((id) => channels[id].solo) || customSounds.some((p) => p.solo);

  const visibility = useMemo(
    () =>
      computeMixerVisibility(
        channels,
        customSounds,
        roles,
        filterPreset,
        new Set(customSelectedIds),
      ),
    [channels, customSounds, roles, filterPreset, customSelectedIds],
  );

  const visibleIdSet = useMemo(() => {
    const set = new Set<string>();
    for (const id of visibility.visibleWorlds) set.add(`world:${id}`);
    for (const p of visibility.visibleCustomSounds) set.add(`custom:${p.id}`);
    return set;
  }, [visibility]);

  const toggleSingleChannelVisibility = (channelKey: string) => {
    const baseSet =
      filterPreset === 'custom'
        ? new Set(customSelectedIds)
        : new Set(visibleIdSet);

    if (baseSet.has(channelKey)) {
      baseSet.delete(channelKey);
    } else {
      baseSet.add(channelKey);
    }

    const allIds = getAllMixerChannelIds(customSounds);
    if (baseSet.size === allIds.length) {
      setFilterPreset('all');
      setCustomSelectedIds(allIds);
    } else {
      setFilterPreset('custom');
      setCustomSelectedIds(Array.from(baseSet));
    }
  };

  const isFiltered = visibility.visibleCount < visibility.totalCount;

  const activeWorldCount = WORLD_ORDER.filter((id) =>
    isWorldAudibleInMix(id, channels, roles, anySolo),
  ).length;
  const activeCustomCount = customSounds.filter((p) =>
    isCustomSoundAudibleInMix(p, roles, anySolo),
  ).length;
  const totalActive = activeWorldCount + activeCustomCount;

  const worldGridCols =
    visibility.visibleWorlds.length <= 2
      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-2'
      : visibility.visibleWorlds.length <= 4
        ? 'grid-cols-2 sm:grid-cols-4'
        : 'grid-cols-2 sm:grid-cols-4 xl:grid-cols-8';

  return (
    <section
      aria-label="Mezclador de canales"
      data-testid="mixer-console"
      className="bg-[#0F1219] border border-[#1E2433] rounded-lg p-4 md:p-5 space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#1C2130]">
        <div>
          <h2 className="font-display text-base font-semibold text-[#F2F5FA]">
            Mezclador de 8 Mundos{customSounds.length > 0 ? ` + ${customSounds.length} Personalizados` : ''}
          </h2>
          <p className="text-xs text-[#8D96AC] mt-0.5">
            Enciende/apaga capas con micro-fade sin mover tus faders, o filtra la vista sin silenciar audio
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Discrete visibility & hidden-audible status indicator */}
          <div
            data-testid="mixer-filter-status"
            className="font-mono text-xs text-[#9AA3B8] tabular-nums flex items-center gap-2"
          >
            {isFiltered ? (
              <>
                <span className="text-[#E6E9F0]">
                  Mostrando {visibility.visibleCount}/{visibility.totalCount}
                </span>
                {visibility.hiddenAudibleCount > 0 && (
                  <span className="text-[#22D3EE]">
                    • {visibility.hiddenAudibleCount}{' '}
                    {visibility.hiddenAudibleCount === 1 ? 'oculto sonando' : 'ocultos sonando'}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setFilterPreset('all');
                    setCustomSelectedIds(getAllMixerChannelIds(customSounds));
                  }}
                  className="text-[11px] text-[#E5A94C] hover:underline ml-1 cursor-pointer"
                >
                  Mostrar todos
                </button>
              </>
            ) : (
              <span>
                {totalActive} / {visibility.totalCount} activos
              </span>
            )}
          </div>

          {/* Multi-Select Filter Dropdown ("Filtrar mundos") */}
          <div ref={dropdownRef} className="relative">
            <button
              type="button"
              data-testid="mixer-filter-trigger"
              aria-expanded={filterOpen}
              onClick={() => setFilterOpen((o) => !o)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                isFiltered || filterOpen
                  ? 'bg-[#192133] border-[#22D3EE]/70 text-[#E6F8FC]'
                  : 'bg-[#121621] border-[#252D40] text-[#D2D9E8] hover:border-[#3D4761]'
              }`}
            >
              <Filter className="w-3.5 h-3.5 text-[#22D3EE]" aria-hidden="true" />
              <span>Filtrar mundos</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${filterOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>

            {filterOpen && (
              <div
                data-testid="mixer-filter-dropdown"
                className="absolute right-0 mt-2 z-40 w-72 rounded-lg bg-[#0B0D13] border border-[#262E41] shadow-2xl p-3 space-y-3"
              >
                <div className="space-y-1.5">
                  <span className="block text-[10px] font-mono uppercase tracking-[0.16em] text-[#7F889E]">
                    Atajos rápidos (solo visual)
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {QUICK_FILTER_PRESETS.map((preset) => {
                      const active = filterPreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          data-testid={`mixer-filter-preset-${preset.id}`}
                          aria-pressed={active}
                          onClick={() => {
                            setFilterPreset(preset.id);
                            if (preset.id === 'all') {
                              setCustomSelectedIds(getAllMixerChannelIds(customSounds));
                            }
                          }}
                          className={`px-2 py-1.5 rounded text-[11px] font-medium border text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#1D283A] border-[#22D3EE] text-white'
                              : 'bg-[#121621] border-[#1F2536] text-[#A4ACC0] hover:text-white'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2 border-t border-[#1C2130] space-y-1.5">
                  <span className="block text-[10px] font-mono uppercase tracking-[0.16em] text-[#7F889E]">
                    Seleccionar canales visibles
                  </span>
                  <div className="max-h-56 overflow-y-auto space-y-1 pr-1">
                    {WORLD_ORDER.map((id) => {
                      const ch = channels[id];
                      const key = `world:${id}`;
                      const checked = visibleIdSet.has(key);
                      const audible = isWorldAudibleInMix(id, channels, roles, anySolo);
                      return (
                        <button
                          key={key}
                          type="button"
                          role="checkbox"
                          aria-checked={checked}
                          data-testid={`mixer-filter-item-${id}`}
                          onClick={() => toggleSingleChannelVisibility(key)}
                          className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-[#151A26] text-left transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-4 h-4 rounded border inline-flex items-center justify-center shrink-0 ${
                                checked
                                  ? 'bg-[#22D3EE] border-[#22D3EE] text-[#08090C]'
                                  : 'bg-[#08090C] border-[#303950]'
                              }`}
                            >
                              {checked && <Check className="w-3 h-3 stroke-[3]" aria-hidden="true" />}
                            </span>
                            <span className="text-xs text-[#E6E9F0] truncate">{ch.name}</span>
                          </span>
                          <span className="text-[10px] font-mono text-[#7E879E] shrink-0">
                            {audible ? 'ON' : 'OFF'}
                          </span>
                        </button>
                      );
                    })}

                    {customSounds.length > 0 && (
                      <div className="pt-1.5 mt-1 border-t border-[#1C2130] space-y-1">
                        <span className="block px-2 text-[10px] font-mono uppercase text-[#7F889E]">
                          Personalizados
                        </span>
                        {customSounds.map((patch) => {
                          const key = `custom:${patch.id}`;
                          const checked = visibleIdSet.has(key);
                          const audible = isCustomSoundAudibleInMix(patch, roles, anySolo);
                          return (
                            <button
                              key={key}
                              type="button"
                              role="checkbox"
                              aria-checked={checked}
                              data-testid={`mixer-filter-custom-${patch.id}`}
                              onClick={() => toggleSingleChannelVisibility(key)}
                              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-[#151A26] text-left transition-colors cursor-pointer"
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`w-4 h-4 rounded border inline-flex items-center justify-center shrink-0 ${
                                    checked
                                      ? 'bg-[#22D3EE] border-[#22D3EE] text-[#08090C]'
                                      : 'bg-[#08090C] border-[#303950]'
                                  }`}
                                >
                                  {checked && <Check className="w-3 h-3 stroke-[3]" aria-hidden="true" />}
                                </span>
                                <span className="text-xs text-[#E6E9F0] truncate">{patch.name}</span>
                              </span>
                              <span className="text-[10px] font-mono text-[#7E879E] shrink-0">
                                {audible ? 'ON' : 'OFF'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Empty filter state */}
      {visibility.visibleCount === 0 ? (
        <div className="py-8 text-center space-y-2 bg-[#0B0D13] border border-[#1B202E] rounded-md">
          <p className="text-xs text-[#9AA3B8]">
            Ningún canal coincide con el filtro visual actual (el audio sigue sonando intacto).
          </p>
          <button
            type="button"
            onClick={() => {
              setFilterPreset('all');
              setCustomSelectedIds(getAllMixerChannelIds(customSounds));
            }}
            className="px-3 py-1.5 rounded text-xs font-medium bg-[#182032] border border-[#22D3EE]/60 text-[#E6F8FC] hover:bg-[#222D45]"
          >
            Mostrar todos los canales
          </button>
        </div>
      ) : (
        <>
          {/* Visible Base World Channel Strips */}
          {visibility.visibleWorlds.length > 0 && (
            <div className={`grid ${worldGridCols} gap-2.5`}>
              {visibility.visibleWorlds.map((id) => {
                const index = WORLD_ORDER.indexOf(id);
                const ch = channels[id];
                const isSelected = selectedWorld === id;
                const role = ch.role ?? getWorldRole(id);
                const roleOn = roles[role] !== false;
                const isEnabled = ch.enabled !== false;
                const isAudible = isEnabled && roleOn && (anySolo ? ch.solo : !ch.mute);

                return (
                  <div
                    key={id}
                    data-testid={`channel-strip-${id}`}
                    className={`flex flex-col rounded-md border transition-colors p-2.5 ${
                      isSelected
                        ? 'bg-[#161B27] border-[#E5A94C]/75'
                        : 'bg-[#11151E] border-[#1D2332] hover:border-[#2F384E]'
                    } ${!isEnabled || !roleOn ? 'opacity-65' : ''}`}
                  >
                    {/* Top Row: Index, Role tag & Individual Power Toggle */}
                    <div className="flex items-center justify-between gap-1 mb-1.5">
                      <span className="font-mono text-[10px] text-[#7D869C] truncate">
                        0{index + 1} · {getRoleShortLabel(role)}
                      </span>
                      <button
                        type="button"
                        aria-pressed={isEnabled}
                        aria-label={`${isEnabled ? 'Apagar' : 'Encender'} ${ch.name}`}
                        data-testid={`channel-power-${id}`}
                        onClick={() =>
                          onUpdateChannel(id, (prev) => ({
                            ...prev,
                            enabled: prev.enabled === false ? true : false,
                          }))
                        }
                        title={
                          !roleOn
                            ? `Rol ${getRoleShortLabel(role)} desactivado en Selector de Sonidos`
                            : isEnabled
                              ? 'Apagar canal con micro-fade (mantiene fader)'
                              : 'Encender canal con micro-fade'
                        }
                        className={`p-1 rounded border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C] ${
                          isEnabled && roleOn
                            ? 'bg-[#1A2433] border-[#384663] text-[#E5A94C]'
                            : 'bg-[#0C0F16] border-[#1F2536] text-[#576076]'
                        }`}
                      >
                        <Power className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>

                    {/* Select channel header button */}
                    <button
                      type="button"
                      onClick={() => onSelectWorld(id)}
                      aria-pressed={isSelected}
                      aria-label={`Inspeccionar ${ch.name}`}
                      className="text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C] rounded"
                    >
                      <div className="flex items-center justify-between gap-1 mb-0.5">
                        <p className="text-xs font-semibold text-[#ECEFF6] leading-tight truncate group-hover:text-white">
                          {ch.shortName}
                        </p>
                        <span
                          aria-hidden="true"
                          className="w-3 h-1 rounded-full shrink-0 transition-opacity"
                          style={{
                            backgroundColor: ch.color,
                            opacity: isAudible ? 0.95 : 0.2,
                          }}
                        />
                      </div>
                      <p className="text-[11px] text-[#7F889E] truncate">{ch.name}</p>
                    </button>

                    {/* Vertical Volume Fader */}
                    <div className="my-2 flex flex-col items-center">
                      <div className="relative h-24 w-full flex items-center justify-center">
                        <div className="pointer-events-none absolute w-1.5 h-22 rounded-full bg-[#191E2B] overflow-hidden flex flex-col justify-end">
                          <div
                            className="w-full rounded-full transition-opacity"
                            style={{
                              height: `${Math.round(ch.volume * 100)}%`,
                              backgroundColor: ch.color,
                              opacity: isAudible ? 0.9 : 0.18,
                            }}
                          />
                        </div>
                        <input
                          type="range"
                          aria-label={`Volumen de ${ch.name}`}
                          min={0}
                          max={1}
                          step={0.01}
                          value={ch.volume}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            onUpdateChannel(id, (prev) => ({ ...prev, volume: val }));
                          }}
                          className="studio-fader relative z-10 w-22 -rotate-90"
                        />
                      </div>
                      <span className="font-mono text-[11px] text-[#C6CEDA] mt-0.5 tabular-nums">
                        {formatDb(ch.volume)}
                      </span>
                    </div>

                    {/* Pan Control */}
                    <div className="space-y-1 pt-2 border-t border-[#1D2231]">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#7F889E]">Pan</span>
                        <span className="font-mono text-[#B7C0D4]">{formatPan(ch.pan)}</span>
                      </div>
                      <input
                        type="range"
                        aria-label={`Panorama de ${ch.name}`}
                        min={-1}
                        max={1}
                        step={0.02}
                        value={ch.pan}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          onUpdateChannel(id, (prev) => ({ ...prev, pan: val }));
                        }}
                        onDoubleClick={() =>
                          onUpdateChannel(id, (prev) => ({ ...prev, pan: 0 }))
                        }
                        className="studio-slider w-full h-5"
                      />
                    </div>

                    {/* Mute & Solo buttons */}
                    <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        aria-pressed={ch.mute}
                        aria-label={`Silenciar ${ch.name}`}
                        onClick={() =>
                          onUpdateChannel(id, (prev) => ({ ...prev, mute: !prev.mute }))
                        }
                        className={`h-8 rounded text-xs font-mono font-semibold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C] ${
                          ch.mute
                            ? 'bg-[#3C1B22] border-[#C95367] text-[#FFBAC5]'
                            : 'bg-[#161B26] border-[#252C3E] text-[#9AA3B8] hover:text-white'
                        }`}
                      >
                        M
                      </button>
                      <button
                        type="button"
                        aria-pressed={ch.solo}
                        aria-label={`Solo ${ch.name}`}
                        onClick={() =>
                          onUpdateChannel(id, (prev) => ({ ...prev, solo: !prev.solo }))
                        }
                        className={`h-8 rounded text-xs font-mono font-semibold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C] ${
                          ch.solo
                            ? 'bg-[#3B2E14] border-[#E5A94C] text-[#FAD088]'
                            : 'bg-[#161B26] border-[#252C3E] text-[#9AA3B8] hover:text-white'
                        }`}
                      >
                        S
                      </button>
                    </div>

                    {/* Quick Inspect Trigger */}
                    <button
                      type="button"
                      onClick={() => onSelectWorld(id)}
                      className={`mt-2 h-7 rounded text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C] ${
                        isSelected
                          ? 'bg-[#E5A94C]/15 text-[#F1C275]'
                          : 'text-[#848EA5] hover:text-[#D5DCEB] hover:bg-[#181D2B]'
                      }`}
                    >
                      <Sliders className="w-3 h-3" aria-hidden="true" />
                      <span>{isSelected ? 'Editando' : 'Editar'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Visible Custom Synthesizer Channel Strips */}
          {visibility.visibleCustomSounds.length > 0 && (
            <div className="pt-4 border-t border-[#1C2130] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-[#D6DCEB]">
                  Sonidos Personalizados ({visibility.visibleCustomSounds.length})
                </h3>
                <span className="text-[11px] text-[#7E879E]">
                  Responden a la armonía, Modo En Vivo y Selector de Roles
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2.5">
                {visibility.visibleCustomSounds.map((patch, idx) => {
                  const roleOn = roles[patch.role] !== false;
                  const isAudible = patch.enabled && roleOn && (anySolo ? patch.solo : !patch.mute);

                  return (
                    <div
                      key={patch.id}
                      data-testid={`custom-channel-${patch.id}`}
                      className={`flex flex-col rounded-md border bg-[#111520] border-[#263047] hover:border-[#3D4E73] transition-colors p-2.5 ${
                        !patch.enabled || !roleOn ? 'opacity-65' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-1.5">
                        <span className="font-mono text-[10px] text-[#8DA5CF] truncate">
                          C{idx + 1} · {getRoleShortLabel(patch.role)}
                        </span>
                        <button
                          type="button"
                          aria-pressed={patch.enabled}
                          aria-label={`${patch.enabled ? 'Apagar' : 'Encender'} ${patch.name}`}
                          onClick={() =>
                            onUpdateCustomSound?.(patch.id, (prev) => ({
                              ...prev,
                              enabled: !prev.enabled,
                            }))
                          }
                          className={`p-1 rounded border transition-colors ${
                            patch.enabled && roleOn
                              ? 'bg-[#1A2433] border-[#384663] text-[#42B8D8]'
                              : 'bg-[#0C0F16] border-[#1F2536] text-[#576076]'
                          }`}
                        >
                          <Power className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-1 mb-0.5">
                        <p className="text-xs font-semibold text-[#ECEFF6] leading-tight truncate">
                          {patch.name}
                        </p>
                        <span
                          aria-hidden="true"
                          className="w-3 h-1 rounded-full shrink-0"
                          style={{
                            backgroundColor: patch.color,
                            opacity: isAudible ? 0.95 : 0.2,
                          }}
                        />
                      </div>
                      <p className="text-[11px] font-mono text-[#7F889E] truncate">
                        {patch.osc1.waveform} + {patch.osc2.waveform}
                      </p>

                      {/* Volume Fader */}
                      <div className="my-2 flex flex-col items-center">
                        <div className="relative h-24 w-full flex items-center justify-center">
                          <div className="pointer-events-none absolute w-1.5 h-22 rounded-full bg-[#191E2B] overflow-hidden flex flex-col justify-end">
                            <div
                              className="w-full rounded-full transition-opacity"
                              style={{
                                height: `${Math.round(patch.volume * 100)}%`,
                                backgroundColor: patch.color,
                                opacity: isAudible ? 0.9 : 0.18,
                              }}
                            />
                          </div>
                          <input
                            type="range"
                            aria-label={`Volumen de ${patch.name}`}
                            min={0}
                            max={1}
                            step={0.01}
                            value={patch.volume}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              onUpdateCustomSound?.(patch.id, (prev) => ({ ...prev, volume: val }));
                            }}
                            className="studio-fader relative z-10 w-22 -rotate-90"
                          />
                        </div>
                        <span className="font-mono text-[11px] text-[#C6CEDA] mt-0.5 tabular-nums">
                          {formatDb(patch.volume)}
                        </span>
                      </div>

                      {/* Pan */}
                      <div className="space-y-1 pt-2 border-t border-[#1D2231]">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[#7F889E]">Pan</span>
                          <span className="font-mono text-[#B7C0D4]">{formatPan(patch.pan)}</span>
                        </div>
                        <input
                          type="range"
                          aria-label={`Panorama de ${patch.name}`}
                          min={-1}
                          max={1}
                          step={0.02}
                          value={patch.pan}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            onUpdateCustomSound?.(patch.id, (prev) => ({ ...prev, pan: val }));
                          }}
                          onDoubleClick={() =>
                            onUpdateCustomSound?.(patch.id, (prev) => ({ ...prev, pan: 0 }))
                          }
                          className="studio-slider w-full h-5"
                        />
                      </div>

                      {/* M / S */}
                      <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          aria-pressed={patch.mute}
                          aria-label={`Silenciar ${patch.name}`}
                          onClick={() =>
                            onUpdateCustomSound?.(patch.id, (prev) => ({ ...prev, mute: !prev.mute }))
                          }
                          className={`h-8 rounded text-xs font-mono font-semibold border transition-colors ${
                            patch.mute
                              ? 'bg-[#3C1B22] border-[#C95367] text-[#FFBAC5]'
                              : 'bg-[#161B26] border-[#252C3E] text-[#9AA3B8] hover:text-white'
                          }`}
                        >
                          M
                        </button>
                        <button
                          type="button"
                          aria-pressed={patch.solo}
                          aria-label={`Solo ${patch.name}`}
                          onClick={() =>
                            onUpdateCustomSound?.(patch.id, (prev) => ({ ...prev, solo: !prev.solo }))
                          }
                          className={`h-8 rounded text-xs font-mono font-semibold border transition-colors ${
                            patch.solo
                              ? 'bg-[#3B2E14] border-[#E5A94C] text-[#FAD088]'
                              : 'bg-[#161B26] border-[#252C3E] text-[#9AA3B8] hover:text-white'
                          }`}
                        >
                          S
                        </button>
                      </div>

                      {/* Edit Custom Patch */}
                      <button
                        type="button"
                        onClick={() => onEditCustomSound?.(patch)}
                        className="mt-2 h-7 rounded text-[11px] font-medium inline-flex items-center justify-center gap-1 text-[#A4C8F0] hover:text-white hover:bg-[#1B2438] transition-colors"
                      >
                        <Sliders className="w-3 h-3" aria-hidden="true" />
                        <span>Editar</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
};
