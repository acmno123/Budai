export type PlatformMode = 'desktop' | 'tablet' | 'mobile';

export type TimeOfDay = 'sunset' | 'noon' | 'night';

export type WeatherState = 'clear' | 'cloudy' | 'rain' | 'storm';

export type GamePhase = 'title' | 'intro' | 'playing' | 'paused' | 'wasted';

export type CameraMode = 'chase' | 'hood' | 'cinematic';

export type VehicleKind = 'sports' | 'sedan' | 'suv' | 'pickup' | 'police' | 'scooter';

export type ProtagonistId = 'ahhai' | 'xiaolan';

export type RadioStationId = 'auto' | 'chill' | 'synthwave' | 'folk' | 'hiphop' | 'off';

export type PlayerToolId = 'unarmed' | 'flashlight' | 'camera' | 'lockpick_kit' | 'oyster_meal';

export type WastedReason = 'wasted' | 'busted';

export interface RemotePlayerHud {
  id: string;
  name: string;
  protagonist: ProtagonistId;
  x: number;
  z: number;
  district: string;
  inVehicle: boolean;
  vehicleName?: string;
}

export interface MpChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
}

export interface LandmarkDef {
  id: string;
  name: string;
  subtitle: string;
  x: number;
  z: number;
  color: string;
}

export interface SchoolCampusDef {
  id: string;
  name: string;
  shortName: string;
  subtitle: string;
  kind: 'junior_high' | 'elementary';
  x: number;
  z: number;
  w: number;
  d: number;
  hasTrack: boolean;
  wallColor: number;
  roofColor: number;
  accentColor: string;
}

export interface MinimapBlip {
  x: number;
  z: number;
  /** 放大顯示（例如目前進行中的任務） */
  emphasis?: boolean;
  type: 'mission' | 'police' | 'package' | 'spray' | 'gas' | 'gps' | 'story' | 'school' | 'salt' | 'player';
  color: string;
  label?: string;
}

export interface MissionState {
  active: boolean;
  id:
    | 'oyster_express'
    | 'salt_smuggler'
    | 'high_heel_stunt'
    | 'haomeili_express'
    | 'campus_courier'
    | 'beimen_salt_run'
    | 'puppet_delivery'
    | null;
  title: string;
  objective: string;
  timeLeft: number;
  targetX: number;
  targetZ: number;
  progress: number;
  total: number;
}

export interface StoryDialogue {
  speaker: string;
  role: string;
  accentColor: string;
  line: string;
  /** 依天氣替換的台詞；沒有對應天氣時退回 line */
  weatherLines?: Partial<Record<WeatherState, string>>;
}

export interface StoryState {
  chapter: number;
  totalChapters: number;
  chapterTitle: string;
  objective: string;
  targetX: number;
  targetZ: number;
  completed: boolean;
  activeDialogue: StoryDialogue | null;
}

export interface IntroState {
  shotIndex: number;
  progress: number;
  captionTitle: string;
  captionSubtitle: string;
}

export interface LockpickState {
  active: boolean;
  vehicleId: number | null;
  vehicleName: string;
  difficulty: number;
  currentPin: number;
  pinsUnlocked: boolean[];
  cursorPos: number;
  targetCenter: number;
  targetWidth: number;
  tension: number;
  lastFeedback: 'none' | 'hit' | 'miss';
}

export interface HudSnapshot {
  phase: GamePhase;
  wastedReason: WastedReason;
  platform: PlatformMode;
  timeOfDay: TimeOfDay;
  worldHour: number;
  weather: WeatherState;
  weatherLabel: string;
  renderScale: number;
  cameraMode: CameraMode;
  protagonist: ProtagonistId;
  protagonistName: string;
  skyZoomActive: boolean;
  bloomEnabled: boolean;
  activeTool: PlayerToolId;
  flashlightOn: boolean;
  radioStation: RadioStationId;
  radioLabel: string;
  cash: number;
  health: number;
  armor: number;
  wantedLevel: number;
  wantedCooldown: number;
  inVehicle: boolean;
  vehicleName: string;
  vehicleKind: VehicleKind | null;
  speedKmh: number;
  nitro: number;
  district: string;
  bgmLabel: string;
  bgmEnabled: boolean;
  nearVehiclePrompt: string | null;
  nearActionPrompt: string | null;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  camYaw: number;
  packagesFound: number;
  packagesTotal: number;
  saltBags: number;
  saltDryingActive: boolean;
  saltDryingProgress: number;
  saltDryingSecondsLeft: number;
  mission: MissionState;
  story: StoryState;
  intro: IntroState;
  lockpick: LockpickState;
  gpsTarget: { x: number; z: number; name: string } | null;
  blips: MinimapBlip[];
  toastMessage: string | null;
  isMuted: boolean;
  fps: number;
  mpConnected: boolean;
  mpClientId: string;
  mpRoom: string;
  mpPlayerName: string;
  mpPlayers: RemotePlayerHud[];
  mpChat: MpChatMessage[];
}

export interface MobileInputState {
  steerX: number;
  moveY: number;
  throttle: boolean;
  brake: boolean;
  handbrake: boolean;
  nitro: boolean;
  jump: boolean;
}
