import React, { useRef, useState } from 'react';
import { Dices, Download, Save, Trash2, Upload } from 'lucide-react';
import { SCALE_DEFINITIONS } from '../audio/harmony';
import { cloneStudioState } from '../audio/presets';
import { parseStudioConfigJson, serializeStudioConfigToJson } from '../audio/storage';
import { triggerBrowserDownload } from '../audio/exporter';
import type { PresetDefinition, StudioState } from '../audio/types';

interface PresetsPanelProps {
  currentState: StudioState;
  factoryPresets: PresetDefinition[];
  userPresets: PresetDefinition[];
  activePresetId: string | null;
  onApplyPreset: (preset: PresetDefinition) => void;
  onRandomLandscape: () => void;
  onSaveUserPreset: (name: string, description: string) => void;
  onDeleteUserPreset: (id: string) => void;
  onImportState: (state: StudioState, name?: string) => void;
}

export const PresetsPanel: React.FC<PresetsPanelProps> = ({
  currentState,
  factoryPresets,
  userPresets,
  activePresetId,
  onApplyPreset,
  onRandomLandscape,
  onSaveUserPreset,
  onDeleteUserPreset,
  onImportState,
}) => {
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const collections = factoryPresets.filter((p) => p.category === 'coleccion');
  const worlds = factoryPresets.filter((p) => p.category === 'mundo');

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setFeedback({ kind: 'err', text: 'Escribe un nombre para guardar tu preset.' });
      return;
    }
    onSaveUserPreset(trimmed, newDesc.trim());
    setNewName('');
    setNewDesc('');
    setFeedback({ kind: 'ok', text: `Preset "${trimmed}" guardado en este navegador.` });
  };

  const handleExportJson = () => {
    const json = serializeStudioConfigToJson(currentState, newName.trim() || 'Aetheris_Preset');
    const blob = new Blob([json], { type: 'application/json' });
    const fileName = `${(newName.trim() || 'aetheris_config').replace(/\s+/g, '_')}.json`;
    triggerBrowserDownload(blob, fileName);
    setFeedback({ kind: 'ok', text: `Configuración exportada como ${fileName}.` });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseStudioConfigJson(text);
      if (!parsed) {
        setFeedback({ kind: 'err', text: 'El archivo JSON no contiene una configuración válida de Aetheris.' });
      } else {
        onImportState(parsed.state, parsed.name);
        setFeedback({
          kind: 'ok',
          text: `Configuración "${parsed.name ?? file.name}" cargada correctamente.`,
        });
      }
    } catch {
      setFeedback({ kind: 'err', text: 'No se pudo leer el archivo seleccionado.' });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <section
      aria-label="Presets y biblioteca de configuraciones"
      data-testid="presets-panel"
      className="space-y-6"
    >
      {/* Curated Collections + Random Landscape */}
      <div className="bg-[#0F1219] border border-[#1E2433] rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#1C2130]">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F4F6FB]">
              Colecciones y Paisajes Maestros
            </h2>
            <p className="text-xs text-[#8D96AC] mt-0.5">
              Mezclas completas de síntesis, efectos y armonía listas para explorar
            </p>
          </div>
          <button
            type="button"
            onClick={onRandomLandscape}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-semibold bg-[#E5A94C] text-[#0A0C10] hover:bg-[#EEB964] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C]"
          >
            <Dices className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Paisaje Aleatorio</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {collections.map((preset) => {
            const active = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                onClick={() => onApplyPreset(preset)}
                className={`text-left p-4 rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C] ${
                  active
                    ? 'bg-[#192030] border-[#E5A94C]'
                    : 'bg-[#121621] border-[#202638] hover:border-[#3A4562]'
                }`}
              >
                <p className="font-display text-base font-semibold text-[#F4F6FB]">{preset.name}</p>
                <p className="text-xs text-[#8D96AC] mt-1 leading-relaxed">{preset.description}</p>
                <p className="font-mono text-[11px] text-[#E5A94C] mt-3">
                  {preset.state.harmony.rootNote} {SCALE_DEFINITIONS[preset.state.harmony.scale].label} · {preset.state.harmony.bpm} BPM
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Individual 8 Worlds Presets */}
      <div className="bg-[#0F1219] border border-[#1E2433] rounded-lg p-5 space-y-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#F4F6FB]">
            Los 8 Mundos Individuales
          </h2>
          <p className="text-xs text-[#8D96AC] mt-0.5">
            Aísla la esencia sonora de cada mundo con su tonalidad y reverb recomendadas
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {worlds.map((preset) => {
            const active = activePresetId === preset.id;
            const worldId = preset.id.replace('world_', '') as keyof StudioState['channels'];
            const worldColor = preset.state.channels[worldId]?.color ?? '#E5A94C';
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                onClick={() => onApplyPreset(preset)}
                className={`text-left p-3.5 rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C] ${
                  active
                    ? 'bg-[#192030] border-[#E5A94C]'
                    : 'bg-[#121621] border-[#202638] hover:border-[#3A4562]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[#EFF2F9] truncate">{preset.name}</p>
                  <span
                    aria-hidden="true"
                    className="w-4 h-1 rounded-full shrink-0"
                    style={{ backgroundColor: worldColor }}
                  />
                </div>
                <p className="text-xs text-[#8891A7] mt-1 truncate">{preset.description}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* User Saved Presets (localStorage) & JSON Import/Export */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-[#0F1219] border border-[#1E2433] rounded-lg p-5 space-y-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F4F6FB]">
              Guardar y Transferir (JSON)
            </h2>
            <p className="text-xs text-[#8D96AC] mt-0.5">
              Conserva mezcla, síntesis y progresión completa en localStorage o archivo JSON
            </p>
          </div>

          <form onSubmit={handleSave} className="space-y-3">
            <div className="space-y-1">
              <label htmlFor="preset-name-input" className="text-xs font-medium text-[#A4ACC0]">
                Nombre del preset
              </label>
              <input
                id="preset-name-input"
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ej. Lluvia Lidia Nocturna"
                className="w-full h-10 px-3 rounded-md bg-[#0B0D13] border border-[#242B3D] text-sm text-[#F2F5FA] placeholder-[#5F687D] focus:outline-none focus:border-[#E5A94C]"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="preset-desc-input" className="text-xs font-medium text-[#A4ACC0]">
                Notas (opcional)
              </label>
              <input
                id="preset-desc-input"
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Descripción breve del paisaje sonoro"
                className="w-full h-10 px-3 rounded-md bg-[#0B0D13] border border-[#242B3D] text-sm text-[#F2F5FA] placeholder-[#5F687D] focus:outline-none focus:border-[#E5A94C]"
              />
            </div>

            <button
              type="submit"
              className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-md text-xs font-semibold bg-[#E5A94C] text-[#0A0C10] hover:bg-[#EEB964] transition-colors"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Guardar en este navegador</span>
            </button>
          </form>

          <div className="pt-3 border-t border-[#1C2130] grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleExportJson}
              className="h-9 inline-flex items-center justify-center gap-1.5 rounded-md text-xs font-medium bg-[#141824] border border-[#262E41] text-[#D3D9E6] hover:border-[#3D4761] transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Exportar JSON</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="h-9 inline-flex items-center justify-center gap-1.5 rounded-md text-xs font-medium bg-[#141824] border border-[#262E41] text-[#D3D9E6] hover:border-[#3D4761] transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Importar JSON</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportFile}
              className="hidden"
              aria-label="Importar archivo JSON de configuración"
            />
          </div>

          {feedback && (
            <p
              role="status"
              className={`text-xs px-3 py-2 rounded-md border ${
                feedback.kind === 'ok'
                  ? 'bg-[#12241D] border-[#295E47] text-[#9EE3C0]'
                  : 'bg-[#2C1419] border-[#78303E] text-[#F5A8B5]'
              }`}
            >
              {feedback.text}
            </p>
          )}
        </div>

        <div className="lg:col-span-7 bg-[#0F1219] border border-[#1E2433] rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#F4F6FB]">
                Mis Presets Guardados
              </h2>
              <p className="text-xs text-[#8D96AC] mt-0.5">
                Almacenados localmente en tu navegador
              </p>
            </div>
            <span className="font-mono text-xs text-[#8D96AC]">{userPresets.length} guardados</span>
          </div>

          {userPresets.length === 0 ? (
            <div className="py-10 px-4 text-center rounded-md bg-[#0B0D13] border border-[#1B202E]">
              <p className="text-sm text-[#9AA3B8]">
                Aún no has guardado configuraciones personalizadas.
              </p>
              <p className="text-xs text-[#6E778E] mt-1">
                Esculpe tu mezcla y guárdala desde el formulario de la izquierda para recuperarla cuando quieras.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {userPresets.map((preset) => {
                const active = activePresetId === preset.id;
                return (
                  <div
                    key={preset.id}
                    className={`flex items-center justify-between gap-3 p-3.5 rounded-md border transition-colors ${
                      active
                        ? 'bg-[#192030] border-[#E5A94C]'
                        : 'bg-[#121621] border-[#202638]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onApplyPreset({ ...preset, state: cloneStudioState(preset.state) })}
                      className="flex-1 text-left min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C] rounded"
                    >
                      <p className="text-sm font-semibold text-[#F2F5FA] truncate">{preset.name}</p>
                      <p className="text-xs text-[#8891A7] truncate mt-0.5">{preset.description}</p>
                    </button>
                    <button
                      type="button"
                      aria-label={`Eliminar preset ${preset.name}`}
                      onClick={() => onDeleteUserPreset(preset.id)}
                      className="p-2 rounded text-[#8D96AC] hover:text-[#F28B9C] hover:bg-[#2A151A] transition-colors shrink-0"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
