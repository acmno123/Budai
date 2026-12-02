import { useEffect, useRef, useState } from 'react';
import { ActionWheelModal } from './components/ActionWheelModal';
import { BudaiFullMapModal } from './components/BudaiFullMapModal';
import { DesktopHud } from './components/DesktopHud';
import { IntroCutsceneOverlay } from './components/IntroCutsceneOverlay';
import { LivePartnerModal } from './components/LivePartnerModal';
import { LockpickModal } from './components/LockpickModal';
import { MobileHud } from './components/MobileHud';
import { MultiplayerModal } from './components/MultiplayerModal';
import { PauseModal } from './components/PauseModal';
import { TitleScreen } from './components/TitleScreen';
import { BudaiEngine } from './game/BudaiEngine';
import { HudSnapshot, PlatformMode, TimeOfDay } from './types/game';

function detectInitialPlatform(): PlatformMode {
  if (typeof window === 'undefined') return 'desktop';
  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const isIpadOrTablet =
    /iPad|Tablet/i.test(navigator.userAgent) ||
    (coarsePointer && Math.min(window.innerWidth, window.innerHeight) >= 680);
  if (isIpadOrTablet) return 'tablet';
  const mobileUa = /Android|iPhone|iPod|Mobile/i.test(navigator.userAgent);
  return coarsePointer || mobileUa || window.innerWidth < 768 ? 'mobile' : 'desktop';
}

function formatWorldClock(hourFloat: number): string {
  const h = Math.floor(hourFloat) % 24;
  const m = Math.floor((hourFloat - Math.floor(hourFloat)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  wastedReason: 'wasted',
  platform: detectInitialPlatform(),
  timeOfDay: 'sunset',
  worldHour: 18,
  weather: 'clear',
  weatherLabel: '晴朗',
  renderScale: 1,
  cameraMode: 'chase',
  protagonist: 'ahhai',
  protagonistName: '阿海 Ah-Hai',
  skyZoomActive: false,
  bloomEnabled: false,
  activeTool: 'unarmed',
  flashlightOn: false,
  radioStation: 'auto',
  radioLabel: '自動區域音軌',
  cash: 1200,
  health: 100,
  armor: 50,
  wantedLevel: 0,
  wantedCooldown: 0,
  inVehicle: false,
  vehicleName: '步行探索',
  vehicleKind: null,
  speedKmh: 0,
  nitro: 100,
  district: '布袋觀光魚市 · 中山路',
  bgmLabel: '布袋漁港海風 Chill-Hop',
  bgmEnabled: true,
  nearVehiclePrompt: null,
  nearActionPrompt: null,
  playerX: -92,
  playerZ: 16,
  playerYaw: 0,
  camYaw: Math.PI,
  packagesFound: 0,
  packagesTotal: 24,
  saltBags: 0,
  saltDryingActive: false,
  saltDryingProgress: 0,
  saltDryingSecondsLeft: 0,
  mission: {
    active: false,
    id: null,
    title: '',
    objective: '',
    timeLeft: 0,
    targetX: 0,
    targetZ: 0,
    progress: 0,
    total: 0,
  },
  story: {
    chapter: 1,
    totalChapters: 18,
    chapterTitle: '第 1 章：港灣暗流',
    objective: '駕車跨越布新橋，前往「高跟鞋教堂海景公園」北側與線人會合',
    targetX: -220,
    targetZ: -162,
    completed: false,
    activeDialogue: null,
  },
  intro: {
    shotIndex: 0,
    progress: 0,
    captionTitle: '嘉義縣布袋鎮 · BUDAI COAST',
    captionSubtitle: '海風吹過高跟鞋教堂與觀光魚市——大布袋的暗流正式揭開序幕',
  },
  lockpick: {
    active: false,
    vehicleId: null,
    vehicleName: '',
    difficulty: 3,
    currentPin: 0,
    pinsUnlocked: [false, false, false],
    cursorPos: 0.5,
    targetCenter: 0.5,
    targetWidth: 0.18,
    tension: 100,
    lastFeedback: 'none',
  },
  gpsTarget: null,
  blips: [],
  toastMessage: null,
  isMuted: false,
  fps: 60,
  mpConnected: false,
  mpClientId: '',
  mpRoom: 'budai-main',
  mpPlayerName: '海港車手',
  mpPlayers: [],
  mpChat: [],
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BudaiEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [showFullMap, setShowFullMap] = useState(false);
  const [showLivePartner, setShowLivePartner] = useState(false);
  const [showActionWheel, setShowActionWheel] = useState(false);
  const [showMultiplayer, setShowMultiplayer] = useState(false);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const initialMode = detectInitialPlatform();
    const engine = new BudaiEngine(mountEl, initialMode, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;

    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.code === 'KeyM') {
        setShowFullMap((prev) => !prev);
      } else if (e.code === 'Tab' || e.code === 'KeyQ') {
        e.preventDefault();
        setShowActionWheel((prev) => !prev);
      } else if (e.code === 'KeyL') {
        setShowMultiplayer((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.removeEventListener('keydown', onKey);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleSelectPlatform = (mode: PlatformMode) => {
    engineRef.current?.setPlatformMode(mode);
  };

  const handleSelectTimeOfDay = (tod: TimeOfDay) => {
    engineRef.current?.applyTimeOfDay(tod);
    setHud((prev) => ({ ...prev, timeOfDay: tod }));
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#080c14]">
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      <div ref={canvasMountRef} className="w-full h-full" />

      {hud.phase === 'title' && (
        <TitleScreen
          platform={hud.platform}
          timeOfDay={hud.timeOfDay}
          onSelectPlatform={handleSelectPlatform}
          onSelectTimeOfDay={handleSelectTimeOfDay}
          onStart={() => engineRef.current?.startGame()}
        />
      )}

      {hud.phase === 'intro' && (
        <IntroCutsceneOverlay
          intro={hud.intro}
          onSkip={() => engineRef.current?.skipIntro()}
        />
      )}

      {hud.phase === 'playing' && hud.platform === 'desktop' && (
        <DesktopHud
          hud={hud}
          onPause={() => engineRef.current?.togglePause()}
          onOpenMap={() => setShowFullMap(true)}
          onSwitchToTablet={() => handleSelectPlatform('tablet')}
          onSwitchProtagonist={() => engineRef.current?.switchProtagonist()}
          onCycleTime={() => engineRef.current?.cycleTimeOfDay()}
          onCycleCamera={() => engineRef.current?.cycleCameraMode()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onCycleRadio={() => engineRef.current?.cycleRadioStation()}
          onOpenActionWheel={() => setShowActionWheel(true)}
          onOpenMultiplayer={() => setShowMultiplayer(true)}
          onToggleBloom={() => engineRef.current?.toggleBloom()}
          onUseCamera={() => engineRef.current?.useCameraPhotoCheckin()}
          onOpenLivePartner={() => setShowLivePartner(true)}
        />
      )}

      {hud.phase === 'playing' && (hud.platform === 'mobile' || hud.platform === 'tablet') && (
        <MobileHud
          hud={hud}
          onInput={(patch) => engineRef.current?.setMobileInput(patch)}
          onToggleVehicle={() => engineRef.current?.triggerVehicleToggle()}
          onAction={() => engineRef.current?.triggerAction()}
          onPause={() => engineRef.current?.togglePause()}
          onOpenMap={() => setShowFullMap(true)}
          onSwitchToDesktop={() => handleSelectPlatform('desktop')}
          onSwitchProtagonist={() => engineRef.current?.switchProtagonist()}
          onCycleTime={() => engineRef.current?.cycleTimeOfDay()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onCycleRadio={() => engineRef.current?.cycleRadioStation()}
          onOpenActionWheel={() => setShowActionWheel(true)}
          onOpenMultiplayer={() => setShowMultiplayer(true)}
          onUseCamera={() => engineRef.current?.useCameraPhotoCheckin()}
          onOpenLivePartner={() => setShowLivePartner(true)}
          onCycleWeather={() => engineRef.current?.cycleWeather()}
        />
      )}

      {(hud.phase === 'paused' || hud.phase === 'wasted') && (
        <PauseModal
          hud={hud}
          onResume={() => engineRef.current?.togglePause()}
          onRespawn={() => engineRef.current?.startGame()}
          onSwitchPlatform={handleSelectPlatform}
          onCycleTime={() => engineRef.current?.cycleTimeOfDay()}
          onToggleBloom={() => engineRef.current?.toggleBloom()}
        />
      )}

      {showFullMap && hud.phase === 'playing' && (
        <BudaiFullMapModal
          playerX={hud.playerX}
          playerZ={hud.playerZ}
          gpsTarget={hud.gpsTarget}
          onSetGps={(x, z, name) => engineRef.current?.setGpsTarget(x, z, name)}
          onFastTravel={(x, z, name) => engineRef.current?.teleportTo(x, z, name)}
          onClearGps={() => engineRef.current?.clearGpsTarget()}
          onClose={() => setShowFullMap(false)}
          worldClock={formatWorldClock(hud.worldHour)}
          weatherLabel={hud.weatherLabel}
        />
      )}

      {showActionWheel && hud.phase === 'playing' && (
        <ActionWheelModal
          activeTool={hud.activeTool}
          radioStation={hud.radioStation}
          cash={hud.cash}
          health={hud.health}
          onSelectTool={(tool) => engineRef.current?.selectTool(tool)}
          onSelectRadio={(st) => engineRef.current?.setRadioStation(st)}
          onClose={() => setShowActionWheel(false)}
        />
      )}

      {showMultiplayer && hud.phase === 'playing' && (
        <MultiplayerModal
          connected={hud.mpConnected}
          room={hud.mpRoom}
          playerName={hud.mpPlayerName}
          playerX={hud.playerX}
          playerZ={hud.playerZ}
          players={hud.mpPlayers}
          chat={hud.mpChat}
          onRename={(name) => engineRef.current?.setMultiplayerName(name)}
          onSwitchRoom={(room) => engineRef.current?.setMultiplayerRoom(room)}
          onSendChat={(text) => engineRef.current?.sendMultiplayerChat(text)}
          onTeleportToPlayer={(id) => engineRef.current?.teleportToRemotePlayer(id)}
          onReconnect={() => engineRef.current?.connectMultiplayer()}
          onClose={() => setShowMultiplayer(false)}
        />
      )}

      {showLivePartner && hud.phase === 'playing' && (
        <LivePartnerModal
          district={hud.district}
          storyTitle={hud.story.chapterTitle}
          onClose={() => setShowLivePartner(false)}
        />
      )}

      {hud.phase === 'playing' && hud.lockpick.active && (
        <LockpickModal
          lockpick={hud.lockpick}
          onMovePick={(dir) => engineRef.current?.nudgeLockpick(dir)}
          onTryPin={() => engineRef.current?.attemptLockpickPin()}
          onSmashWindow={() => engineRef.current?.smashLockedVehicleWindow()}
          onCancel={() => engineRef.current?.cancelLockpick()}
        />
      )}
    </div>
  );
}
