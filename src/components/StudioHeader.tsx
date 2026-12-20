import React from 'react';
import { Activity, Download, Plus } from 'lucide-react';
import type { AppMode } from '../audio/types';

export type StudioView = 'estudio' | 'armonia' | 'efectos' | 'presets';

interface StudioHeaderProps {
  appMode: AppMode;
  activeView: StudioView;
  bpm: number;
  tapFlash: boolean;
  onChangeMode: (mode: AppMode) => void;
  onSelectView: (view: StudioView) => void;
  onTapTempo: () => void;
  onOpenCustomSound: () => void;
  onOpenExport: () => void;
}

const NAV_ITEMS: readonly { id: StudioView; label: string }[] = [
  { id: 'estudio', label: 'Estudio' },
  { id: 'armonia', label: 'Armonía' },
  { id: 'efectos', label: 'Efectos' },
  { id: 'presets', label: 'Presets' },
];

export const StudioHeader: React.FC<StudioHeaderProps> = ({
  appMode,
  activeView,
  bpm,
  tapFlash,
  onChangeMode,
  onSelectView,
  onTapTempo,
  onOpenCustomSound,
  onOpenExport,
}) => {
  return (
    <>
      <header className="sticky top-0 z-30 h-14 bg-[#0A0C10]/95 backdrop-blur-sm border-b border-[#1D2230]">
        <div className="max-w-[1440px] mx-auto h-full px-3 sm:px-4 md:px-6 flex items-center justify-between gap-2 sm:gap-4">
          {/* Left: Brand + Main Hybrid Mode Switcher */}
          <div className="flex items-center gap-2 sm:gap-4 min-w-0">
            <button
              type="button"
              onClick={() => {
                onChangeMode('studio');
                onSelectView('estudio');
              }}
              className="font-display text-base sm:text-lg font-semibold tracking-tight text-[#F3F5FA] hover:text-[#E5A94C] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C] rounded"
            >
              Aetheris
            </button>

            <div
              role="group"
              aria-label="Modo de trabajo"
              className="flex items-center p-0.5 rounded-md bg-[#111520] border border-[#22293A] shrink-0"
            >
              <button
                type="button"
                data-testid="mode-studio-btn"
                aria-pressed={appMode === 'studio'}
                onClick={() => onChangeMode('studio')}
                className={`px-2 sm:px-3 py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                  appMode === 'studio'
                    ? 'bg-[#E5A94C] text-[#0A0C10]'
                    : 'text-[#9AA3B8] hover:text-white'
                }`}
              >
                <span className="md:hidden">Estudio</span>
                <span className="hidden md:inline">Estudio Generativo</span>
              </button>
              <button
                type="button"
                data-testid="mode-live-btn"
                aria-pressed={appMode === 'live'}
                onClick={() => onChangeMode('live')}
                className={`px-2 sm:px-3 py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                  appMode === 'live'
                    ? 'bg-[#42B8D8] text-[#071117]'
                    : 'text-[#9AA3B8] hover:text-white'
                }`}
              >
                <span className="md:hidden">En Vivo</span>
                <span className="hidden md:inline">Modo En Vivo</span>
              </button>
              <button
                type="button"
                data-testid="mode-simple-pads-btn"
                aria-pressed={appMode === 'simple_pads'}
                onClick={() => onChangeMode('simple_pads')}
                className={`px-2 sm:px-3 py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                  appMode === 'simple_pads'
                    ? 'bg-[#FF5A1F] text-[#08090C]'
                    : 'text-[#9AA3B8] hover:text-white'
                }`}
              >
                <span className="sm:hidden">Pads</span>
                <span className="hidden sm:inline">Pads Simples</span>
              </button>
            </div>
          </div>

          {/* Right: Global Tap Tempo, Custom Sound Editor (+), Export Audio (strictly hidden in Pads Simples) */}
          {appMode !== 'simple_pads' && (
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                data-testid="tap-tempo-btn"
                onClick={onTapTempo}
                title="Pulsa al ritmo o presiona [T] para ajustar el BPM global sin cortes"
                className={`inline-flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-md text-xs font-mono font-semibold border transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C] ${
                  tapFlash
                    ? 'bg-[#2C2312] border-[#E5A94C] text-[#FAD68F]'
                    : 'bg-[#121621] border-[#252D40] text-[#D8DFEE] hover:border-[#3D4863]'
                }`}
              >
                <Activity
                  className={`w-3.5 h-3.5 ${tapFlash ? 'text-[#E5A94C]' : 'text-[#8F98AE]'}`}
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">Tap</span>
                <span data-testid="header-bpm-value" className="tabular-nums">
                  {bpm}
                </span>
                <span className="hidden md:inline text-[10px] text-[#8F98AE]">BPM</span>
              </button>

              <button
                type="button"
                data-testid="open-custom-sound-btn"
                onClick={onOpenCustomSound}
                aria-label="Editor de Sonidos (+)"
                title="Crear nuevo sonido sintetizado personalizado"
                className="inline-flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-md text-xs font-medium bg-[#121621] border border-[#252D40] text-[#E6E9F0] hover:border-[#E5A94C]/70 hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C]"
              >
                <Plus className="w-3.5 h-3.5 text-[#E5A94C]" aria-hidden="true" />
                <span className="hidden lg:inline">Editor de Sonidos (+)</span>
                <span className="hidden sm:inline lg:hidden">Sonidos</span>
              </button>

              <button
                type="button"
                onClick={onOpenExport}
                aria-label="Exportar Audio"
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold text-[#0A0C10] bg-[#E5A94C] hover:bg-[#EEB964] active:scale-[0.98] rounded-md transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0C10] focus-visible:ring-[#E5A94C]"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Exportar</span>
                <span className="hidden xl:inline">Audio</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Studio Sub-Navigation Bar (visible only in Estudio Generativo mode, non-sticky) */}
      {appMode === 'studio' && (
        <div className="bg-[#0C0F16] border-b border-[#1A202D]">
          <nav
            aria-label="Secciones del estudio"
            className="max-w-[1440px] mx-auto px-3 sm:px-4 md:px-6 h-10 flex items-center gap-5 sm:gap-7 overflow-x-auto"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => onSelectView(item.id)}
                  className={`relative h-full inline-flex items-center text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C] rounded ${
                    isActive
                      ? 'text-[#F5F7FC]'
                      : 'text-[#8F98AE] hover:text-[#D9DFEC]'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#E5A94C]"
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      )}
    </>
  );
};
