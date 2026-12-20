import type { RecordingPhase, RecordingStatus } from './types';

export interface SequenceRecorderMachine {
  status: RecordingStatus;
  /** Chord step index when recording began or target end boundary */
  cycleCompleted: boolean;
}

export function createInitialRecordingStatus(reverbTailSec = 1.5): RecordingStatus {
  return {
    phase: 'IDLE',
    currentChordStep: 0,
    totalChordSteps: 4,
    elapsedSec: 0,
    reverbTailSec,
  };
}

/**
 * Explicit pure finite state machine transitions for Dual Recording:
 * IDLE -> RECORDING_NOW -> SAVED -> IDLE
 * IDLE -> RECORDING_SEQ -> FINISHING_SEQUENCE -> SAVED -> IDLE
 */
export function transitionStartInstantRecording(
  prev: RecordingStatus,
): RecordingStatus {
  return {
    ...prev,
    phase: 'RECORDING_NOW',
    elapsedSec: 0,
  };
}

export function transitionStartSequenceRecording(
  prev: RecordingStatus,
  currentChordIndex: number,
  totalChords: number,
  totalBeats?: number,
  completedBeats = 0,
): RecordingStatus {
  const safeTotal = Math.max(1, totalChords);
  const safeStep = ((currentChordIndex % safeTotal) + safeTotal) % safeTotal + 1;
  return {
    ...prev,
    phase: 'RECORDING_SEQ',
    currentChordStep: safeStep,
    totalChordSteps: safeTotal,
    elapsedSec: 0,
    totalBeats,
    completedBeats,
  };
}

export function transitionRequestStopSequence(
  prev: RecordingStatus,
  currentChordIndex: number,
  totalChords: number,
  totalBeats?: number,
  completedBeats?: number,
): RecordingStatus {
  if (prev.phase !== 'RECORDING_SEQ') return prev;
  const safeTotal = Math.max(1, totalChords);
  const safeStep = ((currentChordIndex % safeTotal) + safeTotal) % safeTotal + 1;
  return {
    ...prev,
    phase: 'FINISHING_SEQUENCE',
    currentChordStep: safeStep,
    totalChordSteps: safeTotal,
    totalBeats: totalBeats ?? prev.totalBeats,
    completedBeats: completedBeats ?? prev.completedBeats,
  };
}

export interface SequenceBoundaryCheck {
  nextStatus: RecordingStatus;
  shouldFinalizeNow: boolean;
}

/**
 * Called whenever the musical clock advances to a new chord step (0-based).
 * While in FINISHING_SEQUENCE, tracks k/N updates (e.g. 5/8 -> 6/8 -> 7/8 -> 8/8)
 * and signals `shouldFinalizeNow = true` right when chord N/N completes its final beat
 * and wraps back to chord 0 (or target section/song boundary completes).
 */
export function advanceSequenceRecorderOnChordBoundary(
  prev: RecordingStatus,
  prevChordZeroBased: number,
  nextChordZeroBased: number,
  totalChords: number,
  sectionChanged = false,
  deltaBeats = 0,
  totalBeats?: number,
): SequenceBoundaryCheck {
  const safeTotal = Math.max(1, totalChords);
  const nextStepOneBased = ((nextChordZeroBased % safeTotal) + safeTotal) % safeTotal + 1;
  const resolvedTotalBeats = totalBeats ?? prev.totalBeats;
  const nextCompletedBeats =
    prev.completedBeats !== undefined
      ? Math.min(resolvedTotalBeats ?? Infinity, prev.completedBeats + Math.max(0, deltaBeats))
      : undefined;

  if (prev.phase === 'RECORDING_SEQ') {
    return {
      nextStatus: {
        ...prev,
        currentChordStep: nextStepOneBased,
        totalChordSteps: safeTotal,
        totalBeats: resolvedTotalBeats,
        completedBeats: nextCompletedBeats,
      },
      shouldFinalizeNow: false,
    };
  }

  if (prev.phase === 'FINISHING_SEQUENCE') {
    const finishedLastChord =
      sectionChanged ||
      prevChordZeroBased >= safeTotal - 1 ||
      nextChordZeroBased === 0;

    if (finishedLastChord) {
      return {
        nextStatus: {
          ...prev,
          currentChordStep: safeTotal,
          totalChordSteps: safeTotal,
          totalBeats: resolvedTotalBeats,
          completedBeats: resolvedTotalBeats ?? nextCompletedBeats,
        },
        shouldFinalizeNow: true,
      };
    }

    return {
      nextStatus: {
        ...prev,
        currentChordStep: nextStepOneBased,
        totalChordSteps: safeTotal,
        totalBeats: resolvedTotalBeats,
        completedBeats: nextCompletedBeats,
      },
      shouldFinalizeNow: false,
    };
  }

  return { nextStatus: prev, shouldFinalizeNow: false };
}

export function transitionRecordingSaved(prev: RecordingStatus): RecordingStatus {
  return {
    ...prev,
    phase: 'SAVED',
  };
}

export function transitionRecordingIdle(prev: RecordingStatus): RecordingStatus {
  return {
    ...prev,
    phase: 'IDLE',
    elapsedSec: 0,
    completedBeats: undefined,
    totalBeats: undefined,
  };
}

export function getSequenceButtonLabel(status: RecordingStatus): string {
  const phase: RecordingPhase = status.phase;
  switch (phase) {
    case 'RECORDING_SEQ':
      return `Detener al terminar ciclo (${status.currentChordStep}/${status.totalChordSteps})`;
    case 'FINISHING_SEQUENCE':
      return `Terminando secuencia (${status.currentChordStep}/${status.totalChordSteps})...`;
    case 'SAVED':
      return 'Secuencia guardada';
    case 'IDLE':
    default:
      return 'Grabar Secuencia';
  }
}
