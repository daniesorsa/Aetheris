import React, { useEffect, useId, useRef, useState } from 'react';

interface InfoTooltipProps {
  text: string;
  label?: string;
  align?: 'left' | 'center' | 'right';
}

/**
 * Discrete circular ⓘ contextual help trigger inspired by precision hardware manuals.
 * Opens on hover/focus (desktop) and tap/click (mobile/touch), positioned in an absolute
 * floating layer so it never causes layout shift.
 */
export const InfoTooltip: React.FC<InfoTooltipProps> = ({
  text,
  label = 'Ayuda de parámetro',
  align = 'center',
}) => {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const containerRef = useRef<HTMLSpanElement | null>(null);
  const tooltipId = useId();

  useEffect(() => {
    if (!pinned) return;
    const handleOutside = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setPinned(false);
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPinned(false);
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('pointerdown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [pinned]);

  const alignClass =
    align === 'left'
      ? 'left-0'
      : align === 'right'
        ? 'right-0'
        : 'left-1/2 -translate-x-1/2';

  const isVisible = open || pinned;

  return (
    <span
      ref={containerRef}
      className="relative inline-flex items-center shrink-0 align-middle"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => {
        if (!pinned) setOpen(false);
      }}
    >
      <button
        type="button"
        aria-label={label}
        aria-describedby={isVisible ? tooltipId : undefined}
        aria-expanded={isVisible}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          if (!pinned) setOpen(false);
        }}
        onClick={(e) => {
          e.stopPropagation();
          setPinned((prev) => {
            const next = !prev;
            setOpen(next);
            return next;
          });
        }}
        className={`w-4 h-4 rounded-full inline-flex items-center justify-center text-[10px] font-mono font-semibold leading-none border transition-colors cursor-pointer select-none ${
          isVisible
            ? 'border-[#22D3EE] text-[#22D3EE] bg-[#22D3EE]/12'
            : 'border-white/20 text-slate-400 hover:border-white/45 hover:text-slate-100 bg-white/[0.03]'
        }`}
      >
        i
      </button>

      {isVisible && (
        <span
          id={tooltipId}
          role="tooltip"
          className={`pointer-events-none absolute bottom-full mb-2 z-50 w-56 max-w-[78vw] rounded-lg bg-[#08090C]/98 border border-white/15 px-2.5 py-2 text-[11px] leading-snug font-sans font-normal normal-case tracking-normal text-slate-200 shadow-2xl ${alignClass}`}
        >
          {text}
        </span>
      )}
    </span>
  );
};
