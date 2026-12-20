import React from 'react';
import { RotateCcw } from 'lucide-react';
import {
  formatHz,
  formatTimeMsOrSec,
  logFreqToNorm,
  normToLogFreq,
} from '../audio/dsp';
import type {
  FilterKind,
  LfoTarget,
  OscillatorWave,
  WorldChannelState,
  WorldId,
} from '../audio/types';
import { InfoTooltip } from './InfoTooltip';
import { PrecisionSlider } from './PrecisionSlider';
import {
  TeAdsrDisplay,
  TeFilterDisplay,
  TeLfoFxDisplay,
  TeOscMixDisplay,
} from './SynthVisualizers';

interface InstrumentInspectorProps {
  channel: WorldChannelState;
  defaultChannel: WorldChannelState;
  onChange: (updater: (ch: WorldChannelState) => WorldChannelState) => void;
  onResetChannel: () => void;
}

const FILTER_TYPES: readonly { id: FilterKind; label: string }[] = [
  { id: 'lowpass', label: 'Lowpass' },
  { id: 'bandpass', label: 'Bandpass' },
  { id: 'highpass', label: 'Highpass' },
];

const OCTAVES: readonly (-2 | -1 | 0 | 1 | 2)[] = [-2, -1, 0, 1, 2];

const LFO_TARGETS: readonly { id: LfoTarget; label: string }[] = [
  { id: 'filter', label: 'Filtro (Cutoff)' },
  { id: 'volume', label: 'Volumen' },
];

const WORLD_WAVE_PROFILE: Record<
  WorldId,
  { osc1: OscillatorWave; osc2?: OscillatorWave; sub: number; noise: 'none' | 'pink' | 'white' }
> = {
  puerto_nubes: { osc1: 'sawtooth', osc2: 'triangle', sub: 0.25, noise: 'pink' },
  varadero_cosmico: { osc1: 'sawtooth', osc2: 'sine', sub: 0.3, noise: 'pink' },
  matriz_blanca: { osc1: 'triangle', osc2: 'sawtooth', sub: 0.15, noise: 'pink' },
  abismo_gigantes: { osc1: 'sine', osc2: 'triangle', sub: 0.75, noise: 'none' },
  bovedas_laton: { osc1: 'triangle', osc2: 'sine', sub: 0, noise: 'none' },
  atrio_aero: { osc1: 'sine', osc2: 'triangle', sub: 0, noise: 'white' },
  margen_tinta: { osc1: 'sine', osc2: 'square', sub: 0, noise: 'none' },
  santuario_legado: { osc1: 'triangle', osc2: 'sine', sub: 0.2, noise: 'none' },
};

export const InstrumentInspector: React.FC<InstrumentInspectorProps> = ({
  channel,
  defaultChannel,
  onChange,
  onResetChannel,
}) => {
  const waveProfile = WORLD_WAVE_PROFILE[channel.id] ?? {
    osc1: 'sawtooth',
    osc2: 'triangle',
    sub: 0.2,
    noise: 'none',
  };

  return (
    <section
      aria-label={`Inspector de instrumento: ${channel.name}`}
      data-testid="instrument-inspector"
      className="bg-[#0F1219] border border-[#1E2433] rounded-lg p-4 md:p-5 space-y-5"
    >
      {/* Inspector Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#1C2130]">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="w-4 h-1 rounded-full shrink-0"
              style={{ backgroundColor: channel.color }}
            />
            <h2 className="font-display text-lg font-semibold text-[#F4F6FB]">
              {channel.name}
            </h2>
          </div>
          <p className="text-xs text-[#8D96AC]">{channel.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={onResetChannel}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#161B26] border border-[#262E41] text-[#B8C1D6] hover:text-white hover:border-[#3D4761] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C]"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Restablecer timbre</span>
        </button>
      </div>

      {/* 4 Structured Sculpting Columns with TE Geometric Screens */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
        {/* Column 1: Envolvente ADSR */}
        <div className="space-y-3">
          <div className="flex items-center gap-1.5">
            <h3 className="text-xs font-semibold text-[#D6DCEB]">Envolvente (ADSR)</h3>
            <InfoTooltip
              label="Ayuda sobre Envolvente ADSR"
              text="Moldea cómo nace, se sostiene y se desvanece cada nota del instrumento en el tiempo."
            />
          </div>

          <TeAdsrDisplay
            attack={channel.adsr.attack}
            decay={channel.adsr.decay}
            sustain={channel.adsr.sustain}
            release={channel.adsr.release}
          />

          <PrecisionSlider
            label="Attack"
            tooltip="Tiempo que tarda el sonido en alcanzar su volumen máximo tras dispararse una nota."
            value={channel.adsr.attack}
            min={0.005}
            max={6.0}
            step={0.005}
            displayValue={formatTimeMsOrSec(channel.adsr.attack)}
            defaultValue={defaultChannel.adsr.attack}
            accentColor="#FF5A1F"
            compact
            onChange={(val) =>
              onChange((prev) => ({ ...prev, adsr: { ...prev.adsr, attack: val } }))
            }
          />
          <PrecisionSlider
            label="Decay"
            tooltip="Tiempo que tarda el volumen en bajar desde el pico inicial hasta el nivel de sustain."
            value={channel.adsr.decay}
            min={0.05}
            max={6.0}
            step={0.05}
            displayValue={formatTimeMsOrSec(channel.adsr.decay)}
            defaultValue={defaultChannel.adsr.decay}
            accentColor="#22D3EE"
            compact
            onChange={(val) =>
              onChange((prev) => ({ ...prev, adsr: { ...prev.adsr, decay: val } }))
            }
          />
          <PrecisionSlider
            label="Sustain"
            tooltip="Nivel de volumen estable que mantiene el sonido mientras la nota o acorde permanece activo."
            value={channel.adsr.sustain}
            min={0}
            max={1}
            step={0.01}
            displayValue={`${Math.round(channel.adsr.sustain * 100)}%`}
            defaultValue={defaultChannel.adsr.sustain}
            accentColor="#F4F6FA"
            compact
            onChange={(val) =>
              onChange((prev) => ({ ...prev, adsr: { ...prev.adsr, sustain: val } }))
            }
          />
          <PrecisionSlider
            label="Release"
            tooltip="Duración de la cola natural del instrumento una vez que la nota deja de sostenerse."
            value={channel.adsr.release}
            min={0.08}
            max={10.0}
            step={0.05}
            displayValue={formatTimeMsOrSec(channel.adsr.release)}
            defaultValue={defaultChannel.adsr.release}
            accentColor="#A3E635"
            compact
            onChange={(val) =>
              onChange((prev) => ({ ...prev, adsr: { ...prev.adsr, release: val } }))
            }
          />
        </div>

        {/* Column 2: Filtro y Frecuencias */}
        <div className="space-y-3">
          <div className="flex items-center gap-1.5">
            <h3 className="text-xs font-semibold text-[#D6DCEB]">Filtro y Frecuencias</h3>
            <InfoTooltip
              label="Ayuda sobre Filtro"
              text="Esculpe el brillo o la calidez del timbre atenuando frecuencias graves o agudas."
            />
          </div>

          <TeFilterDisplay
            mode={channel.filter.type}
            cutoffHz={channel.filter.cutoff}
            resonance={channel.filter.resonance}
          />

          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-[#9AA3B8]">Tipo de filtro</span>
              <InfoTooltip
                label="Ayuda sobre Tipo de filtro"
                text="Lowpass recorta agudos para dar calidez, Bandpass enfoca medios y Highpass limpia graves."
              />
            </div>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-md bg-[#0B0D13] border border-[#1B202E]">
              {FILTER_TYPES.map((ft) => {
                const active = channel.filter.type === ft.id;
                return (
                  <button
                    key={ft.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      onChange((prev) => ({
                        ...prev,
                        filter: { ...prev.filter, type: ft.id },
                      }))
                    }
                    className={`py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#21283B] text-white'
                        : 'text-[#8992A8] hover:text-[#D5DCEB]'
                    }`}
                  >
                    {ft.label}
                  </button>
                );
              })}
            </div>
          </div>

          <PrecisionSlider
            label="Frecuencia de corte (Cutoff)"
            tooltip="Punto exacto en Hz donde el filtro empieza a atenuar el espectro del sonido."
            value={logFreqToNorm(channel.filter.cutoff)}
            min={0}
            max={1}
            step={0.002}
            displayValue={formatHz(channel.filter.cutoff)}
            defaultValue={logFreqToNorm(defaultChannel.filter.cutoff)}
            accentColor="#FF5A1F"
            onChange={(norm) =>
              onChange((prev) => ({
                ...prev,
                filter: { ...prev.filter, cutoff: Math.round(normToLogFreq(norm)) },
              }))
            }
          />

          <PrecisionSlider
            label="Resonancia (Q)"
            tooltip="Enfatiza un pico de frecuencias justo alrededor del corte para lograr un timbre más vocal o cristalino."
            value={channel.filter.resonance}
            min={0.3}
            max={14}
            step={0.1}
            displayValue={`${channel.filter.resonance.toFixed(1)} Q`}
            defaultValue={defaultChannel.filter.resonance}
            accentColor="#22D3EE"
            onChange={(val) =>
              onChange((prev) => ({
                ...prev,
                filter: { ...prev.filter, resonance: val },
              }))
            }
          />
        </div>

        {/* Column 3: Tono, Octava y Detune */}
        <div className="space-y-3">
          <div className="flex items-center gap-1.5">
            <h3 className="text-xs font-semibold text-[#D6DCEB]">Tono y Carácter Analógico</h3>
            <InfoTooltip
              label="Ayuda sobre Tono y Carácter"
              text="Ajusta la altura tonal por octavas y la micro-desafinación coral que da cuerpo analógico."
            />
          </div>

          <TeOscMixDisplay
            osc1Wave={waveProfile.osc1}
            osc1Octave={channel.pitch.octave}
            osc2Wave={waveProfile.osc2}
            osc2Octave={channel.pitch.octave}
            oscMix={0.45}
            detuneCents={channel.pitch.detune}
            subLevel={waveProfile.sub}
            noiseType={waveProfile.noise}
            noiseLevel={waveProfile.noise === 'none' ? 0 : 0.14}
            label="OSC • TIMBRE"
          />

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-[#9AA3B8]">Octava</span>
                <InfoTooltip
                  label="Ayuda sobre Octava"
                  text="Desplaza toda esta capa hacia registros más graves (-2/-1) o más brillantes (+1/+2)."
                />
              </div>
              <span className="font-mono text-xs text-[#E6E9F0] tabular-nums">
                {channel.pitch.octave > 0 ? `+${channel.pitch.octave}` : channel.pitch.octave}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1 p-1 rounded-md bg-[#0B0D13] border border-[#1B202E]">
              {OCTAVES.map((oct) => {
                const active = channel.pitch.octave === oct;
                return (
                  <button
                    key={oct}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      onChange((prev) => ({
                        ...prev,
                        pitch: { ...prev.pitch, octave: oct },
                      }))
                    }
                    className={`py-1.5 font-mono text-xs rounded transition-colors ${
                      active
                        ? 'bg-[#E5A94C] text-[#0A0C10] font-semibold'
                        : 'text-[#8F98AE] hover:text-white'
                    }`}
                  >
                    {oct > 0 ? `+${oct}` : oct}
                  </button>
                );
              })}
            </div>
          </div>

          <PrecisionSlider
            label="Detune analógico (grosor coral)"
            tooltip="Separa ligeramente la afinación de las voces en cents para crear amplitud estéreo y calidez coral."
            value={channel.pitch.detune}
            min={0}
            max={50}
            step={1}
            displayValue={`${Math.round(channel.pitch.detune)} cents`}
            defaultValue={defaultChannel.pitch.detune}
            accentColor="#22D3EE"
            onChange={(val) =>
              onChange((prev) => ({
                ...prev,
                pitch: { ...prev.pitch, detune: val },
              }))
            }
          />
        </div>

        {/* Column 4: Modulación LFO & Envíos Espaciales */}
        <div className="space-y-3">
          <div className="flex items-center gap-1.5">
            <h3 className="text-xs font-semibold text-[#D6DCEB]">Modulación LFO y Espacio</h3>
            <InfoTooltip
              label="Ayuda sobre LFO y Envíos"
              text="Aplica movimiento cíclico orgánico al timbre y controla cuánto viaja hacia la Reverb y el Delay."
            />
          </div>

          <TeLfoFxDisplay
            lfoRate={channel.lfo.rate}
            lfoDepth={channel.lfo.depth}
            lfoTarget={channel.lfo.target}
            reverbSend={channel.sends.reverb}
            delaySend={channel.sends.delay}
          />

          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-[#9AA3B8]">Destino de respiración</span>
              <InfoTooltip
                label="Ayuda sobre Destino LFO"
                text="Elige si el LFO abre y cierra el filtro suavemente o genera un trémolo en el volumen."
              />
            </div>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-md bg-[#0B0D13] border border-[#1B202E]">
              {LFO_TARGETS.map((t) => {
                const active = channel.lfo.target === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      onChange((prev) => ({
                        ...prev,
                        lfo: { ...prev.lfo, target: t.id },
                      }))
                    }
                    className={`py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#21283B] text-white'
                        : 'text-[#8992A8] hover:text-[#D5DCEB]'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <PrecisionSlider
              label="Ritmo LFO"
              tooltip="Frecuencia en Hz de cada ciclo de respiración del oscilador de baja frecuencia."
              value={channel.lfo.rate}
              min={0.04}
              max={6.0}
              step={0.02}
              displayValue={`${channel.lfo.rate.toFixed(2)} Hz`}
              defaultValue={defaultChannel.lfo.rate}
              accentColor="#A3E635"
              compact
              onChange={(val) =>
                onChange((prev) => ({
                  ...prev,
                  lfo: { ...prev.lfo, rate: val },
                }))
              }
            />

            <PrecisionSlider
              label="Nivel LFO"
              tooltip="Intensidad del movimiento aplicado al filtro o al volumen por el LFO."
              value={channel.lfo.depth}
              min={0}
              max={1}
              step={0.01}
              displayValue={`${Math.round(channel.lfo.depth * 100)}%`}
              defaultValue={defaultChannel.lfo.depth}
              accentColor="#A3E635"
              compact
              onChange={(val) =>
                onChange((prev) => ({
                  ...prev,
                  lfo: { ...prev.lfo, depth: val },
                }))
              }
            />
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1.5 border-t border-[#1C2130]">
            <PrecisionSlider
              label="Reverb Send"
              tooltip="Cantidad de señal enviada al bus de reverberación global para crear profundidad espacial."
              value={channel.sends.reverb}
              min={0}
              max={1}
              step={0.01}
              displayValue={`${Math.round(channel.sends.reverb * 100)}%`}
              defaultValue={defaultChannel.sends.reverb}
              accentColor="#22D3EE"
              compact
              onChange={(val) =>
                onChange((prev) => ({
                  ...prev,
                  sends: { ...prev.sends, reverb: val },
                }))
              }
            />
            <PrecisionSlider
              label="Delay Send"
              tooltip="Cantidad de señal enviada al eco estéreo ping-pong sincronizado al tempo."
              value={channel.sends.delay}
              min={0}
              max={1}
              step={0.01}
              displayValue={`${Math.round(channel.sends.delay * 100)}%`}
              defaultValue={defaultChannel.sends.delay}
              accentColor="#FF5A1F"
              compact
              onChange={(val) =>
                onChange((prev) => ({
                  ...prev,
                  sends: { ...prev.sends, delay: val },
                }))
              }
            />
          </div>
        </div>
      </div>
    </section>
  );
};
