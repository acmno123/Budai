import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import {
  CameraMode,
  GamePhase,
  HudSnapshot,
  IntroState,
  LockpickState,
  MinimapBlip,
  MissionState,
  MobileInputState,
  MpChatMessage,
  PlatformMode,
  PlayerToolId,
  ProtagonistId,
  RadioStationId,
  RemotePlayerHud,
  StoryDialogue,
  StoryState,
  TimeOfDay,
  WeatherState,
  VehicleKind,
  WastedReason,
} from '../types/game';
import { BgmZone, GameAudio, RADIO_STATION_LABELS } from './audio';
import {
  buildBudaiWorld,
  BUDAI_SCHOOL_CAMPUSES,
  ROAD_AVENUES_X,
  WORLD_BOUNDS,
  WorldRefs,
} from './budaiWorld';
import {
  applyHumanPose,
  createPlayerNameplate,
  createProtagonistMesh,
  createRealisticHumanMesh,
  createVehicleMesh,
  HumanVisual,
  populateVehicleWithNpcCrew,
  VehicleVisual,
} from './models';
import {
  createCoastalEnvTexture,
  createContactShadowTexture,
  createSmokeParticleTexture,
} from './textures';
import {
  RainSystem,
  SkyFrame,
  WEATHER_LABEL,
  WeatherDirector,
  createSkyFrame,
  hourForPreset,
  presetForHour,
  sampleSky,
} from './skyCycle';

const BudaiCoastalShader = {
  uniforms: {
    tDiffuse: { value: null },
    uContrast: { value: 1.07 },
    uSaturation: { value: 1.12 },
    uWarmth: { value: 0.05 },
    uVignette: { value: 0.42 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uWarmth;
    uniform float uVignette;
    varying vec2 vUv;

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb;
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);
      col = (col - 0.5) * uContrast + 0.5;
      // Subtle GTA 6 Vice/Coastal warm golden highlights + cool shadow split
      vec3 warmHighlight = vec3(1.0 + uWarmth, 1.0 + uWarmth * 0.35, 1.0 - uWarmth * 0.65);
      vec3 coolShadow = vec3(0.96, 0.99, 1.04);
      col *= mix(coolShadow, warmHighlight, smoothstep(0.18, 0.82, luma));
      vec2 uv = (vUv - 0.5) * 2.0;
      float dist = dot(uv, uv);
      col *= 1.0 - dist * uVignette * 0.42;
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), tex.a);
    }
  `,
};

interface VehicleEntity {
  id: number;
  kind: VehicleKind;
  name: string;
  colorHex: number;
  visual: VehicleVisual;
  x: number;
  y: number;
  z: number;
  vy: number;
  yaw: number;
  speed: number;
  steerAngle: number;
  maxSpeed: number;
  accel: number;
  turnSpeed: number;
  radius: number;
  isPolice: boolean;
  aiAxis: 'x' | 'z';
  aiDir: 1 | -1;
  aiLaneCoord: number;
  aiBaseRoute: number;
  occupiedByPlayer: boolean;
  driverRemoved: boolean;
  isParkedLocked?: boolean;
  tierRank: 0 | 1 | 2;
  flashTimer: number;
}

interface RemoteMpStatePacket {
  id: string;
  name: string;
  protagonist: ProtagonistId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  inVehicle: boolean;
  vehicleKind: VehicleKind | null;
  vehicleColor: number;
  vehicleName: string;
  animState: 'idle' | 'walk' | 'run' | 'drive_car' | 'drive_scooter';
  district: string;
  flashlightOn?: boolean;
}

interface RemoteMpVisual {
  state: RemoteMpStatePacket;
  root: THREE.Group;
  humanVisual: HumanVisual;
  vehicleVisual: VehicleVisual | null;
  vehicleKind: VehicleKind | null;
  vehicleColor: number;
  nameplate: THREE.Sprite;
  renderX: number;
  renderY: number;
  renderZ: number;
  renderYaw: number;
  animTime: number;
}

interface NpcPedestrian {
  visual: HumanVisual;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  t: number;
  dir: 1 | -1;
  speed: number;
  animTime: number;
  tierRank: 0 | 1 | 2;
  isStudent?: boolean;
  isRunning?: boolean;
}

interface StoryChapterDef {
  chapter: number;
  title: string;
  objective: string;
  targetX: number;
  targetZ: number;
  triggerRadius: number;
  reward: number;
  wantedGain: number;
  clearWantedOnComplete?: boolean;
  dialogue: StoryDialogue;
}

const BUDAI_STORY_CHAPTERS: StoryChapterDef[] = [
  {
    chapter: 1,
    title: '第 1 章：港灣暗流',
    objective: '駕車跨越布新橋，前往「高跟鞋教堂海景公園」北側與線人會合',
    targetX: -220,
    targetZ: -162,
    triggerRadius: 11,
    reward: 1800,
    wantedGain: 0,
    dialogue: {
      speaker: '小嵐 Xiao-Lan',
      role: '搭檔通訊',
      accentColor: '#fb7185',
      line: '阿海，漁會加密帳冊被扣在高跟鞋教堂北側。馬上發動車子過布新橋，別讓港口巡邏隊搶先！',
      weatherLines: {
        clear: '阿海，今天海面平靜，漁會帳冊還在高跟鞋教堂北側。過布新橋時看好港口巡邏船，別讓他們搶先！',
        rain: '阿海，路面都是水，漁會帳冊還在高跟鞋教堂北側。過布新橋慢一點，雨刷開著，港口巡邏隊也在雨裡找我們！',
        storm: '阿海！暴雨加雷電，布新橋面全是積水，帳冊先別急，等我確認巡邏隊位置再動！',
      },
    },
  },
  {
    chapter: 2,
    title: '第 2 章：蚵市香火',
    objective: '返回布袋市區「嘉應廟牌樓廣場」找廟前線人取得第二份密鑰',
    targetX: 58,
    targetZ: 12,
    triggerRadius: 10,
    reward: 2000,
    wantedGain: 0,
    dialogue: {
      speaker: '阿海 Ah-Hai',
      role: '行動主導',
      accentColor: '#38bdf8',
      line: '線人把一半金鑰寄放在嘉應廟旁攤位。沿中山路切進市區拿鑰匙，順便避開港警視線。',
      weatherLines: {
        clear: '線人把金鑰寄在嘉應廟旁的攤位，今天攤子擺得滿滿的，人多正好混進去。沿中山路走，別太顯眼。',
        rain: '線人把金鑰寄在嘉應廟旁的攤位，雨一下攤販都收了，巷子裡反而沒什麼人。沿中山路走，小心地上的水。',
        storm: '暴雨把嘉應廟前的攤子都吹倒了，線人說鑰匙還在，但你要貼著屋簷走，別被風颳進港口！',
      },
    },
  },
  {
    chapter: 3,
    title: '第 3 章：鐘聲暗號',
    objective: '前往「布袋國小」大門前校道，回收教師聯絡人留下的學區地圖',
    targetX: 102,
    targetZ: 51,
    triggerRadius: 10,
    reward: 2200,
    wantedGain: 0,
    dialogue: {
      speaker: '小嵐 Xiao-Lan',
      role: '搭檔通訊',
      accentColor: '#fb7185',
      line: '聯絡人把布袋海岸密道的備份放到布袋國小門前了，放學鐘聲剛響，過去拿了趕緊往北走！',
    },
  },
  {
    chapter: 4,
    title: '第 4 章：洲南白金',
    objective: '衝往「洲南鹽場結晶池」奪回藏在鹽堆中的交易硬碟',
    targetX: 112,
    targetZ: -348,
    triggerRadius: 11,
    reward: 2800,
    wantedGain: 1,
    dialogue: {
      speaker: '阿海 Ah-Hai',
      role: '行動主導',
      accentColor: '#38bdf8',
      line: '硬碟就在洲南鹽場鹽山之間！警方已經察覺異動，拿完立刻準備撤回市區！',
    },
  },
  {
    chapter: 5,
    title: '第 5 章：塗裝洗牌',
    objective: '全速駛入「布袋塗裝修車廠」更換車色，洗掉警方追蹤',
    targetX: 58,
    targetZ: 120,
    triggerRadius: 8,
    reward: 2500,
    wantedGain: 0,
    clearWantedOnComplete: true,
    dialogue: {
      speaker: '小嵐 Xiao-Lan',
      role: '搭檔通訊',
      accentColor: '#fb7185',
      line: '警車緊咬著不放！直接開進太平路旁的塗裝修車廠重新噴漆，馬上就能消除追蹤訊號！',
      weatherLines: {
        clear: '警車還緊咬著不放！直接開進太平路旁的塗裝修車廠重新噴漆，馬上就能消除追蹤訊號！',
        rain: '警車還在後面！雨水會沖掉車身的泥痕，也會讓他們看不清楚。直接開進太平路旁的塗裝修車廠，趁現在噴漆！',
      },
    },
  },
  {
    chapter: 6,
    title: '第 6 章：西濱狂飆',
    objective: '從交流道駛上「台61線西濱高架橋」北段追蹤載貨車隊',
    targetX: 520,
    targetZ: -480,
    triggerRadius: 15,
    reward: 3200,
    wantedGain: 0,
    dialogue: {
      speaker: '阿海 Ah-Hai',
      role: '行動主導',
      accentColor: '#38bdf8',
      line: '車身煥然一新！上 172 匝道直衝台61線高架橋，這條 3.9 公里西濱直線正是我們的賽道！',
    },
  },
  {
    chapter: 7,
    title: '第 7 章：過溝建德',
    objective: '下過溝交流道前往「過溝建德宮」前廣場攔截北岸走私接頭人',
    targetX: 58,
    targetZ: -1382,
    triggerRadius: 12,
    reward: 3500,
    wantedGain: 1,
    dialogue: {
      speaker: '小嵐 Xiao-Lan',
      role: '搭檔通訊',
      accentColor: '#fb7185',
      line: '對方車隊從過溝建德宮方向切出去了，趕在廟埕集結前攔下他們的副手！',
    },
  },
  {
    chapter: 8,
    title: '第 8 章：風車海岸',
    objective: '沿北岸防汛道路衝往「北布袋風力發電群」截取衛星訊號',
    targetX: 180,
    targetZ: -1700,
    triggerRadius: 14,
    reward: 3800,
    wantedGain: 0,
    dialogue: {
      speaker: '阿海 Ah-Hai',
      role: '行動主導',
      accentColor: '#38bdf8',
      line: '過溝國小、過溝國中北側就是大風車海堤，海風強到快吹翻車頂——把轉發器架設起來！',
      weatherLines: {
        clear: '晴天的海堤風很大，但視野很好。過溝國小、過溝國中北側就是大風車海堤，把轉發器架起來！',
        rain: '下雨的海堤又濕又滑，風車葉片轉得很響。過溝國小、過溝國中北側的轉發器要快點架，別在堤上久留！',
        storm: '暴風雨中的風車海堤根本站不穩！轉發器架好就撤，別逞強，我在北側路口等你。',
      },
    },
  },
  {
    chapter: 9,
    title: '第 9 章：新塭魚韻',
    objective: '趕往「新塭水產集貨中心」與新塭國小東側清查偽造貨櫃單',
    targetX: 224,
    targetZ: -1382,
    triggerRadius: 12,
    reward: 4000,
    wantedGain: 1,
    dialogue: {
      speaker: '小嵐 Xiao-Lan',
      role: '搭檔通訊',
      accentColor: '#fb7185',
      line: '貨單源頭指向新塭養殖集貨中心，我們就在過溝隔壁，趕快過去截圖存證！',
    },
  },
  {
    chapter: 10,
    title: '第 10 章：東港大寮',
    objective: '沿台17線與 172 縣道切入「大寮振寮聚落」避開路檢並會合',
    targetX: 860,
    targetZ: 16,
    triggerRadius: 14,
    reward: 4200,
    wantedGain: 0,
    dialogue: {
      speaker: '阿海 Ah-Hai',
      role: '行動主導',
      accentColor: '#38bdf8',
      line: '省道設了臨檢，切往大寮農漁聚落與貴林國小之間的稻田小路，警察追不上來！',
    },
  },
  {
    chapter: 11,
    title: '第 11 章：景山田野',
    objective: '前往布袋最東端「景山國小」前農路領取關鍵航運密碼',
    targetX: 1220,
    targetZ: -240,
    triggerRadius: 14,
    reward: 4500,
    wantedGain: 0,
    dialogue: {
      speaker: '小嵐 Xiao-Lan',
      role: '搭檔通訊',
      accentColor: '#fb7185',
      line: '老船長退休後住在景山國小附近，他手里有所有外港暗哨的無線電頻率！',
    },
  },
  {
    chapter: 12,
    title: '第 12 章：龍江海堤',
    objective: '折返西岸衝上「龍江海堤景觀公路」攔截南下接駁車隊',
    targetX: -125,
    targetZ: 660,
    triggerRadius: 14,
    reward: 4800,
    wantedGain: 1,
    dialogue: {
      speaker: '阿海 Ah-Hai',
      role: '行動主導',
      accentColor: '#38bdf8',
      line: '船隊已經南下龍江漁村外海！沿著海堤消波塊旁一路南飆，別讓海巡和敵方先碰頭！',
    },
  },
  {
    chapter: 13,
    title: '第 13 章：新岑守護',
    objective: '高速通過「新岑國小」南堤入口，切斷對方的陸路接應線',
    targetX: -68,
    targetZ: 1082,
    triggerRadius: 12,
    reward: 5000,
    wantedGain: 1,
    dialogue: {
      speaker: '小嵐 Xiao-Lan',
      role: '搭檔通訊',
      accentColor: '#fb7185',
      line: '新岑國小門口發現接駁休旅車蹤跡，壓過去逼停他們的車隊！',
    },
  },
  {
    chapter: 14,
    title: '第 14 章：好美里密碼',
    objective: '衝抵「好美里 3D 彩繪村廣場」解密最終碼頭與潮汐座標',
    targetX: -24,
    targetZ: 1180,
    triggerRadius: 12,
    reward: 6000,
    wantedGain: 1,
    dialogue: {
      speaker: '阿海 Ah-Hai',
      role: '行動主導',
      accentColor: '#38bdf8',
      line: '就差最後一步！在好美里彩繪村與太聖宮前解密，馬上就能鎖定商港主船的位置！',
    },
  },
  {
    chapter: 15,
    title: '第 15 章：長堤終局決戰',
    objective: '全速衝入「布袋商港 784m 長堤外防波堤燈塔」攔截接應渡輪！',
    targetX: -760,
    targetZ: 162,
    triggerRadius: 15,
    reward: 12000,
    wantedGain: 2,
    clearWantedOnComplete: true,
    dialogue: {
      speaker: '小嵐 Xiao-Lan',
      role: '布袋終章',
      accentColor: '#fb7185',
      line: '商港長堤的客貨渡輪正在鳴笛準備離岸！踩死油門加氮氣衝向長堤燈塔，拿下渡輪線索後立刻南下追擊台南北門！',
    },
  },
  {
    chapter: 16,
    title: '第 16 章：跨海赴北門',
    objective: '沿台61線南下北門交流道或跨越台17線五王大橋，前往台南「南鯤鯓代天府」廟埕',
    targetX: 315,
    targetZ: 2562,
    triggerRadius: 15,
    reward: 6500,
    wantedGain: 0,
    dialogue: {
      speaker: '阿海 Ah-Hai',
      role: '跨縣追擊',
      accentColor: '#38bdf8',
      line: '幕後金主連夜沿西濱撤進台南北門！開上台61線一路往南切出八掌溪出海口，在南鯤鯓代天府前攔下接頭人！',
    },
  },
  {
    chapter: 17,
    title: '第 17 章：水晶映夕照',
    objective: '穿越北門遊客中心前往「北門水晶教堂」湖畔廣場，奪取加密海防發報器',
    targetX: -36,
    targetZ: 2708,
    triggerRadius: 13,
    reward: 7500,
    wantedGain: 1,
    dialogue: {
      speaker: '小嵐 Xiao-Lan',
      role: '搭檔通訊',
      accentColor: '#fb7185',
      line: '對方把最後一台海上加密中繼站藏在北門水晶教堂水岸！拿到就沿濱海路往南衝進井仔腳！',
    },
  },
  {
    chapter: 18,
    title: '第 18 章：井仔腳黃金海鹽',
    objective: '衝抵台南北門最南端「井仔腳瓦盤鹽田」，收網最後的走私貨倉！',
    targetX: -38,
    targetZ: 2985,
    triggerRadius: 15,
    reward: 15000,
    wantedGain: 0,
    clearWantedOnComplete: true,
    dialogue: {
      speaker: '阿海 & 小嵐',
      role: '南瀛終極收網',
      accentColor: '#34d399',
      line: '日落灑在井仔腳瓦盤鹽田的七彩鹽堆上——只要奪下這座鹽倉，整個嘉南西濱從布袋到北門徹底洗牌！',
    },
  },
];

interface Particle {
  mesh: THREE.Sprite;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scaleStart: number;
  scaleEnd: number;
}

// 真實 1 分鐘 = 遊戲 1 小時（約 24 分鐘一天）
const DAY_HOURS_PER_SEC = 1 / 60;
// 自適應解析度下限：畫質幾乎無感，但能保住 60FPS
const MIN_RENDER_SCALE = 0.7;
// 目標畫面間隔：固定 60FPS 節奏（高刷新螢幕會略過多餘的幀）
const FRAME_INTERVAL_MS = 1000 / 60;
// 切換時段時，時間以每秒 3 小時的速度平滑推進（不會瞬間跳變）
const HOUR_TWEEN_RATE = 3;
// 環境反射淡出／淡入各需要的秒數
const ENV_FADE_SEC = 1.2;
const WEATHER_ORDER: WeatherState[] = ['clear', 'cloudy', 'rain', 'storm'];
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class BudaiEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;

  private isSoftwareGl: boolean;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private pmremGenerator!: THREE.PMREMGenerator;
  private currentEnvMap: THREE.Texture | null = null;
  private skyDome!: THREE.Mesh;
  private skyDomeMat!: THREE.MeshBasicMaterial;
  private currentSkyTex: THREE.Texture | null = null;

  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private vignettePass: ShaderPass | null = null;

  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private interiorLight!: THREE.PointLight;
  private flashlight!: THREE.SpotLight;
  private flashlightTarget!: THREE.Object3D;
  private world!: WorldRefs;
  private audio = new GameAudio();

  private playerVisuals!: Record<ProtagonistId, HumanVisual>;
  private activeProtagonist: ProtagonistId = 'ahhai';
  private protagonistSavedPos: Record<ProtagonistId, { x: number; y: number; z: number; yaw: number }> = {
    ahhai: { x: -92, y: 0, z: 16, yaw: Math.PI },
    xiaolan: { x: -220, y: 0, z: -162, yaw: 0.4 },
  };
  private vehicles: VehicleEntity[] = [];
  private pedestrians: NpcPedestrian[] = [];
  private particles: Particle[] = [];
  private contactShadowTex!: THREE.CanvasTexture;
  private smokeTex!: THREE.CanvasTexture;
  private missionWaypointMesh!: THREE.Mesh;
  private gpsWaypointMesh!: THREE.Mesh;
  private storyWaypointMesh!: THREE.Mesh;

  // Game State
  private phase: GamePhase = 'title';
  private wastedReason: WastedReason = 'wasted';
  private wastedSlowMoTimer = 0;
  private policeBustTimer = 0;
  private platform: PlatformMode;
  private bloomEnabled = false;
  private timeOfDay: TimeOfDay = 'sunset';
  private worldHour = 18;
  private skyFrame: SkyFrame = createSkyFrame();
  private weather = new WeatherDirector();
  private rain!: RainSystem;
  private envBucket: TimeOfDay | null = null;
  private envCooldown = 0;
  // 環境反射淡入淡出：時段切換時先淡出舊反射，換貼圖後再淡入，避免瞬間跳變
  private envFade = 1;
  private envFadeDir: -1 | 0 | 1 = 0;
  private pendingBucket: TimeOfDay | null = null;
  private currentEnvRT: THREE.WebGLRenderTarget | null = null;
  private renderScale = 1;
  private lowFpsWindows = 0;
  private lastFrameStampMs = 0;
  private wading = false;
  private hourTarget: number | null = null;
  private signalTime = 0;
  private highFpsWindows = 0;
  private cameraMode: CameraMode = 'chase';
  private activeTool: PlayerToolId = 'unarmed';
  private flashlightOn = false;
  private cameraFlashTimer = 0;

  // Sky-Zoom Protagonist Switch Transition
  private skyZoomTimer = 0;
  private readonly skyZoomDuration = 1.35;
  private skyZoomFrom = new THREE.Vector3();
  private skyZoomTo = new THREE.Vector3();

  private cash = 1200;
  private health = 100;
  private armor = 50;
  private wantedLevel = 0;
  private wantedCooldown = 0;
  private nitro = 100;
  private packagesFound = 0;
  private saltBags = 0;
  private saltDryingActive = false;
  private saltDryingElapsed = 0;
  private readonly saltDryingDuration = 10;

  // Player On-Foot State (Start right outside 布袋觀光魚市 & 布新橋!)
  private playerX = -92;
  private playerY = 0;
  private playerZ = 16;
  private playerVy = 0;
  private playerYaw = Math.PI;
  private walkAnimTime = 0;
  private lastAnimState: 'idle' | 'walk' | 'run' | 'drive_car' | 'drive_scooter' = 'idle';
  private currentVehicle: VehicleEntity | null = null;
  private airborneTime = 0;
  private interiorActionCooldown = 0;

  // Real Multiplayer (/mp WebSocket) State
  private mpWs: WebSocket | null = null;
  private mpConnected = false;
  private mpClientId = '';
  private mpRoom = 'budai-main';
  private mpPlayerName = `海岸車手${Math.floor(100 + Math.random() * 899)}`;
  private mpSendAccum = 0;
  private mpReconnectTimer: number | null = null;
  private mpChat: MpChatMessage[] = [];
  private remotePlayers = new Map<string, RemoteMpVisual>();

  // Story & Intro Cutscene State
  private introElapsed = 0;
  private readonly introDuration = 12.0;
  private introShotIndex = 0;
  private introCaptionTitle = '嘉義縣布袋鎮 · BUDAI COAST';
  private introCaptionSubtitle = '台灣海峽黃金夕陽下，港口與鹽田背後的暗流正在翻湧';
  private storyChapterIndex = 0;
  private storyCompleted = false;
  private activeDialogue: StoryDialogue | null = null;
  private dialogueTimer = 0;

  // Mission & GPS State
  private gpsTarget: { x: number; z: number; name: string } | null = null;
  private mission: MissionState = {
    active: false,
    id: null,
    title: '',
    objective: '',
    timeLeft: 0,
    targetX: 0,
    targetZ: 0,
    progress: 0,
    total: 0,
  };
  private saltTargets: Array<[number, number]> = [
    [92, -355],
    [142, -320],
    [72, -405],
    [210, -395],
  ];
  private campusTargets: Array<[number, number, string]> = [
    [130, 51, '布袋國小'],
    [130, 208, '布袋國中'],
    [130, -1610, '過溝國中'],
    [224, 1250, '好美國小'],
  ];

  // 布袋戲偶急送：從海港戲偶社出發，依序送到嘉應廟、郵局與布袋國小
  private puppetTargets: Array<[number, number, string]> = [
    [58, 12, '布袋嘉應廟牌樓廣場'],
    [-6, 204, '布袋郵局 · 鎮民廣場'],
    [130, 51, '布袋國小校門'],
  ];

  // Camera & Feel
  private camPos = new THREE.Vector3(-110, 14, 34);
  private camLook = new THREE.Vector3(-92, 1.5, 16);
  private freeCamYaw = Math.PI;
  private camYawOffset = 0;
  private camPitchOffset = 0.26;
  private lastCamFov = 60;
  private isDraggingCam = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private shakeIntensity = 0;
  private hitstopTimer = 0;
  private toastMessage: string | null = null;
  private toastTimer = 0;
  private titlePanTime = 0;
  private policeSpawnTimer = 0;
  private sprayCooldown = 0;
  private fuelCooldown = 0;
  private lockpickHoldDir: -1 | 0 | 1 = 0;
  private lockpick: LockpickState = {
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
  };

  private get playerVisual(): HumanVisual {
    return this.playerVisuals[this.activeProtagonist];
  }

  // Input State
  private heldKeys = new Set<string>();
  private justPressed = new Set<string>();
  private mobileInput: MobileInputState = {
    steerX: 0,
    moveY: 0,
    throttle: false,
    brake: false,
    handbrake: false,
    nitro: false,
    jump: false,
  };

  // Loop & Timing + 60FPS Governor
  private clock = new THREE.Clock();
  private frameId = 0;
  private hudSyncAccum = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private visRangeScale = 1.0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    initialPlatform: PlatformMode,
    onHudUpdate: (snapshot: HudSnapshot) => void
  ) {
    this.container = container;
    this.platform = initialPlatform;
    this.onHudUpdate = onHudUpdate;
    this.isSoftwareGl = detectSoftwareGl();

    this.initScene();
    this.bindEvents();
    this.applyTimeOfDay(this.timeOfDay);
    this.applyPlatformProfile(this.platform);
    this.pushHudSnapshot();
    this.startLoop();
  }

  private initScene(): void {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.setSize(width, height);
    const pxRatio =
      this.platform === 'desktop' ? 1.5 : this.platform === 'tablet' ? 1.25 : 1.05;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, pxRatio)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xc98468, 0.00082);
    this.rain = new RainSystem(this.platform === 'desktop' ? 1400 : 700);
    this.scene.add(this.rain.object);
    this.camera = new THREE.PerspectiveCamera(60, width / height, 0.65, 4800);

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremGenerator.compileEquirectangularShader();

    // Atmospheric Coastal Sky Dome (realistic horizon gradient + sun glow across 4km coast)
    this.skyDomeMat = new THREE.MeshBasicMaterial({
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
      transparent: true,
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(4300, 32, 16), this.skyDomeMat);
    this.scene.add(this.skyDome);

    // Outdoor Sunlight + Sky/Ground Hemisphere + Pooled Warm Interior Light + Flashlight
    this.hemiLight = new THREE.HemisphereLight(0x9ac8eb, 0x3b352c, 0.78);
    this.scene.add(this.hemiLight);

    this.interiorLight = new THREE.PointLight(0xffdca8, 0, 28, 1.3);
    this.scene.add(this.interiorLight);

    this.flashlight = new THREE.SpotLight(0xfff7e2, 0, 48, Math.PI / 5.2, 0.45, 1.3);
    this.flashlightTarget = new THREE.Object3D();
    this.scene.add(this.flashlight);
    this.scene.add(this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    this.sunLight = new THREE.DirectionalLight(0xffb56b, 2.0);
    this.sunLight.position.set(-140, 48, 80);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width =
      this.platform === 'desktop' ? 1536 : this.platform === 'tablet' ? 1024 : 512;
    this.sunLight.shadow.mapSize.height =
      this.platform === 'desktop' ? 1536 : this.platform === 'tablet' ? 1024 : 512;
    const d = this.platform === 'desktop' ? 72 : this.platform === 'tablet' ? 54 : 32;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 360;
    this.sunLight.shadow.radius = 2.0;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.022;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.contactShadowTex = createContactShadowTexture();
    this.smokeTex = createSmokeParticleTexture();

    this.world = buildBudaiWorld(
      this.scene,
      maxAniso,
      this.isSoftwareGl,
      this.platform === 'mobile'
    );

    this.playerVisuals = {
      ahhai: createProtagonistMesh('ahhai', this.contactShadowTex),
      xiaolan: createProtagonistMesh('xiaolan', this.contactShadowTex),
    };
    this.playerVisuals.ahhai.root.position.set(this.playerX, 0, this.playerZ);
    this.playerVisuals.xiaolan.root.position.set(
      this.protagonistSavedPos.xiaolan.x,
      0,
      this.protagonistSavedPos.xiaolan.z
    );
    this.playerVisuals.xiaolan.root.visible = true;
    this.scene.add(this.playerVisuals.ahhai.root);
    this.scene.add(this.playerVisuals.xiaolan.root);

    this.missionWaypointMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 2.6, 28, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.missionWaypointMesh.visible = false;
    this.scene.add(this.missionWaypointMesh);

    this.gpsWaypointMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(2.2, 2.2, 32, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.gpsWaypointMesh.visible = false;
    this.scene.add(this.gpsWaypointMesh);

    this.storyWaypointMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(3.1, 3.1, 38, 22, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xf43f5e,
        transparent: true,
        opacity: 0.38,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.storyWaypointMesh.visible = false;
    this.scene.add(this.storyWaypointMesh);

    this.spawnInitialVehicles();
    this.spawnSidewalkPedestrians();
  }

  private setupPostProcessing(width: number, height: number): void {
    this.composer?.dispose();
    if (this.isSoftwareGl || this.platform !== 'desktop' || !this.bloomEnabled) {
      this.composer = null;
      this.bloomPass = null;
      this.vignettePass = null;
      return;
    }

    const renderTarget = new THREE.WebGLRenderTarget(width, height, {
      samples: 2,
      type: THREE.HalfFloatType,
    });
    const composer = new EffectComposer(this.renderer, renderTarget);
    composer.addPass(new RenderPass(this.scene, this.camera));

    // High threshold (0.95) ensures ONLY bright lights & sun speculars bloom—never walls or roads!
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.24,
      0.4,
      0.95
    );
    composer.addPass(bloom);

    const coastalPass = new ShaderPass(BudaiCoastalShader);
    composer.addPass(coastalPass);

    composer.addPass(new OutputPass());

    this.composer = composer;
    this.bloomPass = bloom;
    this.vignettePass = coastalPass;
  }

  private spawnInitialVehicles(): void {
    const starterList: Array<{
      kind: VehicleKind;
      name: string;
      color: number;
      x: number;
      z: number;
      yaw: number;
    }> = [
      { kind: 'sports', name: '布袋黑金 GT 跑車', color: 0x111827, x: -96, z: 12, yaw: Math.PI },
      { kind: 'pickup', name: '鮮蚵海港貨卡', color: 0x0284c7, x: -84, z: 22, yaw: 0 },
      { kind: 'suv', name: '海濱休旅旅居 SUV', color: 0x15803d, x: -78, z: 26, yaw: Math.PI / 2 },
      { kind: 'scooter', name: '台式白牌 125 機車', color: 0xdc2626, x: -80, z: 12, yaw: Math.PI / 2 },
      { kind: 'sedan', name: '高跟鞋海景房車', color: 0xdbe2ea, x: -175, z: -160, yaw: Math.PI / 2 },
      { kind: 'sports', name: '台61線西濱超跑', color: 0xea580c, x: 468, z: 118, yaw: Math.PI },
      { kind: 'pickup', name: '商港貨櫃運輸車', color: 0x0369a1, x: -460, z: 156, yaw: Math.PI / 2 },
      { kind: 'sedan', name: '洲南鹽場巡禮車', color: 0xf8fafc, x: 68, z: -240, yaw: Math.PI / 2 },
      { kind: 'sports', name: '過溝漁村跑車', color: 0xb91c1c, x: 58, z: -1360, yaw: Math.PI / 2 },
      { kind: 'suv', name: '大寮農漁越野 SUV', color: 0x4d7c0f, x: 860, z: 16, yaw: -Math.PI / 2 },
      { kind: 'scooter', name: '龍江海堤機車', color: 0x0d9488, x: 24, z: 660, yaw: 0 },
      { kind: 'suv', name: '好美里彩繪村休旅 SUV', color: 0x0284c7, x: -24, z: 1180, yaw: Math.PI / 2 },
      { kind: 'sports', name: '西岸海堤海岸雙門跑車', color: 0x0284c7, x: -125, z: 660, yaw: 0 },
      { kind: 'scooter', name: '北堤風電巡檢機車', color: 0xf59e0b, x: 168, z: -1700, yaw: Math.PI / 2 },
      { kind: 'sports', name: '五王大橋海岸跑車', color: 0x0ea5e9, x: 168, z: 2480, yaw: 0 },
      { kind: 'sedan', name: '南鯤鯓參香禮車', color: 0xb91c1c, x: 300, z: 2500, yaw: -Math.PI / 2 },
      { kind: 'pickup', name: '井仔腳鹽田海鹽貨卡', color: 0xf8fafc, x: -38, z: 2900, yaw: Math.PI / 2 },
    ];

    let idCounter = 1;
    starterList.forEach((s) => {
      const visual = createVehicleMesh(s.kind, s.color, this.contactShadowTex, this.isSoftwareGl);
      const yHint = s.x >= 505 && s.x <= 535 ? 11.5 : 0;
      const y = this.world.groundHeightAt(s.x, s.z, yHint);
      visual.root.position.set(s.x, y, s.z);
      visual.root.rotation.y = s.yaw;
      this.scene.add(visual.root);

      const specs = this.getSpecsForKind(s.kind);
      this.vehicles.push({
        id: idCounter++,
        kind: s.kind,
        name: s.name,
        colorHex: s.color,
        visual,
        x: s.x,
        y,
        z: s.z,
        vy: 0,
        yaw: s.yaw,
        speed: 0,
        steerAngle: 0,
        ...specs,
        isPolice: false,
        aiAxis: 'z',
        aiDir: 1,
        aiLaneCoord: s.x,
        aiBaseRoute: s.x,
        occupiedByPlayer: false,
        driverRemoved: true,
        tierRank: 0,
        flashTimer: 0,
      });
    });

    // Dense Two-Way Oncoming NPC Traffic (54 vehicles across Budai & Tainan Beimen!)
    const npcColors = [
      0xb91c1c, 0x0369a1, 0xd97706, 0x15803d, 0xdbe2ea, 0x475569, 0x0f766e, 0xe11d48, 0xf59e0b,
    ];
    const npcKinds: VehicleKind[] = ['sedan', 'suv', 'pickup', 'scooter', 'sedan', 'sports', 'suv', 'scooter'];
    const zRoutes = [-104, -38, 24, 92, 168, 280, 468, 520];
    const xRoutes = [-1360, -240, -160, -90, 16, 86, 156, 260, 660, 1180, 2480, 2680, 2900];

    for (let i = 0; i < 54; i++) {
      const kind = npcKinds[i % npcKinds.length];
      const axis: 'x' | 'z' = i % 2 === 0 ? 'z' : 'x';
      // Alternate oncoming directions evenly!
      const dir: 1 | -1 = Math.floor(i / 2) % 2 === 0 ? 1 : -1;
      const baseRoute = axis === 'z' ? zRoutes[i % zRoutes.length] : xRoutes[i % xRoutes.length];
      const laneOffset = baseRoute === 520 ? (dir > 0 ? 6.5 : -6.5) : dir > 0 ? 3.2 : -3.2;
      const laneCoord = axis === 'z' ? baseRoute + laneOffset : baseRoute - laneOffset;

      const x =
        axis === 'z'
          ? laneCoord
          : baseRoute >= 2480
            ? -90 + ((i * 113) % 880)
            : baseRoute === 156
              ? -780 + ((i * 197) % 1200)
              : -60 + ((i * 73) % 500);
      const z =
        axis === 'z'
          ? baseRoute === 520
            ? -1820 + ((i * 257) % 4960)
            : baseRoute === 168
              ? -1500 + ((i * 251) % 4520)
              : baseRoute === -104
                ? -240 + ((i * 89) % 480)
                : baseRoute === -38
                  ? -240 + ((i * 79) % 580)
                  : baseRoute === 92
                    ? -460 + ((i * 97) % 840)
                    : baseRoute === 24
                      ? -460 + ((i * 131) % 1740)
                      : -1500 + ((i * 227) % 2760)
          : laneCoord;
      const yaw = axis === 'z' ? (dir > 0 ? 0 : Math.PI) : dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      const y = this.world.groundHeightAt(x, z, baseRoute === 520 ? 11.5 : 0);

      const visual = createVehicleMesh(
        kind,
        npcColors[i % npcColors.length],
        this.contactShadowTex,
        this.isSoftwareGl
      );
      populateVehicleWithNpcCrew(visual, kind, false, i + 7);
      visual.root.position.set(x, y, z);
      visual.root.rotation.y = yaw;
      this.scene.add(visual.root);

      const tierRank: 0 | 1 | 2 = i < 28 ? 0 : i < 42 ? 1 : 2;
      const specs = this.getSpecsForKind(kind);
      this.vehicles.push({
        id: idCounter++,
        kind,
        name:
          kind === 'scooter'
            ? '布袋街頭機車'
            : kind === 'pickup'
              ? '海港漁業貨卡'
              : kind === 'suv'
                ? '海濱休旅 SUV'
                : kind === 'sports'
                  ? '西濱快速跑車'
                  : '布袋鎮市區房車',
        colorHex: npcColors[i % npcColors.length],
        visual,
        x,
        y,
        z,
        vy: 0,
        yaw,
        speed: baseRoute === 520 ? 24 : 11 + (i % 5) * 2.1,
        steerAngle: 0,
        ...specs,
        isPolice: false,
        aiAxis: axis,
        aiDir: dir,
        aiLaneCoord: laneCoord,
        aiBaseRoute: baseRoute,
        occupiedByPlayer: false,
        driverRemoved: false,
        tierRank,
        flashTimer: 0,
      });
    }

    // 22 Roadside Parked Locked Cars neatly aligned in white parking bays (stealable via Lockpick or Smash Window)
    const baySpots: Array<[number, number, number, VehicleKind, string, number]> = [
      [-64, 10.6, Math.PI / 2, 'sedan', '路邊上鎖房車 (魚市中山路)', 0x334155],
      [-46, 10.6, Math.PI / 2, 'suv', '路邊上鎖休旅車 (中山路)', 0x0f766e],
      [-22, 10.6, Math.PI / 2, 'sports', '路邊上鎖雙門跑車 (中山路)', 0xb91c1c],
      [42, 10.6, Math.PI / 2, 'pickup', '路邊上鎖貨卡 (嘉應廟前)', 0x0369a1],
      [76, 10.6, Math.PI / 2, 'sedan', '路邊上鎖銀色轎車 (市區東段)', 0xdbe2ea],
      [130, 10.6, Math.PI / 2, 'suv', '路邊上鎖休旅 (布袋國小旁)', 0x1d4ed8],
      [42, 91.2, Math.PI / 2, 'sedan', '路邊上鎖房車 (太平路)', 0x475569],
      [82, 91.2, Math.PI / 2, 'sports', '路邊上鎖橘色超跑 (修車廠旁)', 0xea580c],
      [-162, -154.6, Math.PI / 2, 'suv', '路邊上鎖休旅 (高跟鞋公園)', 0x15803d],
      [-196, -154.6, Math.PI / 2, 'sports', '路邊上鎖海岸 GT (海景園區)', 0xf59e0b],
      [-330, 150.6, Math.PI / 2, 'pickup', '路邊上鎖商港貨卡 (布袋商港)', 0x0284c7],
      [-420, 150.6, Math.PI / 2, 'sedan', '路邊上鎖商港轎車 (旅運中心)', 0x1e293b],
      [-32.6, 42, 0, 'scooter', '路邊上鎖重型白牌機車 (市場街)', 0xdc2626],
      [-32.6, 118, 0, 'sedan', '路邊上鎖家用轎車 (南市區)', 0x0f172a],
      [173.4, -120, 0, 'suv', '路邊上鎖休旅車 (台17線北段)', 0x4d7c0f],
      [173.4, 240, 0, 'pickup', '路邊上鎖養殖貨卡 (台17線南段)', 0x0369a1],
      [74, -1354.6, Math.PI / 2, 'sedan', '路邊上鎖房車 (過溝建德宮)', 0x64748b],
      [152, -1354.6, Math.PI / 2, 'sports', '路邊上鎖渦輪跑車 (過溝聚落)', 0xbe123c],
      [10, 1174.6, Math.PI / 2, 'suv', '路邊上鎖休旅 (好美里彩繪村)', 0x0d9488],
      [290, 2485.4, Math.PI / 2, 'sedan', '路邊上鎖參香房車 (南鯤鯓)', 0xb91c1c],
      [60, 2674.6, Math.PI / 2, 'sports', '路邊上鎖水晶跑車 (北門教堂)', 0x0284c7],
      [-12, 2894.6, Math.PI / 2, 'pickup', '路邊上鎖鹽田貨卡 (井仔腳)', 0xd97706],
    ];

    baySpots.forEach(([bx, bz, byaw, bKind, bName, bColor], idx) => {
      const visual = createVehicleMesh(bKind, bColor, this.contactShadowTex, this.isSoftwareGl);
      const y = this.world.groundHeightAt(bx, bz, 0);
      visual.root.position.set(bx, y, bz);
      visual.root.rotation.y = byaw;
      this.scene.add(visual.root);

      const specs = this.getSpecsForKind(bKind);
      this.vehicles.push({
        id: idCounter++,
        kind: bKind,
        name: bName,
        colorHex: bColor,
        visual,
        x: bx,
        y,
        z: bz,
        vy: 0,
        yaw: byaw,
        speed: 0,
        steerAngle: 0,
        ...specs,
        isPolice: false,
        aiAxis: 'z',
        aiDir: 1,
        aiLaneCoord: bx,
        aiBaseRoute: bx,
        occupiedByPlayer: false,
        driverRemoved: true,
        isParkedLocked: true,
        tierRank: idx < 12 ? 0 : idx < 18 ? 1 : 2,
        flashTimer: 0,
      });
    });

    // Police Cruisers (布袋派出所、商港巡邏車) with uniformed police drivers!
    this.spawnPoliceCruiser(32, 50, Math.PI, true);
    this.spawnPoliceCruiser(-440, 150, Math.PI / 2, true);
    this.spawnPoliceCruiser(164.8, -420, 0, false);
  }

  private spawnSidewalkPedestrians(): void {
    const routes: Array<[number, number, number, number]> = [
      [-86, 4, -86, 32],
      [-58, 10, -24, 10],
      [-104, -18, -76, -18],
      [-190, -148, -145, -148],
      [-232, -168, -206, -168],
      [18, 42, 18, 82],
      [34, 74, 82, 74],
      [88, 12, 148, 12],
      [78, -320, 128, -320],
      [-14, 1170, 26, 1170],
      [-32, 650, 16, 650],
      [-220, 148, -160, 148],
      [54, -1352, 98, -1352],
      [270, 4, 270, 72],
      [-115, 162, -115, 224],
      [-74, -22, -48, -22],
      [158, -12, 158, 60],
      [-210, -195, -172, -195],
      [102, -372, 146, -372],
      [38, 152, 96, 152],
      [-36, 1196, 14, 1196],
      [458, -18, 458, 68],
    ];
    const shirts = ['#0369a1', '#be123c', '#0f766e', '#b45309', '#475569', '#15803d', '#ca8a04'];
    const skins = ['#e5b699', '#d89f7c', '#ecc6ae', '#d49d79'];

    routes.forEach(([x1, z1, x2, z2], idx) => {
      const visual = createRealisticHumanMesh(
        {
          skinHex: skins[idx % skins.length],
          shirtHex: shirts[idx % shirts.length],
          shirtPattern: idx % 3 === 0 ? 'hawaiian' : idx % 3 === 1 ? 'jacket' : 'casual',
          pantsHex: idx % 2 === 0 ? '#1e293b' : '#334155',
          headgear: idx % 3 === 1 ? 'ponytail' : 'swept',
          lipstick: idx % 3 === 1,
          shades: idx % 4 === 0,
          scale: idx % 3 === 1 ? 0.94 : 1.0,
        },
        this.contactShadowTex
      );
      const t0 = (idx * 0.23) % 1;
      const px = THREE.MathUtils.lerp(x1, x2, t0);
      const pz = THREE.MathUtils.lerp(z1, z2, t0);
      const py = this.world.groundHeightAt(px, pz, 0);
      visual.root.position.set(px, py, pz);
      this.scene.add(visual.root);

      const tierRank: 0 | 1 | 2 = idx < 8 ? 0 : idx < 14 ? 1 : 2;
      this.pedestrians.push({
        visual,
        x1,
        z1,
        x2,
        z2,
        t: t0,
        dir: idx % 2 === 0 ? 1 : -1,
        speed: 1.5 + (idx % 4) * 0.28,
        animTime: idx * 1.1,
        tierRank,
      });
    });

    // Spawn 55 Animated Uniformed Students Inside All 11 Real Budai School Campuses
    const bagPalette = ['#1e293b', '#be123c', '#0369a1', '#0f766e', '#b45309'];
    const tiePalette = ['#dc2626', '#1e40af', '#f59e0b'];
    const peColors = ['#0284c7', '#16a34a', '#dc2626', '#f59e0b'];
    this.world.studentSpawnSpecs.forEach((sp, sIdx) => {
      const isGirl = sIdx % 2 === 1;
      const isPe = sp.isRunning || sIdx % 5 === 2;
      const visual = createRealisticHumanMesh(
        {
          skinHex: skins[sIdx % skins.length],
          shirtHex: isPe
            ? peColors[sIdx % peColors.length]
            : sp.kind === 'junior_high'
              ? '#f8fafc'
              : '#fef9c3',
          shirtPattern: isPe
            ? 'pe_track'
            : sp.kind === 'junior_high'
              ? 'uniform_jhs'
              : 'uniform_elem',
          pantsHex: sp.kind === 'junior_high' ? '#1e293b' : '#1d4ed8',
          headgear: isGirl ? 'ponytail' : 'swept',
          backpack: !sp.isRunning,
          backpackHex: bagPalette[sIdx % bagPalette.length],
          tieColorHex: isPe ? undefined : tiePalette[sIdx % tiePalette.length],
          scale: sp.kind === 'elementary' ? 0.78 : 0.9,
          withShadow: false,
        },
        this.contactShadowTex
      );
      const t0 = ((sIdx * 0.37) % 0.9) + 0.05;
      const sx = THREE.MathUtils.lerp(sp.x1, sp.x2, t0);
      const sz = THREE.MathUtils.lerp(sp.z1, sp.z2, t0);
      visual.root.position.set(sx, this.world.groundHeightAt(sx, sz, 0), sz);
      this.scene.add(visual.root);

      this.pedestrians.push({
        visual,
        x1: sp.x1,
        z1: sp.z1,
        x2: sp.x2,
        z2: sp.z2,
        t: t0,
        dir: sIdx % 2 === 0 ? 1 : -1,
        speed: sp.isRunning ? 3.2 + (sIdx % 3) * 0.45 : 1.35 + (sIdx % 3) * 0.25,
        animTime: sIdx * 0.85,
        tierRank: 0,
        isStudent: true,
        isRunning: sp.isRunning,
      });
    });
  }

  private spawnPoliceCruiser(x: number, z: number, yaw: number, parked = false): VehicleEntity {
    const visual = createVehicleMesh('police', 0x0f172a, this.contactShadowTex, this.isSoftwareGl);
    populateVehicleWithNpcCrew(visual, 'police', true, Math.floor(Math.abs(x + z)) + 1);
    const y = this.world.groundHeightAt(x, z, 0);
    visual.root.position.set(x, y, z);
    visual.root.rotation.y = yaw;
    this.scene.add(visual.root);

    const specs = this.getSpecsForKind('police');
    const ent: VehicleEntity = {
      id: Date.now() + Math.floor(Math.random() * 10000),
      kind: 'police',
      name: '嘉義縣警局巡邏車',
      colorHex: 0x0f172a,
      visual,
      x,
      y,
      z,
      vy: 0,
      yaw,
      speed: parked ? 0 : 20,
      steerAngle: 0,
      ...specs,
      isPolice: true,
      aiAxis: 'z',
      aiDir: 1,
      aiLaneCoord: x,
      aiBaseRoute: x,
      occupiedByPlayer: false,
      driverRemoved: false,
      tierRank: 0,
      flashTimer: 0,
    };
    this.vehicles.push(ent);
    return ent;
  }

  private getSpecsForKind(kind: VehicleKind) {
    switch (kind) {
      case 'sports':
        return { maxSpeed: 54, accel: 30, turnSpeed: 2.35, radius: 1.9 };
      case 'police':
        return { maxSpeed: 48, accel: 27, turnSpeed: 2.25, radius: 1.9 };
      case 'suv':
        return { maxSpeed: 45, accel: 24, turnSpeed: 1.98, radius: 2.05 };
      case 'pickup':
        return { maxSpeed: 38, accel: 20, turnSpeed: 1.85, radius: 2.1 };
      case 'scooter':
        return { maxSpeed: 34, accel: 25, turnSpeed: 3.0, radius: 1.0 };
      case 'sedan':
      default:
        return { maxSpeed: 42, accel: 22, turnSpeed: 2.05, radius: 1.9 };
    }
  }

  // --- PUBLIC API ---

  public startGame(): void {
    this.audio.unlock();
    this.connectMultiplayer();
    if (this.phase === 'title') {
      this.beginIntroCutscene();
      return;
    }
    if (this.phase === 'wasted') {
      this.health = 100;
      this.armor = 50;
      this.wantedLevel = 0;
      this.wastedSlowMoTimer = 0;
      this.policeBustTimer = 0;
      this.exitVehicle();
      this.playerX = -92;
      this.playerZ = 16;
      this.playerY = 0;
      this.phase = 'playing';
      if (!this.currentVehicle && this.vehicles.length > 0) {
        this.enterVehicle(this.vehicles[0]);
      }
      this.showToast(
        this.wastedReason === 'busted'
          ? '已從布袋派出所交保釋放，繼續你的海岸行動！'
          : '已於布袋海港醫護站重生，繼續你的海岸行動！'
      );
      this.pushHudSnapshot();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.pushHudSnapshot();
    }
  }

  private beginIntroCutscene(): void {
    this.exitVehicle();
    this.phase = 'intro';
    this.introElapsed = 0;
    this.introShotIndex = 0;
    this.introCaptionTitle = '嘉義縣布袋鎮 · BUDAI COAST';
    this.introCaptionSubtitle = '海風吹過高跟鞋教堂與觀光漁市——大布袋的暗流正式揭開序幕';
    this.storyChapterIndex = 0;
    this.storyCompleted = false;
    this.activeDialogue = null;
    this.dialogueTimer = 0;

    // Position both GTA 6 style protagonists side by side at Budai Fish Market boardwalk
    this.playerVisuals.ahhai.root.visible = true;
    this.playerVisuals.xiaolan.root.visible = true;
    this.playerVisuals.ahhai.root.position.set(-90.4, 0, 23);
    this.playerVisuals.xiaolan.root.position.set(-88.7, 0, 23.4);
    this.playerVisuals.ahhai.root.rotation.y = Math.PI;
    this.playerVisuals.xiaolan.root.rotation.y = Math.PI;
    if (this.playerVisuals.ahhai.contactShadow) this.playerVisuals.ahhai.contactShadow.visible = true;
    if (this.playerVisuals.xiaolan.contactShadow) this.playerVisuals.xiaolan.contactShadow.visible = true;

    this.audio.playIntroStinger();
    this.pushHudSnapshot();
  }

  public skipIntro(): void {
    if (this.phase !== 'intro') return;
    this.finishIntroCutscene();
  }

  private finishIntroCutscene(): void {
    this.phase = 'playing';
    this.protagonistSavedPos.ahhai = { x: -96, y: 0, z: 12, yaw: Math.PI };
    this.protagonistSavedPos.xiaolan = { x: -220, y: 0, z: -162, yaw: 0.4 };

    // Keep Xiaolan waiting realistically at High-Heel Ocean Park when 阿海 starts
    this.playerVisuals.xiaolan.root.position.set(
      this.protagonistSavedPos.xiaolan.x,
      this.world.groundHeightAt(this.protagonistSavedPos.xiaolan.x, this.protagonistSavedPos.xiaolan.z, 0),
      this.protagonistSavedPos.xiaolan.z
    );
    this.playerVisuals.xiaolan.root.rotation.y = this.protagonistSavedPos.xiaolan.yaw;
    this.playerVisuals.xiaolan.root.visible = true;
    applyHumanPose(this.playerVisuals.xiaolan, 'idle', 0);

    this.playerX = -96;
    this.playerZ = 12;
    this.playerY = this.world.groundHeightAt(-96, 12, 0);
    this.playerYaw = Math.PI;

    if (this.vehicles.length > 0) {
      this.vehicles[0].x = -96;
      this.vehicles[0].z = 12;
      this.vehicles[0].y = this.world.groundHeightAt(-96, 12, 0);
      this.vehicles[0].yaw = Math.PI;
      this.vehicles[0].speed = 0;
      this.enterVehicle(this.vehicles[0]);
    }

    this.camPos.set(-96, 5.2, 24);
    this.camLook.set(-96, 1.4, 6);
    this.activateStoryChapter(0);
    this.showToast('第一章開始！按 V 體驗 GTA6 高空切換主角 · Tab 開啟工具輪盤');
    this.pushHudSnapshot();
  }

  private activateStoryChapter(index: number): void {
    if (index >= BUDAI_STORY_CHAPTERS.length) {
      this.storyCompleted = true;
      this.storyWaypointMesh.visible = false;
      this.audio.playMissionComplete();
      this.triggerDialogue({
        speaker: '阿海 & 小嵐',
        role: '主線全 18 章破關',
        accentColor: '#34d399',
        line: '從嘉義布袋漁港一路南征至台南北門井仔腳瓦盤鹽田，整條嘉南西濱海岸已經完全由我們掌控！自由模式、曬鹽賺錢與特技挑戰持續開放！',
      });
      return;
    }
    this.storyChapterIndex = index;
    const ch = BUDAI_STORY_CHAPTERS[index];
    const deckHint = ch.targetX >= 505 && ch.targetX <= 535 ? 11.5 : 0;
    this.storyWaypointMesh.position.set(
      ch.targetX,
      this.world.groundHeightAt(ch.targetX, ch.targetZ, deckHint) + 19,
      ch.targetZ
    );
    this.storyWaypointMesh.visible = true;
    this.triggerDialogue(ch.dialogue);
  }

  private triggerDialogue(dlg: StoryDialogue): void {
    this.activeDialogue = dlg;
    this.dialogueTimer = 7.2;
    this.audio.playRadioChirp();
  }

  public switchProtagonist(): void {
    if (this.phase !== 'playing' || this.skyZoomTimer > 0) return;

    const fromX = this.currentVehicle ? this.currentVehicle.x : this.playerX;
    const fromY = this.currentVehicle ? this.currentVehicle.y : this.playerY;
    const fromZ = this.currentVehicle ? this.currentVehicle.z : this.playerZ;
    const fromYaw = this.currentVehicle ? this.currentVehicle.yaw : this.playerYaw;

    // Save departing protagonist spot on map cleanly
    if (this.currentVehicle) {
      this.exitVehicle();
    }
    this.protagonistSavedPos[this.activeProtagonist] = {
      x: fromX,
      y: fromY,
      z: fromZ,
      yaw: fromYaw,
    };
    const prevVisual = this.playerVisual;
    prevVisual.root.position.set(fromX, fromY, fromZ);
    prevVisual.root.rotation.y = fromYaw;
    prevVisual.root.visible = true;
    applyHumanPose(prevVisual, 'idle', 0);

    const next: ProtagonistId = this.activeProtagonist === 'ahhai' ? 'xiaolan' : 'ahhai';
    this.activeProtagonist = next;
    const target = this.protagonistSavedPos[next];
    this.playerX = target.x;
    this.playerY = this.world.groundHeightAt(target.x, target.z, target.y);
    this.playerZ = target.z;
    this.playerYaw = target.yaw;
    this.playerVy = 0;
    this.freeCamYaw = target.yaw;

    const nextVisual = this.playerVisual;
    nextVisual.root.position.set(this.playerX, this.playerY, this.playerZ);
    nextVisual.root.rotation.y = this.playerYaw;
    nextVisual.root.visible = true;
    if (nextVisual.contactShadow) nextVisual.contactShadow.visible = true;
    applyHumanPose(nextVisual, 'idle', 0);

    // Trigger GTA 6 signature 3-stage Aerial Sky-Zoom Swoop!
    this.skyZoomFrom.set(fromX, fromY, fromZ);
    this.skyZoomTo.set(this.playerX, this.playerY, this.playerZ);
    this.skyZoomTimer = this.skyZoomDuration;
    this.audio.playSkyZoomWhoosh();
    this.showToast(`高空衛星切換：${next === 'ahhai' ? '阿海 Ah-Hai' : '小嵐 Xiao-Lan'}`);
    this.pushHudSnapshot();
  }

  public setPhase(next: GamePhase): void {
    this.phase = next;
    this.heldKeys.clear();
    this.pushHudSnapshot();
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.heldKeys.clear();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
    }
    this.pushHudSnapshot();
  }

  public setGpsTarget(x: number, z: number, name: string): void {
    this.gpsTarget = { x, z, name };
    this.gpsWaypointMesh.position.set(x, 16, z);
    this.gpsWaypointMesh.visible = true;
    this.showToast(`GPS 導航已設定：${name}`);
    this.pushHudSnapshot();
  }

  public clearGpsTarget(): void {
    this.gpsTarget = null;
    this.gpsWaypointMesh.visible = false;
    this.pushHudSnapshot();
  }

  public teleportTo(targetX: number, targetZ: number, label: string): void {
    const rSearch = [0, 12, 20, 28, 36];
    const preferElev = targetX >= 505 && targetX <= 535 ? 11.5 : 0;
    let safeX = THREE.MathUtils.clamp(targetX, WORLD_BOUNDS.minX + 60, WORLD_BOUNDS.maxX - 60);
    let safeZ = THREE.MathUtils.clamp(targetZ, WORLD_BOUNDS.minZ + 60, WORLD_BOUNDS.maxZ - 60);
    let safeY = this.world.groundHeightAt(safeX, safeZ, preferElev);

    outer: for (const rad of rSearch) {
      const steps = rad === 0 ? 1 : 8;
      for (let i = 0; i < steps; i++) {
        const ang = (i / steps) * Math.PI * 2;
        const cx = THREE.MathUtils.clamp(targetX + Math.cos(ang) * rad, WORLD_BOUNDS.minX + 60, WORLD_BOUNDS.maxX - 60);
        const cz = THREE.MathUtils.clamp(targetZ + Math.sin(ang) * rad, WORLD_BOUNDS.minZ + 60, WORLD_BOUNDS.maxZ - 60);
        const cy = this.world.groundHeightAt(cx, cz, preferElev);
        if (!this.world.isWaterAt(cx, cz) && !this.collidesWithBuildings(cx, cz, 2.2, cy)) {
          safeX = cx;
          safeZ = cz;
          safeY = cy;
          break outer;
        }
      }
    }

    if (this.currentVehicle) {
      this.currentVehicle.x = safeX;
      this.currentVehicle.z = safeZ;
      this.currentVehicle.y = safeY;
      this.currentVehicle.vy = 0;
      this.currentVehicle.speed = 0;
      this.currentVehicle.visual.root.position.set(safeX, safeY, safeZ);
    } else {
      this.playerVisual.root.position.set(safeX, safeY, safeZ);
    }
    this.playerX = safeX;
    this.playerY = safeY;
    this.playerZ = safeZ;
    this.playerVy = 0;
    if (!this.currentVehicle) {
      this.freeCamYaw = this.playerYaw;
    }
    this.camPos.set(safeX - Math.sin(this.playerYaw) * 14, safeY + 8, safeZ - Math.cos(this.playerYaw) * 14);
    this.camLook.set(safeX, safeY + 1.5, safeZ);
    this.showToast(`已快速傳送至：${label}`);
    this.pushHudSnapshot();
  }

  public setPlatformMode(mode: PlatformMode): void {
    if (this.platform === mode) return;
    this.platform = mode;
    this.applyPlatformProfile(mode);
    const labelMap: Record<PlatformMode, string> = {
      desktop: '已切換：電腦 100% 60FPS 高畫質引擎',
      tablet: '已切換：平板均衡高畫質 (觸控介面)',
      mobile: '已切換：手機流暢觸控版 (極速 60fps 優化)',
    };
    this.showToast(labelMap[mode]);
    this.pushHudSnapshot();
  }

  public toggleBloom(): void {
    this.bloomEnabled = !this.bloomEnabled;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.setupPostProcessing(width, height);
    this.showToast(
      this.bloomEnabled
        ? '已開啟電影光暈 Bloom 後製（可隨時關閉保 60FPS）'
        : '已關閉 Bloom 後製：鎖定電腦版 100% 60FPS 極速直連渲染'
    );
    this.pushHudSnapshot();
  }

  private applyPlatformProfile(mode: PlatformMode): void {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    if (!this.isSoftwareGl) {
      this.renderScale = 1;
      this.applyPixelRatio();
      const shadowRes = mode === 'desktop' ? 1536 : mode === 'tablet' ? 1024 : 512;
      this.sunLight.shadow.mapSize.width = shadowRes;
      this.sunLight.shadow.mapSize.height = shadowRes;
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }

    const d = mode === 'desktop' ? 72 : mode === 'tablet' ? 54 : 32;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.updateProjectionMatrix();

    this.renderer.toneMappingExposure = mode === 'desktop' ? 1.04 : 1.08;
    this.world.waterMaterial.clearcoat = this.isSoftwareGl
      ? 0.2
      : mode === 'desktop'
        ? 0.65
        : mode === 'tablet'
          ? 0.35
          : 0;

    const maxTier = mode === 'desktop' ? 2 : mode === 'tablet' ? 1 : 0;
    for (const v of this.vehicles) {
      if (!v.occupiedByPlayer && !v.isPolice) {
        v.visual.root.visible = v.tierRank <= maxTier;
      }
    }
    for (const p of this.pedestrians) {
      p.visual.root.visible = p.tierRank <= maxTier;
    }

    if (mode === 'desktop' && this.bloomEnabled) {
      this.setupPostProcessing(width, height);
    } else {
      this.composer?.dispose();
      this.composer = null;
      this.bloomPass = null;
      this.vignettePass = null;
    }
  }

  public cycleTimeOfDay(): TimeOfDay {
    const order: TimeOfDay[] = ['sunset', 'noon', 'night'];
    // 若正在過渡中，以目標時段為基準，連按也會依序前進
    const current = this.hourTarget !== null ? presetForHour(this.hourTarget) : this.timeOfDay;
    const next = order[(order.indexOf(current) + 1) % order.length];
    this.applyTimeOfDay(next);
    const names: Record<TimeOfDay, string> = {
      sunset: '布袋黃金夕陽 (Golden Hour)',
      noon: '嘉義海風正午 (Coastal Noon)',
      night: '港灣霓虹夜色 (Neon Night)',
    };
    this.showToast(`時段切換：${names[next]}`);
    this.pushHudSnapshot();
    return next;
  }

  public applyTimeOfDay(tod: TimeOfDay): void {
    if (this.phase === 'title') {
      // 標題畫面：直接設定，方便預覽
      this.hourTarget = null;
      this.worldHour = hourForPreset(tod);
      this.syncDayPhase(true);
    } else {
      // 遊戲中：平滑過渡到目標時段
      this.hourTarget = hourForPreset(tod);
    }
  }

  /** 測試與選單用：依序切換天氣（晴 → 多雲 → 陣雨 → 暴雨 → 晴） */
  public cycleWeather(): WeatherState {
    const i = WEATHER_ORDER.indexOf(this.weather.state);
    const next = WEATHER_ORDER[(i + 1) % WEATHER_ORDER.length];
    this.weather.force(next);
    this.showToast(`天氣：${WEATHER_LABEL[next]}`);
    return next;
  }

  // --- 連續日夜與天氣：每幀插值；環境貼圖只在時段切換時節流重建 ---
  private syncDayPhase(force: boolean, dt = 0): void {
    const bucket = presetForHour(this.worldHour);
    this.timeOfDay = bucket;

    if (force) {
      this.rebuildEnvironment(bucket);
      this.envFade = 1;
      this.envFadeDir = 0;
      this.pendingBucket = null;
    } else if (bucket !== this.envBucket) {
      this.pendingBucket = bucket;
      this.envFadeDir = -1;
    } else if (this.pendingBucket !== null) {
      // 時間又回到目前的時段：取消切換，淡回來
      this.pendingBucket = null;
      this.envFadeDir = 1;
    }

    if (this.envFadeDir !== 0) {
      this.envFade = THREE.MathUtils.clamp(this.envFade + (this.envFadeDir * dt) / ENV_FADE_SEC, 0, 1);
      if (this.envFadeDir < 0 && this.envFade <= 0) {
        this.rebuildEnvironment(this.pendingBucket ?? bucket);
        this.pendingBucket = null;
        this.envFadeDir = 1;
      } else if (this.envFadeDir > 0 && this.envFade >= 1) {
        this.envFadeDir = 0;
      }
    }

    this.scene.environmentIntensity = this.envFade;
    this.skyDomeMat.opacity = this.envFade;

    sampleSky(this.skyFrame, this.worldHour, this.weather.levels, this.weather.flash);
    this.applySkyFrame();
  }

  private rebuildEnvironment(tod: TimeOfDay): void {
    const skyTex = createCoastalEnvTexture(tod);
    const envRT = this.pmremGenerator.fromEquirectangular(skyTex);
    this.currentEnvRT?.dispose();
    this.currentEnvRT = envRT;
    this.currentEnvMap = envRT.texture;
    this.scene.environment = this.currentEnvMap;
    this.currentSkyTex?.dispose();
    this.currentSkyTex = skyTex;
    this.skyDomeMat.map = skyTex;
    this.skyDomeMat.needsUpdate = true;
    this.envBucket = tod;
    this.envCooldown = 2.5;
  }

  private applySkyFrame(): void {
    const f = this.skyFrame;
    this.sunLight.color.copy(f.sunColor);
    this.sunLight.intensity = f.sunIntensity;
    this.hemiLight.color.copy(f.hemiSky);
    this.hemiLight.groundColor.copy(f.hemiGround);
    this.hemiLight.intensity = f.hemiIntensity;

    if (!(this.scene.background instanceof THREE.Color)) {
      this.scene.background = new THREE.Color();
    }
    (this.scene.background as THREE.Color).copy(f.fogColor);
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(f.fogColor);
    fog.density = f.fogDensity;
    this.skyDomeMat.color.copy(f.domeTint);

    this.world.waterMaterial.color.copy(f.waterBase);
    this.world.waterUniforms.uSunDir.value.copy(f.sunPos).normalize();
    this.world.waterUniforms.uSunColor.value.copy(f.waterSun);
    this.world.waterUniforms.uDeepColor.value.copy(f.waterDeep);
    this.world.waterUniforms.uShallowColor.value.copy(f.waterShallow);

    for (const m of this.world.streetLampGlowMats) m.emissiveIntensity = f.lampEmissive;
    for (const m of this.world.signEmissiveMats) m.emissiveIntensity = f.signEmissive;
    for (const m of this.world.facadeMaterials) m.emissiveIntensity = f.facadeEmissive;
    if (this.bloomPass) this.bloomPass.strength = f.bloom;
  }

  // --- 自適應效能：先降像素比（畫質幾乎無感），仍不足才縮短遠景 ---
  private setRenderScale(scale: number): void {
    this.renderScale = scale;
    this.applyPixelRatio();
  }

  private applyPixelRatio(): void {
    if (this.isSoftwareGl) return;
    const cap = this.platform === 'desktop' ? 1.5 : this.platform === 'tablet' ? 1.25 : 1.05;
    const pr = Math.min(window.devicePixelRatio, cap) * this.renderScale;
    this.renderer.setPixelRatio(pr);
    this.composer?.setPixelRatio(pr);
  }

  private runPerformanceGovernor(fps: number): void {
    if (fps < 50) {
      this.lowFpsWindows++;
      this.highFpsWindows = 0;
    } else if (fps >= 58) {
      this.highFpsWindows++;
      this.lowFpsWindows = 0;
    } else {
      this.lowFpsWindows = 0;
      this.highFpsWindows = 0;
    }

    if (this.lowFpsWindows >= 2) {
      this.lowFpsWindows = 0;
      if (this.renderScale > MIN_RENDER_SCALE + 1e-3) {
        this.setRenderScale(Math.max(MIN_RENDER_SCALE, this.renderScale - 0.1));
      } else {
        this.visRangeScale = Math.max(0.55, this.visRangeScale - 0.08);
      }
    } else if (this.highFpsWindows >= 6) {
      this.highFpsWindows = 0;
      if (this.renderScale < 1) {
        this.setRenderScale(Math.min(1, this.renderScale + 0.05));
      } else if (this.visRangeScale < 1) {
        this.visRangeScale = Math.min(1, this.visRangeScale + 0.05);
      }
    }
  }

  public cycleCameraMode(): void {
    const order: CameraMode[] = ['chase', 'hood', 'cinematic'];
    this.cameraMode = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    const labels: Record<CameraMode, string> = {
      chase: '第三人稱追焦視角',
      hood: '車頭極速視角',
      cinematic: '電影遠景視角',
    };
    this.showToast(`攝影機：${labels[this.cameraMode]}`);
    this.pushHudSnapshot();
  }

  public toggleMute(): void {
    this.audio.unlock();
    const m = this.audio.toggleMute();
    this.showToast(m ? '音效與音樂已靜音' : '音效與音樂已開啟');
    this.pushHudSnapshot();
  }

  public toggleBgm(): void {
    this.audio.unlock();
    const enabled = this.audio.toggleBgm();
    this.showToast(enabled ? `背景音樂開啟：${this.audio.getBgmLabel()}` : '背景音樂已暫停');
    this.pushHudSnapshot();
  }

  public cycleRadioStation(): void {
    this.audio.unlock();
    const st = this.audio.cycleRadioStation();
    this.audio.playRadioChirp();
    this.showToast(`GTA6 車載電台：${RADIO_STATION_LABELS[st]}`);
    this.pushHudSnapshot();
  }

  public setRadioStation(station: RadioStationId): void {
    this.audio.unlock();
    this.audio.setRadioStation(station);
    this.audio.playRadioChirp();
    this.showToast(`電台切換至：${RADIO_STATION_LABELS[station]}`);
    this.pushHudSnapshot();
  }

  public selectTool(tool: PlayerToolId): void {
    this.audio.unlock();
    if (tool === 'oyster_meal') {
      if (this.health >= 100) {
        this.showToast('體力已經 100% 滿格！');
      } else if (this.cash < 80) {
        this.showToast('現金不足 $80，無法購買鮮蚵能量便當！');
      } else {
        this.cash -= 80;
        this.health = Math.min(100, this.health + 45);
        this.audio.playPickup();
        this.showToast('享用隨身鮮蚵能量便當 (-$80)，生命值回復 +45！');
      }
      this.pushHudSnapshot();
      return;
    }
    this.activeTool = tool;
    this.flashlightOn = tool === 'flashlight';
    if (!this.flashlightOn) {
      this.flashlight.intensity = 0;
    }
    const labels: Record<PlayerToolId, string> = {
      unarmed: '裝備：徒手自由行動',
      flashlight: '開啟：戰術強光手電筒（夜間與室內照明）',
      camera: '裝備：Leonida 海岸相機（按 E 或拍照鍵打卡領 $350）',
      lockpick_kit: '裝備：萬能撬鎖組（撬鎖成功區間加大、耐力倍增）',
      oyster_meal: '鮮蚵能量便當',
    };
    this.showToast(labels[tool]);
    this.pushHudSnapshot();
  }

  public useCameraPhotoCheckin(): void {
    this.audio.unlock();
    if (this.cameraFlashTimer > 0) return;
    this.cameraFlashTimer = 1.2;
    this.audio.playCameraShutter();
    const px = this.currentVehicle ? this.currentVehicle.x : this.playerX;
    const pz = this.currentVehicle ? this.currentVehicle.z : this.playerZ;
    const district = this.world.getDistrictAt(px, pz, this.playerY);
    this.cash += 350;
    this.spawnParticles(px, this.playerY + 1.4, pz, 8, 0xfef08a, 4);
    this.showToast(`海岸打卡攝影「${district}」！社群按讚賞金 +$350`);
    this.pushHudSnapshot();
  }

  public setMobileInput(patch: Partial<MobileInputState>): void {
    Object.assign(this.mobileInput, patch);
  }

  public triggerVehicleToggle(): void {
    this.audio.unlock();
    this.handleEnterExitVehicle();
  }

  public triggerAction(): void {
    this.audio.unlock();
    if (this.activeTool === 'camera') {
      this.useCameraPhotoCheckin();
      return;
    }
    this.tryAcceptNearbyMission();
  }

  public triggerHorn(): void {
    this.audio.unlock();
    this.audio.playHorn();
  }

  // --- REAL MULTIPLAYER CLIENT (/mp WebSocket) ---
  public connectMultiplayer(customRoom?: string): void {
    if (customRoom) {
      this.mpRoom = customRoom.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || 'budai-main';
    }
    if (this.mpWs && (this.mpWs.readyState === WebSocket.OPEN || this.mpWs.readyState === WebSocket.CONNECTING)) {
      if (customRoom && this.mpWs.readyState === WebSocket.OPEN) {
        this.mpWs.send(
          JSON.stringify({ type: 'mp:join', room: this.mpRoom, name: this.mpPlayerName })
        );
      }
      return;
    }

    try {
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${proto}://${window.location.host}/mp`);
      this.mpWs = ws;

      ws.onopen = () => {
        if (this.disposed) {
          ws.close();
          return;
        }
        this.mpConnected = true;
        ws.send(
          JSON.stringify({ type: 'mp:join', room: this.mpRoom, name: this.mpPlayerName })
        );
        this.pushHudSnapshot();
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            clientId?: string;
            room?: string;
            playerName?: string;
            players?: RemoteMpStatePacket[];
            player?: RemoteMpStatePacket;
            id?: string;
            chat?: MpChatMessage[];
            entry?: MpChatMessage;
            error?: string;
          };

          if (msg.type === 'mp:welcome') {
            this.mpClientId = msg.clientId || '';
            this.mpRoom = msg.room || this.mpRoom;
            if (msg.playerName) this.mpPlayerName = msg.playerName;
            this.mpChat = Array.isArray(msg.chat) ? msg.chat : [];
            this.syncRemotePlayerRoster(msg.players || []);
            this.pushHudSnapshot();
          } else if (msg.type === 'mp:player_joined' && msg.player) {
            this.upsertRemotePlayer(msg.player);
            this.pushHudSnapshot();
          } else if (msg.type === 'mp:player_left' && msg.id) {
            this.removeRemotePlayer(msg.id);
            this.pushHudSnapshot();
          } else if (msg.type === 'mp:state_batch' && Array.isArray(msg.players)) {
            for (const p of msg.players) {
              this.upsertRemotePlayer(p);
            }
          } else if (msg.type === 'mp:chat' && msg.entry) {
            this.mpChat = [...this.mpChat.slice(-29), msg.entry];
            if (msg.entry.senderId !== this.mpClientId) {
              this.showToast(`【連線頻道】${msg.entry.senderName}: ${msg.entry.text}`);
            }
            this.pushHudSnapshot();
          } else if (msg.type === 'mp:error' && msg.error) {
            this.showToast(msg.error);
          }
        } catch {
          // ignore invalid packets
        }
      };

      ws.onclose = () => {
        this.mpConnected = false;
        this.clearAllRemotePlayers();
        this.pushHudSnapshot();
        if (!this.disposed && this.mpReconnectTimer === null) {
          this.mpReconnectTimer = window.setTimeout(() => {
            this.mpReconnectTimer = null;
            if (!this.disposed) this.connectMultiplayer();
          }, 4500);
        }
      };

      ws.onerror = () => {
        // handled cleanly by onclose
      };
    } catch {
      this.mpConnected = false;
    }
  }

  public setMultiplayerName(name: string): void {
    const cleaned = name.replace(/[\r\n\t<>]/g, '').trim().slice(0, 16);
    if (!cleaned) return;
    this.mpPlayerName = cleaned;
    if (this.mpWs?.readyState === WebSocket.OPEN) {
      this.mpWs.send(JSON.stringify({ type: 'mp:rename', name: cleaned }));
    }
    this.showToast(`連線暱稱已更新為：${cleaned}`);
    this.pushHudSnapshot();
  }

  public setMultiplayerRoom(room: string): void {
    this.clearAllRemotePlayers();
    this.connectMultiplayer(room);
    this.showToast(`已切換至多人連線房間：${this.mpRoom}`);
    this.pushHudSnapshot();
  }

  public sendMultiplayerChat(text: string): void {
    const trimmed = text.trim().slice(0, 120);
    if (!trimmed || !this.mpWs || this.mpWs.readyState !== WebSocket.OPEN) return;
    this.mpWs.send(JSON.stringify({ type: 'mp:chat', text: trimmed }));
  }

  public teleportToRemotePlayer(id: string): void {
    const target = this.remotePlayers.get(id);
    if (!target) return;
    this.teleportTo(target.state.x + 3.5, target.state.z + 3.5, `隊友 ${target.state.name}`);
  }

  private syncRemotePlayerRoster(list: RemoteMpStatePacket[]): void {
    const keepIds = new Set(list.map((p) => p.id));
    for (const id of Array.from(this.remotePlayers.keys())) {
      if (!keepIds.has(id)) this.removeRemotePlayer(id);
    }
    for (const p of list) {
      this.upsertRemotePlayer(p);
    }
  }

  private upsertRemotePlayer(packet: RemoteMpStatePacket): void {
    if (!packet.id || packet.id === this.mpClientId) return;
    let entry = this.remotePlayers.get(packet.id);
    if (!entry) {
      const root = new THREE.Group();
      const humanVisual = createProtagonistMesh(packet.protagonist, this.contactShadowTex);
      const nameplate = createPlayerNameplate(packet.name, '#38bdf8');
      nameplate.position.set(0, 2.55, 0);
      root.add(humanVisual.root, nameplate);
      root.position.set(packet.x, packet.y, packet.z);
      this.scene.add(root);

      entry = {
        state: packet,
        root,
        humanVisual,
        vehicleVisual: null,
        vehicleKind: null,
        vehicleColor: 0x111827,
        nameplate,
        renderX: packet.x,
        renderY: packet.y,
        renderZ: packet.z,
        renderYaw: packet.yaw,
        animTime: 0,
      };
      this.remotePlayers.set(packet.id, entry);
    } else {
      if (entry.state.name !== packet.name) {
        entry.root.remove(entry.nameplate);
        entry.nameplate.material.map?.dispose();
        entry.nameplate.material.dispose();
        entry.nameplate = createPlayerNameplate(packet.name, '#38bdf8');
        entry.nameplate.position.set(0, packet.inVehicle ? 2.85 : 2.55, 0);
        entry.root.add(entry.nameplate);
      }
      entry.state = packet;
    }

    // Sync remote vehicle mesh if player entered/switched car
    if (packet.inVehicle && packet.vehicleKind) {
      if (
        !entry.vehicleVisual ||
        entry.vehicleKind !== packet.vehicleKind ||
        entry.vehicleColor !== packet.vehicleColor
      ) {
        if (entry.vehicleVisual) {
          entry.vehicleVisual.driverAnchor.remove(entry.humanVisual.root);
          entry.root.remove(entry.vehicleVisual.root);
        }
        const vVis = createVehicleMesh(
          packet.vehicleKind,
          packet.vehicleColor || 0x0284c7,
          this.contactShadowTex,
          this.isSoftwareGl
        );
        entry.vehicleVisual = vVis;
        entry.vehicleKind = packet.vehicleKind;
        entry.vehicleColor = packet.vehicleColor;
        entry.root.add(vVis.root);
        vVis.driverAnchor.add(entry.humanVisual.root);
        entry.humanVisual.root.position.set(0, 0, 0);
        entry.humanVisual.root.rotation.set(0, 0, 0);
        if (entry.humanVisual.contactShadow) entry.humanVisual.contactShadow.visible = false;
        entry.nameplate.position.set(0, 2.85, 0);
      }
    } else if (entry.vehicleVisual) {
      entry.vehicleVisual.driverAnchor.remove(entry.humanVisual.root);
      entry.root.remove(entry.vehicleVisual.root);
      entry.root.add(entry.humanVisual.root);
      entry.humanVisual.root.position.set(0, 0, 0);
      entry.humanVisual.root.rotation.set(0, 0, 0);
      if (entry.humanVisual.contactShadow) entry.humanVisual.contactShadow.visible = true;
      entry.vehicleVisual = null;
      entry.vehicleKind = null;
      entry.nameplate.position.set(0, 2.55, 0);
    }
  }

  private removeRemotePlayer(id: string): void {
    const entry = this.remotePlayers.get(id);
    if (!entry) return;
    this.scene.remove(entry.root);
    entry.nameplate.material.map?.dispose();
    entry.nameplate.material.dispose();
    this.remotePlayers.delete(id);
  }

  private clearAllRemotePlayers(): void {
    for (const id of Array.from(this.remotePlayers.keys())) {
      this.removeRemotePlayer(id);
    }
  }

  private updateRemotePlayers(dt: number): void {
    for (const entry of this.remotePlayers.values()) {
      const s = entry.state;
      const lerpFactor = 1 - Math.exp(-12 * dt);
      entry.renderX = THREE.MathUtils.lerp(entry.renderX, s.x, lerpFactor);
      entry.renderY = THREE.MathUtils.lerp(entry.renderY, s.y, lerpFactor);
      entry.renderZ = THREE.MathUtils.lerp(entry.renderZ, s.z, lerpFactor);

      let diff = s.yaw - entry.renderYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      entry.renderYaw += diff * lerpFactor;

      entry.root.position.set(entry.renderX, entry.renderY, entry.renderZ);
      if (entry.vehicleVisual) {
        entry.vehicleVisual.root.rotation.y = entry.renderYaw;
        entry.humanVisual.root.rotation.y = 0;
        if (Math.abs(s.speed) > 0.2) {
          const spin = (s.speed * dt) / 0.36;
          entry.vehicleVisual.wheels.forEach((w) => {
            w.rotation.x += spin;
          });
        }
        applyHumanPose(
          entry.humanVisual,
          s.vehicleKind === 'scooter' ? 'drive_scooter' : 'drive_car',
          0,
          0
        );
      } else {
        entry.humanVisual.root.rotation.y = entry.renderYaw;
        entry.animTime += dt * (s.animState === 'run' ? 11 : s.animState === 'walk' ? 7.5 : 1.5);
        applyHumanPose(entry.humanVisual, s.animState, entry.animTime);
      }
    }

    // Send local player state at ~15Hz
    if (this.mpConnected && this.mpWs?.readyState === WebSocket.OPEN && this.phase === 'playing') {
      this.mpSendAccum += dt;
      if (this.mpSendAccum >= 0.066) {
        this.mpSendAccum = 0;
        const px = this.currentVehicle ? this.currentVehicle.x : this.playerX;
        const py = this.currentVehicle ? this.currentVehicle.y : this.playerY;
        const pz = this.currentVehicle ? this.currentVehicle.z : this.playerZ;
        const yaw = this.currentVehicle ? this.currentVehicle.yaw : this.playerYaw;
        this.mpWs.send(
          JSON.stringify({
            type: 'mp:state',
            state: {
              name: this.mpPlayerName,
              protagonist: this.activeProtagonist,
              x: Number(px.toFixed(2)),
              y: Number(py.toFixed(2)),
              z: Number(pz.toFixed(2)),
              yaw: Number(yaw.toFixed(3)),
              speed: this.currentVehicle ? Number(this.currentVehicle.speed.toFixed(2)) : 0,
              inVehicle: Boolean(this.currentVehicle),
              vehicleKind: this.currentVehicle?.kind ?? null,
              vehicleColor: this.currentVehicle?.colorHex ?? 0x111827,
              vehicleName: this.currentVehicle?.name ?? '步行探索',
              animState: this.currentVehicle
                ? this.currentVehicle.kind === 'scooter'
                  ? 'drive_scooter'
                  : 'drive_car'
                : this.lastAnimState,
              district: this.world.getDistrictAt(px, pz, py),
              flashlightOn: this.flashlightOn,
            },
          })
        );
      }
    }
  }

  // --- EVENTS ---

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.code === 'Escape') {
      if (this.lockpick.active) {
        this.cancelLockpick();
        return;
      }
      if (this.phase === 'playing' || this.phase === 'paused') {
        this.togglePause();
      }
      return;
    }

    if (this.phase === 'intro' && (e.code === 'Space' || e.code === 'Enter')) {
      e.preventDefault();
      this.skipIntro();
      return;
    }

    if (this.phase === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      this.startGame();
      return;
    }

    if (!this.heldKeys.has(e.code)) {
      this.justPressed.add(e.code);
    }
    this.heldKeys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.heldKeys.delete(e.code);
  };

  private onBlur = () => {
    this.heldKeys.clear();
    this.mobileInput = {
      steerX: 0,
      moveY: 0,
      throttle: false,
      brake: false,
      handbrake: false,
      nitro: false,
      jump: false,
    };
  };

  private onPointerDown = (e: PointerEvent) => {
    if (this.phase !== 'playing') return;
    if (e.target !== this.renderer.domElement) return;
    this.audio.unlock();
    this.isDraggingCam = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.isDraggingCam) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    if (this.currentVehicle) {
      this.camYawOffset -= dx * 0.0055;
    } else {
      this.freeCamYaw -= dx * 0.0055;
    }
    this.camPitchOffset = THREE.MathUtils.clamp(this.camPitchOffset + dy * 0.004, 0.08, 0.72);
  };

  private onPointerUp = () => {
    this.isDraggingCam = false;
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
  };

  private onContextRestored = () => {
    if (!this.disposed) {
      this.startLoop();
    }
  };

  private onResize = () => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(width, height);
    }
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('resize', this.onResize);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
  }

  // --- SIMULATION LOOP ---

  private startLoop(): void {
    this.clock.start();

    const afterDraw = (cb: () => void) => {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (sync && state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    };

    const tick = (now?: number) => {
      if (this.disposed) return;
      // 60FPS 節流：120/144Hz 螢幕每兩幀才模擬與繪製一次，讓節奏固定在 60
      const stamp = now ?? performance.now();
      if (
        !this.isSoftwareGl &&
        this.lastFrameStampMs > 0 &&
        stamp - this.lastFrameStampMs < FRAME_INTERVAL_MS - 2
      ) {
        this.frameId = requestAnimationFrame(tick);
        return;
      }
      this.lastFrameStampMs = stamp;
      const rawDt = this.clock.getDelta();
      const dt = Math.min(rawDt, 0.05);

      this.fpsAccum += rawDt;
      this.fpsFrames++;
      if (this.fpsAccum >= 0.5) {
        this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
        // Adaptive 60FPS Governor：降解析度 → 縮遠景；回升時反向恢復
        if (!this.isSoftwareGl && this.phase === 'playing') {
          this.runPerformanceGovernor(this.currentFps);
        }
        this.fpsAccum = 0;
        this.fpsFrames = 0;
      }

      this.update(dt);

      if (!this.isSoftwareGl && this.composer) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }

      if (this.isSoftwareGl) {
        afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.renderer.render(this.scene, this.camera);
      afterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private update(dt: number): void {
    // 世界時鐘與天氣：暫停與標題畫面不推進
    if (this.phase !== 'title' && this.phase !== 'paused') {
      if (this.hourTarget !== null) {
        // 最短路徑平滑過渡（例如 23 點到 1 點會走過午夜）
        const diff = ((this.hourTarget - this.worldHour + 12) % 24 + 24) % 24 - 12;
        const step = dt * HOUR_TWEEN_RATE;
        if (Math.abs(diff) <= step) {
          this.worldHour = this.hourTarget;
          this.hourTarget = null;
        } else {
          this.worldHour += Math.sign(diff) * step;
        }
      }
      this.worldHour = (this.worldHour + dt * DAY_HOURS_PER_SEC + 24) % 24;
    }
    this.signalTime += dt;
    this.world.updateSignals(this.signalTime);
    const weatherChanged = this.weather.update(dt);
    if (weatherChanged && this.phase === 'playing') {
      this.showToast(`天氣轉變：${WEATHER_LABEL[weatherChanged]}`);
    }
    this.envCooldown = Math.max(0, this.envCooldown - dt);
    this.syncDayPhase(false, dt);

    // Animate ocean waves, water normal ripples & moored boats
    this.world.waterUniforms.uTime.value += dt;
    this.world.waterNormalTex.offset.x = (this.world.waterNormalTex.offset.x + dt * 0.025) % 1;
    this.world.waterNormalTex.offset.y = (this.world.waterNormalTex.offset.y + dt * 0.018) % 1;
    const t = this.world.waterUniforms.uTime.value;

    for (const b of this.world.boats) {
      b.mesh.position.y = b.baseY + Math.sin(t * 1.5 + b.phase) * 0.14;
      b.mesh.rotation.z = Math.sin(t * 1.1 + b.phase) * 0.02;
      b.mesh.rotation.x = Math.cos(t * 1.0 + b.phase) * 0.012;
    }

    for (const rotor of this.world.windTurbineRotors) {
      rotor.rotation.z -= dt * 1.15;
    }
    for (const pw of this.world.paddleWheels) {
      pw.rotation.x += dt * 3.2;
    }

    for (const pkg of this.world.collectibles) {
      if (!pkg.collected) {
        pkg.mesh.children[0].rotation.y += dt * 2.2;
        pkg.mesh.children[0].position.y = 1.4 + Math.sin(t * 3 + pkg.id) * 0.22;
      }
    }

    for (const m of this.world.missionTriggers) {
      m.ringMesh.rotation.y += dt * 1.4;
    }
    if (this.missionWaypointMesh.visible) {
      this.missionWaypointMesh.rotation.y += dt * 1.8;
    }
    if (this.gpsWaypointMesh.visible) {
      this.gpsWaypointMesh.rotation.y -= dt * 1.6;
    }
    if (this.storyWaypointMesh.visible) {
      this.storyWaypointMesh.rotation.y += dt * 2.2;
    }

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastMessage = null;
    }
    if (this.dialogueTimer > 0) {
      this.dialogueTimer -= dt;
      if (this.dialogueTimer <= 0) this.activeDialogue = null;
    }

    // Keep sky dome centered on camera
    this.skyDome.position.copy(this.camera.position);

    if (this.phase === 'title') {
      this.titlePanTime += dt * 0.18;
      const focusX = -104 + Math.sin(this.titlePanTime * 0.7) * 35;
      const focusZ = -58 + Math.cos(this.titlePanTime * 0.5) * 45;
      const camX = focusX + Math.cos(this.titlePanTime) * 92;
      const camZ = focusZ + Math.sin(this.titlePanTime) * 92;
      this.camera.position.set(camX, 34 + Math.sin(this.titlePanTime * 1.2) * 6, camZ);
      this.camera.lookAt(focusX, 4.0, focusZ);
      this.skyDome.position.copy(this.camera.position);
      this.updateTrafficAndPolice(dt);
      this.updatePedestrians(dt);
      this.audio.updateContinuous(false, 0, false, 0, 0, false);
      return;
    }

    if (this.phase === 'intro') {
      this.updateIntroCutscene(dt);
      this.updateTrafficAndPolice(dt);
      this.updatePedestrians(dt);
      this.audio.updateContinuous(false, 0, false, 0, 0, false);
      this.hudSyncAccum += dt;
      if (this.hudSyncAccum >= 0.066) {
        this.hudSyncAccum = 0;
        this.pushHudSnapshot();
      }
      return;
    }

    if (this.phase !== 'playing') {
      this.audio.updateContinuous(false, 0, false, 0, 0, false);
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    if (this.lockpick.active) {
      const moveDir =
        (this.heldKeys.has('ArrowRight') || this.heldKeys.has('KeyD') ? 1 : 0) -
        (this.heldKeys.has('ArrowLeft') || this.heldKeys.has('KeyA') ? 1 : 0) +
        this.lockpickHoldDir;
      if (moveDir !== 0) {
        this.lockpick.cursorPos = THREE.MathUtils.clamp(
          this.lockpick.cursorPos + Math.sign(moveDir) * 0.68 * dt,
          0.03,
          0.97
        );
      }

      if (
        this.justPressed.has('Space') ||
        this.justPressed.has('KeyE') ||
        this.justPressed.has('KeyW') ||
        this.justPressed.has('ArrowUp')
      ) {
        this.attemptLockpickPin();
      } else if (this.justPressed.has('KeyG')) {
        this.smashLockedVehicleWindow();
      } else if (this.justPressed.has('KeyF')) {
        this.cancelLockpick();
      }
      this.justPressed.clear();

      this.updateTrafficAndPolice(dt);
      this.updatePedestrians(dt);
      this.updateParticles(dt);
      this.updateCamera(dt);
      this.skyDome.position.copy(this.camera.position);
      this.audio.updateContinuous(false, 0, false, 0, this.wantedLevel, true);

      this.hudSyncAccum += dt;
      if (this.hudSyncAccum >= 0.033) {
        this.hudSyncAccum = 0;
        this.pushHudSnapshot();
      }
      return;
    }

    if (this.wastedSlowMoTimer > 0) {
      this.wastedSlowMoTimer -= dt;
      const slowDt = dt * 0.25;
      this.updateTrafficAndPolice(slowDt);
      this.updateParticles(slowDt);
      this.updateRemotePlayers(dt);
      this.camera.position.y += dt * 2.2;
      this.camera.lookAt(
        this.currentVehicle ? this.currentVehicle.x : this.playerX,
        (this.currentVehicle ? this.currentVehicle.y : this.playerY) + 0.8,
        this.currentVehicle ? this.currentVehicle.z : this.playerZ
      );
      this.camera.rotateZ(0.09);
      this.skyDome.position.copy(this.camera.position);
      this.audio.updateContinuous(false, 0, false, 0, 0, false);
      if (this.wastedSlowMoTimer <= 0) {
        this.phase = 'wasted';
        this.heldKeys.clear();
        this.pushHudSnapshot();
      }
      return;
    }

    if (this.skyZoomTimer > 0) {
      this.skyZoomTimer = Math.max(0, this.skyZoomTimer - dt);
      const u = 1 - this.skyZoomTimer / this.skyZoomDuration;
      // 3-Stage GTA 6 Sky-Zoom Camera Trajectory
      const midX = THREE.MathUtils.lerp(this.skyZoomFrom.x, this.skyZoomTo.x, Math.max(0, Math.min(1, (u - 0.15) / 0.7)));
      const midZ = THREE.MathUtils.lerp(this.skyZoomFrom.z, this.skyZoomTo.z, Math.max(0, Math.min(1, (u - 0.15) / 0.7)));
      const arcHeight = Math.sin(u * Math.PI) * 165;
      const camH = Math.max(4.5, arcHeight + 6.5);
      this.camera.position.set(midX - 6 * (1 - Math.sin(u * Math.PI)), camH, midZ + 10 * (1 - Math.sin(u * Math.PI)));
      this.camera.lookAt(midX, 1.5, midZ);
      this.camPos.copy(this.camera.position);
      this.camLook.set(midX, 1.5, midZ);
      this.skyDome.position.copy(this.camera.position);
      this.updateTrafficAndPolice(dt);
      this.updateRemotePlayers(dt);
      if (this.skyZoomTimer <= 0) {
        this.pushHudSnapshot();
      }
      return;
    }

    if (this.cameraFlashTimer > 0) this.cameraFlashTimer -= dt;

    if (this.justPressed.has('KeyF')) this.handleEnterExitVehicle();
    if (this.justPressed.has('KeyE')) {
      if (this.activeTool === 'camera') this.useCameraPhotoCheckin();
      else this.tryAcceptNearbyMission();
    }
    if (this.justPressed.has('KeyC')) this.cycleCameraMode();
    if (this.justPressed.has('KeyT')) this.cycleTimeOfDay();
    if (this.justPressed.has('KeyY')) this.cycleWeather();
    if (this.justPressed.has('KeyN')) this.toggleMute();
    if (this.justPressed.has('KeyH')) this.triggerHorn();
    if (this.justPressed.has('KeyV')) this.switchProtagonist();
    if (this.justPressed.has('KeyR')) this.cycleRadioStation();
    this.justPressed.clear();

    let driftIntensity = 0;
    if (this.currentVehicle) {
      driftIntensity = this.updatePlayerVehicle(this.currentVehicle, dt);
    } else {
      this.updatePlayerOnFoot(dt);
    }

    this.updateTrafficAndPolice(dt);
    this.updatePedestrians(dt);
    this.updateRemotePlayers(dt);
    this.updateWorldInteractions(dt);
    this.updateParticles(dt);

    // Update Attached Tactical Flashlight SpotLight
    if (this.flashlightOn && !this.currentVehicle) {
      const lx = this.playerX + Math.sin(this.playerYaw) * 0.45;
      const ly = this.playerY + 1.35;
      const lz = this.playerZ + Math.cos(this.playerYaw) * 0.45;
      this.flashlight.position.set(lx, ly, lz);
      this.flashlightTarget.position.set(
        lx + Math.sin(this.playerYaw) * 18,
        ly - 0.8,
        lz + Math.cos(this.playerYaw) * 18
      );
      this.flashlight.intensity = this.timeOfDay === 'night' ? 7.5 : 4.2;
    } else {
      this.flashlight.intensity = 0;
    }

    if (this.saltDryingActive) {
      this.saltDryingElapsed += dt;
      if (this.saltDryingElapsed >= this.saltDryingDuration) {
        this.saltDryingActive = false;
        this.saltDryingElapsed = 0;
        this.saltBags += 5;
        this.audio.playPickup();
        const pxCur = this.currentVehicle ? this.currentVehicle.x : this.playerX;
        const pzCur = this.currentVehicle ? this.currentVehicle.z : this.playerZ;
        this.spawnParticles(pxCur, 1.2, pzCur, 8, 0xf8fafc, 5);
        this.showToast(`日曬收鹽完成！獲得 +5 包海鹽 (目前共 ${this.saltBags} 包 · 每 5 包可賣 $200)`);
      }
    }

    const px = this.currentVehicle ? this.currentVehicle.x : this.playerX;
    const pz = this.currentVehicle ? this.currentVehicle.z : this.playerZ;
    const sunOffset = this.skyFrame.sunPos;
    this.sunLight.position.set(px + sunOffset.x, sunOffset.y, pz + sunOffset.z);
    this.sunLight.target.position.set(px, 0, pz);

    this.updateCamera(dt);
    this.skyDome.position.copy(this.camera.position);

    const rainPlayerY = this.currentVehicle ? this.currentVehicle.y : this.playerY;
    const rainIndoor = !!this.getCurrentInteriorZone(px, rainPlayerY, pz);
    const wl = this.weather.levels;
    const rainAmount = rainIndoor ? 0 : Math.max(wl.rain, wl.storm);
    this.rain.update(dt, this.camera.position, rainAmount, -0.5 - 0.6 * wl.storm);

    const spdRatio = this.currentVehicle
      ? Math.abs(this.currentVehicle.speed) / this.currentVehicle.maxSpeed
      : 0;
    this.audio.updateContinuous(
      Boolean(this.currentVehicle),
      spdRatio,
      this.currentVehicle?.kind === 'scooter',
      driftIntensity,
      this.wantedLevel,
      true
    );
    this.audio.updateBgm(this.resolveBgmZone(px, pz), this.wantedLevel, true);

    this.hudSyncAccum += dt;
    if (this.hudSyncAccum >= 0.066) {
      this.hudSyncAccum = 0;
      this.pushHudSnapshot();
    }
  }

  private resolveBgmZone(px: number, pz: number): BgmZone {
    if (this.wantedLevel > 0) return 'pursuit';
    for (const sc of BUDAI_SCHOOL_CAMPUSES) {
      if (Math.hypot(px - sc.x, pz - sc.z) < 72) {
        return 'campus';
      }
    }
    if (
      Math.hypot(px - 58, pz - -10) < 60 ||
      Math.hypot(px - 58, pz - -1400) < 75 ||
      Math.hypot(px - 58, pz - 1216) < 55 ||
      Math.hypot(px - 315, pz - 2545) < 85
    ) {
      return 'temple';
    }
    if (px >= 472 && px <= 548) return 'highway';
    if (
      (px < -92 && pz >= -295 && pz < -65) ||
      (pz > 1380 && pz < 2260) ||
      pz > 2650 ||
      (pz < -76 && pz > -470 && px > 25 && px < 320)
    ) {
      return 'scenic';
    }
    if ((px < -88 && pz >= 85 && pz <= 310) || (px >= -110 && px <= -40 && pz >= -35 && pz <= 40)) {
      return 'harbor';
    }
    return 'town';
  }

  private updateIntroCutscene(dt: number): void {
    this.introElapsed += dt;
    const p = this.introElapsed;

    if (p >= this.introDuration) {
      this.finishIntroCutscene();
      return;
    }

    // Both GTA 6-style protagonists walk side by side from Fish Market boardwalk toward the GT car
    const walkFrac = THREE.MathUtils.clamp((p - 1.0) / 8.5, 0, 1);
    const walkZ = THREE.MathUtils.lerp(24, 15.2, walkFrac);
    const ahhaiX = THREE.MathUtils.lerp(-90.4, -93.8, walkFrac);
    const xiaolanX = THREE.MathUtils.lerp(-88.6, -92.1, walkFrac);
    const yawToCar = Math.atan2(-93.8 - -90.4, 15.2 - 24);

    this.playerVisuals.ahhai.root.position.set(ahhaiX, 0, walkZ);
    this.playerVisuals.ahhai.root.rotation.y = yawToCar;
    this.playerVisuals.xiaolan.root.position.set(xiaolanX, 0, walkZ + 0.45);
    this.playerVisuals.xiaolan.root.rotation.y = yawToCar;

    const anim = p > 1.0 && p < 9.5 ? 'walk' : 'idle';
    applyHumanPose(this.playerVisuals.ahhai, anim, p * 5.2);
    applyHumanPose(this.playerVisuals.xiaolan, anim, p * 5.2 + 0.35);

    // Sun tracks the boardwalk during intro
    this.sunLight.position.set(-92 - 140, 48, 16 + 80);
    this.sunLight.target.position.set(-92, 0, 16);

    if (p < 4.2) {
      this.introShotIndex = 0;
      this.introCaptionTitle = '嘉義縣布袋鎮 · BUDAI COAST';
      this.introCaptionSubtitle = '高跟鞋教堂與觀光魚市的海風裡，港灣暗流正在重新洗牌';
      const u = p / 4.2;
      this.camera.position.set(
        THREE.MathUtils.lerp(-225, -124, u),
        THREE.MathUtils.lerp(42, 14, u),
        THREE.MathUtils.lerp(-145, -14, u)
      );
      this.camera.lookAt(
        THREE.MathUtils.lerp(-155, -92, u),
        THREE.MathUtils.lerp(10, 2.2, u),
        THREE.MathUtils.lerp(-85, 16, u)
      );
    } else if (p < 8.6) {
      this.introShotIndex = 1;
      this.introCaptionTitle = '阿海 AH-HAI  ×  小嵐 XIAO-LAN';
      this.introCaptionSubtitle = '「魚市、鹽田到西濱高架，今晚把整條布袋海岸拿回來。」';
      const u = (p - 4.2) / 4.4;
      this.camera.position.set(
        ahhaiX - 2.6 + u * 2.2,
        1.75 + u * 0.35,
        walkZ - 4.2
      );
      this.camera.lookAt(ahhaiX + 0.7, 1.35, walkZ + 0.4);
    } else {
      this.introShotIndex = 2;
      this.introCaptionTitle = '第一章：港灣暗流';
      this.introCaptionSubtitle = '黑金 GT 跑車已經發動——準備跨過布新橋迎戰今夜第一筆單';
      const u = (p - 8.6) / 3.4;
      const gt = this.vehicles[0];
      if (gt) {
        gt.visual.headlightMat.emissiveIntensity = 2.6;
      }
      const ang = THREE.MathUtils.lerp(-0.9, 0.25, u);
      this.camera.position.set(-96 + Math.sin(ang) * 8.5, 2.8 - u * 0.4, 12 + Math.cos(ang) * 8.5);
      this.camera.lookAt(-95.5, 1.15, 12.5);
    }
    this.skyDome.position.copy(this.camera.position);
  }

  private updatePedestrians(dt: number): void {
    const refX = this.currentVehicle ? this.currentVehicle.x : this.playerX;
    const refZ = this.currentVehicle ? this.currentVehicle.z : this.playerZ;
    const baseVisDist = this.platform === 'desktop' ? 245 : this.platform === 'tablet' ? 185 : 140;
    const visDist = baseVisDist * this.visRangeScale;
    const maxTier = this.platform === 'desktop' ? 2 : this.platform === 'tablet' ? 1 : 0;

    for (const ped of this.pedestrians) {
      if (!ped.isStudent && ped.tierRank > maxTier) {
        ped.visual.root.visible = false;
        continue;
      }

      const midX = (ped.x1 + ped.x2) * 0.5;
      const midZ = (ped.z1 + ped.z2) * 0.5;
      const dist = Math.hypot(midX - refX, midZ - refZ);
      if (this.phase === 'playing' && dist > visDist) {
        ped.visual.root.visible = false;
        continue;
      }
      ped.visual.root.visible = true;

      ped.t += ped.dir * (ped.speed / Math.max(4, Math.hypot(ped.x2 - ped.x1, ped.z2 - ped.z1))) * dt;
      if (ped.t >= 1) {
        ped.t = 1;
        ped.dir = -1;
      } else if (ped.t <= 0) {
        ped.t = 0;
        ped.dir = 1;
      }
      const px = THREE.MathUtils.lerp(ped.x1, ped.x2, ped.t);
      const pz = THREE.MathUtils.lerp(ped.z1, ped.z2, ped.t);
      const py = this.world.groundHeightAt(px, pz, ped.visual.root.position.y);
      const dx = (ped.x2 - ped.x1) * ped.dir;
      const dz = (ped.z2 - ped.z1) * ped.dir;
      ped.visual.root.position.set(px, py, pz);
      ped.visual.root.rotation.y = Math.atan2(dx, dz);

      if (dist < 175 || this.phase !== 'playing') {
        ped.animTime += dt * (ped.isRunning ? 11.2 : 7.2);
        applyHumanPose(ped.visual, ped.isRunning ? 'run' : 'walk', ped.animTime);
      }
    }
  }

  private updatePlayerOnFoot(dt: number): void {
    const moveFwd =
      (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp') ? 1 : 0) -
      (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown') ? 1 : 0) +
      this.mobileInput.moveY;
    const moveStrafe =
      (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight') ? 1 : 0) -
      (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft') ? 1 : 0) +
      this.mobileInput.steerX;

    const sprint = this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight') || this.mobileInput.nitro;
    const moveSpeed = sprint ? 11.5 : 6.8;

    const wadingNow = this.world.isShallowWadingAt(this.playerX, this.playerZ);
    if (wadingNow !== this.wading) {
      this.wading = wadingNow;
      if (wadingNow) this.showToast('進入淺灘：涉水前進中，速度減慢');
    }

    const inputLen = Math.hypot(moveFwd, moveStrafe);
    if (inputLen > 0.08) {
      // Camera yaw remains strictly independent when walking; only character model faces move direction
      const camAngle = this.freeCamYaw;
      const localAngle = Math.atan2(moveStrafe, moveFwd);
      const worldMoveYaw = camAngle - localAngle;

      // 淺灘涉水：速度減慢，但允許走進去（深水仍然擋住）
      const speedNow = moveSpeed * (this.world.isShallowWadingAt(this.playerX, this.playerZ) ? 0.55 : 1);
      const nx = this.playerX + Math.sin(worldMoveYaw) * speedNow * dt;
      const nz = this.playerZ + Math.cos(worldMoveYaw) * speedNow * dt;

      const enterable = !this.world.isWaterAt(nx, nz) || this.world.isShallowWadingAt(nx, nz);
      if (enterable && !this.collidesWithBuildings(nx, nz, 0.52, this.playerY)) {
        this.playerX = THREE.MathUtils.clamp(nx, WORLD_BOUNDS.minX + 40, WORLD_BOUNDS.maxX - 40);
        this.playerZ = THREE.MathUtils.clamp(nz, WORLD_BOUNDS.minZ + 40, WORLD_BOUNDS.maxZ - 40);
      }
      this.playerYaw = worldMoveYaw;
      this.walkAnimTime += dt * (sprint ? 12.5 : 8.2);
    } else {
      this.walkAnimTime += dt * 1.4;
    }

    const groundY = this.world.groundHeightAt(this.playerX, this.playerZ, this.playerY);
    if ((this.heldKeys.has('Space') || this.mobileInput.jump) && this.playerY <= groundY + 0.05) {
      this.playerVy = 7.4;
    }
    this.playerVy -= 20 * dt;
    this.playerY += this.playerVy * dt;
    if (this.playerY <= groundY) {
      this.playerY = groundY;
      this.playerVy = 0;
    }

    this.playerVisual.root.visible = true;
    this.playerVisual.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.playerVisual.root.rotation.y = this.playerYaw;
    if (this.playerVisual.contactShadow) {
      this.playerVisual.contactShadow.visible = true;
    }

    this.lastAnimState = inputLen > 0.08 ? (sprint ? 'run' : 'walk') : 'idle';
    applyHumanPose(this.playerVisual, this.lastAnimState, this.walkAnimTime);
  }

  private updatePlayerVehicle(v: VehicleEntity, dt: number): number {
    this.playerVisual.root.visible = true;
    if (this.playerVisual.contactShadow) {
      this.playerVisual.contactShadow.visible = false;
    }

    const throttle =
      this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp') || this.mobileInput.throttle;
    const brake =
      this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown') || this.mobileInput.brake;
    const handbrake = this.heldKeys.has('Space') || this.mobileInput.handbrake;
    const useNitro =
      (this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight') || this.mobileInput.nitro) &&
      this.nitro > 2;

    let steerInput =
      (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft') ? 1 : 0) -
      (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight') ? 1 : 0);
    if (Math.abs(this.mobileInput.steerX) > 0.05) {
      steerInput = -this.mobileInput.steerX;
    }

    const boostMult = useNitro ? 1.38 : 1.0;
    if (useNitro && throttle) {
      this.nitro = Math.max(0, this.nitro - 28 * dt);
    } else {
      this.nitro = Math.min(100, this.nitro + 9 * dt);
    }

    if (throttle) {
      v.speed += v.accel * boostMult * dt;
    } else if (brake) {
      if (v.speed > 1.5) {
        v.speed -= v.accel * 1.9 * dt;
      } else {
        v.speed -= v.accel * 0.8 * dt;
      }
    } else {
      v.speed *= Math.exp(-1.5 * dt);
      if (Math.abs(v.speed) < 0.15) v.speed = 0;
    }

    if (handbrake) {
      v.speed *= Math.exp(-2.8 * dt);
    }

    v.speed = THREE.MathUtils.clamp(v.speed, -14, v.maxSpeed * boostMult);

    v.steerAngle = THREE.MathUtils.damp(v.steerAngle, steerInput * 0.48, 12, dt);
    const speedFactor = THREE.MathUtils.clamp(Math.abs(v.speed) / 9, 0.18, 1.0);
    const dirSign = v.speed >= -0.2 ? 1 : -1;
    const driftBoost = handbrake ? 1.48 : 1.0;
    if (Math.abs(v.speed) > 0.5) {
      v.yaw += steerInput * v.turnSpeed * speedFactor * driftBoost * dirSign * dt;
    }

    const nextX = v.x + Math.sin(v.yaw) * v.speed * dt;
    const nextZ = v.z + Math.cos(v.yaw) * v.speed * dt;

    if (this.collidesWithBuildings(nextX, nextZ, v.radius, v.y)) {
      const impact = Math.abs(v.speed);
      if (impact > 10) {
        this.shakeIntensity = Math.min(1.1, impact / 26);
        this.hitstopTimer = 0.038;
        this.audio.playImpact(impact / 35);
        this.spawnParticles(v.x, v.y + 0.7, v.z, 8, 0xfbbf24, 6);
        this.damagePlayer(impact * 0.25);
      }
      v.speed = -v.speed * 0.35;
    } else if (this.world.isWaterAt(nextX, nextZ)) {
      this.spawnParticles(nextX, 0.2, nextZ, 6, 0x7dd3fc, 5);
      v.speed = -v.speed * 0.4;
      this.showToast('前方海域與港道，請沿跨港橋樑或防波堤行駛！');
    } else {
      v.x = THREE.MathUtils.clamp(nextX, WORLD_BOUNDS.minX + 40, WORLD_BOUNDS.maxX - 40);
      v.z = THREE.MathUtils.clamp(nextZ, WORLD_BOUNDS.minZ + 40, WORLD_BOUNDS.maxZ - 40);
    }

    const groundY = this.world.groundHeightAt(v.x, v.z, v.y);
    const prevGroundY = this.world.groundHeightAt(
      v.x - Math.sin(v.yaw) * 0.5,
      v.z - Math.cos(v.yaw) * 0.5,
      v.y
    );
    if (v.y <= groundY + 0.08 && groundY > prevGroundY + 0.04 && v.speed > 18) {
      v.vy = Math.max(v.vy, v.speed * 0.28);
    }

    v.vy -= 22 * dt;
    v.y += v.vy * dt;
    if (v.y <= groundY) {
      if (this.airborneTime > 0.65) {
        const bonus = Math.round(this.airborneTime * 320);
        this.cash += bonus;
        this.audio.playPickup();
        this.showToast(`特技飛車落地！獎勵 +$${bonus}`);
        if (this.mission.active && this.mission.id === 'high_heel_stunt') {
          this.completeMission(1500, '高跟鞋飛車挑戰完成！');
        }
      }
      this.airborneTime = 0;
      v.y = groundY;
      v.vy = 0;
    } else {
      this.airborneTime += dt;
    }

    this.playerX = v.x;
    this.playerY = v.y;
    this.playerZ = v.z;
    this.playerYaw = v.yaw;

    v.visual.root.position.set(v.x, v.y, v.z);
    v.visual.root.rotation.y = v.yaw;
    v.visual.bodyPivot.rotation.z = THREE.MathUtils.damp(
      v.visual.bodyPivot.rotation.z,
      steerInput * (Math.abs(v.speed) / v.maxSpeed) * (v.kind === 'scooter' ? 0.24 : 0.065),
      10,
      dt
    );
    v.visual.bodyPivot.rotation.x = THREE.MathUtils.damp(
      v.visual.bodyPivot.rotation.x,
      throttle ? -0.025 : brake ? 0.04 : 0,
      10,
      dt
    );

    v.visual.taillightMat.emissiveIntensity = brake || handbrake ? 2.6 : 0.7;
    v.visual.headlightMat.emissiveIntensity = this.timeOfDay === 'night' ? 2.4 : 0.85;

    const wheelSpin = (v.speed * dt) / 0.36;
    v.visual.wheels.forEach((w) => {
      w.rotation.x += wheelSpin;
    });
    v.visual.frontSteerPivots.forEach((p) => {
      p.rotation.y = v.steerAngle;
    });

    if (v.visual.steeringWheel) {
      if (v.kind === 'scooter') {
        v.visual.steeringWheel.rotation.y = v.steerAngle * 0.88;
      } else {
        v.visual.steeringWheel.rotation.z = -v.steerAngle * 2.2;
      }
    }
    applyHumanPose(
      this.playerVisual,
      v.kind === 'scooter' ? 'drive_scooter' : 'drive_car',
      0,
      v.steerAngle
    );

    const drifting = (handbrake || Math.abs(steerInput) > 0.7) && Math.abs(v.speed) > 15;
    if (drifting) {
      this.spawnParticles(
        v.x - Math.sin(v.yaw) * 1.5,
        v.y + 0.25,
        v.z - Math.cos(v.yaw) * 1.5,
        1,
        0xe2e8f0,
        2.2
      );
    }
    if (useNitro && throttle) {
      this.spawnParticles(
        v.x - Math.sin(v.yaw) * 2.1,
        v.y + 0.35,
        v.z - Math.cos(v.yaw) * 2.1,
        1,
        0x38bdf8,
        3.5
      );
    }

    if (throttle && !this.isDraggingCam) {
      this.camYawOffset = THREE.MathUtils.damp(this.camYawOffset, 0, 3.2, dt);
    }

    return drifting ? Math.min(1, Math.abs(v.speed) / 28) : 0;
  }

  private updateTrafficAndPolice(dt: number): void {
    if (this.wantedLevel > 0) {
      this.wantedCooldown -= dt;
      if (this.wantedCooldown <= 0) {
        this.wantedLevel = Math.max(0, this.wantedLevel - 1);
        this.wantedCooldown = 14;
      }

      const activePoliceCount = this.vehicles.filter((v) => v.isPolice && !v.occupiedByPlayer).length;
      const targetPolice = Math.min(3, this.wantedLevel);
      this.policeSpawnTimer -= dt;
      if (activePoliceCount < targetPolice && this.policeSpawnTimer <= 0) {
        this.policeSpawnTimer = 5;
        const spawnX = ROAD_AVENUES_X[4]; // 台17線
        const spawnZ = THREE.MathUtils.clamp(this.playerZ + (this.playerZ > 0 ? -95 : 95), -1500, 1280);
        this.spawnPoliceCruiser(spawnX, spawnZ, 0, false);
      }
    }

    const px = this.currentVehicle ? this.currentVehicle.x : this.playerX;
    const pz = this.currentVehicle ? this.currentVehicle.z : this.playerZ;
    const maxTier = this.platform === 'desktop' ? 2 : this.platform === 'tablet' ? 1 : 0;
    const baseVisDist = this.platform === 'desktop' ? 350 : this.platform === 'tablet' ? 265 : 200;
    const visDist = baseVisDist * this.visRangeScale;

    let closestPoliceDist = 999;

    for (const v of this.vehicles) {
      if (v.occupiedByPlayer) continue;
      if (!v.isPolice && v.tierRank > maxTier) {
        v.visual.root.visible = false;
        continue;
      }

      if (v.isPolice) {
        v.flashTimer += dt * 11;
        const redOn = Math.sin(v.flashTimer) > 0;
        if (v.visual.lightbarRed && v.visual.lightbarBlue) {
          if (this.wantedLevel > 0) {
            v.visual.lightbarRed.emissiveIntensity = redOn ? 3.0 : 0.15;
            v.visual.lightbarBlue.emissiveIntensity = redOn ? 0.15 : 3.0;
          } else {
            v.visual.lightbarRed.emissiveIntensity = 0.25;
            v.visual.lightbarBlue.emissiveIntensity = 0.25;
          }
        }

        if (this.wantedLevel > 0) {
          const dx = px - v.x;
          const dz = pz - v.z;
          const dist = Math.hypot(dx, dz);
          if (dist < closestPoliceDist) closestPoliceDist = dist;
          const targetYaw = Math.atan2(dx, dz);
          let diff = targetYaw - v.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;

          v.yaw += THREE.MathUtils.clamp(diff, -2.4 * dt, 2.4 * dt);
          v.speed = THREE.MathUtils.damp(v.speed, dist > 6 ? 27 + this.wantedLevel * 2.5 : 8, 3, dt);

          const nx = v.x + Math.sin(v.yaw) * v.speed * dt;
          const nz = v.z + Math.cos(v.yaw) * v.speed * dt;
          if (!this.collidesWithBuildings(nx, nz, v.radius, v.y) && !this.world.isWaterAt(nx, nz)) {
            v.x = nx;
            v.z = nz;
          } else {
            v.yaw += 1.2 * dt;
          }
        }
      } else if (v.speed > 0.5) {
        const isHwy61 = v.aiAxis === 'z' && v.aiBaseRoute === 520;
        const laneHalf = isHwy61 ? 6.5 : 3.2;
        const zMax = isHwy61
          ? 3180
          : v.aiBaseRoute === 168
            ? 3080
            : v.aiBaseRoute === -104
              ? 260
              : v.aiBaseRoute === -38
                ? 360
                : v.aiBaseRoute === 92
                  ? 400
                  : 1320;
        const zMin = isHwy61
          ? -1880
          : v.aiBaseRoute === -104 || v.aiBaseRoute === -38
            ? -260
            : v.aiBaseRoute === 24 || v.aiBaseRoute === 92
              ? -480
              : -1540;
        const xMax = v.aiBaseRoute >= 2480 ? 840 : 460;
        const xMin = v.aiBaseRoute >= 2480 ? -110 : v.aiBaseRoute === 156 ? -840 : -94;

        if (v.aiAxis === 'z') {
          v.z += v.aiDir * v.speed * dt;
          if (v.z > zMax) {
            v.aiDir = -1;
            v.yaw = Math.PI;
            v.x = v.aiBaseRoute - laneHalf;
          } else if (v.z < zMin) {
            v.aiDir = 1;
            v.yaw = 0;
            v.x = v.aiBaseRoute + laneHalf;
          }
        } else {
          v.x += v.aiDir * v.speed * dt;
          if (v.x > xMax) {
            v.aiDir = -1;
            v.yaw = -Math.PI / 2;
            v.z = v.aiBaseRoute + laneHalf;
          } else if (v.x < xMin) {
            v.aiDir = 1;
            v.yaw = Math.PI / 2;
            v.z = v.aiBaseRoute - laneHalf;
          }
        }
      }

      const dCam = Math.hypot(v.x - px, v.z - pz);
      if (this.phase === 'playing' && !v.isPolice && dCam > visDist) {
        v.visual.root.visible = false;
        continue;
      }
      v.visual.root.visible = true;

      v.y = this.world.groundHeightAt(v.x, v.z, v.y);
      v.visual.root.position.set(v.x, v.y, v.z);
      v.visual.root.rotation.y = v.yaw;
      if (v.speed > 0.1) {
        v.visual.wheels.forEach((w) => {
          w.rotation.x += (v.speed * dt) / 0.36;
        });
      }

      if (this.currentVehicle) {
        const dx = this.currentVehicle.x - v.x;
        const dz = this.currentVehicle.z - v.z;
        const minDist = this.currentVehicle.radius + v.radius;
        const dist = Math.hypot(dx, dz);
        if (dist < minDist && dist > 0.01) {
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = minDist - dist;
          this.currentVehicle.x += nx * overlap * 0.6;
          this.currentVehicle.z += nz * overlap * 0.6;
          v.x -= nx * overlap * 0.4;
          v.z -= nz * overlap * 0.4;

          const relSpeed = Math.abs(this.currentVehicle.speed);
          if (relSpeed > 9) {
            this.audio.playImpact(relSpeed / 32);
            this.shakeIntensity = Math.min(0.95, relSpeed / 30);
            this.hitstopTimer = 0.032;
            this.spawnParticles(v.x, v.y + 0.8, v.z, 7, 0xfbbf24, 5);
            this.currentVehicle.speed *= 0.62;
            this.raiseWanted(v.isPolice ? 2 : 1);
            if (v.isPolice) {
              this.damagePlayer(10);
            }
          }
        }
      }
    }

    // GTA 6 BUSTED check: if wanted >= 2 and cornered/stopped near a patrol cruiser
    const playerSpeedAbs = this.currentVehicle ? Math.abs(this.currentVehicle.speed) : 0;
    if (this.wantedLevel >= 2 && closestPoliceDist < 6.5 && playerSpeedAbs < 3.2 && this.wastedSlowMoTimer <= 0) {
      this.policeBustTimer += dt;
      if (this.policeBustTimer >= 2.6) {
        this.policeBustTimer = 0;
        this.wastedReason = 'busted';
        this.wastedSlowMoTimer = 1.65;
        this.audio.playWastedStinger();
        this.showToast('BUSTED · 警方包圍逮捕！');
      }
    } else {
      this.policeBustTimer = Math.max(0, this.policeBustTimer - dt * 1.5);
    }
  }

  private updateWorldInteractions(dt: number): void {
    const px = this.currentVehicle ? this.currentVehicle.x : this.playerX;
    const py = this.currentVehicle ? this.currentVehicle.y : this.playerY;
    const pz = this.currentVehicle ? this.currentVehicle.z : this.playerZ;

    if (this.interiorActionCooldown > 0) this.interiorActionCooldown -= dt;

    // 1. Collectibles (3D distance check so Hwy 61 elevated packages require driving on deck)
    for (const pkg of this.world.collectibles) {
      if (pkg.collected) continue;
      if (Math.hypot(px - pkg.x, py - pkg.y, pz - pkg.z) < 4.0) {
        pkg.collected = true;
        pkg.mesh.visible = false;
        this.packagesFound++;
        this.cash += 500;
        this.audio.playPickup();
        this.showToast(`拾獲布袋秘密鮮蚵包裹 (${this.packagesFound}/${this.world.collectibles.length}) +$500`);
      }
    }

    // 2. GPS Arrival Check
    if (this.gpsTarget && Math.hypot(px - this.gpsTarget.x, pz - this.gpsTarget.z) < 10.0) {
      this.showToast(`已抵達 GPS 目的地：${this.gpsTarget.name}`);
      this.audio.playPickup();
      this.clearGpsTarget();
    }

    // 3. Pay 'n' Spray Garage (Drive right inside the open garage bay!)
    if (this.sprayCooldown > 0) this.sprayCooldown -= dt;
    const sp = this.world.sprayZone;
    if (this.currentVehicle && this.sprayCooldown <= 0 && Math.hypot(px - sp.x, pz - sp.z) < sp.radius) {
      this.sprayCooldown = 6;
      const palette = [0xef4444, 0x06b6d4, 0xf59e0b, 0x10b981, 0x111827, 0xdbe2ea, 0x8b5cf6];
      const nextColor = palette[Math.floor(Math.random() * palette.length)];
      this.currentVehicle.visual.paintMat.color.setHex(nextColor);
      this.health = 100;
      this.wantedLevel = 0;
      this.wantedCooldown = 0;
      this.audio.playMissionComplete();
      this.spawnParticles(px, 1.2, pz, 14, 0x22c55e, 6);
      this.showToast('布袋塗裝修車廠：烤漆翻新完成，通緝星級已清除！');
    }

    // 3b. CPC Gas Station (中油布袋加油站 - Refill Nitro & Repair Vehicle)
    if (this.fuelCooldown > 0) this.fuelCooldown -= dt;
    const fz = this.world.fuelZone;
    if (this.currentVehicle && this.fuelCooldown <= 0 && Math.hypot(px - fz.x, pz - fz.z) < fz.radius) {
      this.fuelCooldown = 6;
      this.nitro = 100;
      this.health = Math.min(100, this.health + 25);
      this.audio.playPickup();
      this.spawnParticles(px, 1.0, pz, 10, 0x38bdf8, 5);
      this.showToast('中油布袋加油站：氮氣已補滿 100%，車況回復！');
    }

    // 4b. Storyline Chapter Progression
    if (!this.storyCompleted && this.storyChapterIndex < BUDAI_STORY_CHAPTERS.length) {
      const ch = BUDAI_STORY_CHAPTERS[this.storyChapterIndex];
      const dStory = Math.hypot(px - ch.targetX, pz - ch.targetZ);
      if (dStory < ch.triggerRadius) {
        this.cash += ch.reward;
        this.audio.playMissionComplete();
        if (ch.clearWantedOnComplete) {
          this.wantedLevel = 0;
          this.wantedCooldown = 0;
        } else if (ch.wantedGain > 0) {
          this.raiseWanted(ch.wantedGain);
        }
        this.showToast(`${ch.title} 完成！獲得劇情賞金 +$${ch.reward.toLocaleString()}`);
        this.activateStoryChapter(this.storyChapterIndex + 1);
      }
    }

    // 4. Active Mission Logic
    if (this.mission.active) {
      this.mission.timeLeft -= dt;
      if (this.mission.timeLeft <= 0) {
        this.mission.active = false;
        this.missionWaypointMesh.visible = false;
        this.showToast('任務超時失敗！再試一次吧');
        return;
      }

      const distToTarget = Math.hypot(px - this.mission.targetX, pz - this.mission.targetZ);
      if (this.mission.id === 'oyster_express' && distToTarget < 8.5) {
        this.completeMission(1800, '鮮蚵急速外送成功！獲得賞金 $1,800');
      } else if (this.mission.id === 'haomeili_express' && distToTarget < 9.5) {
        this.completeMission(2400, '台61線南下好美里彩繪村送達！獲得賞金 $2,400');
      } else if (this.mission.id === 'salt_smuggler' && distToTarget < 8.5) {
        this.mission.progress++;
        this.audio.playPickup();
        if (this.mission.progress >= this.mission.total) {
          this.completeMission(2600, '洲南鹽場走私全部送達！獲得賞金 $2,600');
        } else {
          const nextPt = this.saltTargets[this.mission.progress];
          this.mission.targetX = nextPt[0];
          this.mission.targetZ = nextPt[1];
          this.missionWaypointMesh.position.set(nextPt[0], 14, nextPt[1]);
          this.raiseWanted(1);
          this.showToast(`貨物送達 (${this.mission.progress}/${this.mission.total})！前往下一個鹽堆據點`);
        }
      } else if (this.mission.id === 'beimen_salt_run' && distToTarget < 12) {
        this.completeMission(3600, '北門鮮鹽跨縣急運成功送達布袋觀光魚市！獲得賞金 $3,600');
      } else if (this.mission.id === 'campus_courier' && distToTarget < 14) {
        this.mission.progress++;
        this.audio.playPickup();
        if (this.mission.progress >= this.mission.total) {
          this.completeMission(3200, '布袋全區校際教材急件派送成功！獲得賞金 $3,200');
        } else {
          const nextPt = this.campusTargets[this.mission.progress];
          this.mission.targetX = nextPt[0];
          this.mission.targetZ = nextPt[1];
          this.missionWaypointMesh.position.set(nextPt[0], 14, nextPt[1]);
          this.showToast(`教材送達 (${this.mission.progress}/${this.mission.total})！下一站：${nextPt[2]}`);
        }
      } else if (this.mission.id === 'puppet_delivery' && distToTarget < 14) {
        this.mission.progress++;
        this.audio.playPickup();
        if (this.mission.progress >= this.mission.total) {
          this.completeMission(2600, '布袋戲偶順利登台！掌中戲開演，獲得賞金 $2,600');
        } else {
          const nextPt = this.puppetTargets[this.mission.progress];
          this.mission.targetX = nextPt[0];
          this.mission.targetZ = nextPt[1];
          this.missionWaypointMesh.position.set(nextPt[0], 14, nextPt[1]);
          this.showToast(`戲偶送達 (${this.mission.progress}/${this.mission.total})！下一站：${nextPt[2]}`);
        }
      }
    }
  }

  private completeMission(reward: number, msg: string): void {
    this.cash += reward;
    this.mission.active = false;
    this.mission.id = null;
    this.missionWaypointMesh.visible = false;
    this.audio.playMissionComplete();
    this.showToast(msg);
  }

  private tryAcceptNearbyMission(): void {
    const px = this.currentVehicle ? this.currentVehicle.x : this.playerX;
    const pz = this.currentVehicle ? this.currentVehicle.z : this.playerZ;

    // First check Interior & Salt Field Action Zones
    for (const ia of this.world.interiorActions) {
      if (Math.hypot(px - ia.x, pz - ia.z) < ia.radius) {
        if (this.interiorActionCooldown > 0) return;
        this.interiorActionCooldown = 1.6;
        if (ia.actionType === 'oyster_heal') {
          if (this.cash >= 80) this.cash -= 80;
          this.health = 100;
          this.audio.playPickup();
          this.showToast('享用布袋鮮蚵美味！生命值已回復至 100');
        } else if (ia.actionType === 'store_heal') {
          if (this.cash >= 50) this.cash -= 50;
          this.health = 100;
          this.nitro = 100;
          this.audio.playPickup();
          this.showToast('7-11 補給完成！生命與氮氣已補滿');
        } else if (ia.actionType === 'temple_pray') {
          this.armor = Math.min(100, this.armor + 50);
          this.wantedLevel = Math.max(0, this.wantedLevel - 1);
          this.audio.playMissionComplete();
          this.showToast(
            pz > 2260
              ? '南鯤鯓代天府五府千歲保佑！護甲 +50，通緝星級降低'
              : '嘉應廟媽祖保佑！護甲 +50，通緝星級降低'
          );
        } else if (ia.actionType === 'police_armor') {
          this.armor = 100;
          this.audio.playPickup();
          this.raiseWanted(1);
          this.showToast('已取得警用防彈背心 (護甲 100)！小心警方注意');
        } else if (ia.actionType === 'salt_info') {
          this.cash += 250;
          this.audio.playPickup();
          this.showToast('完成鹽田文化導覽！獲得觀光獎勵 +$250');
        } else if (ia.actionType === 'salt_dry') {
          if (this.saltDryingActive) {
            const left = Math.max(1, Math.ceil(this.saltDryingDuration - this.saltDryingElapsed));
            this.showToast(`鹽田日曬結晶進行中，還剩 ${left} 秒即可收成 +5 包海鹽！`);
          } else {
            this.saltDryingActive = true;
            this.saltDryingElapsed = 0;
            this.audio.playPickup();
            this.spawnParticles(ia.x, 1.0, ia.z, 6, 0xf8fafc, 3.2);
            this.showToast(`開始在鹽田曬鹽 (${this.saltDryingDuration} 秒完成結晶，每次產出 5 包海鹽)！`);
          }
        } else if (ia.actionType === 'salt_sell') {
          const batches = Math.floor(this.saltBags / 5);
          if (batches >= 1) {
            const soldBags = batches * 5;
            const earned = batches * 200;
            this.saltBags -= soldBags;
            this.cash += earned;
            this.audio.playMissionComplete();
            this.spawnParticles(ia.x, 1.2, ia.z, 10, 0x34d399, 5);
            this.showToast(`收購成功！賣出 ${soldBags} 包日曬海鹽 (每 5 包 $200)，獲得 +$${earned.toLocaleString()}`);
          } else {
            this.showToast(`目前共有 ${this.saltBags} 包海鹽，需集滿 5 包才能整批賣出 $200！`);
          }
        } else if (ia.actionType === 'house_rest') {
          this.health = Math.min(100, this.health + 35);
          this.audio.playPickup();
          this.showToast('在家中客廳沙發喝茶休息，體力回復 +35！');
        }
        return;
      }
    }

    if (this.mission.active) return;

    for (const m of this.world.missionTriggers) {
      if (Math.hypot(px - m.x, pz - m.z) < 7.0) {
        this.audio.playPickup();
        if (m.id === 'oyster_express') {
          this.mission = {
            active: true,
            id: 'oyster_express',
            title: '鮮蚵急速外送',
            objective: '駕駛車輛跨過布新橋，將鮮蚵送至高跟鞋教堂海景公園',
            timeLeft: 70,
            targetX: -220,
            targetZ: -162,
            progress: 0,
            total: 1,
          };
          this.missionWaypointMesh.position.set(-220, 14, -162);
          this.missionWaypointMesh.visible = true;
          this.showToast('任務開始：鮮蚵急速外送！沿布新橋衝向高跟鞋教堂');
        } else if (m.id === 'salt_smuggler') {
          const pt = this.saltTargets[0];
          this.mission = {
            active: true,
            id: 'salt_smuggler',
            title: '洲南鹽場走私',
            objective: '收集洲南鹽場 4 處結晶鹽堆貨物並閃避警方追緝',
            timeLeft: 95,
            targetX: pt[0],
            targetZ: pt[1],
            progress: 0,
            total: this.saltTargets.length,
          };
          this.missionWaypointMesh.position.set(pt[0], 14, pt[1]);
          this.missionWaypointMesh.visible = true;
          this.showToast('任務開始：洲南鹽場走私！前往金色光柱領貨');
        } else if (m.id === 'high_heel_stunt') {
          this.mission = {
            active: true,
            id: 'high_heel_stunt',
            title: '高跟鞋飛車挑戰',
            objective: '加速衝上高跟鞋教堂旁海岸跳台，完成滯空特技',
            timeLeft: 55,
            targetX: -245,
            targetZ: -130,
            progress: 0,
            total: 1,
          };
          this.missionWaypointMesh.position.set(-245, 14, -130);
          this.missionWaypointMesh.visible = true;
          this.showToast('任務開始：全速衝上高跟鞋教堂海景跳台！');
        } else if (m.id === 'haomeili_express') {
          this.mission = {
            active: true,
            id: 'haomeili_express',
            title: '好美里南堤急速直送',
            objective: '沿台17線或台61線南下 1.2 公里衝往好美里 3D 彩繪村廣場',
            timeLeft: 95,
            targetX: -26,
            targetZ: 1180,
            progress: 0,
            total: 1,
          };
          this.missionWaypointMesh.position.set(-26, 14, 1180);
          this.missionWaypointMesh.visible = true;
          this.showToast('任務開始：南下衝往好美里彩繪村！');
        } else if (m.id === 'beimen_salt_run') {
          this.mission = {
            active: true,
            id: 'beimen_salt_run',
            title: '北門鮮鹽跨縣急運',
            objective: '將北門現曬海鹽沿台17線或台61線全速北返送往布袋觀光魚市',
            timeLeft: 130,
            targetX: -68,
            targetZ: 16,
            progress: 0,
            total: 1,
          };
          this.missionWaypointMesh.position.set(-68, 14, 16);
          this.missionWaypointMesh.visible = true;
          this.showToast('任務開始：北返布袋觀光魚市交付北門海鹽！');
        } else if (m.id === 'campus_courier') {
          const pt = this.campusTargets[0];
          this.mission = {
            active: true,
            id: 'campus_courier',
            title: '校際教材急件派送',
            objective: '依序送達課本與體育器材至布袋國小、布袋國中、過溝國中、好美國小',
            timeLeft: 180,
            targetX: pt[0],
            targetZ: pt[1],
            progress: 0,
            total: this.campusTargets.length,
          };
          this.missionWaypointMesh.position.set(pt[0], 14, pt[1]);
          this.missionWaypointMesh.visible = true;
          this.showToast(`任務開始：派送教材至 ${pt[2]} 等 4 所布袋校區！`);
        } else if (m.id === 'puppet_delivery') {
          const pt = this.puppetTargets[0];
          this.mission = {
            active: true,
            id: 'puppet_delivery',
            title: '布袋戲偶急送登台',
            objective: '依序將布袋戲偶送到嘉應廟牌樓、布袋郵局與布袋國小校門，讓掌中戲準時開演',
            timeLeft: 240,
            targetX: pt[0],
            targetZ: pt[1],
            progress: 0,
            total: this.puppetTargets.length,
          };
          this.missionWaypointMesh.position.set(pt[0], 14, pt[1]);
          this.missionWaypointMesh.visible = true;
          this.showToast(`任務開始：戲偶箱已上車，先送往 ${pt[2]}！`);
        }
        return;
      }
    }
  }

  private handleEnterExitVehicle(): void {
    if (this.currentVehicle) {
      this.exitVehicle();
      return;
    }

    let best: VehicleEntity | null = null;
    let bestDist = 4.8;
    for (const v of this.vehicles) {
      const d = Math.hypot(v.x - this.playerX, v.z - this.playerZ);
      if (d < bestDist) {
        bestDist = d;
        best = v;
      }
    }

    if (best) {
      if (best.isParkedLocked) {
        this.beginLockpick(best);
        return;
      }
      this.enterVehicle(best);
      if (best.isPolice) {
        this.raiseWanted(2);
        this.showToast('你搶走了嘉義縣警局巡邏車！警方通緝中');
      } else {
        this.showToast(`已上車：${best.name}`);
      }
    }
  }

  private beginLockpick(v: VehicleEntity): void {
    const difficulty = v.kind === 'sports' || v.kind === 'suv' ? 4 : 3;
    const baseWidth = difficulty === 4 ? 0.14 : 0.19;
    const width = this.activeTool === 'lockpick_kit' ? baseWidth * 1.38 : baseWidth;
    this.heldKeys.clear();
    this.lockpickHoldDir = 0;
    this.lockpick = {
      active: true,
      vehicleId: v.id,
      vehicleName: v.name,
      difficulty,
      currentPin: 0,
      pinsUnlocked: Array(difficulty).fill(false),
      cursorPos: 0.5,
      targetCenter: 0.2 + Math.random() * 0.6,
      targetWidth: width,
      tension: 100,
      lastFeedback: 'none',
    };
    this.audio.playLockClick(true);
    this.pushHudSnapshot();
  }

  public nudgeLockpick(dir: -1 | 0 | 1): void {
    this.lockpickHoldDir = dir;
  }

  public attemptLockpickPin(): void {
    if (!this.lockpick.active || this.lockpick.vehicleId === null) return;
    const v = this.vehicles.find((item) => item.id === this.lockpick.vehicleId);
    if (!v) {
      this.cancelLockpick();
      return;
    }

    const hit =
      Math.abs(this.lockpick.cursorPos - this.lockpick.targetCenter) <=
      this.lockpick.targetWidth * 0.55;

    if (hit) {
      this.audio.playLockClick(true);
      this.lockpick.lastFeedback = 'hit';
      this.lockpick.pinsUnlocked[this.lockpick.currentPin] = true;
      this.lockpick.currentPin++;

      if (this.lockpick.currentPin >= this.lockpick.difficulty) {
        this.audio.playLockUnlock();
        v.isParkedLocked = false;
        this.lockpick.active = false;
        this.lockpickHoldDir = 0;
        this.cash += 150;
        this.enterVehicle(v);
        this.showToast(`撬鎖成功！俐落發動 ${v.name} (+$150 無聲偷車獎金)`);
      } else {
        this.lockpick.targetCenter = 0.16 + Math.random() * 0.68;
      }
    } else {
      this.audio.playLockClick(false);
      this.lockpick.lastFeedback = 'miss';
      const loss = this.activeTool === 'lockpick_kit' ? 14 : 28;
      this.lockpick.tension = Math.max(0, this.lockpick.tension - loss);
      if (this.lockpick.tension <= 0) {
        this.audio.playCarAlarm();
        this.lockpick.active = false;
        this.lockpickHoldDir = 0;
        this.raiseWanted(1);
        this.showToast('撬針斷裂並觸發防盜警報！(+1 ★ 通緝)');
      }
    }
    this.pushHudSnapshot();
  }

  public smashLockedVehicleWindow(): void {
    if (!this.lockpick.active || this.lockpick.vehicleId === null) return;
    const v = this.vehicles.find((item) => item.id === this.lockpick.vehicleId);
    this.lockpick.active = false;
    this.lockpickHoldDir = 0;
    if (!v) {
      this.pushHudSnapshot();
      return;
    }

    this.audio.playGlassShatter();
    this.audio.playCarAlarm();
    this.spawnParticles(v.x, v.y + 1.15, v.z, 12, 0xbae6fd, 5.5);
    v.isParkedLocked = false;
    this.raiseWanted(1);
    this.enterVehicle(v);
    this.showToast(`已敲破車窗強行偷走 ${v.name}！觸發防盜警報 (+1 ★ 通緝)`);
    this.pushHudSnapshot();
  }

  public cancelLockpick(): void {
    if (!this.lockpick.active) return;
    this.lockpick.active = false;
    this.lockpickHoldDir = 0;
    this.showToast('已放棄撬鎖');
    this.pushHudSnapshot();
  }

  private enterVehicle(v: VehicleEntity): void {
    this.currentVehicle = v;
    v.occupiedByPlayer = true;
    v.visual.root.visible = true;
    v.speed = Math.max(0, v.speed * 0.4);

    // Clear NPC driver from seat when player takes the wheel
    if (!v.driverRemoved) {
      for (const child of v.visual.driverAnchor.children) {
        child.visible = false;
      }
      v.driverRemoved = true;
    }

    // Seat realistic human protagonist cleanly inside driverAnchor
    v.visual.driverAnchor.add(this.playerVisual.root);
    this.playerVisual.root.position.set(0, 0, 0);
    this.playerVisual.root.rotation.set(0, 0, 0);
    this.playerVisual.root.visible = true;
    if (this.playerVisual.contactShadow) {
      this.playerVisual.contactShadow.visible = false;
    }
    applyHumanPose(
      this.playerVisual,
      v.kind === 'scooter' ? 'drive_scooter' : 'drive_car',
      0,
      v.steerAngle
    );

    this.audio.playHorn();
  }

  private exitVehicle(): void {
    if (!this.currentVehicle) return;
    const v = this.currentVehicle;
    v.occupiedByPlayer = false;
    v.visual.driverAnchor.remove(this.playerVisual.root);
    this.scene.add(this.playerVisual.root);

    this.playerX = v.x - Math.cos(v.yaw) * 2.2;
    this.playerZ = v.z + Math.sin(v.yaw) * 2.2;
    this.playerY = this.world.groundHeightAt(this.playerX, this.playerZ, v.y);
    this.playerYaw = v.yaw;
    this.freeCamYaw = v.yaw + this.camYawOffset;
    this.camYawOffset = 0;
    this.currentVehicle = null;
    this.playerVisual.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.playerVisual.root.rotation.set(0, this.playerYaw, 0);
    this.playerVisual.root.visible = true;
    if (this.playerVisual.contactShadow) {
      this.playerVisual.contactShadow.visible = true;
    }
    applyHumanPose(this.playerVisual, 'idle', 0);
  }

  private raiseWanted(amount: number): void {
    const prev = this.wantedLevel;
    this.wantedLevel = Math.min(5, this.wantedLevel + amount);
    this.wantedCooldown = 18;
    if (this.wantedLevel > prev) {
      this.showToast(`通緝等級提升至 ${this.wantedLevel} ★！前往「塗裝修車廠」可消除通緝`);
    }
  }

  private damagePlayer(dmg: number): void {
    if (this.wastedSlowMoTimer > 0) return;
    if (this.armor > 0) {
      const absorb = Math.min(this.armor, dmg * 0.7);
      this.armor -= absorb;
      dmg -= absorb;
    }
    this.health = Math.max(0, this.health - dmg);
    if (this.health <= 0) {
      this.wastedReason = 'wasted';
      this.wastedSlowMoTimer = 1.65;
      this.audio.playWastedStinger();
      this.showToast('WASTED · 生命值歸零！');
    }
  }

  private collidesWithBuildings(x: number, z: number, radius: number, entityY = 0): boolean {
    for (const c of this.world.colliders) {
      const minY = c.minY ?? 0;
      if (entityY >= c.maxY - 0.5 || entityY + 1.8 <= minY) continue;
      if (
        x + radius > c.minX &&
        x - radius < c.maxX &&
        z + radius > c.minZ &&
        z - radius < c.maxZ
      ) {
        return true;
      }
    }
    return false;
  }

  private getCurrentInteriorZone(x: number, y: number, z: number) {
    for (const iz of this.world.interiorZones) {
      if (x >= iz.minX && x <= iz.maxX && z >= iz.minZ && z <= iz.maxZ && y < iz.ceilingY) {
        return iz;
      }
    }
    return null;
  }

  private updateCamera(dt: number): void {
    const targetX = this.currentVehicle ? this.currentVehicle.x : this.playerX;
    const targetY = this.currentVehicle ? this.currentVehicle.y : this.playerY;
    const targetZ = this.currentVehicle ? this.currentVehicle.z : this.playerZ;
    const yaw = this.currentVehicle
      ? this.currentVehicle.yaw + this.camYawOffset
      : this.freeCamYaw;

    const interior = this.getCurrentInteriorZone(targetX, targetY, targetZ);
    if (interior) {
      this.interiorLight.position.set(
        (interior.minX + interior.maxX) / 2,
        interior.ceilingY - 0.7,
        (interior.minZ + interior.maxZ) / 2
      );
      this.interiorLight.intensity = THREE.MathUtils.damp(this.interiorLight.intensity, 2.5, 8, dt);
    } else {
      this.interiorLight.intensity = THREE.MathUtils.damp(this.interiorLight.intensity, 0, 8, dt);
    }

    const speedRatio = this.currentVehicle
      ? Math.abs(this.currentVehicle.speed) / this.currentVehicle.maxSpeed
      : 0;

    const baseFov = this.platform === 'mobile' ? 64 : 58;
    const targetFov = baseFov + speedRatio * (this.platform === 'desktop' ? 14 : 8);
    const nextFov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
    if (Math.abs(nextFov - this.lastCamFov) > 0.08) {
      this.camera.fov = nextFov;
      this.lastCamFov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    if (this.currentVehicle && this.cameraMode === 'hood') {
      _vec3B.set(
        targetX + Math.sin(yaw) * 1.1,
        targetY + 1.55,
        targetZ + Math.cos(yaw) * 1.1
      );
      _vec3C.set(
        targetX + Math.sin(yaw) * 20,
        targetY + 1.2,
        targetZ + Math.cos(yaw) * 20
      );
      this.camPos.copy(_vec3B);
      this.camLook.copy(_vec3C);
    } else {
      const dist = interior
        ? this.currentVehicle
          ? 4.6
          : 2.4
        : this.cameraMode === 'cinematic'
          ? 18
          : this.currentVehicle
            ? this.platform === 'mobile'
              ? 8.8
              : 10.2
            : 5.6;
      const height = interior
        ? Math.min(interior.ceilingY - 0.85, this.currentVehicle ? 2.1 : 1.58)
        : this.cameraMode === 'cinematic'
          ? 7.5
          : (this.currentVehicle ? 3.8 : 2.6) + this.camPitchOffset * 4.5;

      let desiredX = targetX - Math.sin(yaw) * dist;
      let desiredZ = targetZ - Math.cos(yaw) * dist;
      const desiredY = targetY + height;

      if (interior && !this.currentVehicle) {
        desiredX = THREE.MathUtils.clamp(desiredX, interior.minX + 0.5, interior.maxX - 0.5);
        desiredZ = THREE.MathUtils.clamp(desiredZ, interior.minZ + 0.5, interior.maxZ - 0.5);
      }

      this.camPos.x = THREE.MathUtils.damp(this.camPos.x, desiredX, interior ? 12 : 8, dt);
      this.camPos.y = THREE.MathUtils.damp(this.camPos.y, desiredY, interior ? 12 : 7, dt);
      this.camPos.z = THREE.MathUtils.damp(this.camPos.z, desiredZ, interior ? 12 : 8, dt);

      const lookAhead = interior ? 2.2 : this.currentVehicle ? 4.5 : 1.5;
      _vec3C.set(
        targetX + Math.sin(yaw) * lookAhead,
        targetY + (interior ? 1.25 : 1.4),
        targetZ + Math.cos(yaw) * lookAhead
      );
      this.camLook.lerp(_vec3C, 1 - Math.exp(-12 * dt));
    }

    if (this.shakeIntensity > 0.005) {
      this.camera.position.set(
        this.camPos.x + (Math.random() - 0.5) * this.shakeIntensity,
        this.camPos.y + (Math.random() - 0.5) * this.shakeIntensity,
        this.camPos.z + (Math.random() - 0.5) * this.shakeIntensity
      );
      this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 10, dt);
    } else {
      this.camera.position.copy(this.camPos);
    }
    this.camera.lookAt(this.camLook);
  }

  private spawnParticles(
    x: number,
    y: number,
    z: number,
    count: number,
    colorHex: number,
    speed: number
  ): void {
    const maxParticles = this.platform === 'desktop' ? 85 : this.platform === 'tablet' ? 50 : 30;
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= maxParticles) break;
      const mat = new THREE.SpriteMaterial({
        map: this.smokeTex,
        color: colorHex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(x, y, z);
      sprite.scale.setScalar(0.6);
      this.scene.add(sprite);
      this.particles.push({
        mesh: sprite,
        vx: (Math.random() - 0.5) * speed,
        vy: Math.random() * speed * 0.6 + 0.8,
        vz: (Math.random() - 0.5) * speed,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.35,
        scaleStart: 0.55,
        scaleEnd: 2.2,
      });
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        p.mesh.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      const t = p.life / p.maxLife;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.scale.setScalar(THREE.MathUtils.lerp(p.scaleStart, p.scaleEnd, t));
      p.mesh.material.opacity = 0.72 * (1 - t);
    }
  }

  private showToast(msg: string): void {
    this.toastMessage = msg;
    this.toastTimer = 4.0;
  }

  private pushHudSnapshot(): void {
    const px = this.currentVehicle ? this.currentVehicle.x : this.playerX;
    const py = this.currentVehicle ? this.currentVehicle.y : this.playerY;
    const pz = this.currentVehicle ? this.currentVehicle.z : this.playerZ;
    const yaw = this.currentVehicle ? this.currentVehicle.yaw : this.playerYaw;

    let nearVehiclePrompt: string | null = null;
    if (!this.currentVehicle) {
      let bestDist = 4.8;
      for (const v of this.vehicles) {
        const d = Math.hypot(v.x - px, v.z - pz);
        if (d < bestDist) {
          bestDist = d;
          nearVehiclePrompt = v.isParkedLocked
            ? `按 F 撬鎖／敲破車窗偷車：${v.name} [已上鎖]`
            : `按 F 上車：${v.name}`;
        }
      }
    }

    let nearActionPrompt: string | null = null;
    for (const ia of this.world.interiorActions) {
      if (Math.hypot(px - ia.x, pz - ia.z) < ia.radius) {
        if (ia.actionType === 'salt_dry' && this.saltDryingActive) {
          const left = Math.max(1, Math.ceil(this.saltDryingDuration - this.saltDryingElapsed));
          nearActionPrompt = `正在日曬結晶中... 剩 ${left} 秒 (收成 +5 包海鹽)`;
        } else if (ia.actionType === 'salt_sell') {
          const batches = Math.floor(this.saltBags / 5);
          nearActionPrompt =
            batches >= 1
              ? `按 E 賣出 ${batches * 5} 包海鹽 (+$${batches * 200})`
              : `目前有 ${this.saltBags} 包海鹽 (需滿 5 包才可賣 $200)`;
        } else {
          nearActionPrompt = ia.prompt;
        }
        break;
      }
    }
    if (!nearActionPrompt && !this.mission.active) {
      for (const m of this.world.missionTriggers) {
        if (Math.hypot(px - m.x, pz - m.z) < 7.0) {
          nearActionPrompt = m.label;
          break;
        }
      }
    }

    const blips: MinimapBlip[] = [
      {
        x: this.world.sprayZone.x,
        z: this.world.sprayZone.z,
        type: 'spray',
        color: '#22c55e',
      },
      {
        x: this.world.fuelZone.x,
        z: this.world.fuelZone.z,
        type: 'gas',
        color: '#ef4444',
      },
      { x: 112, z: -348, type: 'salt', color: '#f8fafc', label: '洲南曬鹽' },
      { x: -38, z: 2985, type: 'salt', color: '#f8fafc', label: '井仔腳曬鹽' },
    ];
    if (this.gpsTarget) {
      blips.push({
        x: this.gpsTarget.x,
        z: this.gpsTarget.z,
        type: 'gps',
        color: '#38bdf8',
      });
    }
    if (this.mission.active) {
      blips.push({
        x: this.mission.targetX,
        z: this.mission.targetZ,
        type: 'mission',
        color: '#facc15',
        emphasis: true,
      });
    } else {
      for (const m of this.world.missionTriggers) {
        blips.push({ x: m.x, z: m.z, type: 'mission', color: '#facc15' });
      }
    }
    const activeCh =
      !this.storyCompleted && this.storyChapterIndex < BUDAI_STORY_CHAPTERS.length
        ? BUDAI_STORY_CHAPTERS[this.storyChapterIndex]
        : null;
    if (activeCh) {
      blips.push({
        x: activeCh.targetX,
        z: activeCh.targetZ,
        type: 'story',
        color: '#f43f5e',
      });
    }

    for (const sc of this.world.schoolCampuses) {
      blips.push({
        x: sc.x,
        z: sc.z,
        type: 'school',
        color: sc.accentColor,
        label: sc.shortName,
      });
    }

    for (const v of this.vehicles) {
      if (v.isPolice && !v.occupiedByPlayer) {
        blips.push({ x: v.x, z: v.z, type: 'police', color: '#ef4444' });
      }
    }

    const mpPlayersHud: RemotePlayerHud[] = [];
    for (const entry of this.remotePlayers.values()) {
      const s = entry.state;
      mpPlayersHud.push({
        id: s.id,
        name: s.name,
        protagonist: s.protagonist,
        x: s.x,
        z: s.z,
        district: s.district,
        inVehicle: s.inVehicle,
        vehicleName: s.vehicleName,
      });
      blips.push({
        x: s.x,
        z: s.z,
        type: 'player',
        color: '#22d3ee',
        label: s.name,
      });
    }

    const story: StoryState = {
      chapter: this.storyCompleted ? BUDAI_STORY_CHAPTERS.length : this.storyChapterIndex + 1,
      totalChapters: BUDAI_STORY_CHAPTERS.length,
      chapterTitle: activeCh ? activeCh.title : '全主線章節完成',
      objective: activeCh ? activeCh.objective : '恭喜通關！繼續暢遊布袋海岸與台南北門支線及曬鹽賺錢',
      targetX: activeCh ? activeCh.targetX : -92,
      targetZ: activeCh ? activeCh.targetZ : 16,
      completed: this.storyCompleted,
      activeDialogue: this.activeDialogue,
    };

    const intro: IntroState = {
      shotIndex: this.introShotIndex,
      progress: THREE.MathUtils.clamp(this.introElapsed / this.introDuration, 0, 1),
      captionTitle: this.introCaptionTitle,
      captionSubtitle: this.introCaptionSubtitle,
    };

    const activeCamYaw = this.currentVehicle
      ? this.currentVehicle.yaw + this.camYawOffset
      : this.freeCamYaw;

    this.onHudUpdate({
      phase: this.phase,
      wastedReason: this.wastedReason,
      platform: this.platform,
      timeOfDay: this.timeOfDay,
      worldHour: this.worldHour,
      weather: this.weather.state,
      weatherLabel: WEATHER_LABEL[this.weather.state],
      renderScale: this.renderScale,
      cameraMode: this.cameraMode,
      protagonist: this.activeProtagonist,
      protagonistName: this.activeProtagonist === 'ahhai' ? '阿海 Ah-Hai' : '小嵐 Xiao-Lan',
      skyZoomActive: this.skyZoomTimer > 0,
      bloomEnabled: this.bloomEnabled,
      activeTool: this.activeTool,
      flashlightOn: this.flashlightOn,
      radioStation: this.audio.getRadioStation(),
      radioLabel: this.audio.getRadioLabel(),
      cash: this.cash,
      health: Math.round(this.health),
      armor: Math.round(this.armor),
      wantedLevel: this.wantedLevel,
      wantedCooldown: Math.ceil(this.wantedCooldown),
      inVehicle: Boolean(this.currentVehicle),
      vehicleName: this.currentVehicle?.name ?? '步行探索',
      vehicleKind: this.currentVehicle?.kind ?? null,
      speedKmh: this.currentVehicle ? Math.round(Math.abs(this.currentVehicle.speed) * 3.8) : 0,
      nitro: Math.round(this.nitro),
      district: this.world.getDistrictAt(px, pz, py),
      bgmLabel: this.audio.getBgmLabel(),
      bgmEnabled: this.audio.isBgmEnabled(),
      nearVehiclePrompt,
      nearActionPrompt,
      playerX: px,
      playerZ: pz,
      playerYaw: yaw,
      camYaw: activeCamYaw,
      packagesFound: this.packagesFound,
      packagesTotal: this.world.collectibles.length,
      saltBags: this.saltBags,
      saltDryingActive: this.saltDryingActive,
      saltDryingProgress: this.saltDryingActive
        ? THREE.MathUtils.clamp(this.saltDryingElapsed / this.saltDryingDuration, 0, 1)
        : 0,
      saltDryingSecondsLeft: this.saltDryingActive
        ? Math.max(0, Math.ceil(this.saltDryingDuration - this.saltDryingElapsed))
        : 0,
      mission: { ...this.mission },
      story,
      intro,
      lockpick: {
        ...this.lockpick,
        pinsUnlocked: [...this.lockpick.pinsUnlocked],
      },
      gpsTarget: this.gpsTarget,
      blips,
      toastMessage: this.toastMessage,
      isMuted: this.audio.isMuted(),
      fps: this.currentFps,
      mpConnected: this.mpConnected,
      mpClientId: this.mpClientId,
      mpRoom: this.mpRoom,
      mpPlayerName: this.mpPlayerName,
      mpPlayers: mpPlayersHud,
      mpChat: [...this.mpChat],
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    if (this.mpReconnectTimer !== null) {
      clearTimeout(this.mpReconnectTimer);
      this.mpReconnectTimer = null;
    }
    try {
      this.mpWs?.close();
    } catch {
      // ignore close error
    }
    this.clearAllRemotePlayers();

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('resize', this.onResize);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);

    this.audio.dispose();
    this.contactShadowTex.dispose();
    this.smokeTex.dispose();
    this.currentEnvRT?.dispose();
    this.currentSkyTex?.dispose();
    this.rain?.dispose();
    this.pmremGenerator.dispose();
    this.world.disposables.forEach((d) => d.dispose());
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
