import React from 'react';
import { Circle, Repeat } from 'lucide-react';
import { getSequenceButtonLabel } from '../audio/recordingStateMachine';
import type { RecordingStatus } from '../audio/types';

interface DualRecordingBarProps {
  status: RecordingStatus;
  onToggleInstantRecord: () => void;
  onToggleSequenceRecord: () => void;
}

function formatSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const DualRecordingBar: React.FC<DualRecordingBarProps> = ({
  status,
  onToggleInstantRecord,
  onToggleSequenceRecord,
}) => {
  const isInstant = status.phase === 'RECORDING_NOW';
  const isSeqRecording = status.phase === 'RECORDING_SEQ';
  const isSeqFinishing = status.phase === 'FINISHING_SEQUENCE';
  const isSeqBusy = isSeqRecording || isSeqFinishing;

  return (
    <div
      className="flex flex-wrap items-center gap-2"
      role="group"
      aria-label="Controles de grabación dual"
      data-testid="dual-recording-bar"
    >
      {/* 1. Grabar Ahora (Inmediato) */}
      <button
        type="button"
        onClick={onToggleInstantRecord}
        disabled={isSeqBusy}
        aria-pressed={isInstant}
        data-testid="record-now-btn"
        className={`inline-flex items-center gap-2 px-3 py-2 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C] ${
          isInstant
            ? 'bg-[#3A161C] border-[#D95367] text-[#FFBEC7]'
            : 'bg-[#121621]/90 border-[#262D40] text-[#D3D9E6] hover:border-[#3D4761]'
        }`}
      >
        <Circle
          className={`w-2.5 h-2.5 ${
            isInstant ? 'fill-[#E55367] text-[#E55367] animate-pulse' : 'fill-[#C94C5E] text-[#C94C5E]'
          }`}
          aria-hidden="true"
        />
        <span className="font-mono">
          {isInstant ? `Detener (${formatSec(status.elapsedSec)})` : 'Grabar Ahora'}
        </span>
      </button>

      {/* 2. Grabar Secuencia (Cuantizado al final del ciclo) */}
      <button
        type="button"
        onClick={onToggleSequenceRecord}
        disabled={isInstant || isSeqFinishing}
        aria-pressed={isSeqBusy}
        data-testid="record-seq-btn"
        className={`inline-flex items-center gap-2 px-3 py-2 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C] ${
          isSeqFinishing
            ? 'bg-[#362811] border-[#E5A94C] text-[#FAD68F]'
            : isSeqRecording
              ? 'bg-[#2D1A22] border-[#D96E83] text-[#FFD0D9]'
              : 'bg-[#121621]/90 border-[#262D40] text-[#D3D9E6] hover:border-[#3D4761]'
        }`}
      >
        {isSeqFinishing ? (
          <span
            aria-hidden="true"
            className="w-2.5 h-2.5 rounded-full bg-[#E5A94C] animate-pulse shrink-0"
          />
        ) : (
          <Repeat className="w-3.5 h-3.5 text-[#E5A94C]" aria-hidden="true" />
        )}
        <span className="font-mono">{getSequenceButtonLabel(status)}</span>
      </button>
    </div>
  );
};
