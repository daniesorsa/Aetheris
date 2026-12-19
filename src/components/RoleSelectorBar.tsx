import React from 'react';
import { Power } from 'lucide-react';
import { createDefaultRoleEnabled, getWorldRole, SONIC_ROLES } from '../audio/customSounds';
import { WORLD_ORDER } from '../audio/presets';
import type { CustomSoundPatch, SonicRole, StudioState } from '../audio/types';

interface RoleSelectorBarProps {
  state: StudioState;
  customSounds: CustomSoundPatch[];
  onToggleRole: (role: SonicRole) => void;
  compact?: boolean;
}

export const RoleSelectorBar: React.FC<RoleSelectorBarProps> = ({
  state,
  customSounds,
  onToggleRole,
  compact = false,
}) => {
  const roleMap = state.roleEnabled ?? createDefaultRoleEnabled();

  const countForRole = (role: SonicRole): number => {
    const worldCount = WORLD_ORDER.filter(
      (id) => (state.channels[id].role ?? getWorldRole(id)) === role,
    ).length;
    const customCount = customSounds.filter((p) => p.role === role).length;
    return worldCount + customCount;
  };

  return (
    <div
      role="group"
      aria-label="Selector rápido de sonidos por rol"
      data-testid="role-selector-bar"
      className={`bg-[#0F1219] border border-[#1E2433] rounded-lg ${compact ? 'px-3 py-2.5' : 'px-4 py-3'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs font-semibold text-[#D6DCEB]">Selector de Sonidos</span>
          <span className="text-[11px] text-[#7E879E] hidden sm:inline">
            Micro-fade suave · conserva faders
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {SONIC_ROLES.map((roleDef) => {
            const isOn = roleMap[roleDef.id] !== false;
            const total = countForRole(roleDef.id);
            return (
              <button
                key={roleDef.id}
                type="button"
                aria-pressed={isOn}
                data-testid={`role-toggle-${roleDef.id}`}
                onClick={() => onToggleRole(roleDef.id)}
                title={`${roleDef.label}: ${roleDef.description}`}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C] ${
                  isOn
                    ? 'bg-[#1A2130] border-[#E5A94C]/75 text-[#F4F6FB]'
                    : 'bg-[#0B0D13] border-[#1D2332] text-[#6B748B] hover:text-[#A4ACC0]'
                }`}
              >
                <Power
                  className={`w-3 h-3 ${isOn ? 'text-[#E5A94C]' : 'text-[#555E73]'}`}
                  aria-hidden="true"
                />
                <span>{roleDef.label}</span>
                <span className="font-mono text-[11px] opacity-70">{total}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
