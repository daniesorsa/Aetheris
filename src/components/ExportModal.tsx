import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, X } from 'lucide-react';
import { estimateFileSizeBytes, formatBytes } from '../audio/dsp';
import { exportAmbientTrack, triggerBrowserDownload } from '../audio/exporter';
import type {
  CustomSoundPatch,
  ExportFormat,
  ExportProgress,
  ExportResult,
  Mp3Bitrate,
  StudioState,
} from '../audio/types';
import { PrecisionSlider } from './PrecisionSlider';

interface ExportModalProps {
  isOpen: boolean;
  state: StudioState;
  customSounds?: CustomSoundPatch[];
  onClose: () => void;
}

const DURATION_PRESETS = [1, 3, 5, 10, 15] as const;

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  state,
  customSounds = [],
  onClose,
}) => {
  const [durationMinutes, setDurationMinutes] = useState<number>(3);
  const [format, setFormat] = useState<ExportFormat>('wav');
  const [mp3Bitrate, setMp3Bitrate] = useState<Mp3Bitrate>(192);
  const [fadeInSec, setFadeInSec] = useState<number>(state.master.fadeInSec);
  const [fadeOutSec, setFadeOutSec] = useState<number>(state.master.fadeOutSec);
  const [fileName, setFileName] = useState<string>('Aetheris_Paisaje_Ambiental');

  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgress>({
    stage: 'idle',
    percent: 0,
    message: '',
  });
  const [result, setResult] = useState<ExportResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const safeDuration = Number.isFinite(durationMinutes)
    ? Math.max(0.5, Math.min(30, durationMinutes))
    : 3;

  const estimatedWav = formatBytes(estimateFileSizeBytes(safeDuration, 'wav', mp3Bitrate, 44100));
  const estimatedMp3 = formatBytes(estimateFileSizeBytes(safeDuration, 'mp3', mp3Bitrate, 44100));

  const handleStartExport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isExporting) return;

    setIsExporting(true);
    setResult(null);
    setErrorMsg(null);
    setProgress({
      stage: 'synthesizing',
      percent: 5,
      message: 'Preparando motor determinista OfflineAudioContext...',
    });

    try {
      const exportResult = await exportAmbientTrack(
        state,
        {
          durationMinutes: safeDuration,
          format,
          mp3Bitrate,
          fadeInSec,
          fadeOutSec,
          fileName,
        },
        (p) => setProgress(p),
        customSounds,
      );
      setResult(exportResult);
      triggerBrowserDownload(exportResult.blob, exportResult.fileName);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo completar la exportación de audio.',
      );
      setProgress({ stage: 'error', percent: 0, message: 'Error en la exportación' });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      data-testid="export-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#05070B]/80 backdrop-blur-sm"
    >
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-lg bg-[#0F1219] border border-[#252D40] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#1C2130]">
          <div>
            <h2 id="export-modal-title" className="font-display text-xl font-semibold text-[#F4F6FB]">
              Exportación Rápida Offline (WAV / MP3)
            </h2>
            <p className="text-xs text-[#8D96AC] mt-0.5">
              Renderizado 100% determinista en OfflineAudioContext con respaldo automático a MP3
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isExporting}
            aria-label="Cerrar panel de exportación"
            className="p-1.5 rounded text-[#8D96AC] hover:text-white hover:bg-[#1A2030] disabled:opacity-40 transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleStartExport} className="p-6 space-y-6">
          {/* Duration Selection */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <label htmlFor="export-duration-input" className="text-xs font-semibold text-[#D6DCEB]">
                Duración de la pista (0.5 a 30 min)
              </label>
              <span className="font-mono text-xs text-[#9AA3B8]">
                WAV est. {estimatedWav} · MP3 ({mp3Bitrate}k) est. {estimatedMp3}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {DURATION_PRESETS.map((mins) => {
                const active = Math.abs(durationMinutes - mins) < 0.01;
                return (
                  <button
                    key={mins}
                    type="button"
                    disabled={isExporting}
                    onClick={() => setDurationMinutes(mins)}
                    className={`px-3 py-2 rounded-md font-mono text-xs border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#E5A94C] border-[#E5A94C] text-[#0A0C10] font-semibold'
                        : 'bg-[#121621] border-[#232A3C] text-[#C8CFDF] hover:border-[#3D4761]'
                    }`}
                  >
                    {mins} min
                  </button>
                );
              })}

              <div className="flex items-center gap-2 ml-auto">
                <input
                  id="export-duration-input"
                  type="number"
                  min={0.5}
                  max={30}
                  step={0.5}
                  disabled={isExporting}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(parseFloat(e.target.value) || 0.5)}
                  className="w-24 h-9 px-2.5 rounded-md bg-[#0B0D13] border border-[#242B3D] font-mono text-xs text-[#F2F5FA] focus:outline-none focus:border-[#E5A94C]"
                />
                <span className="text-xs text-[#8D96AC]">min</span>
              </div>
            </div>
          </div>

          {/* Format Selector (WAV vs MP3) */}
          <div className="space-y-3">
            <span className="text-xs font-semibold text-[#D6DCEB]">Formato de salida</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={isExporting}
                aria-pressed={format === 'wav'}
                onClick={() => setFormat('wav')}
                className={`text-left p-4 rounded-md border transition-colors ${
                  format === 'wav'
                    ? 'bg-[#1A2030] border-[#E5A94C]'
                    : 'bg-[#11151E] border-[#202638] hover:border-[#37415B]'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-[#F4F6FB]">WAV (Alta Fidelidad)</span>
                  <span className="font-mono text-xs text-[#E5A94C]">{estimatedWav}</span>
                </div>
                <p className="text-xs text-[#8D96AC] mt-1">
                  16-bit PCM sin compresión · Respaldo automático a MP3 si supera memoria
                </p>
              </button>

              <button
                type="button"
                disabled={isExporting}
                aria-pressed={format === 'mp3'}
                onClick={() => setFormat('mp3')}
                className={`text-left p-4 rounded-md border transition-colors ${
                  format === 'mp3'
                    ? 'bg-[#1A2030] border-[#E5A94C]'
                    : 'bg-[#11151E] border-[#202638] hover:border-[#37415B]'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-[#F4F6FB]">MP3 (Ligero y portable)</span>
                  <span className="font-mono text-xs text-[#E5A94C]">{estimatedMp3}</span>
                </div>
                <p className="text-xs text-[#8D96AC] mt-1">
                  Ideal para pistas largas · Codificación por bloques sin congelar la interfaz
                </p>
              </button>
            </div>

            {/* MP3 Bitrate Selector (also applies to automatic MP3 fallback) */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-xs text-[#9AA3B8]">
                Calidad MP3 {format === 'wav' ? '(usada si se activa respaldo automático)' : ''}
              </span>
              <div className="flex items-center gap-1 p-1 rounded-md bg-[#0B0D13] border border-[#1D2332]">
                {([192, 128] as const).map((kbps) => (
                  <button
                    key={kbps}
                    type="button"
                    disabled={isExporting}
                    aria-pressed={mp3Bitrate === kbps}
                    onClick={() => setMp3Bitrate(kbps)}
                    className={`px-3 py-1 font-mono text-xs rounded transition-colors ${
                      mp3Bitrate === kbps
                        ? 'bg-[#22293D] text-white font-semibold'
                        : 'text-[#8992A8] hover:text-white'
                    }`}
                  >
                    {kbps} kbps
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Fade-In / Fade-Out & Filename */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2 border-t border-[#1C2130]">
            <PrecisionSlider
              label="Fade-In inicial"
              value={fadeInSec}
              min={2}
              max={12}
              step={0.5}
              displayValue={`${fadeInSec.toFixed(1)} s`}
              defaultValue={4}
              onChange={setFadeInSec}
            />
            <PrecisionSlider
              label="Fade-Out final"
              value={fadeOutSec}
              min={2}
              max={12}
              step={0.5}
              displayValue={`${fadeOutSec.toFixed(1)} s`}
              defaultValue={6}
              onChange={setFadeOutSec}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="export-filename-input" className="text-xs font-medium text-[#A4ACC0]">
              Nombre de archivo
            </label>
            <input
              id="export-filename-input"
              type="text"
              disabled={isExporting}
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              className="w-full h-10 px-3 rounded-md bg-[#0B0D13] border border-[#242B3D] text-sm text-[#F2F5FA] focus:outline-none focus:border-[#E5A94C]"
            />
          </div>

          {/* Progress Bar */}
          {(isExporting || progress.stage === 'done') && (
            <div className="space-y-2 p-4 rounded-md bg-[#0B0D13] border border-[#1E2433]">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-[#D6DCEB] font-medium">{progress.message}</span>
                <span className="font-mono text-[#E5A94C]">{progress.percent}%</span>
              </div>
              <div className="h-2 rounded-full bg-[#191F2E] overflow-hidden">
                <div
                  className="h-full bg-[#E5A94C] transition-all duration-150"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
            </div>
          )}

          {/* Fallback or Success Notification */}
          {result && (
            <div
              role="status"
              className={`p-4 rounded-md border space-y-1.5 ${
                result.fallbackUsed
                  ? 'bg-[#292011] border-[#8A6525] text-[#F7DBA3]'
                  : 'bg-[#10241C] border-[#266047] text-[#A8E8C8]'
              }`}
            >
              <div className="flex items-center gap-2 text-sm font-semibold">
                {result.fallbackUsed ? (
                  <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {result.fallbackUsed
                    ? `Guardado automáticamente como ${result.fileName}`
                    : `Archivo descargado: ${result.fileName}`}
                </span>
              </div>
              {result.fallbackReason && (
                <p className="text-xs opacity-90 leading-relaxed">{result.fallbackReason}</p>
              )}
              <p className="font-mono text-xs opacity-80">
                Formato: {result.format.toUpperCase()} · {(result.sampleRate / 1000).toFixed(1)} kHz · {formatBytes(result.sizeBytes)}
              </p>
            </div>
          )}

          {errorMsg && (
            <p
              role="alert"
              className="p-3 rounded-md bg-[#2E141A] border border-[#823242] text-xs text-[#F8B4C0]"
            >
              {errorMsg}
            </p>
          )}

          {/* Footer CTA */}
          <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#1C2130]">
            <button
              type="button"
              disabled={isExporting}
              onClick={onClose}
              className="px-4 py-2 rounded-md text-xs font-medium text-[#A4ACC0] hover:text-white disabled:opacity-40 transition-colors"
            >
              Cerrar
            </button>
            <button
              type="submit"
              disabled={isExporting}
              data-testid="start-export-btn"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md text-xs font-semibold bg-[#E5A94C] text-[#0A0C10] hover:bg-[#EEB964] disabled:opacity-50 transition-colors"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>
                {isExporting
                  ? 'Procesando pista...'
                  : `Renderizar y descargar ${format.toUpperCase()}`}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
