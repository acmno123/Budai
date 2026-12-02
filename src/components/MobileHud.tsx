import React, { useRef, useState } from 'react';
import {
  Briefcase,
  Camera,
  CarFront,
  Disc3,
  Flame,
  Monitor,
  Pause,
  Play,
  Radio,
  Star,
  Sun,
  Users,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import { HudSnapshot, MobileInputState } from '../types/game';
import { RadarMinimap } from './RadarMinimap';

interface MobileHudProps {
  hud: HudSnapshot;
  onInput: (patch: Partial<MobileInputState>) => void;
  onToggleVehicle: () => void;
  onAction: () => void;
  onPause: () => void;
  onOpenMap: () => void;
  onSwitchToDesktop: () => void;
  onSwitchProtagonist: () => void;
  onCycleTime: () => void;
  onToggleMute: () => void;
  onCycleRadio: () => void;
  onOpenActionWheel: () => void;
  onOpenMultiplayer: () => void;
  onUseCamera: () => void;
  onOpenLivePartner: () => void;
}

export const MobileHud: React.FC<MobileHudProps> = ({
  hud,
  onInput,
  onToggleVehicle,
  onAction,
  onPause,
  onOpenMap,
  onSwitchToDesktop,
  onSwitchProtagonist,
  onCycleTime,
  onToggleMute,
  onCycleRadio,
  onOpenActionWheel,
  onOpenMultiplayer,
  onUseCamera,
  onOpenLivePartner,
}) => {
  const stickRef = useRef<HTMLDivElement | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const activePointerId = useRef<number | null>(null);
  const isTablet = hud.platform === 'tablet';

  const updateStick = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.38;

    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setKnobOffset({ x: dx, y: dy });
    onInput({
      steerX: dx / maxR,
      moveY: -dy / maxR,
    });
  };

  const resetStick = () => {
    activePointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onInput({ steerX: 0, moveY: 0 });
  };

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-5">
      {/* TOP BAR: Compact Radar (Top-Left) + Wanted/Cash/Buttons (Top-Right) */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 max-w-[52%]">
          <RadarMinimap
            playerX={hud.playerX}
            playerZ={hud.playerZ}
            playerYaw={hud.playerYaw}
            camYaw={hud.camYaw}
            blips={hud.blips}
            size={isTablet ? 124 : 96}
            health={hud.health}
            armor={hud.armor}
            onOpenMap={onOpenMap}
          />
          <div className="bg-[#0b111c]/90 border border-white/12 px-2.5 py-1.5 rounded-lg">
            <div className={`text-[10px] font-bold ${isTablet ? 'text-sky-400' : 'text-emerald-400'}`}>
              {isTablet ? '平板均衡高畫質' : '手機流暢觸控'} · {hud.protagonist === 'ahhai' ? '阿海' : '小嵐'} · {hud.fps}FPS
            </div>
            <div className="text-xs font-bold text-white leading-tight mt-0.5">{hud.district}</div>
            <div className="text-[10px] text-rose-300 mt-0.5 line-clamp-2">
              主線 {hud.story.chapter}/{hud.story.totalChapters}：{hud.story.chapterTitle}
            </div>
            <div className="text-[10px] text-amber-200 font-mono-num mt-0.5">
              海鹽 {hud.saltBags} 包
              {hud.saltDryingActive ? ` · 日曬結晶 ${hud.saltDryingSecondsLeft}s` : ' (5包賣$200)'}
            </div>
            {hud.mission.active && (
              <div className="text-[11px] text-amber-300 font-mono-num mt-0.5">
                {hud.mission.title} · {Math.max(0, Math.ceil(hud.mission.timeLeft))}s
              </div>
            )}
          </div>
        </div>

        {/* Top-Right: Compact Wanted + Speed/Cash + Quick Touch Controls */}
        <div className="flex flex-col items-end gap-1.5">
          <div className="pointer-events-auto flex items-center gap-1.5 flex-wrap justify-end">
            <button
              onClick={onOpenMultiplayer}
              aria-label="多人連線"
              className={`h-9 px-2.5 rounded-lg bg-[#0b111c]/90 border text-[11px] font-bold flex items-center gap-1 active:scale-95 whitespace-nowrap ${
                hud.mpConnected
                  ? 'border-emerald-400/45 text-emerald-200'
                  : 'border-amber-400/40 text-amber-200'
              }`}
            >
              <Wifi className={`w-3.5 h-3.5 ${hud.mpConnected ? 'text-emerald-400' : 'text-amber-400'}`} />
              <span>連線({hud.mpPlayers.length + 1})</span>
            </button>
            <button
              onClick={onOpenActionWheel}
              aria-label="工具輪"
              className="h-9 px-2.5 rounded-lg bg-[#0b111c]/90 border border-rose-400/45 text-rose-200 text-[11px] font-bold flex items-center gap-1 active:scale-95 whitespace-nowrap"
            >
              <Briefcase className="w-3.5 h-3.5 text-rose-400" />
              <span>工具</span>
            </button>
            <button
              onClick={onCycleRadio}
              aria-label="電台"
              className="h-9 px-2.5 rounded-lg bg-[#0b111c]/90 border border-amber-400/40 text-amber-200 text-[11px] font-bold flex items-center gap-1 active:scale-95 whitespace-nowrap"
            >
              <Disc3 className="w-3.5 h-3.5 text-amber-400" />
              <span>電台</span>
            </button>
            <button
              onClick={onOpenLivePartner}
              aria-label="小嵐無線電"
              className="h-9 px-2.5 rounded-lg bg-[#0b111c]/90 border border-sky-400/45 text-sky-200 text-[11px] font-bold flex items-center gap-1 active:scale-95 whitespace-nowrap"
            >
              <Radio className="w-3.5 h-3.5 text-sky-400" />
              <span>無線電</span>
            </button>
            <button
              onClick={onSwitchProtagonist}
              aria-label="切換主角"
              className="h-9 px-2.5 rounded-lg bg-[#0b111c]/90 border border-rose-400/40 text-rose-200 text-[11px] font-bold flex items-center gap-1 active:scale-95 whitespace-nowrap"
            >
              <Users className="w-3.5 h-3.5 text-rose-400" />
              <span>{hud.protagonist === 'ahhai' ? '切小嵐' : '切阿海'}</span>
            </button>
            <button
              onClick={onCycleTime}
              aria-label="切換時段"
              className="h-9 w-9 rounded-lg bg-[#0b111c]/90 border border-white/15 text-amber-400 flex items-center justify-center active:scale-95"
            >
              <Sun className="w-4 h-4" />
            </button>
            <button
              onClick={onToggleMute}
              aria-label="靜音"
              className="h-9 w-9 rounded-lg bg-[#0b111c]/90 border border-white/15 text-slate-200 flex items-center justify-center active:scale-95"
            >
              {hud.isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              onClick={onSwitchToDesktop}
              className="h-9 w-9 rounded-lg bg-[#0b111c]/90 border border-white/15 text-sky-400 flex items-center justify-center active:scale-95"
              title="切電腦版"
            >
              <Monitor className="w-4 h-4" />
            </button>
            <button
              onClick={onPause}
              aria-label="暫停"
              className="h-9 w-9 rounded-lg bg-[#0b111c]/90 border border-white/15 text-white flex items-center justify-center active:scale-95"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-2 bg-[#0b111c]/88 border border-white/12 px-3 py-1 rounded-lg">
            <div className="flex items-center gap-0.5">
              {[1, 2, 3, 4, 5].map((s) => (
                <Star
                  key={s}
                  className={`w-3.5 h-3.5 ${
                    s <= hud.wantedLevel ? 'fill-amber-400 text-amber-400' : 'text-slate-600'
                  }`}
                />
              ))}
            </div>
            <span className="text-sm font-bold text-emerald-400 font-mono-num">
              ${hud.cash.toLocaleString()}
            </span>
            {hud.inVehicle && (
              <span className="text-sm font-bold text-white font-mono-num border-l border-white/15 pl-2">
                {hud.speedKmh} km/h
              </span>
            )}
          </div>
        </div>
      </div>

      {/* CENTER-TOP TOAST / RADIO DIALOGUE / MISSION BUTTON */}
      <div className="flex flex-col items-center gap-2 my-auto pointer-events-none">
        {hud.toastMessage && (
          <div className="bg-[#0b111c]/92 border border-amber-400/50 text-white text-xs font-medium px-3.5 py-1.5 rounded-lg max-w-xs text-center">
            {hud.toastMessage}
          </div>
        )}
        {hud.story.activeDialogue && (
          <div className="bg-[#090e18]/94 border border-white/18 text-white px-4 py-2 rounded-xl max-w-md text-center shadow-xl">
            <div className="flex items-center justify-center gap-1.5 text-[11px] font-bold">
              <Radio className="w-3 h-3" style={{ color: hud.story.activeDialogue.accentColor }} />
              <span style={{ color: hud.story.activeDialogue.accentColor }}>
                {hud.story.activeDialogue.speaker}
              </span>
            </div>
            <div className="text-xs text-slate-100 mt-0.5">「{hud.story.activeDialogue.line}」</div>
          </div>
        )}
        {hud.nearActionPrompt && (
          <button
            onClick={onAction}
            className="pointer-events-auto h-11 px-5 rounded-xl bg-amber-500 text-slate-950 font-bold text-sm shadow-lg active:scale-95 flex items-center gap-2"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>{hud.nearActionPrompt}</span>
          </button>
        )}
      </div>

      {/* BOTTOM SPLIT TOUCH COCKPIT */}
      <div className="flex items-end justify-between gap-4 pb-1">
        <div
          ref={stickRef}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            activePointerId.current = e.pointerId;
            updateStick(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (activePointerId.current === e.pointerId) {
              updateStick(e.clientX, e.clientY);
            }
          }}
          onPointerUp={(e) => {
            if (activePointerId.current === e.pointerId) {
              resetStick();
            }
          }}
          onPointerCancel={resetStick}
          className={`pointer-events-auto relative rounded-full bg-[#0b111c]/75 border-2 border-white/25 flex items-center justify-center touch-none ${
            isTablet ? 'w-36 h-36' : 'w-32 h-32'
          }`}
        >
          <div className="absolute inset-4 rounded-full border border-white/10" />
          <div
            className="w-14 h-14 rounded-full bg-amber-400/90 border-2 border-white shadow-lg flex items-center justify-center text-[11px] font-bold text-slate-950"
            style={{
              transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
            }}
          >
            轉向
          </div>
        </div>

        <div className="pointer-events-auto flex items-end gap-2.5">
          <div className="flex flex-col gap-2">
            {hud.activeTool === 'camera' && (
              <button
                onClick={onUseCamera}
                className="h-10 px-3 rounded-xl bg-sky-400 border border-white/40 text-slate-950 text-xs font-black flex items-center justify-center gap-1 active:scale-95"
              >
                <Camera className="w-4 h-4" />
                <span>拍照+$350</span>
              </button>
            )}
            <button
              onClick={onToggleVehicle}
              className="h-12 px-4 rounded-xl bg-[#0b111c]/90 border border-sky-400/60 text-sky-200 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95"
            >
              <CarFront className="w-4 h-4" />
              <span>
                {hud.inVehicle
                  ? '下車'
                  : hud.nearVehiclePrompt?.includes('已上鎖')
                    ? '偷車'
                    : '上車'}
              </span>
            </button>

            <button
              onPointerDown={() => onInput({ nitro: true })}
              onPointerUp={() => onInput({ nitro: false })}
              onPointerLeave={() => onInput({ nitro: false })}
              onPointerCancel={() => onInput({ nitro: false })}
              className="h-12 px-4 rounded-xl bg-sky-500/90 border border-white/30 text-slate-950 text-xs font-black flex items-center justify-center gap-1 active:scale-95 touch-none"
            >
              <Flame className="w-4 h-4" />
              <span>氮氣 {hud.nitro}%</span>
            </button>
          </div>

          <button
            onPointerDown={() => onInput({ brake: true, handbrake: true })}
            onPointerUp={() => onInput({ brake: false, handbrake: false })}
            onPointerLeave={() => onInput({ brake: false, handbrake: false })}
            onPointerCancel={() => onInput({ brake: false, handbrake: false })}
            className={`${
              isTablet ? 'w-20 h-24' : 'w-16 h-20'
            } rounded-xl bg-rose-600/90 border-2 border-rose-300/60 text-white font-bold text-sm flex flex-col items-center justify-center active:scale-95 touch-none`}
          >
            <span>煞車</span>
            <span className="text-[10px] text-rose-100 mt-0.5">倒車</span>
          </button>

          <button
            onPointerDown={() => onInput({ throttle: true })}
            onPointerUp={() => onInput({ throttle: false })}
            onPointerLeave={() => onInput({ throttle: false })}
            onPointerCancel={() => onInput({ throttle: false })}
            className={`${
              isTablet ? 'w-24 h-28' : 'w-20 h-26'
            } rounded-xl bg-emerald-500/92 border-2 border-emerald-200/70 text-slate-950 font-black text-base flex flex-col items-center justify-center active:scale-95 touch-none shadow-lg`}
          >
            <span>油門</span>
            <span className="text-[11px] font-bold mt-0.5">前進</span>
          </button>
        </div>
      </div>
    </div>
  );
};
