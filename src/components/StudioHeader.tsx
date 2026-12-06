import { Aperture, ShieldCheck, Volume2, VolumeX } from 'lucide-react';
import type { AppStage } from '../types';
import { soundEngine } from '../utils/soundEffects';

interface StudioHeaderProps {
  stage: AppStage;
  muted: boolean;
  onToggleMute: () => void;
  onNavigate?: (stage: AppStage) => void;
  canAccessWorkbench?: boolean;
  canAccessExport?: boolean;
}

const STAGES: Array<{ id: AppStage; num: string; label: string }> = [
  { id: 'entrance', num: '01', label: 'ENTRANCE' },
  { id: 'booth', num: '02', label: 'VIEWFINDER' },
  { id: 'workbench', num: '03', label: 'DARKROOM' },
  { id: 'export', num: '04', label: 'PRINT' },
];

export function StudioHeader({
  stage,
  muted,
  onToggleMute,
  onNavigate,
  canAccessWorkbench = false,
  canAccessExport = false,
}: StudioHeaderProps) {
  const isDark = stage === 'booth';

  return (
    <header
      className={`h-12 shrink-0 border-b px-3 sm:px-5 flex items-center justify-between select-none z-40 transition-colors ${
        isDark
          ? 'bg-[#181816] border-[#2A2927] text-[#F5F2EB]'
          : 'bg-[#F5F2EB] border-[#D6D1C4] text-[#181816]'
      }`}
    >
      {/* Left: Engraved Studio Brand */}
      <button
        type="button"
        onClick={() => {
          soundEngine.playSwitchClick();
          onNavigate?.('entrance');
        }}
        className="flex items-center gap-2.5 text-left group cursor-pointer"
      >
        <span className="w-6 h-6 border border-current flex items-center justify-center">
          <Aperture className="w-3.5 h-3.5 text-[#D9381E]" />
        </span>
        <div className="flex items-baseline gap-2">
          <span className="font-bold tracking-tight text-sm uppercase">
            Photobooth Studio
          </span>
          <span
            className={`hidden md:inline font-mono text-[10px] tracking-wider ${
              isDark ? 'text-[#8C877D]' : 'text-[#6B675E]'
            }`}
          >
            PS-04
          </span>
        </div>
      </button>

      {/* Center: 4-Step Physical Counter Breadcrumb */}
      <nav
        aria-label="Studio stages"
        className="hidden sm:flex items-center gap-1 font-mono text-[11px]"
      >
        {STAGES.map((item, index) => {
          const active = item.id === stage;
          const clickable =
            item.id === 'entrance' ||
            item.id === 'booth' ||
            (item.id === 'workbench' && canAccessWorkbench) ||
            (item.id === 'export' && canAccessExport);

          return (
            <div key={item.id} className="flex items-center">
              <button
                type="button"
                disabled={!clickable}
                onClick={() => {
                  if (!clickable) return;
                  soundEngine.playSwitchClick();
                  onNavigate?.(item.id);
                }}
                className={`px-2 py-1 flex items-center gap-1.5 border transition-colors ${
                  active
                    ? isDark
                      ? 'border-[#D9381E] bg-[#D9381E] text-[#F5F2EB]'
                      : 'border-[#181816] bg-[#181816] text-[#F5F2EB]'
                    : clickable
                    ? isDark
                      ? 'border-transparent text-[#9A958B] hover:text-[#F5F2EB] cursor-pointer'
                      : 'border-transparent text-[#6B675E] hover:text-[#181816] cursor-pointer'
                    : isDark
                    ? 'border-transparent text-[#45433E] cursor-not-allowed'
                    : 'border-transparent text-[#B8B2A6] cursor-not-allowed'
                }`}
              >
                <span className="opacity-70">{item.num}</span>
                <span>{item.label}</span>
              </button>
              {index < STAGES.length - 1 && (
                <span
                  className={`mx-1 ${
                    isDark ? 'text-[#3A3835]' : 'text-[#C8C2B4]'
                  }`}
                >
                  /
                </span>
              )}
            </div>
          );
        })}
      </nav>

      {/* Right: Local Privacy Indicator + Mechanical Mute Toggle */}
      <div className="flex items-center gap-2.5">
        <div
          className={`hidden lg:flex items-center gap-1.5 font-mono text-[10px] tracking-wide px-2 py-1 border ${
            isDark
              ? 'border-[#2A2927] text-[#9A958B]'
              : 'border-[#D6D1C4] text-[#6B675E]'
          }`}
          title="All camera frames, AR tracking, and exports stay 100% inside your browser."
        >
          <ShieldCheck className="w-3 h-3 text-[#D9381E]" />
          <span>LOCAL · ZERO UPLOAD</span>
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Unmute studio sound effects' : 'Mute studio sound effects'}
          className={`btn-tactile h-8 px-2.5 border font-mono text-[11px] flex items-center gap-1.5 cursor-pointer ${
            isDark
              ? 'border-[#2A2927] bg-[#22211E] text-[#F5F2EB] hover:border-[#4A4741]'
              : 'border-[#D6D1C4] bg-[#FAF8F4] text-[#181816] hover:border-[#181816]'
          }`}
        >
          {muted ? (
            <>
              <VolumeX className="w-3.5 h-3.5 text-[#8C877D]" />
              <span className="hidden xs:inline">MUTED</span>
            </>
          ) : (
            <>
              <Volume2 className="w-3.5 h-3.5 text-[#D9381E]" />
              <span className="hidden xs:inline">SFX ON</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
}
