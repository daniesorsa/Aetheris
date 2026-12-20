import React, { useId } from 'react';
import { InfoTooltip } from './InfoTooltip';

interface PrecisionSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  displayValue: string;
  onChange: (value: number) => void;
  defaultValue?: number;
  accentColor?: string;
  compact?: boolean;
  tooltip?: string;
}

export const PrecisionSlider: React.FC<PrecisionSliderProps> = ({
  label,
  value,
  min,
  max,
  step = 0.01,
  displayValue,
  onChange,
  defaultValue,
  accentColor = '#E5A94C',
  compact = false,
  tooltip,
}) => {
  const id = useId();
  const ratio = max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0;

  return (
    <div className={compact ? 'space-y-1' : 'space-y-1.5'}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <label
            htmlFor={id}
            className="text-xs font-medium text-[#A4ACC0] truncate select-none"
          >
            {label}
          </label>
          {tooltip && <InfoTooltip text={tooltip} label={`Ayuda sobre ${label}`} />}
        </div>
        <span className="font-mono text-xs text-[#E6E9F0] shrink-0 tabular-nums">
          {displayValue}
        </span>
      </div>
      <div className="relative flex items-center h-6">
        <div className="pointer-events-none absolute left-0 right-0 h-1 rounded-full bg-[#1C2130] overflow-hidden">
          <div
            className="h-full rounded-full"
            style={{
              width: `${ratio * 100}%`,
              backgroundColor: accentColor,
              opacity: 0.85,
            }}
          />
        </div>
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          onDoubleClick={() => {
            if (defaultValue !== undefined) onChange(defaultValue);
          }}
          title={defaultValue !== undefined ? 'Doble clic para restablecer' : undefined}
          className="studio-slider relative z-10 w-full h-6"
        />
      </div>
    </div>
  );
};
