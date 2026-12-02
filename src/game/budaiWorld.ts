import * as THREE from 'three';
import { LandmarkDef, SchoolCampusDef } from '../types/game';
import {
  addInteriorAction,
  BoxCollider,
  BuildingBuildContext,
  buildEnterableBuilding,
  buildEnterableTownHouse,
  createTownHouseAssetCache,
  DoorSide,
  InteriorActionZone,
  InteriorZone,
  populateCottageInterior,
  populateFishMarketInterior,
  populateGarageInterior,
  populatePoliceInterior,
  populateStore711Interior,
  populateTempleInterior,
} from './interiors';
import { createFerryShipMesh, createFishingBoatMesh } from './models';
import {
  createAsphaltNormalTexture,
  createAsphaltRoughnessTexture,
  createAsphaltTexture,
  createBasketballCourtTexture,
  createBoardwalkWoodTexture,
  createBridgeDeckTexture,
  createBuildingFacadeTexture,
  createCoastalTerrainTexture,
  createConcreteNormalTexture,
  createConcreteSeawallTexture,
  createCorrugatedMetalTexture,
  createCorrugatedNormalTexture,
  createCurbTexture,
  createFoliageTexture,
  createHighwayAsphaltTexture,
  createIntersectionTexture,
  createOysterShellTexture,
  createPaddyFieldTexture,
  createPaintedSteelTexture,
  createPaverNormalTexture,
  createPlazaPaverTexture,
  createRollerShutterTexture,
  createRoofTileNormalTexture,
  createSaltMoundTexture,
  createSaltPanTexture,
  createSandbarTexture,
  createSidewalkTexture,
  createSignboardTexture,
  createSolarPanelTexture,
  createStreetSignTexture,
  createTaiwanWallTileTexture,
  createTempleRoofTexture,
  createTileWallNormalTexture,
  createTrackTexture,
  createTreeBarkTexture,
  createWaterNormalTexture,
  createWoodNormalTexture,
  upgradeWorldMaterialsWithPolyHaven,
} from './textures';

export type { BoxCollider, InteriorActionZone, InteriorZone };

export interface StuntRamp {
  x: number;
  z: number;
  halfW: number;
  halfL: number;
  yaw: number;
  height: number;
}

export interface CollectibleItem {
  id: number;
  x: number;
  z: number;
  y: number;
  mesh: THREE.Group;
  collected: boolean;
}

export interface BuildingFootprint {
  x: number;
  z: number;
  w: number;
  d: number;
  color: string;
}

// 出生點西側的淺灘（港口水域邊緣）：可涉水前進，地面深度約到膝蓋
export const SHALLOW_WADING_BOUNDS = { minX: -120, maxX: -96, minZ: -28, maxZ: 110 };
export const SHALLOW_WADING_DEPTH = -0.35;

export function isShallowWadingAt(x: number, z: number): boolean {
  const b = SHALLOW_WADING_BOUNDS;
  return x >= b.minX && x < b.maxX && z >= b.minZ && z <= b.maxZ;
}

export const WORLD_BOUNDS = {
  minX: -1400,
  maxX: 1500,
  minZ: -2100,
  maxZ: 3420,
};

export interface Hwy61RampDef {
  id: string;
  name: string;
  zGround: number;
  zDeck: number;
  zMergeEnd: number;
}

export const HWY61_RAMPS: Hwy61RampDef[] = [
  { id: 'guogou', name: '過溝交流道', zGround: -1440, zDeck: -1340, zMergeEnd: -1240 },
  { id: 'salt', name: '布袋一 / 鹽場交流道', zGround: -340, zDeck: -240, zMergeEnd: -140 },
  { id: 'downtown', name: '布袋二 / 市區 172 交流道', zGround: 126, zDeck: 26, zMergeEnd: -74 },
  { id: 'haomeili', name: '好美里交流道', zGround: 1290, zDeck: 1190, zMergeEnd: 1090 },
  { id: 'beimen', name: '台南北門交流道', zGround: 2480, zDeck: 2380, zMergeEnd: 2280 },
];

// [cx, cz, w, d, hasSolar]
export const BUDAI_FISHPONDS: Array<[number, number, number, number, boolean]> = [
  // North Guogou -> Salt Field aquaculture basin
  [96, -1080, 112, 220, true],
  [96, -740, 112, 240, true],
  [224, -1080, 82, 220, true],
  [224, -740, 82, 240, false],
  [374, -1440, 148, 120, false],
  [374, -1120, 148, 280, true],
  [374, -720, 148, 260, true],
  [374, -360, 148, 180, true],
  // Downtown East & Longgong South fishponds
  [374, -160, 148, 110, false],
  [374, 140, 148, 170, true],
  [374, 380, 148, 170, true],
  // Mid-East Daliao / Zhenliao solar fishponds (east of 台61, trimmed north of Guilin ES)
  [690, -418, 200, 115, true],
  [690, -140, 210, 120, true],
  [690, 140, 210, 160, true],
  [690, 420, 210, 200, false],
  // South Coastal Longjiang -> Haomeili fishponds
  [96, 540, 112, 180, false],
  [96, 820, 112, 220, true],
  [96, 1040, 112, 160, false],
  [224, 540, 82, 180, true],
  [224, 860, 82, 260, true],
  [374, 540, 148, 180, true],
  [374, 860, 148, 280, true],
  [374, 1100, 148, 120, false],
  // Tainan Beimen coastal aquaculture basins (台南北門魚塭區)
  [374, 2400, 148, 120, false],
  [374, 2790, 148, 160, true],
  [374, 3010, 148, 160, true],
  [690, 2600, 200, 140, true],
  [690, 2810, 200, 140, false],
];

// [cx, cz, w, d]
export const BUDAI_PADDY_FIELDS: Array<[number, number, number, number]> = [
  [1040, -370, 290, 180],
  [1040, -140, 290, 120],
  [1040, 150, 290, 170],
  [1040, 380, 290, 170],
  [1360, -140, 220, 180],
  [1360, 150, 220, 180],
];

export const BUDAI_SCHOOL_CAMPUSES: SchoolCampusDef[] = [
  {
    id: 'budai_es',
    name: '嘉義縣布袋鎮布袋國民小學',
    shortName: '布袋國小',
    subtitle: 'BUDAI ELEMENTARY SCHOOL',
    kind: 'elementary',
    x: 130,
    z: 51,
    w: 52,
    d: 46,
    hasTrack: true,
    wallColor: 0xfef3c7,
    roofColor: 0xb91c1c,
    accentColor: '#eab308',
  },
  {
    id: 'budai_jhs',
    name: '嘉義縣立布袋國民中學',
    shortName: '布袋國中',
    subtitle: 'BUDAI JUNIOR HIGH SCHOOL',
    kind: 'junior_high',
    x: 130,
    z: 208,
    w: 54,
    d: 48,
    hasTrack: true,
    wallColor: 0xe2e8f0,
    roofColor: 0x1d4ed8,
    accentColor: '#60a5fa',
  },
  {
    id: 'buxin_es',
    name: '嘉義縣布袋鎮布新國民小學',
    shortName: '布新國小',
    subtitle: 'BUXIN ELEMENTARY SCHOOL',
    kind: 'elementary',
    x: -68,
    z: 208,
    w: 48,
    d: 44,
    hasTrack: false,
    wallColor: 0xdbeafe,
    roofColor: 0x0284c7,
    accentColor: '#38bdf8',
  },
  {
    id: 'guogou_es',
    name: '嘉義縣布袋鎮過溝國民小學',
    shortName: '過溝國小',
    subtitle: 'GUOGOU ELEMENTARY SCHOOL',
    kind: 'elementary',
    x: 58,
    z: -1610,
    w: 48,
    d: 44,
    hasTrack: true,
    wallColor: 0xfde68a,
    roofColor: 0xc2410c,
    accentColor: '#fb923c',
  },
  {
    id: 'guogou_jhs',
    name: '嘉義縣立過溝國民中學',
    shortName: '過溝國中',
    subtitle: 'GUOGOU JUNIOR HIGH SCHOOL',
    kind: 'junior_high',
    x: 130,
    z: -1610,
    w: 54,
    d: 48,
    hasTrack: true,
    wallColor: 0xf1f5f9,
    roofColor: 0xb91c1c,
    accentColor: '#f87171',
  },
  {
    id: 'xinwen_es',
    name: '嘉義縣布袋鎮新塭國民小學',
    shortName: '新塭國小',
    subtitle: 'XINWEN ELEMENTARY SCHOOL',
    kind: 'elementary',
    x: 224,
    z: -1610,
    w: 52,
    d: 46,
    hasTrack: true,
    wallColor: 0xd1fae5,
    roofColor: 0x0f766e,
    accentColor: '#2dd4bf',
  },
  {
    id: 'yongan_es',
    name: '嘉義縣布袋鎮永安國民小學',
    shortName: '永安國小',
    subtitle: 'YONGAN ELEMENTARY SCHOOL',
    kind: 'elementary',
    x: 224,
    z: 335,
    w: 52,
    d: 46,
    hasTrack: false,
    wallColor: 0xfef9c3,
    roofColor: 0xca8a04,
    accentColor: '#facc15',
  },
  {
    id: 'guilin_es',
    name: '嘉義縣布袋鎮貴林國民小學',
    shortName: '貴林國小',
    subtitle: 'GUILIN ELEMENTARY SCHOOL',
    kind: 'elementary',
    x: 690,
    z: -305,
    w: 54,
    d: 46,
    hasTrack: true,
    wallColor: 0xecfccb,
    roofColor: 0x4d7c0f,
    accentColor: '#a3e635',
  },
  {
    id: 'jingshan_es',
    name: '嘉義縣布袋鎮景山國民小學',
    shortName: '景山國小',
    subtitle: 'JINGSHAN ELEMENTARY SCHOOL',
    kind: 'elementary',
    x: 1290,
    z: -360,
    w: 52,
    d: 46,
    hasTrack: false,
    wallColor: 0xe0f2fe,
    roofColor: 0x0369a1,
    accentColor: '#38bdf8',
  },
  {
    id: 'xincen_es',
    name: '嘉義縣布袋鎮新岑國民小學',
    shortName: '新岑國小',
    subtitle: 'XINCEN ELEMENTARY SCHOOL',
    kind: 'elementary',
    x: -68,
    z: 1050,
    w: 52,
    d: 46,
    hasTrack: false,
    wallColor: 0xfdf4ff,
    roofColor: 0x7e22ce,
    accentColor: '#c084fc',
  },
  {
    id: 'haomei_es',
    name: '嘉義縣布袋鎮好美國民小學',
    shortName: '好美國小',
    subtitle: 'HAOMEI ELEMENTARY SCHOOL',
    kind: 'elementary',
    x: 224,
    z: 1250,
    w: 52,
    d: 46,
    hasTrack: false,
    wallColor: 0xfce7f3,
    roofColor: 0xdb2777,
    accentColor: '#f472b6',
  },
];

export interface CampusStudentSpawn {
  campusId: string;
  campusName: string;
  campusX: number;
  campusZ: number;
  kind: 'junior_high' | 'elementary';
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  isRunning: boolean;
  seed: number;
}

export const BUDAI_BUILDING_FOOTPRINTS: BuildingFootprint[] = [];

export interface WorldRefs {
  colliders: BoxCollider[];
  ramps: StuntRamp[];
  collectibles: CollectibleItem[];
  boats: Array<{ mesh: THREE.Group; baseY: number; phase: number }>;
  windTurbineRotors: THREE.Group[];
  paddleWheels: THREE.Mesh[];
  interiorZones: InteriorZone[];
  interiorActions: InteriorActionZone[];
  buildingFootprints: BuildingFootprint[];
  schoolCampuses: SchoolCampusDef[];
  studentSpawnSpecs: CampusStudentSpawn[];
  streetLampGlowMats: THREE.MeshStandardMaterial[];
  signEmissiveMats: THREE.MeshStandardMaterial[];
  facadeMaterials: THREE.MeshStandardMaterial[];
  waterMaterial: THREE.MeshPhysicalMaterial;
  waterNormalTex: THREE.DataTexture;
  waterUniforms: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uDeepColor: { value: THREE.Color };
    uShallowColor: { value: THREE.Color };
  };
  groundHeightAt: (x: number, z: number, currentY?: number) => number;
  isWaterAt: (x: number, z: number) => boolean;
  isShallowWadingAt: (x: number, z: number) => boolean;
  updateSignals: (time: number) => void;
  getDistrictAt: (x: number, z: number, currentY?: number) => string;
  sprayZone: { x: number; z: number; radius: number };
  fuelZone: { x: number; z: number; radius: number };
  missionTriggers: Array<{
    id:
      | 'oyster_express'
      | 'salt_smuggler'
      | 'high_heel_stunt'
      | 'haomeili_express'
      | 'campus_courier'
      | 'beimen_salt_run'
      | 'puppet_delivery';
    x: number;
    z: number;
    label: string;
    ringMesh: THREE.Mesh;
  }>;
  landmarks: LandmarkDef[];
  roadAvenuesX: number[];
  roadStreetsZ: number[];
  disposables: Array<{ dispose: () => void }>;
}

// Real-Scale Budai Township + Tainan Beimen Corridor Road Network (~2.9 km E-W x 5.5 km N-S)
export const ROAD_AVENUES_X = [-125, -104, -38, 24, 92, 168, 280, 468, 860, 1220];
export const ROAD_STREETS_Z = [
  -1700, -1520, -1360, -900, -480, -240, -160, -90, 16, 86, 156, 260, 410, 660, 920, 1180, 1320,
  2480, 2680, 2900, 3120,
];
export const ROAD_WIDTH = 12;

export const BUDAI_LANDMARKS: LandmarkDef[] = [
  { id: 'fish_market', name: '布袋觀光魚市 (可進入)', subtitle: 'Budai Fish Market Hall', x: -68, z: -7, color: '#06b6d4' },
  { id: 'buxin_bridge', name: '布新跨港大橋', subtitle: 'Buxin Harbor Bridge', x: -104, z: -50, color: '#ef4444' },
  { id: 'yacht_marina', name: '布袋第三漁港 · 遊艇碼頭', subtitle: 'Budai Yacht Marina Piers', x: -210, z: -82, color: '#38bdf8' },
  { id: 'high_heel', name: '高跟鞋教堂 · 海景公園', subtitle: 'High-Heel Church (可進入)', x: -220, z: -185, color: '#38bdf8' },
  { id: 'commercial_port', name: '布袋商港 · 澎湖客輪碼頭', subtitle: 'Commercial Port & Terminal', x: -480, z: 136, color: '#0ea5e9' },
  { id: 'lighthouse', name: '布袋外港防波堤燈塔', subtitle: 'Outer Breakwater Lighthouse', x: -1190, z: 287, color: '#f43f5e' },
  { id: 'temple', name: '布袋嘉應廟 (可進入)', subtitle: 'Jiaying Mazu Temple', x: 58, z: -10, color: '#f97316' },
  { id: 'police', name: '布袋鎮公所 · 派出所 (可進入)', subtitle: 'Budai Police Station', x: 58, z: 50, color: '#3b82f6' },
  { id: 'school', name: '布袋國小 · 布袋國中 (可進入)', subtitle: 'Budai Schools & Tracks', x: 130, z: 51, color: '#eab308' },
  { id: 'spray', name: '海港塗裝修車廠 (可開入)', subtitle: "Pay 'n' Spray Garage", x: 58, z: 120, color: '#22c55e' },
  { id: 'cpc_gas', name: '中油布袋加油站 (滿氮氣)', subtitle: 'CPC Gas & Nitro Station', x: 130, z: 120, color: '#ef4444' },
  { id: 'shop_711', name: '7-11 布袋港店 (可進入)', subtitle: 'Convenience Store', x: -68, z: 120, color: '#10b981' },
  { id: 'oyster_shop', name: '布袋蚵仔包老店 (可進入)', subtitle: 'Oyster Eatery Shophouse', x: -6, z: -6, color: '#f59e0b' },
  { id: 'zhounan_salt', name: '洲南鹽場 · 文化館 (可進入曬鹽)', subtitle: 'Zhounan Salt Field', x: 92, z: -290, color: '#f8fafc' },
  { id: 'guogou_temple', name: '過溝建德宮 · 過溝國中小', subtitle: 'Guogou Jiande Temple', x: 58, z: -1400, color: '#fb923c' },
  { id: 'xinwen_village', name: '新塭水產聚落 · 新塭國小', subtitle: 'Xinwen Aquaculture Hub', x: 224, z: -1400, color: '#facc15' },
  { id: 'guogou_wind', name: '北布袋海岸 · 風力發電群', subtitle: 'Northern Dike Wind Farm', x: 180, z: -1700, color: '#a3e635' },
  { id: 'daliao_village', name: '大寮振寮 · 貴林/景山校區', subtitle: 'Daliao Countryside & Schools', x: 910, z: 52, color: '#84cc16' },
  { id: 'coastal_dike_road', name: '西岸海堤景觀公路 (新岑國小)', subtitle: 'Western Seawall Scenic Road', x: -125, z: 820, color: '#22d3ee' },
  { id: 'longjiang_port', name: '龍江漁村 · 沿岸堤防', subtitle: 'Longjiang Coastal Village', x: 58, z: 625, color: '#2dd4bf' },
  { id: 'haomeili', name: '好美里 3D 彩繪村 (好美國小)', subtitle: 'Haomeili Painted Village', x: -26, z: 1214, color: '#ec4899' },
  { id: 'wetland', name: '好美寮自然保護區 · 蚵架棧道', subtitle: 'Haomeiliao Lagoon & Racks', x: 0, z: 1620, color: '#14b8a6' },
  { id: 'hwy61', name: '台61線西濱快速公路 (延至台南北門 5交流道)', subtitle: 'Expwy 61 5.2km Viaduct', x: 520, z: 16, color: '#34d399' },
  { id: 'beimen_nankunshen', name: '台南北門南鯤鯓代天府 (可進入)', subtitle: 'Nankunshen Daitian Temple', x: 315, z: 2545, color: '#ea580c' },
  { id: 'beimen_visitor', name: '台南北門遊客中心 (可進入)', subtitle: 'Beimen Visitor Center', x: 96, z: 2630, color: '#0ea5e9' },
  { id: 'beimen_crystal_church', name: '台南北門水晶教堂', subtitle: 'Beimen Crystal Church', x: -36, z: 2740, color: '#38bdf8' },
  { id: 'beimen_jingzijiao_salt', name: '北門井仔腳瓦盤鹽田 (可曬鹽賺錢)', subtitle: 'Jingzijiao Tile-Paved Salt Field', x: -38, z: 2985, color: '#f8fafc' },
];

export function buildBudaiWorld(
  scene: THREE.Scene,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  isMobileProfile: boolean
): WorldRefs {
  const colliders: BoxCollider[] = [];
  const interiorZones: InteriorZone[] = [];
  const interiorActions: InteriorActionZone[] = [];
  const buildingFootprints: BuildingFootprint[] = [];
  const ramps: StuntRamp[] = [
    { x: -245, z: -130, halfW: 3.8, halfL: 6.5, yaw: 0, height: 3.3 },
    { x: 130, z: -335, halfW: 3.8, halfL: 6.5, yaw: Math.PI / 2, height: 3.0 },
    { x: -960, z: 270, halfW: 3.8, halfL: 6.5, yaw: -Math.PI / 2, height: 3.2 },
  ];
  const collectibles: CollectibleItem[] = [];
  const boats: Array<{ mesh: THREE.Group; baseY: number; phase: number }> = [];
  const windTurbineRotors: THREE.Group[] = [];
  const paddleWheels: THREE.Mesh[] = [];
  const studentSpawnSpecs: CampusStudentSpawn[] = [];
  const streetLampGlowMats: THREE.MeshStandardMaterial[] = [];
  const signEmissiveMats: THREE.MeshStandardMaterial[] = [];
  const facadeMaterials: THREE.MeshStandardMaterial[] = [];
  const disposables: Array<{ dispose: () => void }> = [];

  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // --- 1. WATER, BRIDGES & 5.2KM ELEVATED HWY 61 TOPOLOGY (BUDAI <-> TAINAN BEIMEN) ---
  const isOnBridge = (x: number, z: number): boolean => {
    // 1. 布新跨港大橋 at x = -104, z: -76..-24
    if (Math.abs(x - -104) <= 6.8 && z >= -76 && z <= -24) return true;
    // 2. Town, Rural & Frontage canal bridges over Longgong Creek
    for (const bx of [-38, 24, 92, 168, 280, 468, 860, 1220]) {
      if (Math.abs(x - bx) <= 6.8 && z >= -74 && z <= -26) return true;
    }
    // 2b. 台17線五王跨河大橋 (Budai -> Tainan Beimen Estuary Bridge at x = 168, z: 1875..2265)
    if (Math.abs(x - 168) <= 7.2 && z >= 1875 && z <= 2265) return true;
    // 3. 台61線 Mainline Viaduct (x: 505..535, z: -1950..3250)
    if (x >= 505 && x <= 535 && z >= -1950 && z <= 3250) return true;
    // 4. 台61線 5 Drivable Ramps + Acceleration Merge Lanes (x: 481..506)
    if (x >= 481 && x <= 506) {
      for (const r of HWY61_RAMPS) {
        const zLo = Math.min(r.zGround, r.zMergeEnd);
        const zHi = Math.max(r.zGround, r.zMergeEnd);
        if (z >= zLo && z <= zHi) return true;
      }
    }
    // 5. Haomeiliao Wetland Wooden Boardwalk (x: -90..90, z: 1410..1770)
    if (Math.abs(x) <= 8 && z >= 1340 && z <= 1770) return true;
    if (Math.abs(x) <= 95 && z >= 1595 && z <= 1635) return true;
    return false;
  };

  const isWaterAt = (x: number, z: number): boolean => {
    if (isOnBridge(x, z)) return false;

    // Commercial Port Reclaimed Apron (x: -880..-96, z: 110..280) & Long Breakwaters
    if (x >= -880 && x <= -96 && z >= 110 && z <= 280) return false;
    if (x >= -1240 && x <= -840 && z >= 92 && z <= 112) return false;
    if (x >= -1240 && x <= -840 && z >= 278 && z <= 298) return false;

    // Outer Sandbar (外傘頂洲南端沙洲)
    if (x >= -1340 && x <= -1140 && z >= -1280 && z <= -480) return false;

    // Western Taiwan Strait coastline profile
    if (x < -360 && z < 92) return true;
    if (x < -96 && z > -28 && z < 110) return true;
    if (x < -145 && z > 298) return true;
    if (x < -88 && z < -290) return true;

    // Northern Sea Dike, Bazhang/Jishui Estuary (z: 1880..2260), and South of Beimen Coast (z > 3320)
    if (z < -1880 || z > 3320) return true;
    if (z > 1880 && z < 2260) return true;

    // Longgong Creek / Inner Harbor Channel (z: -72..-28)
    if (z >= -72 && z <= -28 && x < 1350) return true;

    // Haomeiliao Southern Lagoon around Boardwalk
    if (z >= 1420 && z <= 1880 && x >= -145 && x <= 140) return true;

    return false;
  };

  const groundHeightAt = (x: number, z: number, currentY = 0): number => {
    // 1. 台61線 Mainline Viaduct Deck (y = 11.5): NEVER snap ground vehicles/pedestrians passing underneath!
    if (x >= 505 && x <= 535 && z >= -1950 && z <= 3250) {
      if (currentY >= 4.2) return 11.5;
    }
    // 5 Drivable Ramps + Acceleration Lanes (x: 481..506)
    if (x >= 481 && x <= 506) {
      for (const r of HWY61_RAMPS) {
        const zDeckLo = Math.min(r.zDeck, r.zMergeEnd);
        const zDeckHi = Math.max(r.zDeck, r.zMergeEnd);
        if (z >= zDeckLo && z <= zDeckHi && currentY >= 4.2) {
          return 11.5;
        }
        const zSlopeLo = Math.min(r.zGround, r.zDeck);
        const zSlopeHi = Math.max(r.zGround, r.zDeck);
        if (z >= zSlopeLo && z <= zSlopeHi) {
          const t = THREE.MathUtils.clamp((z - r.zGround) / (r.zDeck - r.zGround), 0, 1);
          const rampY = t * 11.5;
          if ((t <= 0.36 && currentY <= 4.0) || Math.abs(currentY - rampY) <= 4.0) {
            return rampY;
          }
        }
      }
    }

    // 2. 布新橋 arched deck
    if (Math.abs(x - -104) <= 6.8 && z >= -76 && z <= -24) {
      const t = (z - -76) / 52;
      return Math.sin(t * Math.PI) * 5.2;
    }
    // 2b. 台17線五王跨海大橋 (Budai <-> Tainan Beimen)
    if (Math.abs(x - 168) <= 7.2 && z >= 1875 && z <= 2265) {
      const t = (z - 1875) / 390;
      return Math.sin(t * Math.PI) * 5.8;
    }
    // 3. Canal bridges
    for (const bx of [-38, 24, 92, 168, 280, 468, 860, 1220]) {
      if (Math.abs(x - bx) <= 6.8 && z >= -74 && z <= -26) {
        const t = (z - -74) / 48;
        return Math.sin(t * Math.PI) * 2.5;
      }
    }

    // 4. Haomeiliao Wetland Wooden Boardwalk
    if (
      (Math.abs(x) <= 8 && z >= 1340 && z <= 1770) ||
      (Math.abs(x) <= 95 && z >= 1595 && z <= 1635)
    ) {
      return 0.75;
    }

    // 5. Stunt ramps
    for (const r of ramps) {
      const dx = x - r.x;
      const dz = z - r.z;
      const cos = Math.cos(-r.yaw);
      const sin = Math.sin(-r.yaw);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      if (Math.abs(lx) <= r.halfW && Math.abs(lz) <= r.halfL) {
        const progress = (lz + r.halfL) / (r.halfL * 2);
        return progress * r.height;
      }
    }

    if (isWaterAt(x, z)) return isShallowWadingAt(x, z) ? SHALLOW_WADING_DEPTH : -1.2;
    return 0;
  };

  const deckHeightAt = (x: number, z: number): number => {
    if (x >= 505 && x <= 535 && z >= -1950 && z <= 3250) return 11.5;
    return groundHeightAt(x, z, 11.5);
  };

  const getDistrictAt = (x: number, z: number, currentY = 0): string => {
    for (const iz of interiorZones) {
      if (x >= iz.minX && x <= iz.maxX && z >= iz.minZ && z <= iz.maxZ && currentY < iz.ceilingY) {
        return `${iz.name}（室內）`;
      }
    }
    for (const sc of BUDAI_SCHOOL_CAMPUSES) {
      if (Math.abs(x - sc.x) <= sc.w / 2 + 4 && Math.abs(z - sc.z) <= sc.d / 2 + 4) {
        return `${sc.name} · 校園`;
      }
    }
    if (currentY >= 4.2 && x >= 480 && x <= 540) return '台61線西濱快速公路高架橋';
    if (z > 2260) {
      if (Math.hypot(x - 315, z - 2545) < 95) return '臺南市北門區 · 南鯤鯓代天府';
      if (Math.hypot(x - -38, z - 2985) < 110) return '臺南市北門區 · 井仔腳瓦盤鹽田';
      if (Math.hypot(x - -36, z - 2740) < 75) return '臺南市北門區 · 北門水晶教堂';
      if (Math.hypot(x - 96, z - 2630) < 75) return '臺南市北門區 · 北門遊客中心';
      return '臺南市北門區 · 西濱海風特區';
    }
    if (z > 1880) return '八掌溪 / 急水溪出海口 · 跨海大橋';
    if (x >= -1350 && x <= -1130 && z >= -1300 && z <= -460) return '外傘頂洲離岸沙洲';
    if (x >= -1240 && x <= -96 && z >= 92 && z <= 298) return '布袋商港 · 貨櫃與澎湖客輪碼頭';
    if (x < -98 && z >= -295 && z < -72) return '高跟鞋教堂 · 海景公園';
    if (Math.abs(x - -104) < 12 && z >= -76 && z <= -24) return '布新跨港大橋';
    if (x >= -98 && x <= -40 && z >= -28 && z <= 26) return '布袋觀光魚市 · 中山路';
    if (z < -1250) return '北布袋過溝村 · 建德宮 / 國中小校區';
    if (z < -560 && z >= -1250) return '布袋北段漁電共生魚塭區';
    if (z < -76 && x > -56 && x < 440) return '洲南鹽場 · 布袋鹽田濕地';
    if (x > 550) return '大寮 / 振寮 / 貴林 · 景山農漁聚落 (縣道172)';
    if (z > 1400) return '好美寮自然保護區 · 蚵架木棧道';
    if (z > 1100) return '好美里 3D 彩繪村 · 太聖宮 / 好美國小';
    if (z > 440) return '龍江 / 新岑沿岸漁村養殖帶';
    if (x > 220) return '布袋東部太陽能魚塭養殖區';
    if (x >= -96 && x <= 220 && z >= -28 && z <= 420) return '布袋鎮市區 · 嘉應廟 / 鎮公所 / 學校';
    return '嘉義縣布袋鎮';
  };

  // --- 2. REAL-SCALE SEAMLESS TERRAIN (ZERO OVERLAP), UPGRADED OCEAN SHADER & TETRAPODS ---
  const coastalGrassTex = track(createCoastalTerrainTexture(maxAnisotropy, 96, 58, false));
  const parkGrassTex = track(createCoastalTerrainTexture(maxAnisotropy, 16, 14, true));
  const seawallTex = track(createConcreteSeawallTexture(maxAnisotropy, 28, 1));
  const concreteNormalTex = track(createConcreteNormalTexture(maxAnisotropy, 28, 1));
  const plazaTex = track(createPlazaPaverTexture(maxAnisotropy, 14, 14));
  const paverNormalTex = track(createPaverNormalTexture(maxAnisotropy, 14, 14));
  const urbanPaverNormalTex = track(createPaverNormalTexture(maxAnisotropy, 34, 34));
  const tileWallNormalTex = track(createTileWallNormalTexture(maxAnisotropy, 3, 2));
  const roofTileNormalTex = track(createRoofTileNormalTexture(maxAnisotropy));
  const corrugatedNormalTex = track(createCorrugatedNormalTexture(maxAnisotropy, 8, 4));
  const woodNormalTex = track(createWoodNormalTexture(maxAnisotropy, 2, 24));

  const plainMat = track(
    new THREE.MeshStandardMaterial({
      map: coastalGrassTex,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.16,
    })
  );

  // Split Eastern Plain cleanly around Longgong Creek (x: 550..1350, z: -72..-28) with 2.6m depth so zero z-fighting or buried creek!
  const eastNorthPlain = new THREE.Mesh(track(new THREE.BoxGeometry(7362, 2.6, 1808)), plainMat);
  eastNorthPlain.position.set(4231, -1.3, -976);
  eastNorthPlain.receiveShadow = true;

  const eastSouthPlain = new THREE.Mesh(track(new THREE.BoxGeometry(7362, 2.6, 1908)), plainMat);
  eastSouthPlain.position.set(4231, -1.3, 926);
  eastSouthPlain.receiveShadow = true;

  const eastFarCreekPlain = new THREE.Mesh(track(new THREE.BoxGeometry(6562, 2.6, 44)), plainMat);
  eastFarCreekPlain.position.set(4631, -1.3, -50);
  eastFarCreekPlain.receiveShadow = true;
  scene.add(eastNorthPlain, eastSouthPlain, eastFarCreekPlain);

  const sidewalkTex = track(createSidewalkTexture(maxAnisotropy));
  sidewalkTex.repeat.set(34, 34);
  const urbanMat = track(
    new THREE.MeshStandardMaterial({
      map: sidewalkTex,
      normalMap: urbanPaverNormalTex,
      normalScale: new THREE.Vector2(0.28, 0.28),
      color: 0xa7adb7,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.22,
    })
  );

  // Downtown + South Coastal Landmass (x: -140..550, z: -28..1420 — deep 2.6m skirt down to seabed)
  const southTownPlate = new THREE.Mesh(track(new THREE.BoxGeometry(690, 2.6, 1448)), urbanMat);
  southTownPlate.position.set(205, -1.3, 696);
  southTownPlate.receiveShadow = true;
  scene.add(southTownPlate);

  // North Salt Field, Aquaculture & Guogou Plate (x: -88..550, z: -1880..-72)
  const northTownPlate = new THREE.Mesh(track(new THREE.BoxGeometry(638, 2.6, 1808)), urbanMat);
  northTownPlate.position.set(231, -1.3, -976);
  northTownPlate.receiveShadow = true;
  scene.add(northTownPlate);

  // Haomeiliao East bank (east of lagoon x: 140..550, z: 1420..1880)
  const haomeiEastBank = new THREE.Mesh(track(new THREE.BoxGeometry(410, 2.6, 460)), plainMat);
  haomeiEastBank.position.set(345, -1.3, 1650);
  haomeiEastBank.receiveShadow = true;
  scene.add(haomeiEastBank);

  // Tainan Beimen Coastal Plates (臺南市北門區 z: 2260..3320, south of Bazhang/Jishui Estuary)
  const beimenWestPlate = new THREE.Mesh(track(new THREE.BoxGeometry(690, 2.6, 1060)), urbanMat);
  beimenWestPlate.position.set(205, -1.3, 2790);
  beimenWestPlate.receiveShadow = true;
  const beimenEastPlain = new THREE.Mesh(track(new THREE.BoxGeometry(7362, 2.6, 1060)), plainMat);
  beimenEastPlain.position.set(4231, -1.3, 2790);
  beimenEastPlain.receiveShadow = true;
  scene.add(beimenWestPlate, beimenEastPlain);

  // High-Heel Ocean View Park Peninsula (x: -360..-88, z: -290..-72)
  const parkGrassMat = track(
    new THREE.MeshStandardMaterial({ map: parkGrassTex, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.16 })
  );
  const parkPlate = new THREE.Mesh(track(new THREE.BoxGeometry(272, 2.6, 218)), parkGrassMat);
  parkPlate.position.set(-224, -1.3, -181);
  parkPlate.receiveShadow = true;
  scene.add(parkPlate);

  // Commercial Port 784m Reclaimed Pier (top flush at y = 0.0 so port roads & buildings sit cleanly!)
  const portPlate = new THREE.Mesh(track(new THREE.BoxGeometry(784, 2.6, 170)), urbanMat);
  portPlate.position.set(-488, -1.3, 195);
  portPlate.receiveShadow = true;
  scene.add(portPlate);

  const quayMat = track(
    new THREE.MeshStandardMaterial({
      map: seawallTex,
      normalMap: concreteNormalTex,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.24,
    })
  );
  const northBreakwater = new THREE.Mesh(track(new THREE.BoxGeometry(400, 3.6, 20)), quayMat);
  northBreakwater.position.set(-1040, -0.8, 102);
  const southBreakwater = new THREE.Mesh(track(new THREE.BoxGeometry(400, 3.6, 20)), quayMat);
  southBreakwater.position.set(-1040, -0.8, 288);
  const fishQuay = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 2.8, 138)), quayMat);
  fishQuay.position.set(-97.3, -1.1, 41);

  // Western Coastal Seawall Coping along 龍江海堤 (-142, z: 298..1420), Beimen Seawall, Estuary Banks & Northern Seawall
  const westSeawall = new THREE.Mesh(track(new THREE.BoxGeometry(4.0, 2.8, 1122)), quayMat);
  westSeawall.position.set(-142, -1.1, 859);
  const beimenWestSeawall = new THREE.Mesh(track(new THREE.BoxGeometry(4.0, 2.8, 1060)), quayMat);
  beimenWestSeawall.position.set(-142, -1.1, 2790);
  const beimenNorthBank = new THREE.Mesh(track(new THREE.BoxGeometry(1100, 2.6, 3.0)), quayMat);
  beimenNorthBank.position.set(410, -1.3, 2260);
  const estuaryNorthBank = new THREE.Mesh(track(new THREE.BoxGeometry(680, 2.6, 3.0)), quayMat);
  estuaryNorthBank.position.set(210, -1.3, 1880);
  const northSeawall = new THREE.Mesh(track(new THREE.BoxGeometry(660, 2.8, 4.0)), quayMat);
  northSeawall.position.set(220, -1.1, -1880);

  // Longgong Creek Embankments (top flush at y = 0.0 so bridges rise cleanly over creek with zero clipping)
  const canalBankN = new THREE.Mesh(track(new THREE.BoxGeometry(1440, 2.6, 2.6)), quayMat);
  canalBankN.position.set(630, -1.3, -73.3);
  const canalBankS = new THREE.Mesh(track(new THREE.BoxGeometry(1440, 2.6, 2.6)), quayMat);
  canalBankS.position.set(630, -1.3, -26.7);
  scene.add(
    northBreakwater,
    southBreakwater,
    fishQuay,
    westSeawall,
    beimenWestSeawall,
    beimenNorthBank,
    estuaryNorthBank,
    northSeawall,
    canalBankN,
    canalBankS
  );

  // Outer Sandbar (外傘頂洲南端沙洲)
  const sandbarTex = track(createSandbarTexture(maxAnisotropy));
  const sandbarMat = track(
    new THREE.MeshStandardMaterial({ map: sandbarTex, roughness: 0.94, metalness: 0.0, envMapIntensity: 0.14 })
  );
  const outerSandbar = new THREE.Mesh(track(new THREE.BoxGeometry(200, 2.8, 800)), sandbarMat);
  outerSandbar.position.set(-1240, -1.0, -880);
  outerSandbar.receiveShadow = true;
  scene.add(outerSandbar);

  // Paddy Fields across Daliao / Zhenliao / Donggang eastern plains
  const paddyTex = track(createPaddyFieldTexture(maxAnisotropy));
  const paddyMat = track(
    new THREE.MeshStandardMaterial({
      map: paddyTex,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.18,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  BUDAI_PADDY_FIELDS.forEach(([px, pz, pw, pd]) => {
    const paddy = new THREE.Mesh(track(new THREE.PlaneGeometry(pw, pd)), paddyMat);
    paddy.rotation.x = -Math.PI / 2;
    paddy.position.set(px, 0.015, pz);
    paddy.receiveShadow = true;
    scene.add(paddy);
  });

  // Instanced Concrete Tetrapods (消波塊) along Breakwaters, Park Seawall & South Sea Dike
  const tetrapodPositions: Array<[number, number]> = [];
  for (let x = -1230; x <= -850; x += 14) {
    tetrapodPositions.push([x, 90], [x, 300]);
  }
  for (let z = -286; z <= -82; z += 14) {
    tetrapodPositions.push([-363, z]);
  }
  for (let z = 310; z <= 1850; z += 28) {
    tetrapodPositions.push([-147, z]);
  }
  for (let z = 2280; z <= 3300; z += 36) {
    tetrapodPositions.push([-147, z]);
  }
  const tetraGeo = track(new THREE.TetrahedronGeometry(2.3, 0));
  const tetraMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      normalMap: concreteNormalTex,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.92,
      envMapIntensity: 0.18,
    })
  );
  const tetraInst = new THREE.InstancedMesh(tetraGeo, tetraMat, tetrapodPositions.length);
  const dummy = new THREE.Object3D();
  const tetraColor = new THREE.Color();
  tetrapodPositions.forEach(([tx, tz], idx) => {
    dummy.position.set(tx, -0.1, tz);
    dummy.rotation.set(idx * 0.6, idx * 1.1, idx * 0.4);
    dummy.scale.setScalar(0.9 + (idx % 3) * 0.15);
    dummy.updateMatrix();
    tetraInst.setMatrixAt(idx, dummy.matrix);
    tetraColor.setHSL(0.58, 0.06, 0.48 + (idx % 4) * 0.04);
    tetraInst.setColorAt(idx, tetraColor);
  });
  tetraInst.instanceMatrix.needsUpdate = true;
  if (tetraInst.instanceColor) tetraInst.instanceColor.needsUpdate = true;
  tetraInst.computeBoundingSphere();
  scene.add(tetraInst);

  // Low-Cost Ultra-Crisp Taiwan Strait Ocean Shader:
  // Split near-shore mesh (dense coastal wave displacement) + ultra-low-poly far horizon mesh (96 tris),
  // plus GPU-only 4-wave analytical Gerstner-like normals for realistic sunlight wave sparkles & breaking surf foam!
  const waterUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(-0.82, 0.28, 0.48).normalize() },
    uSunColor: { value: new THREE.Color(0xffc98b) },
    uDeepColor: { value: new THREE.Color(0x072b42) },
    uShallowColor: { value: new THREE.Color(0x137d8c) },
  };
  const waterNormalTex = track(createWaterNormalTexture(maxAnisotropy));
  waterNormalTex.repeat.set(95, 130);

  const waterMaterial = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0b435c,
      roughness: 0.09,
      metalness: 0.06,
      clearcoat: isMobileProfile ? 0 : isSoftwareGl ? 0.2 : 0.65,
      clearcoatRoughness: 0.1,
      normalMap: waterNormalTex,
      normalScale: new THREE.Vector2(0.48, 0.48),
      envMapIntensity: 1.1,
    })
  );

  waterMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waterUniforms.uTime;
    shader.uniforms.uSunDir = waterUniforms.uSunDir;
    shader.uniforms.uSunColor = waterUniforms.uSunColor;
    shader.uniforms.uDeepColor = waterUniforms.uDeepColor;
    shader.uniforms.uShallowColor = waterUniforms.uShallowColor;

    shader.vertexShader =
      `uniform float uTime;\nvarying vec3 vWaterWorldPos;\nvarying float vWaveCrest;\n` +
      shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <beginnormal_vertex>',
      `
      #include <beginnormal_vertex>
      vec4 wPosN = modelMatrix * vec4(position, 1.0);
      float ph1 = wPosN.x * 0.042 + wPosN.z * 0.018 + uTime * 1.45;
      float ph2 = wPosN.z * 0.052 - wPosN.x * 0.021 - uTime * 1.18;
      float ph3 = (wPosN.x + wPosN.z) * 0.088 + uTime * 1.95;
      float ph4 = (wPosN.x * 0.65 - wPosN.z) * 0.135 - uTime * 2.35;
      float dhdx = cos(ph1) * 0.042 * 0.18 + sin(ph2) * 0.021 * 0.14 + cos(ph3) * 0.088 * 0.075 + cos(ph4) * 0.0877 * 0.045;
      float dhdz = cos(ph1) * 0.018 * 0.18 - sin(ph2) * 0.052 * 0.14 + cos(ph3) * 0.088 * 0.075 - cos(ph4) * 0.135 * 0.045;
      objectNormal = normalize(vec3(-dhdx * 2.2, 1.0, -dhdz * 2.2));
      `
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vec4 wPosPre = modelMatrix * vec4(transformed, 1.0);
      float w1 = sin(wPosPre.x * 0.042 + wPosPre.z * 0.018 + uTime * 1.45) * 0.18;
      float w2 = cos(wPosPre.z * 0.052 - wPosPre.x * 0.021 - uTime * 1.18) * 0.14;
      float w3 = sin((wPosPre.x + wPosPre.z) * 0.088 + uTime * 1.95) * 0.075;
      float w4 = sin((wPosPre.x * 0.65 - wPosPre.z) * 0.135 - uTime * 2.35) * 0.045;
      float waveH = w1 + w2 + w3 + w4;
      transformed.y += waveH;
      vWaveCrest = smoothstep(0.14, 0.38, waveH);
      vWaterWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      `
    );

    shader.fragmentShader =
      `uniform float uTime;\nuniform vec3 uSunDir;\nuniform vec3 uSunColor;\nuniform vec3 uDeepColor;\nuniform vec3 uShallowColor;\nvarying vec3 vWaterWorldPos;\nvarying float vWaveCrest;\n` +
      shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      // Coastal shallow turquoise zone near shore, High-Heel peninsula, sandbar, estuary & lagoon
      float coastProximity = smoothstep(-560.0, -90.0, vWaterWorldPos.x);
      float sandbarProx = smoothstep(140.0, 20.0, abs(vWaterWorldPos.x - (-1240.0))) *
                          smoothstep(-1320.0, -1200.0, vWaterWorldPos.z) *
                          (1.0 - smoothstep(-520.0, -400.0, vWaterWorldPos.z));
      float lagoonProx = smoothstep(-160.0, 140.0, vWaterWorldPos.x) * smoothstep(1380.0, 1500.0, vWaterWorldPos.z);
      float estuaryProx = smoothstep(1820.0, 1940.0, vWaterWorldPos.z) * (1.0 - smoothstep(2220.0, 2320.0, vWaterWorldPos.z));
      float shallowFactor = clamp(max(max(coastProximity, estuaryProx * 0.85), max(sandbarProx * 0.85, lagoonProx)), 0.0, 1.0);
      vec3 waterTint = mix(uDeepColor, uShallowColor, shallowFactor);

      // Gentle animated swell shading
      float swell = sin(vWaterWorldPos.x * 0.045 + vWaterWorldPos.z * 0.032 + uTime * 1.45) * 0.5 + 0.5;
      waterTint *= (0.9 + 0.16 * swell);

      // Shoreline, estuary bank & breakwater breaking surf foam bands
      float shoreLineD = min(
        abs(vWaterWorldPos.x - (-145.0)),
        min(abs(vWaterWorldPos.x - (-360.0)), abs(vWaterWorldPos.z - (-72.0)))
      );
      float estBankD = min(abs(vWaterWorldPos.z - 1880.0), abs(vWaterWorldPos.z - 2260.0));
      shoreLineD = min(shoreLineD, estBankD + step(vWaterWorldPos.x, -150.0) * 60.0);
      float bwFoam = min(abs(vWaterWorldPos.z - 92.0), abs(vWaterWorldPos.z - 298.0));
      float nearShore = smoothstep(16.0, 0.8, min(shoreLineD, bwFoam + step(-830.0, vWaterWorldPos.x) * 40.0));
      float surfWave = sin(vWaterWorldPos.x * 0.16 - uTime * 2.4 + sin(vWaterWorldPos.z * 0.08) * 1.6);
      float foamNoise = sin(vWaterWorldPos.z * 0.35 + uTime * 2.2) * cos(vWaterWorldPos.x * 0.32 - uTime * 1.7);
      float foamBand = nearShore * smoothstep(-0.1, 0.72, 0.38 + 0.35 * surfWave + 0.35 * foamNoise);
      float crestWhitecap = vWaveCrest * 0.28 * smoothstep(0.0, 0.7, foamNoise + 0.4);

      diffuseColor.rgb = mix(waterTint, vec3(0.88, 0.95, 0.99), clamp(foamBand * 0.72 + crestWhitecap, 0.0, 0.78));
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      vec3 viewDirW = normalize(cameraPosition - vWaterWorldPos);
      float rippleX = cos(vWaterWorldPos.x * 0.042 + vWaterWorldPos.z * 0.018 + uTime * 1.45) * 0.14 +
                      sin(vWaterWorldPos.x * 0.38 + uTime * 2.5) * 0.09;
      float rippleZ = cos(vWaterWorldPos.z * 0.052 - vWaterWorldPos.x * 0.021 - uTime * 1.18) * 0.14 +
                      cos(vWaterWorldPos.z * 0.42 - uTime * 2.1) * 0.09;
      vec3 waveN = normalize(vec3(-rippleX, 1.0, -rippleZ));
      float fresnelW = pow(1.0 - max(dot(viewDirW, waveN), 0.0), 4.0);
      vec3 reflDir = reflect(-viewDirW, waveN);
      float sunGlint = pow(max(dot(reflDir, normalize(uSunDir)), 0.0), 120.0);
      gl_FragColor.rgb += uSunColor * (sunGlint * 1.05 + fresnelW * 0.15);
      #include <dithering_fragment>
      `
    );
  };

  // All water geometries share baked -PI/2 X rotation so +Y is strictly UP on every water patch (zero sideways wave normals!)
  const makeOceanPatch = (w: number, d: number, segW: number, segD: number, wx: number, wz: number, receiveShadows = false) => {
    const geo = track(new THREE.PlaneGeometry(w, d, segW, segD));
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, waterMaterial);
    mesh.position.set(wx, -1.28, wz);
    mesh.receiveShadow = receiveShadows;
    scene.add(mesh);
    return mesh;
  };

  // 1) Near-Coast High-Detail Ocean Strip (x: -1450..-90, z: -2200..3500)
  makeOceanPatch(1360, 5700, isMobileProfile ? 36 : 76, isMobileProfile ? 92 : 185, -770, 650, true);
  // 2) Far Deep Horizon Ocean (x: -7200..-1450, z: -4200..4600) — only 96 quads total!
  makeOceanPatch(5750, 8800, 8, 12, -4325, 200, false);
  // 3) Longgong Creek / Inner Harbor Channel (x: -90..1350, z: -72..-28)
  makeOceanPatch(1440, 44, 48, 8, 630, -50, false);
  // 4) Haomeiliao Lagoon (x: -90..140, z: 1420..1880)
  makeOceanPatch(230, 460, 16, 24, 25, 1650, false);
  // 5) North Sea past Guogou Dike (x: -90..4500, z: -4200..-1880)
  makeOceanPatch(4590, 2320, 24, 12, 2205, -3040, false);
  // 6) Bazhang / Jishui Estuary between Haomeiliao & Tainan Beimen (x: -90..4500, z: 1880..2260)
  makeOceanPatch(4590, 380, isMobileProfile ? 24 : 48, 12, 2205, 2070, false);
  // 7) South Beimen Coast Sea (x: -90..4500, z: 3320..4600)
  makeOceanPatch(4590, 1280, 20, 12, 2205, 3960, false);

  // --- 3. REAL-SCALE ASPHALT ROAD NETWORK ---
  const asphaltTex = track(createAsphaltTexture(maxAnisotropy));
  const asphaltNormalTex = track(createAsphaltNormalTexture(maxAnisotropy));
  const asphaltRoughTex = track(createAsphaltRoughnessTexture(maxAnisotropy));
  const interTex = track(createIntersectionTexture(maxAnisotropy));
  const interMat = track(
    new THREE.MeshStandardMaterial({
      map: interTex,
      normalMap: asphaltNormalTex,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughnessMap: asphaltRoughTex,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.28,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  const sharedRoadMat = track(
    new THREE.MeshStandardMaterial({
      map: asphaltTex,
      normalMap: asphaltNormalTex,
      normalScale: new THREE.Vector2(0.34, 0.34),
      roughnessMap: asphaltRoughTex,
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.28,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );

  const makeUvScaledPlane = (w: number, len: number, repY: number) => {
    const geo = track(new THREE.PlaneGeometry(w, len));
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setY(i, uv.getY(i) * repY);
    }
    uv.needsUpdate = true;
    return geo;
  };

  const addNSRoad = (x: number, zMin: number, zMax: number) => {
    const len = zMax - zMin;
    const mesh = new THREE.Mesh(
      makeUvScaledPlane(ROAD_WIDTH, len, Math.max(1, Math.round(len / 14))),
      sharedRoadMat
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.045, (zMin + zMax) / 2);
    mesh.receiveShadow = true;
    scene.add(mesh);
  };
  const addEWRoad = (z: number, xMin: number, xMax: number) => {
    const len = xMax - xMin;
    const mesh = new THREE.Mesh(
      makeUvScaledPlane(ROAD_WIDTH, len, Math.max(1, Math.round(len / 14))),
      sharedRoadMat
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = Math.PI / 2;
    mesh.position.set((xMin + xMax) / 2, 0.055, z);
    mesh.receiveShadow = true;
    scene.add(mesh);
  };

  // N-S Roads (including seamless Western Seawall Scenic Road, Budai Avenues & Tainan Beimen Grid)
  addNSRoad(-125, 156, 1326);
  addNSRoad(-125, 2474, 3126);
  addNSRoad(-104, -270, -74);
  addNSRoad(-104, -24, 270);
  addNSRoad(-38, -270, -74);
  addNSRoad(-38, -26, 380);
  addNSRoad(24, -520, -74);
  addNSRoad(24, -26, 1340);
  addNSRoad(24, -1710, -1340);
  addNSRoad(24, 2474, 3126);
  addNSRoad(92, -520, -74);
  addNSRoad(92, -26, 420);
  addNSRoad(92, -1710, -1340);
  // 台17線 Main Artery across Budai & Five-King Estuary Bridge into Tainan Beimen
  addNSRoad(168, -1710, -74);
  addNSRoad(168, -26, 1880);
  addNSRoad(168, 2260, 3160);
  [280, 468].forEach((ax) => {
    addNSRoad(ax, -1710, -74);
    addNSRoad(ax, -26, 1360);
    addNSRoad(ax, 2474, 3160);
  });
  [860, 1220].forEach((ax) => {
    addNSRoad(ax, -500, -74);
    addNSRoad(ax, -26, 420);
  });
  addNSRoad(860, 2474, 2906);

  // E-W Roads (Budai + Tainan Beimen)
  addEWRoad(-1700, 18, 474);
  addEWRoad(-1520, 18, 474);
  addEWRoad(-1360, 18, 474);
  addEWRoad(-900, 162, 474);
  addEWRoad(-480, 18, 1240);
  addEWRoad(-240, -300, 1240);
  addEWRoad(-160, -300, 474);
  addEWRoad(-90, -300, 474);
  addEWRoad(16, -110, 1460); // 中山路 / 縣道172線往義竹
  addEWRoad(86, -110, 474);
  addEWRoad(156, -860, 474); // 商港南堤路
  addEWRoad(260, -131, 1240);
  addEWRoad(410, 468, 1240);
  addEWRoad(660, -131, 474);
  addEWRoad(920, -131, 474);
  addEWRoad(1180, -131, 474);
  addEWRoad(1320, -131, 474);
  // Tainan Beimen E-W Roads
  addEWRoad(2480, -131, 866);
  addEWRoad(2680, -131, 866);
  addEWRoad(2900, -131, 866);
  addEWRoad(3120, -131, 474);

  // Complete Intersections (cleanly seated above both road axes with polygonOffset)
  const validIntersections: Array<[number, number]> = [];
  for (const ax of ROAD_AVENUES_X) {
    for (const sz of ROAD_STREETS_Z) {
      if (sz >= 2480) {
        if (ax === -104 || ax === -38 || ax === 92 || ax === 1220) continue;
        if (ax === 860 && sz > 2900) continue;
      } else {
        if (ax === -125 && ![156, 260, 660, 920, 1180, 1320].includes(sz)) continue;
        if (ax === -104 && (sz < -240 || sz > 260)) continue;
        if (ax === -38 && (sz < -240 || sz > 260)) continue;
        if (ax === 24 && (sz < -1700 || (sz > -1360 && sz < -480) || sz > 1320)) continue;
        if (ax === 92 && (sz < -1700 || (sz > -1360 && sz < -480) || sz > 260)) continue;
        if ((ax === 860 || ax === 1220) && (sz < -480 || sz > 410)) continue;
        if (sz === -900 && ax < 168) continue;
        if (sz === 410 && ax < 468) continue;
      }

      validIntersections.push([ax, sz]);
      const inter = new THREE.Mesh(
        track(new THREE.PlaneGeometry(ROAD_WIDTH + 0.6, ROAD_WIDTH + 0.6)),
        interMat
      );
      inter.rotation.x = -Math.PI / 2;
      inter.position.set(ax, 0.07, sz);
      inter.receiveShadow = true;
      scene.add(inter);
    }
  }

  // Downtown Concrete Road Curbstones along major avenues
  const curbMat = track(
    new THREE.MeshStandardMaterial({
      map: track(createCurbTexture(maxAnisotropy, '#eab308')),
      normalMap: concreteNormalTex,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.85,
      envMapIntensity: 0.18,
    })
  );
  [[-96, 51, 56], [-45, 51, 56], [-31, 51, 56], [17, 51, 56], [31, 51, 56], [85, 51, 56], [99, 51, 56], [161, 51, 56]].forEach(
    ([cx, cz, clen]) => {
      const curb = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.18, clen)), curbMat);
      curb.position.set(cx, 0.09, cz);
      scene.add(curb);
    }
  );

  // Full Taiwanese Dual-Arm Traffic Signals (號誌燈 + 小綠人行人號誌) at EVERY valid intersection!
  const steelSlateTex = track(createPaintedSteelTexture(0x334155, maxAnisotropy));
  const steelWhiteTex = track(createPaintedSteelTexture(0xe2e8f0, maxAnisotropy));
  const steelRedTex = track(createPaintedSteelTexture(0xdc2626, maxAnisotropy));
  const steelOrangeTex = track(createPaintedSteelTexture(0xea580c, maxAnisotropy));
  const steelSilverTex = track(createPaintedSteelTexture(0xcbd5e1, maxAnisotropy));

  const signalPoleMat = track(
    new THREE.MeshStandardMaterial({ map: steelSlateTex, metalness: 0.62, roughness: 0.42 })
  );
  const signalHousingMat = track(
    new THREE.MeshStandardMaterial({ color: 0x111827, normalMap: concreteNormalTex, metalness: 0.35, roughness: 0.55 })
  );
  const redLightMat = track(new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.7 }));
  const yellowDimMat = track(new THREE.MeshStandardMaterial({ color: 0x78350f, emissive: 0xf59e0b, emissiveIntensity: 0.15 }));
  const greenLightMat = track(new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.7 }));
  const dimSocketMat = track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 }));
  const pedBoxMat = track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45 }));
  signEmissiveMats.push(redLightMat, greenLightMat);

  interface SignalArmPlacement {
    x: number;
    z: number;
    rotY: number;
    isGreen: boolean;
  }
  const signalArms: SignalArmPlacement[] = [];
  validIntersections.forEach(([ax, sz], idx) => {
    const phaseFlip = idx % 2 === 0;
    // NE corner arm overhanging N-S lanes, plus SW corner arm overhanging E-W lanes
    signalArms.push(
      { x: ax + 7.2, z: sz - 7.2, rotY: 0, isGreen: phaseFlip },
      { x: ax - 7.2, z: sz + 7.2, rotY: Math.PI / 2, isGreen: !phaseFlip }
    );
  });

  const sigMastGeo = track(new THREE.CylinderGeometry(0.13, 0.18, 6.2, 8));
  sigMastGeo.translate(0, 3.1, 0);
  const sigArmGeo = track(new THREE.CylinderGeometry(0.09, 0.12, 5.6, 8));
  sigArmGeo.rotateZ(Math.PI / 2);
  sigArmGeo.translate(-2.7, 5.95, 0);
  const sigBoxGeo = track(new THREE.BoxGeometry(1.9, 0.62, 0.42));
  sigBoxGeo.translate(-3.4, 5.95, 0.18);
  const pedBoxGeo = track(new THREE.BoxGeometry(0.36, 0.72, 0.36));
  pedBoxGeo.translate(0, 2.75, 0.25);

  const lensGeo = track(new THREE.SphereGeometry(0.15, 8, 8));
  const greenLensGeo = lensGeo.clone();
  greenLensGeo.translate(-3.92, 5.95, 0.38);
  const yellowLensGeo = lensGeo.clone();
  yellowLensGeo.translate(-3.4, 5.95, 0.38);
  const redLensGeo = lensGeo.clone();
  redLensGeo.translate(-2.88, 5.95, 0.38);
  track(greenLensGeo);
  track(yellowLensGeo);
  track(redLensGeo);

  const totalArms = signalArms.length;
  const yellowLightMat = track(new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 1.7 }));
  const sigMastInst = new THREE.InstancedMesh(sigMastGeo, signalPoleMat, totalArms);
  const sigArmInst = new THREE.InstancedMesh(sigArmGeo, signalPoleMat, totalArms);
  const sigBoxInst = new THREE.InstancedMesh(sigBoxGeo, signalHousingMat, totalArms);
  const pedBoxInst = new THREE.InstancedMesh(pedBoxGeo, pedBoxMat, totalArms);
  // 暗色燈座：燈沒亮時仍看得到燈的外型
  const dimGreenSocketInst = new THREE.InstancedMesh(greenLensGeo, dimSocketMat, totalArms);
  const dimYellowSocketInst = new THREE.InstancedMesh(yellowLensGeo, yellowDimMat, totalArms);
  const dimRedSocketInst = new THREE.InstancedMesh(redLensGeo, dimSocketMat, totalArms);
  // 亮燈：依相位顯示（縮放為 0 即隱藏）
  const litGreenInst = new THREE.InstancedMesh(greenLensGeo, greenLightMat, totalArms);
  const litYellowInst = new THREE.InstancedMesh(yellowLensGeo, yellowLightMat, totalArms);
  const litRedInst = new THREE.InstancedMesh(redLensGeo, redLightMat, totalArms);

  signalArms.forEach((sa, idx) => {
    dummy.position.set(sa.x, 0, sa.z);
    dummy.rotation.set(0, sa.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    sigMastInst.setMatrixAt(idx, dummy.matrix);
    sigArmInst.setMatrixAt(idx, dummy.matrix);
    sigBoxInst.setMatrixAt(idx, dummy.matrix);
    pedBoxInst.setMatrixAt(idx, dummy.matrix);
    dimGreenSocketInst.setMatrixAt(idx, dummy.matrix);
    dimYellowSocketInst.setMatrixAt(idx, dummy.matrix);
    dimRedSocketInst.setMatrixAt(idx, dummy.matrix);
  });

  // 號誌時序：綠 12 秒 → 黃 3 秒 → 全紅 2 秒，兩個方向交替，全長 34 秒
  const SIG_GREEN = 12;
  const SIG_YELLOW = 3;
  const SIG_HALF = 17;
  const SIG_CYCLE = 34;
  type LampColor = 0 | 1 | 2; // 0 綠 1 黃 2 紅
  const lampState: LampColor[] = new Array(totalArms).fill(2);
  const writeLamp = (inst: THREE.InstancedMesh, idx: number, on: boolean) => {
    const sa = signalArms[idx];
    dummy.position.set(sa.x, 0, sa.z);
    dummy.rotation.set(0, sa.rotY, 0);
    dummy.scale.setScalar(on ? 1 : 0);
    dummy.updateMatrix();
    inst.setMatrixAt(idx, dummy.matrix);
  };
  const lampAt = (idx: number, t: number): LampColor => {
    // 每個路口兩個方向（idx 偶數／奇數），偶數路口從 0 開始、奇數路口從 17 秒開始，確保對向相反
    const inter = Math.floor(idx / 2);
    const dir = idx % 2;
    const base = (inter % 2) * SIG_HALF + dir * SIG_HALF;
    const phase = (((t + base) % SIG_CYCLE) + SIG_CYCLE) % SIG_CYCLE;
    if (phase < SIG_GREEN) return 0;
    if (phase < SIG_GREEN + SIG_YELLOW) return 1;
    return 2;
  };
  const applyLamps = (t: number): boolean => {
    let changed = false;
    for (let idx = 0; idx < totalArms; idx++) {
      const next = lampAt(idx, t);
      if (next === lampState[idx]) continue;
      lampState[idx] = next;
      writeLamp(litGreenInst, idx, next === 0);
      writeLamp(litYellowInst, idx, next === 1);
      writeLamp(litRedInst, idx, next === 2);
      changed = true;
    }
    return changed;
  };
  applyLamps(0);
  // 初始化：所有亮燈矩陣先寫入一次（applyLamps 只寫變化的燈）
  for (let idx = 0; idx < totalArms; idx++) {
    writeLamp(litGreenInst, idx, lampState[idx] === 0);
    writeLamp(litYellowInst, idx, lampState[idx] === 1);
    writeLamp(litRedInst, idx, lampState[idx] === 2);
  }
  const updateSignals = (time: number) => {
    if (applyLamps(time)) {
      litGreenInst.instanceMatrix.needsUpdate = true;
      litYellowInst.instanceMatrix.needsUpdate = true;
      litRedInst.instanceMatrix.needsUpdate = true;
    }
  };

  [
    sigMastInst,
    sigArmInst,
    sigBoxInst,
    pedBoxInst,
    dimGreenSocketInst,
    dimYellowSocketInst,
    dimRedSocketInst,
    litGreenInst,
    litYellowInst,
    litRedInst,
  ].forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    scene.add(inst);
  });

  // Roadside Steel Signal Controller Cabinets (號誌控制箱) at key town & highway corners
  const cabinetGeo = track(new THREE.BoxGeometry(0.75, 1.35, 0.55));
  cabinetGeo.translate(0, 0.675, 0);
  const cabinetMat = track(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.45, roughness: 0.48 }));
  const cabinetCoords = validIntersections.filter(([ax, sz]) => ax >= -104 && ax <= 468 && sz >= -480 && sz <= 410);
  const cabinetInst = new THREE.InstancedMesh(cabinetGeo, cabinetMat, cabinetCoords.length);
  cabinetCoords.forEach(([ax, sz], idx) => {
    dummy.position.set(ax + 8.4, 0, sz - 8.4);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    cabinetInst.setMatrixAt(idx, dummy.matrix);
  });
  cabinetInst.instanceMatrix.needsUpdate = true;
  cabinetInst.computeBoundingSphere();
  scene.add(cabinetInst);

  // Taiwanese Blue/White Street Nameplates + Overhead Green Highway Directional Signs
  const streetPlaques: Array<{ x: number; z: number; rotY: number; name: string; sub: string }> = [
    { x: -64, z: 22, rotY: 0, name: '中山路 · 魚市前', sub: 'ZHONGSHAN RD.' },
    { x: 58, z: 22, rotY: 0, name: '太平路 · 嘉應廟', sub: 'TAIPING RD.' },
    { x: -240, z: 162, rotY: 0, name: '布袋商港大道', sub: 'COMMERCIAL PORT BLVD.' },
    { x: -118, z: 720, rotY: Math.PI / 2, name: '龍江海堤景觀路', sub: 'COASTAL SEAWALL RD.' },
    { x: 185, z: 2492, rotY: 0, name: '台南北門區 · 南鯤鯓段', sub: 'BEIMEN · NANKUNSHEN RD.' },
    { x: -20, z: 2912, rotY: 0, name: '井仔腳瓦盤鹽田大道', sub: 'JINGZIJIAO SALT AVE.' },
  ];
  streetPlaques.forEach((sp) => {
    const tex = track(createStreetSignTexture(sp.name, sp.sub, maxAnisotropy));
    const sMat = track(
      new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.22 })
    );
    signEmissiveMats.push(sMat);
    const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.1, 4.1, 8)), signalPoleMat);
    post.position.set(sp.x, 2.05, sp.z);
    const board = new THREE.Mesh(track(new THREE.BoxGeometry(3.8, 1.0, 0.14)), sMat);
    board.position.set(sp.x, 4.0, sp.z);
    board.rotation.y = sp.rotY;
    scene.add(post, board);
  });

  const highwaySigns: Array<{ x: number; z: number; rotY: number; top: string; sub: string }> = [
    { x: 168, z: -180, rotY: 0, top: '↑ 過溝 · 東石 | 鹽場 ↗', sub: '台17線 濱海公路 NORTHBOUND' },
    { x: 168, z: 320, rotY: Math.PI, top: '↑ 好美里 · 台南北門 | 布袋市區 ↓', sub: '台17線 南下 SOUTHBOUND' },
    { x: 420, z: 16, rotY: Math.PI / 2, top: '↑ 台61線 匝道 | 義竹 · 新營 →', sub: '縣道172線 EASTBOUND' },
    { x: 168, z: 1850, rotY: Math.PI, top: '五王跨海大橋 → 臺南市北門區 · 南鯤鯓', sub: '台17線 跨溪進入台南北門' },
    { x: 520, z: 2120, rotY: Math.PI, top: '台61線 南下 臺南市北門交流道 →', sub: 'Tainan Beimen · Crystal Church · Salt Field' },
  ];
  highwaySigns.forEach((hs) => {
    const tex = track(createSignboardTexture(hs.top, hs.sub, '#065f46', '#ffffff', '#fde047', maxAnisotropy));
    const sMat = track(new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.35 }));
    signEmissiveMats.push(sMat);
    const gantry = new THREE.Group();
    gantry.position.set(hs.x, 0, hs.z);
    gantry.rotation.y = hs.rotY;
    const pL = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.22, 6.8, 8)), signalPoleMat);
    pL.position.set(-6.5, 3.4, 0);
    const pR = pL.clone();
    pR.position.set(6.5, 3.4, 0);
    const beam = new THREE.Mesh(track(new THREE.BoxGeometry(13.6, 0.35, 0.35)), signalPoleMat);
    beam.position.set(0, 6.6, 0);
    const board = new THREE.Mesh(track(new THREE.BoxGeometry(9.2, 2.2, 0.35)), sMat);
    board.position.set(0, 6.6, 0.25);
    gantry.add(pL, pR, beam, board);
    scene.add(gantry);
  });

  // --- 4. 布新跨港大橋 & 8 CANAL BRIDGES ---
  const bridgeDeckTex = track(createBridgeDeckTexture(maxAnisotropy));
  const bridgeDeckMat = track(
    new THREE.MeshStandardMaterial({
      map: bridgeDeckTex,
      normalMap: asphaltNormalTex,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughness: 0.85,
      metalness: 0.05,
      envMapIntensity: 0.25,
    })
  );
  const bridgeArchMat = track(
    new THREE.MeshStandardMaterial({
      map: steelRedTex,
      roughness: 0.38,
      metalness: 0.48,
      envMapIntensity: 0.6,
    })
  );

  // Buxin Bridge at x = -104, z: -76..-24
  for (let i = 0; i < 20; i++) {
    const t0 = i / 20;
    const t1 = (i + 1) / 20;
    const z0 = -76 + t0 * 52;
    const z1 = -76 + t1 * 52;
    const y0 = Math.sin(t0 * Math.PI) * 5.2;
    const y1 = Math.sin(t1 * Math.PI) * 5.2;
    const segLen = Math.hypot(z1 - z0, y1 - y0);
    const angle = Math.atan2(y1 - y0, z1 - z0);

    const seg = new THREE.Mesh(track(new THREE.BoxGeometry(12.8, 0.55, segLen + 0.16)), bridgeDeckMat);
    seg.position.set(-104, (y0 + y1) / 2 - 0.27, (z0 + z1) / 2);
    seg.rotation.x = -angle;
    seg.receiveShadow = true;
    seg.castShadow = true;
    scene.add(seg);
  }
  const archCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 1.5, -24),
    new THREE.Vector3(0, 12.2, -12),
    new THREE.Vector3(0, 16.0, 0),
    new THREE.Vector3(0, 12.2, 12),
    new THREE.Vector3(0, 1.5, 24),
  ]);
  const archGeo = track(new THREE.TubeGeometry(archCurve, 28, 0.52, 10, false));
  const archL = new THREE.Mesh(archGeo, bridgeArchMat);
  archL.position.set(-110.4, 0, -50);
  archL.castShadow = true;
  const archR = archL.clone();
  archR.position.x = -97.6;
  scene.add(archL, archR);

  // 8 Canal bridges across Longgong Creek
  [-38, 24, 92, 168, 280, 468, 860, 1220].forEach((bx) => {
    for (let i = 0; i < 14; i++) {
      const t0 = i / 14;
      const t1 = (i + 1) / 14;
      const z0 = -74 + t0 * 48;
      const z1 = -74 + t1 * 48;
      const y0 = Math.sin(t0 * Math.PI) * 2.5;
      const y1 = Math.sin(t1 * Math.PI) * 2.5;
      const segLen = Math.hypot(z1 - z0, y1 - y0);
      const angle = Math.atan2(y1 - y0, z1 - z0);
      const seg = new THREE.Mesh(track(new THREE.BoxGeometry(12.8, 0.45, segLen + 0.16)), bridgeDeckMat);
      seg.position.set(bx, (y0 + y1) / 2 - 0.22, (z0 + z1) / 2);
      seg.rotation.x = -angle;
      seg.receiveShadow = true;
      scene.add(seg);
    }
  });

  // 台17線五王跨海大橋 (Budai -> Tainan Beimen, x = 168, z: 1875..2265)
  for (let i = 0; i < 24; i++) {
    const t0 = i / 24;
    const t1 = (i + 1) / 24;
    const z0 = 1875 + t0 * 390;
    const z1 = 1875 + t1 * 390;
    const y0 = Math.sin(t0 * Math.PI) * 5.8;
    const y1 = Math.sin(t1 * Math.PI) * 5.8;
    const segLen = Math.hypot(z1 - z0, y1 - y0);
    const angle = Math.atan2(y1 - y0, z1 - z0);
    const seg = new THREE.Mesh(track(new THREE.BoxGeometry(14.4, 0.72, segLen + 0.25)), bridgeDeckMat);
    seg.position.set(168, (y0 + y1) / 2 - 0.32, (z0 + z1) / 2);
    seg.rotation.x = -angle;
    seg.receiveShadow = true;
    scene.add(seg);
  }
  for (let pz = 1920; pz <= 2220; pz += 60) {
    const bPier = new THREE.Mesh(track(new THREE.BoxGeometry(4.2, 6.2, 2.2)), quayMat);
    bPier.position.set(168, 1.4, pz);
    scene.add(bPier);
  }

  // --- 5. DRIVABLE 5.2KM ULTRA-REALISTIC 台61線西濱快速公路高架橋 & 5 處雙向交流道 ---
  const hwy61DeckMat = track(
    new THREE.MeshStandardMaterial({ map: seawallTex, roughness: 0.88, envMapIntensity: 0.22 })
  );
  const hwyTex = track(createHighwayAsphaltTexture(maxAnisotropy));
  hwyTex.repeat.set(1, 280);
  const hwyRoadMat = track(
    new THREE.MeshStandardMaterial({
      map: hwyTex,
      normalMap: asphaltNormalTex,
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughness: 0.86,
      metalness: 0.0,
      envMapIntensity: 0.24,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  // Span z: -1950..3250 (len 5200, center z = 650) with tapered box-girder spine
  const hwy61Deck = new THREE.Mesh(track(new THREE.BoxGeometry(30, 1.35, 5200)), hwy61DeckMat);
  hwy61Deck.position.set(520, 10.82, 650);
  hwy61Deck.receiveShadow = true;
  scene.add(hwy61Deck);

  const hwy61Spine = new THREE.Mesh(track(new THREE.BoxGeometry(16, 1.25, 5200)), hwy61DeckMat);
  hwy61Spine.position.set(520, 9.6, 650);
  scene.add(hwy61Spine);

  const hwy61Surface = new THREE.Mesh(track(new THREE.PlaneGeometry(28, 5196)), hwyRoadMat);
  hwy61Surface.rotation.x = -Math.PI / 2;
  hwy61Surface.position.set(520, 11.53, 650);
  hwy61Surface.receiveShadow = true;
  scene.add(hwy61Surface);

  // East & West Concrete Parapets + Jersey Median + Reflective Delineator Posts (反光導標/貓眼石)
  const railMat = track(
    new THREE.MeshStandardMaterial({
      map: steelSilverTex,
      normalMap: concreteNormalTex,
      normalScale: new THREE.Vector2(0.25, 0.25),
      roughness: 0.65,
      metalness: 0.25,
    })
  );
  const railE = new THREE.Mesh(track(new THREE.BoxGeometry(0.65, 1.12, 5200)), railMat);
  railE.position.set(534.5, 12.06, 650);
  const medianBarrier = new THREE.Mesh(track(new THREE.BoxGeometry(0.85, 0.92, 5200)), railMat);
  medianBarrier.position.set(520, 11.98, 650);
  scene.add(railE, medianBarrier);
  colliders.push({ minX: 534.0, maxX: 535.2, minZ: -1950, maxZ: 3250, minY: 11.4, maxY: 13.5 });

  // West Guardrail segments leaving clean openings at all 5 ramp merge lanes
  const sortedMergeZones = HWY61_RAMPS.map((r) => [
    Math.min(r.zDeck, r.zMergeEnd) - 2,
    Math.max(r.zDeck, r.zMergeEnd) + 2,
  ]).sort((a, b) => a[0] - b[0]);
  const westRailSegments: Array<[number, number]> = [];
  let cursorZ = -1950;
  for (const [mLo, mHi] of [...sortedMergeZones, [3250, 3250]]) {
    const segLen = mLo - cursorZ;
    if (segLen > 4) {
      const railW = new THREE.Mesh(track(new THREE.BoxGeometry(0.65, 1.12, segLen)), railMat);
      railW.position.set(505.5, 12.06, (cursorZ + mLo) / 2);
      scene.add(railW);
      colliders.push({ minX: 505.0, maxX: 506.1, minZ: cursorZ, maxZ: mLo, minY: 11.4, maxY: 13.5 });
      westRailSegments.push([cursorZ, mLo]);
    }
    cursorZ = Math.max(cursorZ, mHi);
  }

  // Instanced Anti-Glare Paddles & Amber Reflector Delineators along Jersey median & outer parapets
  const hwyReflAmberPositions: Array<[number, number]> = [];
  const hwyReflWhitePositions: Array<[number, number]> = [];
  for (let rz = -1920; rz <= 3220; rz += 28) {
    hwyReflAmberPositions.push([520, rz]);
    hwyReflWhitePositions.push([534.2, rz]);
    if (westRailSegments.some(([lo, hi]) => rz > lo + 4 && rz < hi - 4)) {
      hwyReflWhitePositions.push([505.8, rz]);
    }
  }
  const reflGeo = track(new THREE.BoxGeometry(0.16, 0.34, 0.08));
  const reflAmberMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 1.25 })
  );
  const reflWhiteMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xe2e8f0, emissiveIntensity: 0.9 })
  );
  signEmissiveMats.push(reflAmberMat, reflWhiteMat);
  const reflAmberInst = new THREE.InstancedMesh(reflGeo, reflAmberMat, hwyReflAmberPositions.length);
  hwyReflAmberPositions.forEach(([rx, rz], i) => {
    dummy.position.set(rx, 12.6, rz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    reflAmberInst.setMatrixAt(i, dummy.matrix);
  });
  const reflWhiteInst = new THREE.InstancedMesh(reflGeo, reflWhiteMat, hwyReflWhitePositions.length);
  hwyReflWhitePositions.forEach(([rx, rz], i) => {
    dummy.position.set(rx, 12.75, rz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    reflWhiteInst.setMatrixAt(i, dummy.matrix);
  });
  [reflAmberInst, reflWhiteInst].forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    scene.add(inst);
  });

  // Instanced Emerald Acoustic Noise Barriers (台61線 隔音牆) near populated settlements
  const barrierZones: Array<[number, number]> = [
    [-1660, -1340],
    [-260, 260],
    [1130, 1290],
    [2450, 2860],
  ];
  const barrierPositions: Array<[number, number]> = [];
  barrierZones.forEach(([bLo, bHi]) => {
    for (let bz = bLo; bz <= bHi; bz += 8) {
      barrierPositions.push([534.6, bz]);
      if (westRailSegments.some(([lo, hi]) => bz > lo + 6 && bz < hi - 6)) {
        barrierPositions.push([505.4, bz]);
      }
    }
  });
  if (barrierPositions.length > 0) {
    const barrierPanelGeo = track(new THREE.BoxGeometry(0.18, 2.35, 7.6));
    const barrierPanelMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x059669,
        roughness: 0.35,
        metalness: 0.15,
        transparent: true,
        opacity: 0.72,
      })
    );
    const barrierPostGeo = track(new THREE.BoxGeometry(0.28, 2.55, 0.28));
    const barrierPanelInst = new THREE.InstancedMesh(barrierPanelGeo, barrierPanelMat, barrierPositions.length);
    const barrierPostInst = new THREE.InstancedMesh(barrierPostGeo, signalPoleMat, barrierPositions.length);
    barrierPositions.forEach(([bx, bz], i) => {
      dummy.position.set(bx, 13.75, bz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      barrierPanelInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(bx, 13.85, bz - 3.85);
      dummy.updateMatrix();
      barrierPostInst.setMatrixAt(i, dummy.matrix);
    });
    [barrierPanelInst, barrierPostInst].forEach((inst) => {
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      scene.add(inst);
    });
  }

  // Instanced Dual-Arm Highway Streetlights every 64m along center median (4 instanced draw calls total!)
  const hwyLampZ: number[] = [];
  for (let lz = -1880; lz <= 3200; lz += 64) {
    hwyLampZ.push(lz);
  }
  const hwyPoleGeo = track(new THREE.CylinderGeometry(0.11, 0.17, 6.4, 7));
  const hwyArmGeo = track(new THREE.BoxGeometry(6.2, 0.16, 0.18));
  const hwyBulbGeo = track(new THREE.BoxGeometry(1.15, 0.18, 0.38));
  const hwyLampGlow = track(
    new THREE.MeshStandardMaterial({ color: 0xfffbeb, emissive: 0xfde68a, emissiveIntensity: 0.48 })
  );
  streetLampGlowMats.push(hwyLampGlow);
  const hwyPoleInst = new THREE.InstancedMesh(hwyPoleGeo, signalPoleMat, hwyLampZ.length);
  const hwyArmInst = new THREE.InstancedMesh(hwyArmGeo, signalPoleMat, hwyLampZ.length);
  const hwyBulbInst = new THREE.InstancedMesh(hwyBulbGeo, hwyLampGlow, hwyLampZ.length * 2);
  hwyLampZ.forEach((lz, i) => {
    dummy.position.set(520, 15.2, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    hwyPoleInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(520, 18.35, lz);
    dummy.updateMatrix();
    hwyArmInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(517.0, 18.22, lz);
    dummy.updateMatrix();
    hwyBulbInst.setMatrixAt(i * 2, dummy.matrix);
    dummy.position.set(523.0, 18.22, lz);
    dummy.updateMatrix();
    hwyBulbInst.setMatrixAt(i * 2 + 1, dummy.matrix);
  });
  [hwyPoleInst, hwyArmInst, hwyBulbInst].forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    scene.add(inst);
  });

  // Instanced Elevated Concrete Hammerhead Piers & Caps (帽梁 + 橋墩) every 56m (skipping E-W cross-roads!)
  const pierZCoords: number[] = [];
  for (let pz = -1900; pz <= 3200; pz += 56) {
    if (ROAD_STREETS_Z.some((rz) => Math.abs(pz - rz) < 12)) continue;
    pierZCoords.push(pz);
    colliders.push({ minX: 517.2, maxX: 522.8, minZ: pz - 1.9, maxZ: pz + 1.9, minY: 0, maxY: 10.5 });
  }
  const pierColGeo = track(new THREE.CylinderGeometry(1.75, 2.05, 8.8, 12));
  const pierCapGeo = track(new THREE.BoxGeometry(24.5, 1.5, 3.6));
  const pierColInst = new THREE.InstancedMesh(pierColGeo, quayMat, pierZCoords.length);
  const pierCapInst = new THREE.InstancedMesh(pierCapGeo, quayMat, pierZCoords.length);
  pierZCoords.forEach((pz, i) => {
    dummy.position.set(520, 4.4, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    pierColInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(520, 9.1, pz);
    dummy.updateMatrix();
    pierCapInst.setMatrixAt(i, dummy.matrix);
  });
  [pierColInst, pierCapInst].forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    scene.add(inst);
  });

  // Realistic Elevated Expressway Overhead Steel Truss Gantries on 台61線 Deck (269K~274K + Exit Signs)
  const deckGantries: Array<{ z: number; rotY: number; top: string; sub: string }> = [
    { z: -1480, rotY: 0, top: '台61線 269K · 前方 過溝交流道', sub: 'GUOGOU EXIT 500M · 最高速限 90' },
    { z: -420, rotY: 0, top: '台61線 270K · 布袋一 · 鹽場出口', sub: 'BUDAI SALT FIELD EXIT · 90 KM/H' },
    { z: -40, rotY: Math.PI, top: '台61線 271K · 布袋二 / 市區 172', sub: 'BUDAI DOWNTOWN · COUNTY 172' },
    { z: 1040, rotY: Math.PI, top: '台61線 272K · 好美里生態出口', sub: 'HAOMEILI WETLAND EXIT · 90 KM/H' },
    { z: 2220, rotY: Math.PI, top: '台61線 274K · 進入 臺南市北門區', sub: 'TAINAN BEIMEN EXIT · NANKUNSHEN' },
  ];
  deckGantries.forEach((dg) => {
    const tex = track(createSignboardTexture(dg.top, dg.sub, '#065f46', '#ffffff', '#fde047', maxAnisotropy));
    const sMat = track(
      new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.42 })
    );
    signEmissiveMats.push(sMat);
    const g = new THREE.Group();
    g.position.set(520, 11.53, dg.z);
    g.rotation.y = dg.rotY;
    const postL = new THREE.Mesh(track(new THREE.CylinderGeometry(0.2, 0.24, 7.2, 8)), signalPoleMat);
    postL.position.set(-14.2, 3.6, 0);
    const postR = postL.clone();
    postR.position.set(14.2, 3.6, 0);
    const spanBeam = new THREE.Mesh(track(new THREE.BoxGeometry(29.2, 0.45, 0.45)), signalPoleMat);
    spanBeam.position.set(0, 7.0, 0);
    const board = new THREE.Mesh(track(new THREE.BoxGeometry(12.2, 2.5, 0.36)), sMat);
    board.position.set(0, 6.9, 0.28);
    g.add(postL, postR, spanBeam, board);
    scene.add(g);
  });

  // 5 Drivable Ramps + Acceleration Merge Lanes at x = 493.5 (connecting ground x=468 to deck x=520)
  HWY61_RAMPS.forEach((r) => {
    const dz = r.zDeck - r.zGround;
    const rampLen = Math.abs(dz);
    const rampAngle = Math.atan2(11.5, rampLen) * (dz < 0 ? 1 : -1);
    const rampHyp = Math.hypot(rampLen, 11.5);

    const rampDeck = new THREE.Mesh(track(new THREE.BoxGeometry(24, 0.85, rampHyp)), hwy61DeckMat);
    rampDeck.position.set(493.5, 5.75 - 0.4, (r.zGround + r.zDeck) / 2);
    rampDeck.rotation.x = rampAngle;
    rampDeck.receiveShadow = true;

    const rampSurf = new THREE.Mesh(makeUvScaledPlane(22, rampHyp, 7), sharedRoadMat);
    rampSurf.rotation.x = -Math.PI / 2 + rampAngle;
    rampSurf.position.set(493.5, 5.75 + 0.06, (r.zGround + r.zDeck) / 2);
    rampSurf.receiveShadow = true;

    // Elevated Acceleration/Merge Lane Deck (100m at y = 11.5)
    const mergeLen = Math.abs(r.zMergeEnd - r.zDeck);
    const mergeDeck = new THREE.Mesh(track(new THREE.BoxGeometry(24, 1.35, mergeLen)), hwy61DeckMat);
    mergeDeck.position.set(493.5, 10.82, (r.zDeck + r.zMergeEnd) / 2);
    mergeDeck.receiveShadow = true;
    const mergeSurf = new THREE.Mesh(makeUvScaledPlane(22, mergeLen, 7), sharedRoadMat);
    mergeSurf.rotation.x = -Math.PI / 2;
    mergeSurf.position.set(493.5, 11.54, (r.zDeck + r.zMergeEnd) / 2);
    mergeSurf.receiveShadow = true;

    // Ground connector apron seamlessly tying Frontage Rd x=468 to ramp base x=493.5
    const apron = new THREE.Mesh(makeUvScaledPlane(42, 18, 2), sharedRoadMat);
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(486, 0.062, r.zGround);

    const hwySignTex = track(
      createSignboardTexture(`台61線 ${r.name}`, 'EXIT / ON-RAMP TO VIADUCT', '#065f46', '#ffffff', '#fde047', maxAnisotropy)
    );
    const hwySignMat = track(
      new THREE.MeshStandardMaterial({ map: hwySignTex, emissiveMap: hwySignTex, emissive: 0xffffff, emissiveIntensity: 0.35 })
    );
    signEmissiveMats.push(hwySignMat);
    const hwySign = new THREE.Mesh(track(new THREE.BoxGeometry(11, 2.8, 0.4)), hwySignMat);
    hwySign.position.set(494, 4.8, r.zGround + (dz < 0 ? 10 : -10));

    scene.add(rampDeck, rampSurf, mergeDeck, mergeSurf, apron, hwySign);
  });

  // --- 6. ENTERABLE BUILDINGS & COMPLETE TOWN ARCHITECTURE ---
  const bCtx: BuildingBuildContext = {
    scene,
    colliders,
    interiorZones,
    interiorActions,
    signEmissiveMats,
    streetLampGlowMats,
    facadeMaterials,
    maxAnisotropy,
    isSoftwareGl,
    track,
  };

  const addEnterable = (opts: Parameters<typeof buildEnterableBuilding>[1], mapColor: string) => {
    buildingFootprints.push({ x: opts.x, z: opts.z, w: opts.w, d: opts.d, color: mapColor });
    return buildEnterableBuilding(bCtx, opts);
  };

  // A. 高跟鞋教堂 & 可進入海景展覽館 (High-Heel Park Peninsula)
  const heelGroup = new THREE.Group();
  heelGroup.position.set(-220, 0, -185);
  const plazaMat = track(
    new THREE.MeshStandardMaterial({
      map: plazaTex,
      normalMap: paverNormalTex,
      normalScale: new THREE.Vector2(0.4, 0.4),
      roughness: 0.8,
      envMapIntensity: 0.25,
    })
  );
  const plaza = new THREE.Mesh(
    track(new THREE.CylinderGeometry(28, 29, 0.34, 36)),
    plazaMat
  );
  plaza.position.y = 0.17;
  plaza.receiveShadow = true;
  heelGroup.add(plaza);

  const heelShape = new THREE.Shape();
  heelShape.moveTo(-8.5, 0);
  heelShape.lineTo(6.5, 0);
  heelShape.quadraticCurveTo(9.8, 0.6, 10.4, 2.5);
  heelShape.quadraticCurveTo(6.2, 4.4, 2.8, 6.8);
  heelShape.quadraticCurveTo(0.2, 12.2, -2.1, 18.8);
  heelShape.lineTo(-6.6, 18.8);
  heelShape.quadraticCurveTo(-5.5, 11.4, -6.4, 4.8);
  heelShape.lineTo(-8.2, 0.2);
  heelShape.closePath();

  const heelGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0ea5e9,
      emissive: 0x0369a1,
      emissiveIntensity: 0.14,
      roughness: 0.12,
      metalness: 0.15,
      clearcoat: 0.85,
      clearcoatRoughness: 0.1,
      transparent: true,
      opacity: isSoftwareGl ? 0.68 : 0.76,
      transmission: isSoftwareGl ? 0 : 0.35,
      ior: 1.5,
      envMapIntensity: 0.95,
    })
  );

  const heelBodyGeo = track(
    new THREE.ExtrudeGeometry(heelShape, {
      depth: 8.2,
      bevelEnabled: true,
      bevelThickness: 0.28,
      bevelSize: 0.28,
      bevelSegments: 2,
    })
  );
  heelBodyGeo.translate(0, 0.34, -4.1);
  const heelBody = new THREE.Mesh(heelBodyGeo, heelGlassMat);
  heelBody.castShadow = true;
  heelGroup.add(heelBody);

  const ribLine = new THREE.LineSegments(
    track(new THREE.EdgesGeometry(heelBodyGeo)),
    track(new THREE.LineBasicMaterial({ color: 0xbae6fd }))
  );
  heelGroup.add(ribLine);
  scene.add(heelGroup);
  colliders.push({ minX: -230, maxX: -209, minZ: -191, maxZ: -179, maxY: 19 });
  buildingFootprints.push({ x: -220, z: -185, w: 22, d: 14, color: '#38bdf8' });

  addEnterable(
    {
      id: 'heel_pavilion',
      name: '高跟鞋園區海景展覽館',
      x: -145,
      z: -132,
      w: 16,
      d: 14,
      wallH: 4.8,
      doorSide: 'south',
      doorWidth: 4.2,
      wallColor: 0xe0f2fe,
      floorType: 'tile',
      roofStyle: 'arch',
      roofColor: 0x0284c7,
      sign: ['高跟鞋園區遊客館', 'HIGH-HEEL PAVILION', '#0c4a6e'],
    },
    '#0ea5e9'
  );
  populateCottageInterior(bCtx, -145, -132, false);

  // High-Heel Park Entrance Blue-White Arch & Seaside Viewing Benches
  const parkArchMat = track(new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35, metalness: 0.2 }));
  const parkArchWhite = track(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 }));
  const parkArch = new THREE.Group();
  parkArch.position.set(-124, 0, -160);
  const paL = new THREE.Mesh(track(new THREE.CylinderGeometry(0.32, 0.36, 5.2, 10)), parkArchWhite);
  paL.position.set(0, 2.6, -4.6);
  const paR = paL.clone();
  paR.position.set(0, 2.6, 4.6);
  const paTop = new THREE.Mesh(track(new THREE.BoxGeometry(0.6, 0.7, 10.6)), parkArchMat);
  paTop.position.set(0, 5.3, 0);
  parkArch.add(paL, paR, paTop);
  scene.add(parkArch);

  const benchWoodMat = track(new THREE.MeshStandardMaterial({ color: 0x8c5a32, roughness: 0.8 }));
  [-220, -185, -150].forEach((bz) => {
    const bench = new THREE.Mesh(track(new THREE.BoxGeometry(0.9, 0.55, 2.6)), benchWoodMat);
    bench.position.set(-345, 0.28, bz);
    scene.add(bench);
  });

  // B. 布袋觀光魚市 (Downtown Harbor Front) + 戶外彩棚海鮮攤與鮮蚵籃
  addEnterable(
    {
      id: 'fish_market',
      name: '布袋觀光魚市',
      x: -68,
      z: -7,
      w: 28,
      d: 24,
      wallH: 6.0,
      doorSide: 'south',
      backDoorSide: 'west',
      doorWidth: 5.4,
      doorHeight: 4.2,
      wallColor: 0xdbe2ea,
      floorType: 'tile',
      roofStyle: 'arch',
      roofColor: 0x0f766e,
      sign: ['布袋觀光魚市', 'BUDAI FISH MARKET · OPEN', '#0f172a'],
    },
    '#06b6d4'
  );
  populateFishMarketInterior(bCtx, -68, -7);
  addInteriorAction(
    bCtx,
    'fish_market_salt_sell',
    -68,
    -14,
    '按 E 將海鹽批發給魚市海產行 (每 5 包賣 $200)',
    'salt_sell',
    0x10b981
  );

  // Outdoor Fish Market Canopy Umbrellas & Harbor Oyster-Shell Mound
  const umbrellaColors = [0xdc2626, 0x0284c7, 0xf59e0b];
  [-78, -60].forEach((ux, idx) => {
    const umbPole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.06, 2.8, 6)), signalPoleMat);
    umbPole.position.set(ux, 1.4, 8.2);
    const umbTop = new THREE.Mesh(
      track(new THREE.ConeGeometry(2.1, 0.75, 8)),
      track(new THREE.MeshStandardMaterial({ color: umbrellaColors[idx % umbrellaColors.length], roughness: 0.65 }))
    );
    umbTop.position.set(ux, 2.9, 8.2);
    scene.add(umbPole, umbTop);
  });

  // C. 布袋商港旅客中心 + 長堤貨櫃場 + 儲油槽 + 起重機 + 澎湖客輪 + 防波堤燈塔
  addEnterable(
    {
      id: 'ferry_terminal',
      name: '布袋商港旅客中心',
      x: -480,
      z: 136,
      w: 28,
      d: 18,
      wallH: 5.8,
      doorSide: 'south',
      doorWidth: 4.8,
      doorHeight: 3.8,
      wallColor: 0xdbeafe,
      floorType: 'tile',
      roofStyle: 'arch',
      roofColor: 0x1d4ed8,
      upperFloors: 1,
      facadeColorHex: '#dbeafe',
      sign: ['布袋商港旅客中心', 'PENGHU FERRY TERMINAL', '#1e3a8a'],
    },
    '#0ea5e9'
  );
  const termCounter = new THREE.Mesh(
    track(new THREE.BoxGeometry(10, 1.15, 1.8)),
    track(new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.6 }))
  );
  termCounter.position.set(-480, 0.575, 130);
  scene.add(termCounter);
  colliders.push({ minX: -485, maxX: -475, minZ: 129.1, maxZ: 130.9, maxY: 1.5 });

  // Port Oil Storage Tanks (港區白色大油槽)
  const tankMat = track(
    new THREE.MeshStandardMaterial({ map: steelWhiteTex, roughness: 0.42, metalness: 0.3, envMapIntensity: 0.5 })
  );
  [[-260, 210], [-292, 210], [-324, 210]].forEach(([tx, tz]) => {
    const tank = new THREE.Mesh(track(new THREE.CylinderGeometry(11, 11, 13, 20)), tankMat);
    tank.position.set(tx, 6.5, tz);
    tank.castShadow = true;
    scene.add(tank);
    colliders.push({ minX: tx - 11, maxX: tx + 11, minZ: tz - 11, maxZ: tz + 11, maxY: 13.5 });
    buildingFootprints.push({ x: tx, z: tz, w: 22, d: 22, color: '#cbd5e1' });
  });

  // Commercial Port Shipping Containers & 2 Gantry Cranes across 784m pier
  const containerColors = [0xdc2626, 0x0284c7, 0x0f766e, 0xd97706, 0x334155];
  const containerMats = containerColors.map((col) =>
    track(
      new THREE.MeshStandardMaterial({
        map: track(createCorrugatedMetalTexture(col, maxAnisotropy, 4, 2)),
        normalMap: corrugatedNormalTex,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.62,
        metalness: 0.32,
      })
    )
  );
  const containerCoords: Array<[number, number, number]> = [
    [-410, 205, 0], [-410, 213, 0], [-410, 221, 0], [-410, 213, 2.8],
    [-432, 205, 0], [-432, 213, 0], [-432, 221, 0], [-432, 205, 2.8],
    [-580, 205, 0], [-580, 214, 0], [-602, 205, 0], [-602, 214, 0],
    [-640, 205, 0], [-640, 214, 0], [-640, 205, 2.8],
  ];
  containerCoords.forEach(([cx, cz, cy], idx) => {
    const cMesh = new THREE.Mesh(
      track(new THREE.BoxGeometry(14, 2.8, 3.8)),
      containerMats[idx % containerMats.length]
    );
    cMesh.position.set(cx, cy + 1.4, cz);
    cMesh.castShadow = true;
    scene.add(cMesh);
    if (cy === 0) {
      colliders.push({ minX: cx - 7, maxX: cx + 7, minZ: cz - 1.9, maxZ: cz + 1.9, maxY: 6.0 });
      buildingFootprints.push({ x: cx, z: cz, w: 14, d: 3.8, color: '#475569' });
    }
  });
  const craneMat = track(
    new THREE.MeshStandardMaterial({ map: steelOrangeTex, roughness: 0.48, metalness: 0.46 })
  );
  [-680, -760].forEach((cx) => {
    const pL = new THREE.Mesh(track(new THREE.BoxGeometry(1.5, 20, 1.5)), craneMat);
    pL.position.set(cx, 10, 122);
    const pR = pL.clone();
    pR.position.set(cx, 10, 134);
    const boom = new THREE.Mesh(track(new THREE.BoxGeometry(30, 1.5, 14)), craneMat);
    boom.position.set(cx - 8, 19.5, 128);
    scene.add(pL, pR, boom);
  });

  // Commercial Port Corrugated Logistics Warehouses & Third Harbor Yacht Marina
  const portShedWallMat = track(
    new THREE.MeshStandardMaterial({
      map: track(createTaiwanWallTileTexture(0xdbe2ea, maxAnisotropy, 4, 2)),
      normalMap: tileWallNormalTex,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.8,
    })
  );
  const portShedRoofMat = track(
    new THREE.MeshStandardMaterial({
      map: track(createCorrugatedMetalTexture(0x0369a1, maxAnisotropy, 8, 4)),
      normalMap: corrugatedNormalTex,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.44,
      metalness: 0.46,
    })
  );
  [[-555, 136, 36, 18], [-620, 136, 32, 18]].forEach(([wx, wz, ww, wd]) => {
    const body = new THREE.Mesh(track(new THREE.BoxGeometry(ww, 7.2, wd)), portShedWallMat);
    body.position.set(wx, 3.6, wz);
    body.castShadow = true;
    const roof = new THREE.Mesh(track(new THREE.BoxGeometry(ww + 1.2, 0.7, wd + 1.2)), portShedRoofMat);
    roof.position.set(wx, 7.5, wz);
    scene.add(body, roof);
    colliders.push({ minX: wx - ww / 2, maxX: wx + ww / 2, minZ: wz - wd / 2, maxZ: wz + wd / 2, maxY: 8.0 });
    buildingFootprints.push({ x: wx, z: wz, w: ww, d: wd, color: '#38bdf8' });
  });

  // Yacht Marina Floating Piers (布袋第三漁港遊艇碼頭) extending from High-Heel Park quay into harbor water
  const dockWoodMat = track(
    new THREE.MeshStandardMaterial({
      map: track(createBoardwalkWoodTexture(maxAnisotropy, 1, 8)),
      normalMap: woodNormalTex,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.82,
    })
  );
  [-185, -210, -235].forEach((mx) => {
    const fingerPier = new THREE.Mesh(track(new THREE.BoxGeometry(3.2, 0.38, 17)), dockWoodMat);
    fingerPier.position.set(mx, -0.45, -63.5);
    scene.add(fingerPier);
  });

  // Moored Harbor Boats, Navigation Buoys & Penghu Ferries
  const boatCoords: Array<[number, number, number]> = [
    [-118, 6, 0.06], [-118, 34, -0.04], [-118, 62, 0.05], [-118, 90, -0.03],
    [-160, -50, Math.PI * 0.48], [-68, -48, Math.PI * 0.5], [-4, -48, -Math.PI * 0.5],
    [-260, -48, Math.PI * 0.52], [-420, -46, Math.PI * 0.45],
  ];
  boatCoords.forEach(([bx, bz, rotY], idx) => {
    const boat = createFishingBoatMesh();
    boat.position.set(bx, -0.9, bz);
    boat.rotation.y = rotY;
    scene.add(boat);
    boats.push({ mesh: boat, baseY: -0.95, phase: idx * 1.3 });
  });

  const ferry1 = createFerryShipMesh();
  ferry1.position.set(-850, -1.0, 145);
  ferry1.rotation.y = Math.PI / 2;
  const ferry2 = createFerryShipMesh();
  ferry2.position.set(-850, -1.0, 235);
  ferry2.rotation.y = Math.PI / 2;
  scene.add(ferry1, ferry2);
  boats.push({ mesh: ferry1, baseY: -1.05, phase: 0.5 }, { mesh: ferry2, baseY: -1.05, phase: 2.1 });

  // Harbor Concrete Mooring Bollards (繫船柱), Yellow Dock Fenders & Navigation Channel Buoys (航道浮標)
  const bollardMat = track(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.55, metalness: 0.35 }));
  const fenderMat = track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 }));
  for (let bz = -16; bz <= 96; bz += 16) {
    const bollard = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.24, 0.65, 8)), bollardMat);
    bollard.position.set(-96.8, 0.6, bz);
    const fender = new THREE.Mesh(track(new THREE.BoxGeometry(0.35, 0.6, 1.8)), fenderMat);
    fender.position.set(-98.8, -0.25, bz);
    scene.add(bollard, fender);
  }
  for (let px = -840; px <= -140; px += 48) {
    const bollard = new THREE.Mesh(track(new THREE.CylinderGeometry(0.22, 0.28, 0.72, 8)), bollardMat);
    bollard.position.set(px, 0.36, 112);
    scene.add(bollard);
  }
  const buoyRedMat = track(new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.4 }));
  const buoyGreenMat = track(new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.4 }));
  signEmissiveMats.push(buoyRedMat, buoyGreenMat);
  [[-1220, 128, true], [-1220, 262, false], [-980, 128, true], [-980, 262, false], [-390, -58, true], [-390, -40, false]].forEach(
    ([bx, bz, isRed], idx) => {
      const buoy = new THREE.Group();
      const base = new THREE.Mesh(track(new THREE.CylinderGeometry(0.85, 1.0, 1.4, 10)), isRed ? buoyRedMat : buoyGreenMat);
      const top = new THREE.Mesh(track(new THREE.ConeGeometry(0.5, 1.1, 8)), isRed ? buoyRedMat : buoyGreenMat);
      top.position.y = 1.25;
      buoy.add(base, top);
      buoy.position.set(Number(bx), -1.05, Number(bz));
      scene.add(buoy);
      boats.push({ mesh: buoy, baseY: -1.05, phase: idx * 0.9 });
    }
  );

  // Outer Breakwater Red/White Lighthouse
  const lhGroup = new THREE.Group();
  lhGroup.position.set(-1190, 0.9, 287);
  const lhBase = new THREE.Mesh(
    track(new THREE.CylinderGeometry(2.8, 3.5, 16, 16)),
    track(
      new THREE.MeshStandardMaterial({
        map: steelWhiteTex,
        normalMap: concreteNormalTex,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughness: 0.72,
      })
    )
  );
  lhBase.position.y = 8;
  const lhBand = new THREE.Mesh(
    track(new THREE.CylinderGeometry(3.0, 3.2, 4.0, 16)),
    track(new THREE.MeshStandardMaterial({ map: steelRedTex, roughness: 0.55, metalness: 0.2 }))
  );
  lhBand.position.y = 9.5;
  const lhBeacon = new THREE.Mesh(
    track(new THREE.CylinderGeometry(1.7, 1.7, 2.2, 12)),
    track(new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 2.2 }))
  );
  lhBeacon.position.y = 16.8;
  lhGroup.add(lhBase, lhBand, lhBeacon);
  scene.add(lhGroup);

  // Helper for Ceremonial Minnan Temple Archway (牌樓) + Stone Lions + Brick Furnace (金爐)
  const addTempleForecourt = (tx: number, tz: number) => {
    const redPillarMat = track(new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.55 }));
    const goldTileMat = track(
      new THREE.MeshStandardMaterial({ map: track(createTempleRoofTexture(0xd97706, maxAnisotropy)), roughness: 0.5 })
    );
    const stoneMat = track(new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.85 }));

    const gate = new THREE.Group();
    gate.position.set(tx, 0, tz + 14.5);
    [-4.8, 4.8].forEach((gx) => {
      const col = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.34, 5.4, 10)), redPillarMat);
      col.position.set(gx, 2.7, 0);
      const lionPlinth = new THREE.Mesh(track(new THREE.BoxGeometry(0.95, 1.1, 0.95)), stoneMat);
      lionPlinth.position.set(gx * 0.76, 0.55, 1.2);
      const lionHead = new THREE.Mesh(track(new THREE.DodecahedronGeometry(0.45, 0)), stoneMat);
      lionHead.position.set(gx * 0.76, 1.4, 1.2);
      gate.add(col, lionPlinth, lionHead);
    });
    const lintel = new THREE.Mesh(track(new THREE.BoxGeometry(11.6, 0.8, 0.7)), redPillarMat);
    lintel.position.set(0, 5.3, 0);
    const gateRoof = new THREE.Mesh(track(new THREE.BoxGeometry(12.6, 0.65, 1.6)), goldTileMat);
    gateRoof.position.set(0, 6.0, 0);
    gate.add(lintel, gateRoof);
    scene.add(gate);

    // Octagonal Brick Gold-Paper Furnace (金爐)
    const furnaceBase = new THREE.Mesh(track(new THREE.CylinderGeometry(1.15, 1.35, 2.6, 8)), redPillarMat);
    furnaceBase.position.set(tx + 11.2, 1.3, tz + 7.5);
    const furnaceCap = new THREE.Mesh(track(new THREE.ConeGeometry(1.45, 1.2, 8)), goldTileMat);
    furnaceCap.position.set(tx + 11.2, 3.2, tz + 7.5);
    scene.add(furnaceBase, furnaceCap);
    colliders.push({ minX: tx + 9.9, maxX: tx + 12.5, minZ: tz + 6.2, maxZ: tz + 8.8, maxY: 3.8 });
  };

  // D. 布袋嘉應廟 + 過溝建德宮 (at realistic Guogou z = -1400)
  addEnterable(
    {
      id: 'jiaying_temple',
      name: '布袋嘉應廟',
      x: 58,
      z: -10,
      w: 18,
      d: 16,
      wallH: 5.8,
      doorSide: 'south',
      doorWidth: 4.4,
      doorHeight: 3.8,
      wallColor: 0x991b1b,
      floorType: 'terrazzo',
      roofStyle: 'temple',
      roofColor: 0xc2781a,
      hasArcade: true,
      sign: ['布袋嘉應廟', 'JIAYING MAZU TEMPLE', '#7f1d1d'],
    },
    '#f97316'
  );
  populateTempleInterior(bCtx, 58, -10);
  addTempleForecourt(58, -10);

  addEnterable(
    {
      id: 'guogou_temple',
      name: '過溝建德宮',
      x: 58,
      z: -1400,
      w: 18,
      d: 16,
      wallH: 5.6,
      doorSide: 'south',
      doorWidth: 4.4,
      doorHeight: 3.8,
      wallColor: 0x991b1b,
      floorType: 'terrazzo',
      roofStyle: 'temple',
      roofColor: 0xd97706,
      hasArcade: true,
      sign: ['過溝建德宮', 'GUOGOU JIANDE TEMPLE', '#7f1d1d'],
    },
    '#fb923c'
  );
  populateTempleInterior(bCtx, 58, -1400);
  addTempleForecourt(58, -1400);

  // E. 布袋鎮公所 · 派出所
  addEnterable(
    {
      id: 'budai_police',
      name: '布袋鎮公所 · 派出所',
      x: 58,
      z: 50,
      w: 22,
      d: 18,
      wallH: 5.2,
      doorSide: 'west',
      doorWidth: 4.0,
      doorHeight: 3.6,
      wallColor: 0xd1d5db,
      floorType: 'tile',
      roofStyle: 'flat_shophouse',
      roofColor: 0x1e40af,
      upperFloors: 1,
      facadeColorHex: '#cbd5e1',
      hasArcade: true,
      sign: ['布袋鎮公所 · 派出所', 'BUDAI POLICE STATION', '#1e3a8a'],
    },
    '#3b82f6'
  );
  populatePoliceInterior(bCtx, 58, 50);

  // F. ALL 11 REAL BUDAI TOWNSHIP SCHOOLS (布袋國中小 + 布新 + 過溝國中小 + 新塭 + 永安 + 貴林 + 景山 + 新岑 + 好美)
  const trackTex = track(createTrackTexture(maxAnisotropy));
  const trackFieldMat = track(
    new THREE.MeshStandardMaterial({
      map: trackTex,
      roughness: 0.88,
      envMapIntensity: 0.16,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const courtTex = track(createBasketballCourtTexture(maxAnisotropy));
  const courtMat = track(
    new THREE.MeshStandardMaterial({
      map: courtTex,
      roughness: 0.82,
      envMapIntensity: 0.2,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const campusPadMat = track(
    new THREE.MeshStandardMaterial({
      map: plazaTex,
      normalMap: paverNormalTex,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughness: 0.84,
    })
  );
  const blackboardGeo = track(new THREE.BoxGeometry(5.6, 1.65, 0.18));
  const blackboardMat = track(new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.78 }));
  const schoolDeskGeo = track(new THREE.BoxGeometry(1.4, 0.74, 0.88));
  const schoolDeskMat = track(
    new THREE.MeshStandardMaterial({ map: track(createBoardwalkWoodTexture(maxAnisotropy, 1, 1)), roughness: 0.72 })
  );
  const hoopPoleGeo = track(new THREE.CylinderGeometry(0.11, 0.14, 3.6, 8));
  const hoopBoardGeo = track(new THREE.BoxGeometry(0.14, 1.15, 1.75));
  const hoopRimGeo = track(new THREE.TorusGeometry(0.32, 0.045, 6, 14));
  hoopRimGeo.rotateX(Math.PI / 2);
  const hoopBoardMat = track(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 }));
  const hoopRimMat = track(new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.45, metalness: 0.4 }));
  const flagPoleGeo = track(new THREE.CylinderGeometry(0.08, 0.13, 8.6, 8));
  const flagClothMat = track(new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.7 }));
  const flagCantonMat = track(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.7 }));

  // Instanced campus fence posts + rails (batched across all 11 schools for locked 60fps!)
  const fencePostMatrices: THREE.Matrix4[] = [];
  const fenceRailMatrices: THREE.Matrix4[] = [];
  const fDummy = new THREE.Object3D();

  BUDAI_SCHOOL_CAMPUSES.forEach((sc, scIdx) => {
    // 1. Paved Courtyard Base Pad
    const pad = new THREE.Mesh(track(new THREE.PlaneGeometry(sc.w, sc.d)), campusPadMat);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(sc.x, 0.014, sc.z);
    pad.receiveShadow = true;
    scene.add(pad);

    // 2. Enterable Teaching Building on North Side of Campus
    const hallW = Math.min(34, sc.w - 14);
    const hallD = 11;
    const hallZ = sc.z - sc.d / 2 + hallD / 2 + 3.2;
    addEnterable(
      {
        id: sc.id,
        name: `${sc.name}教學大樓`,
        x: sc.x,
        z: hallZ,
        w: hallW,
        d: hallD,
        wallH: 4.8,
        doorSide: 'south',
        doorWidth: 4.2,
        wallColor: sc.wallColor,
        floorType: 'terrazzo',
        roofStyle: sc.kind === 'junior_high' ? 'flat_shophouse' : 'gable',
        roofColor: sc.roofColor,
        upperFloors: sc.kind === 'junior_high' ? 2 : 1,
        facadeColorHex: `#${sc.wallColor.toString(16).padStart(6, '0')}`,
        hasArcade: true,
        sign: [sc.shortName, sc.subtitle, '#1e293b'],
      },
      sc.accentColor
    );

    // Interior Classroom Blackboard + 6 Shared Student Desks
    const bb = new THREE.Mesh(blackboardGeo, blackboardMat);
    bb.position.set(sc.x, 2.2, hallZ - hallD / 2 + 0.6);
    scene.add(bb);
    [-6, 0, 6].forEach((dx) => {
      [-1.5, 1.5].forEach((dz) => {
        const desk = new THREE.Mesh(schoolDeskGeo, schoolDeskMat);
        desk.position.set(sc.x + dx, 0.37, hallZ + dz);
        scene.add(desk);
        colliders.push({
          minX: sc.x + dx - 0.72,
          maxX: sc.x + dx + 0.72,
          minZ: hallZ + dz - 0.45,
          maxZ: hallZ + dz + 0.45,
          maxY: 1.0,
        });
      });
    });

    // 3. Athletic Field on South Side of Campus: Tartan Track or Acrylic Basketball Court + Hoops
    const fieldW = sc.w - 8;
    const fieldD = sc.d - hallD - 9;
    const fieldZ = sc.z + hallD / 2 + 2.2;
    const fieldMesh = new THREE.Mesh(
      track(new THREE.PlaneGeometry(fieldW, fieldD)),
      sc.hasTrack ? trackFieldMat : courtMat
    );
    fieldMesh.rotation.x = -Math.PI / 2;
    fieldMesh.position.set(sc.x, 0.028, fieldZ);
    fieldMesh.receiveShadow = true;
    scene.add(fieldMesh);

    if (!sc.hasTrack) {
      [-fieldW * 0.41, fieldW * 0.41].forEach((hx, sideIdx) => {
        const pole = new THREE.Mesh(hoopPoleGeo, signalPoleMat);
        pole.position.set(sc.x + hx, 1.8, fieldZ);
        const board = new THREE.Mesh(hoopBoardGeo, hoopBoardMat);
        const dirSign = sideIdx === 0 ? 1 : -1;
        board.position.set(sc.x + hx + dirSign * 0.55, 3.35, fieldZ);
        const rim = new THREE.Mesh(hoopRimGeo, hoopRimMat);
        rim.position.set(sc.x + hx + dirSign * 0.95, 3.05, fieldZ);
        scene.add(pole, board, rim);
      });
    }

    // 4. Courtyard Flagpole & Campus Gate Archway Signboard (South Front Entrance)
    const fpole = new THREE.Mesh(flagPoleGeo, signalPoleMat);
    fpole.position.set(sc.x - fieldW * 0.42, 4.3, hallZ + hallD / 2 + 1.8);
    const fRed = new THREE.Mesh(track(new THREE.BoxGeometry(1.65, 1.05, 0.05)), flagCantonMat);
    fRed.position.set(sc.x - fieldW * 0.42 + 0.9, 8.0, hallZ + hallD / 2 + 1.8);
    const fBlue = new THREE.Mesh(track(new THREE.BoxGeometry(0.75, 0.52, 0.06)), flagClothMat);
    fBlue.position.set(sc.x - fieldW * 0.42 + 0.46, 8.26, hallZ + hallD / 2 + 1.8);
    scene.add(fpole, fRed, fBlue);

    const gateZ = sc.z + sc.d / 2;
    const gateSignTex = track(
      createSignboardTexture(sc.name, sc.subtitle, '#f8fafc', '#0f172a', sc.accentColor, maxAnisotropy)
    );
    const gateSignMat = track(
      new THREE.MeshStandardMaterial({
        map: gateSignTex,
        emissiveMap: gateSignTex,
        emissive: 0xffffff,
        emissiveIntensity: 0.22,
      })
    );
    signEmissiveMats.push(gateSignMat);
    const gColL = new THREE.Mesh(track(new THREE.BoxGeometry(0.75, 3.8, 0.75)), quayMat);
    gColL.position.set(sc.x - 4.4, 1.9, gateZ);
    const gColR = gColL.clone();
    gColR.position.set(sc.x + 4.4, 1.9, gateZ);
    const gBanner = new THREE.Mesh(track(new THREE.BoxGeometry(9.6, 1.25, 0.36)), gateSignMat);
    gBanner.position.set(sc.x, 4.2, gateZ);
    scene.add(gColL, gColR, gBanner);

    // 5. Queue Instanced Perimeter Fence Posts & Low Stone Walls (leaving 8.2m South Entrance Gate open)
    const hw = sc.w / 2;
    const hd = sc.d / 2;
    for (let fx = -hw; fx <= hw; fx += 6) {
      // North fence
      fDummy.position.set(sc.x + fx, 0.7, sc.z - hd);
      fDummy.rotation.set(0, 0, 0);
      fDummy.scale.set(1, 1, 1);
      fDummy.updateMatrix();
      fencePostMatrices.push(fDummy.matrix.clone());
      if (fx < hw) {
        fDummy.position.set(sc.x + fx + 3, 0.65, sc.z - hd);
        fDummy.scale.set(6, 1, 1);
        fDummy.updateMatrix();
        fenceRailMatrices.push(fDummy.matrix.clone());
      }
      // South fence (leave entrance opening around x in [-4.5..4.5])
      fDummy.position.set(sc.x + fx, 0.7, sc.z + hd);
      fDummy.scale.set(1, 1, 1);
      fDummy.updateMatrix();
      if (Math.abs(fx) >= 4.2) {
        fencePostMatrices.push(fDummy.matrix.clone());
      }
      if (fx < hw && (fx + 3 < -4.2 || fx + 3 > 4.2)) {
        fDummy.position.set(sc.x + fx + 3, 0.65, sc.z + hd);
        fDummy.scale.set(6, 1, 1);
        fDummy.updateMatrix();
        fenceRailMatrices.push(fDummy.matrix.clone());
      }
    }
    for (let fz = -hd; fz <= hd; fz += 6) {
      // West & East fence
      [-hw, hw].forEach((ex) => {
        fDummy.position.set(sc.x + ex, 0.7, sc.z + fz);
        fDummy.rotation.set(0, 0, 0);
        fDummy.scale.set(1, 1, 1);
        fDummy.updateMatrix();
        fencePostMatrices.push(fDummy.matrix.clone());
        if (fz < hd) {
          fDummy.position.set(sc.x + ex, 0.65, sc.z + fz + 3);
          fDummy.rotation.set(0, Math.PI / 2, 0);
          fDummy.scale.set(6, 1, 1);
          fDummy.updateMatrix();
          fenceRailMatrices.push(fDummy.matrix.clone());
        }
      });
    }

    // 6. Queue 5 Uniformed Student Patrols inside Each Campus (Courtyard, Running Track / Court)
    const rX = fieldW * 0.36;
    const rZ = fieldD * 0.32;
    const campusRoutes: Array<[number, number, number, number, boolean]> = [
      [sc.x - rX, fieldZ - rZ, sc.x + rX, fieldZ - rZ, true],
      [sc.x + rX, fieldZ - rZ * 0.6, sc.x + rX, fieldZ + rZ * 0.8, true],
      [sc.x - rX, fieldZ + rZ, sc.x + rX, fieldZ + rZ, false],
      [sc.x - rX * 0.7, hallZ + hallD / 2 + 1.4, sc.x + rX * 0.7, hallZ + hallD / 2 + 1.4, false],
      [sc.x - 3.2, fieldZ, sc.x + 3.2, fieldZ + rZ * 0.85, false],
    ];
    campusRoutes.forEach(([sx1, sz1, sx2, sz2, isRun], rIdx) => {
      studentSpawnSpecs.push({
        campusId: sc.id,
        campusName: sc.shortName,
        campusX: sc.x,
        campusZ: sc.z,
        kind: sc.kind,
        x1: sx1,
        z1: sz1,
        x2: sx2,
        z2: sz2,
        isRunning: isRun,
        seed: scIdx * 10 + rIdx,
      });
    });
  });

  if (fencePostMatrices.length > 0) {
    const fPostGeo = track(new THREE.BoxGeometry(0.32, 1.4, 0.32));
    const fPostInst = new THREE.InstancedMesh(fPostGeo, quayMat, fencePostMatrices.length);
    fencePostMatrices.forEach((m, i) => fPostInst.setMatrixAt(i, m));
    fPostInst.instanceMatrix.needsUpdate = true;
    fPostInst.computeBoundingSphere();
    scene.add(fPostInst);
  }
  if (fenceRailMatrices.length > 0) {
    const fRailGeo = track(new THREE.BoxGeometry(1, 0.85, 0.14));
    const fRailMat = track(new THREE.MeshStandardMaterial({ map: steelSilverTex, roughness: 0.45, metalness: 0.45 }));
    const fRailInst = new THREE.InstancedMesh(fRailGeo, fRailMat, fenceRailMatrices.length);
    fenceRailMatrices.forEach((m, i) => fRailInst.setMatrixAt(i, m));
    fRailInst.instanceMatrix.needsUpdate = true;
    fRailInst.computeBoundingSphere();
    scene.add(fRailInst);
  }

  // G. 海港塗裝修車廠 (Pay 'n' Spray)
  addEnterable(
    {
      id: 'pay_n_spray',
      name: '布袋塗裝修車廠',
      x: 58,
      z: 120,
      w: 20,
      d: 18,
      wallH: 5.6,
      doorSide: 'west',
      doorWidth: 7.4,
      doorHeight: 4.4,
      wallColor: 0x334155,
      floorType: 'concrete',
      roofStyle: 'hangar',
      roofColor: 0x065f46,
      sign: ['布袋塗裝修車廠', "DRIVE INSIDE · PAY 'N' SPRAY", '#064e3b'],
    },
    '#22c55e'
  );
  populateGarageInterior(bCtx, 58, 120);
  const sprayPad = new THREE.Mesh(
    track(new THREE.RingGeometry(3.5, 4.4, 28)),
    track(new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide }))
  );
  sprayPad.rotation.x = -Math.PI / 2;
  sprayPad.position.set(58, 0.14, 120);
  scene.add(sprayPad);

  // H. 台灣中油布袋加油站 (CPC Gas Station at 130, 120)
  const gasGroup = new THREE.Group();
  gasGroup.position.set(130, 0, 120);
  const gasCanopy = new THREE.Mesh(
    track(new THREE.BoxGeometry(22, 1.2, 16)),
    track(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 }))
  );
  gasCanopy.position.y = 5.4;
  gasCanopy.castShadow = true;
  const gasStripe = new THREE.Mesh(
    track(new THREE.BoxGeometry(22.2, 0.5, 16.2)),
    track(new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.5 }))
  );
  gasStripe.position.y = 5.2;
  const gasStripeR = new THREE.Mesh(
    track(new THREE.BoxGeometry(22.3, 0.35, 16.3)),
    track(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 }))
  );
  gasStripeR.position.y = 5.7;
  gasGroup.add(gasCanopy, gasStripe, gasStripeR);

  const pumpMat = track(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 }));
  [-5, 5].forEach((px) => {
    const pillar = new THREE.Mesh(track(new THREE.BoxGeometry(0.9, 5.2, 0.9)), quayMat);
    pillar.position.set(px, 2.6, -4.5);
    const pump = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 1.9, 0.7)), pumpMat);
    pump.position.set(px, 0.95, 0);
    gasGroup.add(pillar, pump);
    colliders.push({ minX: 130 + px - 0.6, maxX: 130 + px + 0.6, minZ: 115, maxZ: 120.5, maxY: 5.5 });
  });
  const gasPad = new THREE.Mesh(
    track(new THREE.RingGeometry(3.2, 4.0, 24)),
    track(new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide }))
  );
  gasPad.rotation.x = -Math.PI / 2;
  gasPad.position.set(0, 0.08, 4.5);
  gasGroup.add(gasPad);
  const gasSignTex = track(
    createSignboardTexture('台灣中油 布袋站', 'CPC GAS · REFILL NITRO', '#1e3a8a', '#ffffff', '#ef4444', maxAnisotropy)
  );
  const gasSign = new THREE.Mesh(
    track(new THREE.BoxGeometry(10, 2.0, 0.3)),
    track(new THREE.MeshStandardMaterial({ map: gasSignTex, emissiveMap: gasSignTex, emissive: 0xffffff, emissiveIntensity: 0.45 }))
  );
  gasSign.position.set(0, 6.8, 8.2);
  gasGroup.add(gasSign);
  scene.add(gasGroup);
  buildingFootprints.push({ x: 130, z: 120, w: 22, d: 16, color: '#ef4444' });

  // I. 7-11 布袋港店 & 布袋蚵仔包老店
  addEnterable(
    {
      id: 'shop_711',
      name: '7-11 布袋港門市',
      x: -68,
      z: 120,
      w: 16,
      d: 14,
      wallH: 4.8,
      doorSide: 'east',
      doorWidth: 3.6,
      wallColor: 0xf8fafc,
      floorType: 'tile',
      roofStyle: 'flat_shophouse',
      roofColor: 0x16a34a,
      hasArcade: true,
      sign: ['7-ELEVEN 布袋港店', 'OPEN 24 HOURS · COFFEE', '#14532d'],
    },
    '#10b981'
  );
  populateStore711Interior(bCtx, -68, 120);

  addEnterable(
    {
      id: 'oyster_shop',
      name: '布袋蚵仔包老店',
      x: -6,
      z: -6,
      w: 16,
      d: 14,
      wallH: 4.8,
      doorSide: 'south',
      doorWidth: 3.6,
      wallColor: 0xfef3c7,
      floorType: 'terrazzo',
      roofStyle: 'flat_shophouse',
      roofColor: 0xea580c,
      upperFloors: 1,
      facadeColorHex: '#fde68a',
      hasArcade: true,
      sign: ['布袋蚵仔包老店', 'TRADITIONAL OYSTER SNACKS', '#9a3412'],
    },
    '#f59e0b'
  );
  populateCottageInterior(bCtx, -6, -6, false);
  addInteriorAction(bCtx, 'oyster_snack_heal', -6, -3.5, '按 E 品嚐熱騰騰蚵仔包 ($60 回復滿血)', 'oyster_heal', 0xf97316);

  // J. Town Grid Shophouses + Guogou Village + Longjiang + Daliao Farmhouse Settlements
  const shophouseConfigs = [
    { id: 'seafood_grill', name: '布袋海產熱炒餐廳', x: -6, z: 50, w: 18, d: 16, doorSide: 'west' as const, facade: '#e2e8f0', roof: 0xdc2626, sign: ['布袋海產熱炒', 'FRESH SEAFOOD GRILL', '#991b1b'] as [string, string, string] },
    { id: 'harbor_dining', name: '海港活海鮮酒樓', x: -6, z: 120, w: 18, d: 16, doorSide: 'north' as const, facade: '#cbd5e1', roof: 0x0284c7, sign: ['海港活海鮮酒樓', 'HARBOR DINING HALL', '#075985'] as [string, string, string] },
    { id: 'fish_logistics', name: '布袋冷凍漁產行', x: -68, z: 50, w: 18, d: 18, doorSide: 'east' as const, facade: '#cbd5e1', roof: 0x1d4ed8, sign: ['布袋冷凍漁產', 'SEAFOOD LOGISTICS', '#1e3a8a'] as [string, string, string] },
    { id: 'farmers_assoc', name: '嘉義區漁會布袋分部', x: 130, z: -6, w: 20, d: 16, doorSide: 'south' as const, facade: '#d1fae5', roof: 0x059669, sign: ['嘉義區漁會布袋辦事處', 'BUDAI FISHERMEN ASSOC.', '#064e3b'] as [string, string, string] },
    { id: 'fire_station', name: '嘉義縣消防局布袋分隊', x: 58, z: 204, w: 22, d: 16, doorSide: 'west' as const, facade: '#fee2e2', roof: 0xdc2626, sign: ['布袋消防分隊', 'BUDAI FIRE DEPT.', '#991b1b'] as [string, string, string] },
    { id: 'post_office', name: '布袋郵局 · 鎮民廣場', x: -6, z: 204, w: 18, d: 16, doorSide: 'east' as const, facade: '#dcfce7', roof: 0x15803d, sign: ['中華郵政 布袋郵局', 'BUDAI POST OFFICE', '#14532d'] as [string, string, string] },
    { id: 'coastal_inn', name: '龍宮溪海景民宿', x: -6, z: -120, w: 16, d: 14, doorSide: 'south' as const, facade: '#e0f2fe', roof: 0x0ea5e9, sign: ['龍宮溪海景民宿', 'COASTAL VILLA INN', '#0369a1'] as [string, string, string] },
    { id: 'guogou_market', name: '過溝老街早市聚落', x: 130, z: -1400, w: 18, d: 14, doorSide: 'south' as const, facade: '#fde68a', roof: 0xb45309, sign: ['過溝漁村老街市集', 'GUOGOU MARKET', '#78350f'] as [string, string, string] },
    { id: 'xinwen_center', name: '新塭水產集貨中心', x: 224, z: -1400, w: 22, d: 15, doorSide: 'south' as const, facade: '#e0f2fe', roof: 0x0284c7, sign: ['新塭水產養殖中心', 'XINWEN AQUA HUB', '#0c4a6e'] as [string, string, string] },
    { id: 'daliao_hall', name: '大寮社區發展活動中心', x: 910, z: 52, w: 20, d: 16, doorSide: 'north' as const, facade: '#e7e5e4', roof: 0x4d7c0f, sign: ['大寮農漁聚落中心', 'DALIAO VILLAGE HALL', '#365314'] as [string, string, string] },
    { id: 'zhenliao_depot', name: '振寮水產集貨場', x: 910, z: -12, w: 20, d: 14, doorSide: 'south' as const, facade: '#e2e8f0', roof: 0x0369a1, sign: ['振寮水產集貨場', 'ZHENLIAO AQUA DEPOT', '#075985'] as [string, string, string] },
    { id: 'longjiang_village', name: '龍江安檢所 · 漁村聚落', x: 58, z: 625, w: 18, d: 14, doorSide: 'south' as const, facade: '#e0f2fe', roof: 0x0d9488, sign: ['龍江漁村聚落', 'LONGJIANG HARBOR', '#115e59'] as [string, string, string] },
  ];
  shophouseConfigs.forEach((sh) => {
    addEnterable(
      {
        id: sh.id,
        name: sh.name,
        x: sh.x,
        z: sh.z,
        w: sh.w,
        d: sh.d,
        wallH: 4.8,
        doorSide: sh.doorSide,
        doorWidth: 3.6,
        wallColor: 0xe2e8f0,
        floorType: 'tile',
        roofStyle: 'flat_shophouse',
        roofColor: sh.roof,
        upperFloors: 2,
        facadeColorHex: sh.facade,
        hasArcade: true,
        sign: sh.sign,
      },
      '#64748b'
    );
    populateCottageInterior(bCtx, sh.x, sh.z, false);
  });

  // Complete Authentic Taiwanese Town Shophouses & Village Clusters across ALL Budai Districts
  const houseStyles = [
    { wall: 0xf1f5f9, facade: '#f1f5f9', shutter: 0x0f766e, roof: 0xb91c1c },
    { wall: 0xfef3c7, facade: '#fef3c7', shutter: 0x0369a1, roof: 0xc2410c },
    { wall: 0xd1fae5, facade: '#d1fae5', shutter: 0x334155, roof: 0x0f766e },
    { wall: 0xe2e8f0, facade: '#e2e8f0', shutter: 0x1e40af, roof: 0x334155 },
    { wall: 0xfde68a, facade: '#fde68a', shutter: 0x7c2d12, roof: 0x9a3412 },
  ];

  const shophouseGroundMats = houseStyles.map((p) =>
    track(
      new THREE.MeshStandardMaterial({
        map: track(createRollerShutterTexture(p.wall, p.shutter, maxAnisotropy)),
        normalMap: corrugatedNormalTex,
        normalScale: new THREE.Vector2(0.32, 0.32),
        roughness: 0.72,
        metalness: 0.15,
        envMapIntensity: 0.3,
      })
    )
  );
  const shophouseUpperMats = houseStyles.map((p) => {
    const fTex = track(createBuildingFacadeTexture(p.facade, '#fde68a', true, maxAnisotropy));
    const mat = track(
      new THREE.MeshStandardMaterial({
        map: fTex,
        normalMap: tileWallNormalTex,
        normalScale: new THREE.Vector2(0.38, 0.38),
        roughness: 0.82,
        metalness: 0.0,
        envMapIntensity: 0.2,
        emissive: 0xfef08a,
        emissiveMap: fTex,
        emissiveIntensity: 0.08,
      })
    );
    facadeMaterials.push(mat);
    return mat;
  });
  const villageWallMats = houseStyles.map((p) =>
    track(
      new THREE.MeshStandardMaterial({
        map: track(createTaiwanWallTileTexture(p.wall, maxAnisotropy, 3, 2)),
        normalMap: tileWallNormalTex,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.8,
        envMapIntensity: 0.22,
      })
    )
  );
  const villageRoofMats = houseStyles.map((p) =>
    track(
      new THREE.MeshStandardMaterial({
        map: track(createTempleRoofTexture(p.roof, maxAnisotropy)),
        normalMap: roofTileNormalTex,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: 0.54,
        metalness: 0.16,
        envMapIntensity: 0.44,
      })
    )
  );
  const houseParapetMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x475569,
      normalMap: concreteNormalTex,
      normalScale: new THREE.Vector2(0.3, 0.3),
      roughness: 0.78,
    })
  );
  const houseCanopyMat = track(
    new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.58, metalness: 0.2 })
  );
  const houseAcMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55, metalness: 0.25 })
  );
  const villageTankMat = track(
    new THREE.MeshStandardMaterial({ color: 0xdbe2ea, metalness: 0.86, roughness: 0.24, envMapIntensity: 0.8 })
  );

  // Strict automated road/water/fishpond/paddy/landmark clearance check before placing any town house
  const roadSpansNS: Array<[number, number, number]> = [
    [-125, 156, 1326], [-125, 2474, 3126], [-104, -270, 270], [-38, -270, 380],
    [24, -520, 1340], [24, -1710, -1340], [24, 2474, 3126],
    [92, -520, 420], [92, -1710, -1340],
    [168, -1710, 1880], [168, 2260, 3160],
    [280, -1710, 1360], [280, 2474, 3160],
    [468, -1710, 1360], [468, 2474, 3160],
    [860, -500, 420], [860, 2474, 2906], [1220, -500, 420],
  ];
  const roadSpansEW: Array<[number, number, number]> = [
    [-1700, 18, 474], [-1520, 18, 474], [-1360, 18, 474], [-900, 162, 474],
    [-480, 18, 1240], [-240, -300, 1240], [-160, -300, 474], [-90, -300, 474],
    [16, -110, 1460], [86, -110, 474], [156, -860, 474], [260, -131, 1240],
    [410, 468, 1240], [660, -131, 474], [920, -131, 474], [1180, -131, 474], [1320, -131, 474],
    [2480, -131, 866], [2680, -131, 866], [2900, -131, 866], [3120, -131, 474],
  ];

  const resolveNearestDoorSide = (hx: number, hz: number): DoorSide => {
    let bestDist = Infinity;
    let side: DoorSide = 'south';
    for (const [rx, rz0, rz1] of roadSpansNS) {
      if (hz >= rz0 - 10 && hz <= rz1 + 10) {
        const d = Math.abs(rx - hx);
        if (d < bestDist) {
          bestDist = d;
          side = rx < hx ? 'west' : 'east';
        }
      }
    }
    for (const [rz, rx0, rx1] of roadSpansEW) {
      if (hx >= rx0 - 10 && hx <= rx1 + 10) {
        const d = Math.abs(rz - hz);
        if (d < bestDist) {
          bestDist = d;
          side = rz < hz ? 'north' : 'south';
        }
      }
    }
    return side;
  };

  const canPlaceHouse = (hx: number, hz: number, hw: number, hd: number): boolean => {
    const x0 = hx - hw / 2 - 2.0;
    const x1 = hx + hw / 2 + 2.0;
    const z0 = hz - hd / 2 - 2.0;
    const z1 = hz + hd / 2 + 2.0;

    // 1. Water & Creek clearance
    if (isWaterAt(hx, hz) || isWaterAt(x0, z0) || isWaterAt(x1, z1) || isWaterAt(x0, z1) || isWaterAt(x1, z0)) {
      return false;
    }
    if (z1 > -80 && z0 < -20 && x0 < 1360) return false;

    // 2. Road clearance
    for (const [rx, rz0, rz1] of roadSpansNS) {
      if (x1 > rx - 7.8 && x0 < rx + 7.8 && z1 > rz0 - 4 && z0 < rz1 + 4) return false;
    }
    for (const [rz, rx0, rx1] of roadSpansEW) {
      if (z1 > rz - 7.8 && z0 < rz + 7.8 && x1 > rx0 - 4 && x0 < rx1 + 4) return false;
    }
    // 台61線 Viaduct & Ramps corridor
    if (x1 > 475 && x0 < 546) return false;

    // 3. Special Site clearance (Zhounan Salt Field, High-Heel Plaza, Beimen Sites, and All 11 School Campuses)
    if (x1 > 32 && x0 < 294 && z1 > -456 && z0 < -254) return false;
    if (x1 > -256 && x0 < -184 && z1 > -220 && z0 < -150) return false;
    if (x1 > -76 && x0 < 4 && z1 > 2704 && z0 < 2776) return false; // Beimen Crystal Church pool
    if (x1 > -124 && x0 < 48 && z1 > 2905 && z0 < 3060) return false; // Jingzijiao Salt Field
    if (x1 > 292 && x0 < 342 && z1 > 2515 && z0 < 2575) return false; // Nankunshen Temple
    if (x1 > 78 && x0 < 118 && z1 > 2608 && z0 < 2652) return false; // Beimen Visitor Center
    for (const sc of BUDAI_SCHOOL_CAMPUSES) {
      if (x1 > sc.x - sc.w / 2 - 5 && x0 < sc.x + sc.w / 2 + 5 && z1 > sc.z - sc.d / 2 - 5 && z0 < sc.z + sc.d / 2 + 5) {
        return false;
      }
    }

    // 4. Fishponds & Paddies
    for (const [px, pz, pw, pd] of BUDAI_FISHPONDS) {
      if (x1 > px - pw / 2 - 4 && x0 < px + pw / 2 + 4 && z1 > pz - pd / 2 - 4 && z0 < pz + pd / 2 + 4) {
        return false;
      }
    }
    for (const [px, pz, pw, pd] of BUDAI_PADDY_FIELDS) {
      if (x1 > px - pw / 2 - 3 && x0 < px + pw / 2 + 3 && z1 > pz - pd / 2 - 3 && z0 < pz + pd / 2 + 3) {
        return false;
      }
    }

    // 5. Existing building footprints (enterables & previously placed houses)
    for (const fp of buildingFootprints) {
      if (
        x1 > fp.x - fp.w / 2 - 1.5 &&
        x0 < fp.x + fp.w / 2 + 1.5 &&
        z1 > fp.z - fp.d / 2 - 1.5 &&
        z0 < fp.z + fp.d / 2 + 1.5
      ) {
        return false;
      }
    }
    return true;
  };

  type HouseKind = 'shophouse' | 'gable' | 'shed';
  const houseSpecs: Array<[number, number, number, number, number, HouseKind]> = [];
  const queueHouse = (x: number, z: number, w: number, d: number, h: number, kind: HouseKind) => {
    if (canPlaceHouse(x, z, w, d)) {
      houseSpecs.push([x, z, w, d, h, kind]);
      buildingFootprints.push({
        x,
        z,
        w,
        d,
        color: kind === 'shophouse' ? '#94a3b8' : kind === 'shed' ? '#64748b' : '#cbd5e1',
      });
    }
  };

  // 1) Budai Downtown Commercial Shophouse Rows (透天厝街屋群 along 中山路 / 太平路 / 龍宮北岸)
  [-68, -19, 5, 44, 72, 114, 146].forEach((hx) => {
    [-195, -125, -6, 48, 120, 204, 295, 345, 385].forEach((hz, zi) => {
      queueHouse(hx, hz, 16, 12, zi % 2 === 0 ? 10.2 : 8.8, zi % 3 === 0 ? 'gable' : 'shophouse');
    });
  });

  // 2) 台17線 East Shophouse Strip & Eastern Town Residences (x: 192, 248, 320)
  [192, 248].forEach((hx) => {
    [-200, -125, -6, 48, 120, 204, 295, 355].forEach((hz, zi) => {
      queueHouse(hx, hz, 17, 12, zi % 2 === 0 ? 10.4 : 8.4, zi === 3 ? 'shed' : 'shophouse');
    });
  });
  [322, 365].forEach((hx) => {
    [-6, 48, 295].forEach((hz) => queueHouse(hx, hz, 16, 12, 7.6, 'gable'));
  });

  // 3) Guogou & Xinwen North Villages (過溝村 / 新塭社區 z: -1660..-1395)
  [56, 128, 224, 330, 410].forEach((hx) => {
    [-1655, -1580, -1475, -1405].forEach((hz, zi) => {
      queueHouse(hx, hz, 16, 12, zi % 2 === 0 ? 8.2 : 6.6, zi === 0 ? 'shophouse' : 'gable');
    });
  });
  // Mid-North Highway 17 ribbon hamlets
  [58, 224, 340, 420].forEach((hx) => {
    [-515, -440].forEach((hz) => queueHouse(hx, hz, 16, 12, 6.8, 'gable'));
  });
  [224].forEach((hx) => {
    [-935, -865].forEach((hz) => queueHouse(hx, hz, 16, 12, 6.4, 'shed'));
  });

  // 4) Longjiang & Jianlong Coastal Fishing Villages (龍江沿岸漁村聚落 z: 450..1120)
  [-96, -54, -8].forEach((hx) => {
    [455, 515, 575, 625, 695, 765, 835, 895, 965, 1035, 1105].forEach((hz, zi) => {
      queueHouse(hx, hz, 15, 11.5, zi % 3 === 0 ? 7.8 : 6.2, zi % 4 === 0 ? 'shed' : 'gable');
    });
  });
  [58].forEach((hx) => {
    [705, 885, 955].forEach((hz) => queueHouse(hx, hz, 16, 12, 6.8, 'gable'));
  });

  // 5) Haomeili Village Cottages & Shophouses (好美里村聚落 z: 1215..1290)
  [-96, -60, -15, 58, 130, 220, 325, 410].forEach((hx) => {
    [1220, 1285].forEach((hz, zi) => {
      queueHouse(hx, hz, 15, 11, zi % 2 === 0 ? 6.8 : 6.0, 'gable');
    });
  });

  // 6) Daliao / Zhenliao / Donggang Countryside Farmhouses (大寮 · 振寮 · 東港聚落)
  [615, 695, 775, 825, 910, 985, 1185, 1255, 1340].forEach((hx) => {
    [-515, -440, -205, 52, 225, 295, 365].forEach((hz, zi) => {
      queueHouse(hx, hz, 16, 12, zi % 2 === 0 ? 7.4 : 6.2, zi % 3 === 0 ? 'shed' : 'gable');
    });
  });

  // 7) Tainan Beimen Coastal Shophouses & Residences (臺南市北門區街屋與漁村聚落 z: 2440..3080)
  [-92, -46, 56, 132, 218, 326, 412, 625, 795].forEach((hx) => {
    [2445, 2525, 2635, 2725, 2855, 2945, 3075].forEach((hz, zi) => {
      queueHouse(hx, hz, 16, 12, zi % 2 === 0 ? 8.8 : 6.8, zi % 4 === 0 ? 'shophouse' : 'gable');
    });
  });

  // Build authentic enterable multi-part Taiwanese houses from houseSpecs (shared materials + unit geometry -> 60fps!)
  const townHouseCache = createTownHouseAssetCache(
    bCtx,
    houseStyles,
    shophouseUpperMats,
    villageWallMats,
    villageRoofMats,
    portShedWallMat,
    portShedRoofMat,
    houseParapetMat,
    houseCanopyMat,
    houseAcMat,
    villageTankMat
  );
  houseSpecs.forEach(([vx, vz, vw, vd, vh, kind], idx) => {
    const doorSide = resolveNearestDoorSide(vx, vz);
    buildEnterableTownHouse(bCtx, townHouseCache, {
      id: `town_house_${idx}`,
      name: vz > 2260 ? '台南北門民宅透天厝' : kind === 'shophouse' ? '布袋市區透天厝' : kind === 'shed' ? '漁產作業倉房' : '布袋沿海雙坡民宅',
      x: vx,
      z: vz,
      w: vw,
      d: vd,
      h: vh,
      kind,
      doorSide,
      styleIdx: idx % houseStyles.length,
      isMobileProfile,
      withRestAction: idx % 9 === 0,
    });
  });

  // K. 好美里 3D 彩繪村 (at realistic south z ~ 1215)
  const haomeiliCottages = [
    { id: 'haomeili_whale', name: '好美里海洋彩繪館', x: -26, z: 1214, door: 'north' as const, roof: 0xdb2777, sign: ['好美里 3D 彩繪村', 'HAOMEILI OCEAN MURAL', '#9d174d'] as [string, string, string] },
    { id: 'haomeili_coral', name: '好美里珊瑚彩繪小屋', x: 6, z: 1222, door: 'north' as const, roof: 0x0284c7, sign: undefined },
    { id: 'haomeili_temple', name: '好美里太聖宮', x: 58, z: 1216, door: 'north' as const, roof: 0xd97706, sign: ['好美里太聖宮', 'TAISHENG TEMPLE', '#92400e'] as [string, string, string] },
    { id: 'haomeili_cafe', name: '好美漁村海風咖啡', x: -72, z: 1218, door: 'north' as const, roof: 0x059669, sign: ['好美漁村海風咖啡', 'VILLAGE COAST CAFE', '#065f46'] as [string, string, string] },
    { id: 'haomeili_east', name: '好美南堤漁家聚落', x: 130, z: 1220, door: 'north' as const, roof: 0x7c3aed, sign: undefined },
  ];
  haomeiliCottages.forEach((c) => {
    addEnterable(
      {
        id: c.id,
        name: c.name,
        x: c.x,
        z: c.z,
        w: 14,
        d: 12,
        wallH: 4.4,
        doorSide: c.door,
        doorWidth: 3.4,
        wallColor: 0xfef3c7,
        floorType: 'wood',
        roofStyle: c.id === 'haomeili_temple' ? 'temple' : 'gable',
        roofColor: c.roof,
        muralWall: c.id !== 'haomeili_temple',
        sign: c.sign,
      },
      '#ec4899'
    );
    populateCottageInterior(bCtx, c.x, c.z, false);
  });

  // --- 7. 洲南鹽場、漁電共生大魚塭群、高壓電塔 & 北岸風力發電 ---
  const saltTex = track(createSaltPanTexture(maxAnisotropy));
  saltTex.repeat.set(8, 6);
  const saltPanMat = track(
    new THREE.MeshStandardMaterial({
      map: saltTex,
      roughness: 0.28,
      metalness: 0.05,
      envMapIntensity: 0.55,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const saltField = new THREE.Mesh(track(new THREE.PlaneGeometry(250, 190)), saltPanMat);
  saltField.rotation.x = -Math.PI / 2;
  saltField.position.set(162, 0.015, -355);
  saltField.receiveShadow = true;
  scene.add(saltField);

  const saltMoundMat = track(
    new THREE.MeshStandardMaterial({
      map: track(createSaltMoundTexture(maxAnisotropy)),
      roughness: 0.84,
      metalness: 0.0,
      envMapIntensity: 0.2,
    })
  );
  const moundPositions: Array<[number, number, number, number]> = [
    [92, -355, 13.0, 9.2],
    [142, -320, 10.0, 7.2],
    [72, -405, 9.5, 6.4],
    [210, -395, 11.5, 8.2],
    [235, -310, 9.0, 6.5],
  ];
  for (const [mx, mz, mr, mh] of moundPositions) {
    const mound = new THREE.Mesh(track(new THREE.ConeGeometry(mr, mh, 6)), saltMoundMat);
    mound.position.set(mx, mh / 2, mz);
    mound.castShadow = true;
    mound.receiveShadow = true;
    scene.add(mound);
    colliders.push({ minX: mx - mr * 0.7, maxX: mx + mr * 0.7, minZ: mz - mr * 0.7, maxZ: mz + mr * 0.7, maxY: mh });
  }

  addEnterable(
    {
      id: 'zhounan_hall',
      name: '洲南鹽場文化館',
      x: 92,
      z: -290,
      w: 18,
      d: 13,
      wallH: 4.6,
      doorSide: 'south',
      doorWidth: 3.6,
      wallColor: 0x8c6239,
      floorType: 'wood',
      roofStyle: 'gable',
      roofColor: 0x5c3a21,
      hasArcade: true,
      sign: ['洲南鹽場文化館', 'ZHOUNAN SALT HERITAGE', '#451a03'],
    },
    '#f8fafc'
  );
  populateCottageInterior(bCtx, 92, -290, true);

  // Zhounan Salt Field Sun-Drying & Selling Work Stations (曬鹽 10秒 -> +5 包海鹽 · 每 5 包賣 $200)
  addInteriorAction(
    bCtx,
    'zhounan_salt_dry',
    112,
    -348,
    '按 E 在洲南鹽田開始曬鹽 (需 10 秒結晶 · 每次 +5 包海鹽)',
    'salt_dry',
    0x38bdf8
  );
  addInteriorAction(
    bCtx,
    'zhounan_salt_sell',
    92,
    -304,
    '按 E 將海鹽賣給洲南鹽場收購站 (每 5 包賣 $200)',
    'salt_sell',
    0x10b981
  );

  // --- 7B. 臺南市北門區文化地標 (南鯤鯓代天府 · 北門遊客中心 · 水晶教堂 · 井仔腳瓦盤鹽田) ---
  // 1) 南鯤鯓代天府 (Enterable Grand Minnan Temple + Forecourt Gate)
  addEnterable(
    {
      id: 'beimen_nankunshen',
      name: '台南北門南鯤鯓代天府',
      x: 315,
      z: 2545,
      w: 22,
      d: 18,
      wallH: 6.2,
      doorSide: 'south',
      doorWidth: 4.8,
      doorHeight: 4.0,
      wallColor: 0x991b1b,
      floorType: 'terrazzo',
      roofStyle: 'temple',
      roofColor: 0xd97706,
      hasArcade: true,
      sign: ['南鯤鯓代天府', 'NANKUNSHEN DAITIAN TEMPLE', '#7f1d1d'],
    },
    '#ea580c'
  );
  populateTempleInterior(bCtx, 315, 2545, 'nankunshen_pray_zone', '南鯤鯓代天府五府千歲');
  addTempleForecourt(315, 2545);

  // 2) 北門遊客中心 (Enterable Coastal Exhibition Hall)
  addEnterable(
    {
      id: 'beimen_visitor',
      name: '台南北門遊客中心',
      x: 96,
      z: 2630,
      w: 20,
      d: 14,
      wallH: 5.0,
      doorSide: 'south',
      doorWidth: 4.0,
      wallColor: 0xf8fafc,
      floorType: 'tile',
      roofStyle: 'gable',
      roofColor: 0x0284c7,
      hasArcade: true,
      sign: ['北門遊客中心', 'BEIMEN VISITOR CENTER', '#0c4a6e'],
    },
    '#0ea5e9'
  );
  populateCottageInterior(bCtx, 96, 2630, false);

  // 3) 北門水晶教堂 (Beimen Crystal Church & Mirror Water Plaza at -36, 2740)
  const ccGroup = new THREE.Group();
  ccGroup.position.set(-36, 0, 2740);
  const ccPool = new THREE.Mesh(track(new THREE.BoxGeometry(52, 0.08, 42)), waterMaterial);
  ccPool.position.y = 0.04;
  const ccWalk = new THREE.Mesh(track(new THREE.BoxGeometry(9.5, 0.16, 48)), plazaMat);
  ccWalk.position.y = 0.08;
  const ccRibMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.22 })
  );
  const ccGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      roughness: 0.08,
      metalness: 0.1,
      transparent: true,
      opacity: 0.62,
      envMapIntensity: 1.0,
    })
  );
  [-9, -4.5, 0, 4.5, 9].forEach((rz, ri) => {
    const h = 11.5 - Math.abs(ri - 2) * 1.1;
    const span = 11.5 - Math.abs(ri - 2) * 0.7;
    const legL = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, h, 0.45)), ccRibMat);
    legL.position.set(-span * 0.28, h * 0.48, rz);
    legL.rotation.z = -0.28;
    const legR = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, h, 0.45)), ccRibMat);
    legR.position.set(span * 0.28, h * 0.48, rz);
    legR.rotation.z = 0.28;
    ccGroup.add(legL, legR);
  });
  const ccRoofGlassL = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 12.2, 20)), ccGlassMat);
  ccRoofGlassL.position.set(-2.9, 5.8, 0);
  ccRoofGlassL.rotation.z = -0.28;
  const ccRoofGlassR = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 12.2, 20)), ccGlassMat);
  ccRoofGlassR.position.set(2.9, 5.8, 0);
  ccRoofGlassR.rotation.z = 0.28;
  ccGroup.add(ccPool, ccWalk, ccRoofGlassL, ccRoofGlassR);
  scene.add(ccGroup);
  buildingFootprints.push({ x: -36, z: 2740, w: 52, d: 42, color: '#38bdf8' });

  // 4) 北門井仔腳瓦盤鹽田 (Jingzijiao Tile-Paved Salt Field at -38, 2985)
  const jzSaltField = new THREE.Mesh(track(new THREE.PlaneGeometry(150, 130)), saltPanMat);
  jzSaltField.rotation.x = -Math.PI / 2;
  jzSaltField.position.set(-38, 0.015, 2985);
  jzSaltField.receiveShadow = true;
  scene.add(jzSaltField);

  const jzMounds: Array<[number, number, number, number]> = [
    [-78, 2965, 8.5, 6.0],
    [8, 3008, 9.2, 6.4],
    [-68, 3022, 7.8, 5.5],
  ];
  for (const [mx, mz, mr, mh] of jzMounds) {
    const mound = new THREE.Mesh(track(new THREE.ConeGeometry(mr, mh, 6)), saltMoundMat);
    mound.position.set(mx, mh / 2, mz);
    mound.castShadow = true;
    scene.add(mound);
    colliders.push({ minX: mx - mr * 0.7, maxX: mx + mr * 0.7, minZ: mz - mr * 0.7, maxZ: mz + mr * 0.7, maxY: mh });
  }
  addInteriorAction(
    bCtx,
    'jingzijiao_salt_dry',
    -38,
    2985,
    '按 E 在井仔腳瓦盤鹽田開始曬鹽 (需 10 秒結晶 · 每次 +5 包)',
    'salt_dry',
    0x38bdf8
  );
  addInteriorAction(
    bCtx,
    'jingzijiao_salt_sell',
    -38,
    2930,
    '按 E 將海鹽賣給井仔腳鹽田門市 (每 5 包賣 $200)',
    'salt_sell',
    0x10b981
  );

  // Zhounan Salt Field Traditional Paddle Wheel (龍骨水車) & Salt-Field Wooden Pier + Budai Oyster-Shell Mounds (蚵殼堆)
  const saltWoodMat = track(new THREE.MeshStandardMaterial({ map: track(createBoardwalkWoodTexture(maxAnisotropy, 1, 6)), roughness: 0.85 }));
  const saltWalk = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 0.28, 34)), saltWoodMat);
  saltWalk.position.set(122, 0.14, -355);
  const saltWheel = new THREE.Mesh(track(new THREE.CylinderGeometry(1.4, 1.4, 1.2, 8)), saltWoodMat);
  saltWheel.rotation.z = Math.PI / 2;
  saltWheel.position.set(125, 1.1, -342);
  scene.add(saltWalk, saltWheel);
  paddleWheels.push(saltWheel);

  const oysterShellMat = track(
    new THREE.MeshStandardMaterial({
      map: track(createOysterShellTexture(maxAnisotropy)),
      normalMap: concreteNormalTex,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.92,
      envMapIntensity: 0.14,
    })
  );
  [[-82, 34, 4.6, 2.8], [-112, 740, 6.2, 3.6], [10, 650, 5.4, 3.1], [-94, 1140, 5.8, 3.2]].forEach(([ox, oz, orad, oh]) => {
    const shellPile = new THREE.Mesh(track(new THREE.ConeGeometry(orad, oh, 9)), oysterShellMat);
    shellPile.position.set(ox, oh / 2, oz);
    scene.add(shellPile);
    colliders.push({ minX: ox - orad * 0.7, maxX: ox + orad * 0.7, minZ: oz - orad * 0.7, maxZ: oz + orad * 0.7, maxY: oh });
  });

  // Vast Aquaculture Fishponds & Photovoltaic Solar Grids
  const pondMat = track(
    new THREE.MeshPhysicalMaterial({ color: 0x115e59, roughness: 0.22, metalness: 0.05, clearcoat: 0.4, envMapIntensity: 0.65 })
  );
  const dikeMat = track(new THREE.MeshStandardMaterial({ map: seawallTex, roughness: 0.9 }));
  const paddleMat = track(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 }));
  const solarTex = track(createSolarPanelTexture(maxAnisotropy));
  const solarMat = track(new THREE.MeshStandardMaterial({ map: solarTex, roughness: 0.26, metalness: 0.55, envMapIntensity: 0.68 }));

  BUDAI_FISHPONDS.forEach(([px, pz, pw, pd, hasSolar]) => {
    const dike = new THREE.Mesh(track(new THREE.BoxGeometry(pw + 6, 0.3, pd + 6)), dikeMat);
    dike.position.set(px, 0.12, pz);
    const water = new THREE.Mesh(track(new THREE.PlaneGeometry(pw, pd)), pondMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(px, 0.3, pz);
    scene.add(dike, water);

    const wheel = new THREE.Mesh(track(new THREE.CylinderGeometry(1.0, 1.0, 3.2, 6)), paddleMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(px, 0.45, pz);
    scene.add(wheel);
    paddleWheels.push(wheel);

    if (hasSolar) {
      const panel = new THREE.Mesh(track(new THREE.BoxGeometry(pw * 0.72, 0.2, pd * 0.22)), solarMat);
      panel.position.set(px, 2.8, pz - pd * 0.28);
      panel.rotation.x = 0.24;
      scene.add(panel);
    }
  });

  // Taipower High-Voltage Pylons (高壓電塔) across Eastern Plain
  const pylonMat = track(
    new THREE.MeshStandardMaterial({
      map: track(createPaintedSteelTexture(0x64748b, maxAnisotropy)),
      metalness: 0.58,
      roughness: 0.45,
    })
  );
  [[620, -680], [620, -180], [620, 320], [980, -320], [980, 180]].forEach(([tx, tz]) => {
    const tower = new THREE.Group();
    tower.position.set(tx, 0, tz);
    const mast = new THREE.Mesh(track(new THREE.CylinderGeometry(0.9, 3.2, 34, 4)), pylonMat);
    mast.position.y = 17;
    const arm1 = new THREE.Mesh(track(new THREE.BoxGeometry(12, 0.6, 0.6)), pylonMat);
    arm1.position.y = 28;
    const arm2 = new THREE.Mesh(track(new THREE.BoxGeometry(9, 0.6, 0.6)), pylonMat);
    arm2.position.y = 33;
    tower.add(mast, arm1, arm2);
    scene.add(tower);
    colliders.push({ minX: tx - 2.6, maxX: tx + 2.6, minZ: tz - 2.6, maxZ: tz + 2.6, maxY: 34 });
  });

  // Northern Coastal Wind Farm (8 giant turbines along northern dike z = -1780)
  const turbinePoleMat = track(
    new THREE.MeshStandardMaterial({ map: steelWhiteTex, roughness: 0.42, metalness: 0.25 })
  );
  [-40, 70, 180, 290, 400, 560, 700, 840].forEach((tx) => {
    const tGroup = new THREE.Group();
    tGroup.position.set(tx, 0, -1780);
    const tower = new THREE.Mesh(track(new THREE.CylinderGeometry(0.9, 2.1, 44, 12)), turbinePoleMat);
    tower.position.y = 22;
    const nacelle = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 2.6, 6.0)), turbinePoleMat);
    nacelle.position.y = 44.2;

    const rotor = new THREE.Group();
    rotor.position.set(0, 44.2, 3.2);
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(track(new THREE.BoxGeometry(0.95, 16.5, 0.3)), turbinePoleMat);
      blade.position.y = 8.4;
      const bladePivot = new THREE.Group();
      bladePivot.rotation.z = (b * Math.PI * 2) / 3;
      bladePivot.add(blade);
      rotor.add(bladePivot);
    }
    tGroup.add(tower, nacelle, rotor);
    scene.add(tGroup);
    windTurbineRotors.push(rotor);
    colliders.push({ minX: tx - 2.2, maxX: tx + 2.2, minZ: -1782, maxZ: -1778, maxY: 46 });
  });

  // --- 8. 好美寮自然保護區木棧道、賞鳥亭、竹筏 & 大規模蚵架 (OYSTER RACKS) ---
  const boardwalkTex = track(createBoardwalkWoodTexture(maxAnisotropy, 2, 26));
  const boardwalkMat = track(
    new THREE.MeshStandardMaterial({
      map: boardwalkTex,
      normalMap: woodNormalTex,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.82,
    })
  );
  const boardwalk = new THREE.Mesh(track(new THREE.BoxGeometry(16, 0.38, 430)), boardwalkMat);
  boardwalk.position.set(0, 0.58, 1555);
  boardwalk.receiveShadow = true;
  const crossWalk = new THREE.Mesh(track(new THREE.BoxGeometry(190, 0.38, 16)), boardwalkMat);
  crossWalk.position.set(0, 0.58, 1615);
  scene.add(boardwalk, crossWalk);

  // Haomeiliao Bird-Watching Pavilion (濕地賞鳥涼亭)
  const pavGroup = new THREE.Group();
  pavGroup.position.set(78, 0.76, 1615);
  const pavRoof = new THREE.Mesh(
    track(new THREE.ConeGeometry(5.6, 2.6, 6)),
    track(new THREE.MeshStandardMaterial({ map: track(createTempleRoofTexture(0x9a3412, maxAnisotropy)), roughness: 0.65 }))
  );
  pavRoof.position.y = 4.2;
  pavGroup.add(pavRoof);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const p = new THREE.Mesh(track(new THREE.CylinderGeometry(0.16, 0.18, 3.6, 8)), boardwalkMat);
    p.position.set(Math.cos(a) * 3.8, 1.8, Math.sin(a) * 3.8);
    pavGroup.add(p);
  }
  scene.add(pavGroup);

  // Moored Bamboo Oyster Rafts (膠筏) in Haomeiliao Lagoon
  const raftMat = track(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.72 }));
  [[-36, 1560], [-36, 1665], [36, 1560]].forEach(([bx, bz], idx) => {
    const raft = new THREE.Group();
    const tubes = new THREE.Mesh(track(new THREE.BoxGeometry(2.8, 0.45, 7.2)), raftMat);
    const canopy = new THREE.Mesh(track(new THREE.BoxGeometry(2.4, 0.12, 3.2)), portShedRoofMat);
    canopy.position.y = 1.65;
    raft.add(tubes, canopy);
    raft.position.set(bx, -0.95, bz);
    scene.add(raft);
    boats.push({ mesh: raft, baseY: -0.95, phase: idx * 1.4 });
  });

  // 36 Bamboo Oyster Racks in Haomeiliao Lagoon & Outer Strait
  const rackGeo = track(new THREE.BoxGeometry(16, 0.45, 5.2));
  const rackMat = track(new THREE.MeshStandardMaterial({ map: boardwalkTex, roughness: 0.9 }));
  const rackCoords: Array<[number, number]> = [];
  for (let rx = -125; rx <= -45; rx += 26) {
    for (let rz = 1470; rz <= 1770; rz += 60) {
      rackCoords.push([rx, rz]);
    }
  }
  for (let rx = 45; rx <= 115; rx += 26) {
    for (let rz = 1470; rz <= 1770; rz += 75) {
      rackCoords.push([rx, rz]);
    }
  }
  const rackInst = new THREE.InstancedMesh(rackGeo, rackMat, rackCoords.length);
  rackCoords.forEach(([rx, rz], idx) => {
    dummy.position.set(rx, -0.48, rz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    rackInst.setMatrixAt(idx, dummy.matrix);
  });
  rackInst.instanceMatrix.needsUpdate = true;
  rackInst.computeBoundingSphere();
  scene.add(rackInst);

  // --- 9. INSTANCED MULTI-LAYER COASTAL WINDBREAKS, MANGROVES, UTILITY POLES & STREETLAMPS ---
  const treePositions: Array<[number, number]> = [];
  for (let z = -275; z <= -95; z += 26) {
    treePositions.push([-330, z], [-125, z]);
  }
  for (let z = -20; z <= 350; z += 36) {
    treePositions.push([-94, z], [14, z], [156, z]);
  }
  // Haomeili coastal windbreak forest & Haomeiliao Mangroves
  for (let z = 440; z <= 1340; z += 55) {
    treePositions.push([-125, z], [-95, z], [156, z]);
  }
  for (let x = -125; x <= 140; x += 26) {
    treePositions.push([x, 1405], [x + 10, 1840]);
  }
  // Guogou, Daliao & Tainan Beimen trees
  for (let x = 20; x <= 440; x += 34) {
    treePositions.push([x, -1620]);
  }
  for (let x = 600; x <= 1400; x += 70) {
    treePositions.push([x, 30], [x + 25, -450]);
  }
  for (let z = 2495; z <= 3100; z += 56) {
    treePositions.push([-115, z], [156, z]);
  }

  const trunkGeo = track(new THREE.CylinderGeometry(0.22, 0.4, 6.8, 7));
  trunkGeo.translate(0, 3.4, 0);
  const trunkMat = track(
    new THREE.MeshStandardMaterial({
      map: track(createTreeBarkTexture(maxAnisotropy)),
      roughness: 0.92,
      envMapIntensity: 0.15,
    })
  );
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
  trunkInst.castShadow = !isMobileProfile;

  const crownLowerGeo = track(new THREE.DodecahedronGeometry(2.6, 1));
  crownLowerGeo.translate(0, 6.6, 0);
  const crownUpperGeo = track(new THREE.DodecahedronGeometry(1.85, 1));
  crownUpperGeo.translate(0.4, 8.6, -0.3);
  const crownMat = track(
    new THREE.MeshStandardMaterial({
      map: track(createFoliageTexture(maxAnisotropy)),
      roughness: 0.85,
      envMapIntensity: 0.16,
    })
  );
  const crownLowerInst = new THREE.InstancedMesh(crownLowerGeo, crownMat, treePositions.length);
  const crownUpperInst = new THREE.InstancedMesh(crownUpperGeo, crownMat, treePositions.length);
  crownLowerInst.castShadow = !isMobileProfile;

  const tintColor = new THREE.Color();
  treePositions.forEach(([px, pz], idx) => {
    const scale = 0.85 + ((idx * 17) % 30) * 0.01;
    dummy.position.set(px, 0, pz);
    dummy.rotation.set(0, (idx * 1.1) % (Math.PI * 2), 0);
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);
    crownLowerInst.setMatrixAt(idx, dummy.matrix);
    crownUpperInst.setMatrixAt(idx, dummy.matrix);
    tintColor.setHSL(0.32 + ((idx % 5) - 2) * 0.015, 0.48, 0.29 + (idx % 3) * 0.03);
    crownLowerInst.setColorAt(idx, tintColor);
    crownUpperInst.setColorAt(idx, tintColor);
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  crownLowerInst.instanceMatrix.needsUpdate = true;
  crownUpperInst.instanceMatrix.needsUpdate = true;
  if (crownLowerInst.instanceColor) crownLowerInst.instanceColor.needsUpdate = true;
  if (crownUpperInst.instanceColor) crownUpperInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  crownLowerInst.computeBoundingSphere();
  crownUpperInst.computeBoundingSphere();
  scene.add(trunkInst, crownLowerInst, crownUpperInst);

  // --- 9B. COMPLETE TAIWANESE UTILITY POLES (電線桿 + 橫擔 + 礙子 + 柱上變壓器 + 架空電線) ---
  const isUnderOrWaterPole = (px: number, pz: number): boolean => {
    if (isWaterAt(px, pz)) return true;
    if (px > 475 && px < 548) return true;
    if (pz > -82 && pz < -20 && px < 1360) return true;
    if (pz > 1865 && pz < 2275) return true;
    for (const [ix, iz] of validIntersections) {
      if (Math.abs(px - ix) < 13 && Math.abs(pz - iz) < 13) return true;
    }
    return false;
  };

  interface PoleChainPoint {
    x: number;
    z: number;
    rotY: number;
  }
  const poleChains: PoleChainPoint[][] = [];
  const uPoleList: PoleChainPoint[] = [];

  const addPoleLineNS = (x: number, zMin: number, zMax: number, step: number) => {
    let curChain: PoleChainPoint[] = [];
    for (let z = zMin; z <= zMax; z += step) {
      if (isUnderOrWaterPole(x, z)) {
        if (curChain.length >= 2) poleChains.push(curChain);
        curChain = [];
        continue;
      }
      const pt: PoleChainPoint = { x, z, rotY: 0 };
      uPoleList.push(pt);
      curChain.push(pt);
    }
    if (curChain.length >= 2) poleChains.push(curChain);
  };

  const addPoleLineEW = (z: number, xMin: number, xMax: number, step: number) => {
    let curChain: PoleChainPoint[] = [];
    for (let x = xMin; x <= xMax; x += step) {
      if (isUnderOrWaterPole(x, z)) {
        if (curChain.length >= 2) poleChains.push(curChain);
        curChain = [];
        continue;
      }
      const pt: PoleChainPoint = { x, z, rotY: Math.PI / 2 };
      uPoleList.push(pt);
      curChain.push(pt);
    }
    if (curChain.length >= 2) poleChains.push(curChain);
  };

  // Every major road, village alley & residential house strip gets Taipower utility poles + overhead cables!
  addPoleLineNS(-97, -255, 255, 68);
  addPoleLineNS(-31, -255, 365, 68);
  addPoleLineNS(31, -500, 1320, 72);
  addPoleLineNS(31, -1690, -1355, 72);
  addPoleLineNS(31, 2490, 3100, 72);
  addPoleLineNS(99, -500, 405, 72);
  addPoleLineNS(177, -1690, 1850, 74);
  addPoleLineNS(177, 2285, 3140, 74);
  addPoleLineNS(288, -1690, 1340, 84);
  addPoleLineNS(288, 2490, 3140, 84);
  addPoleLineNS(460, -1690, 1340, 86);
  addPoleLineNS(460, 2490, 3140, 86);
  addPoleLineNS(852, -485, 405, 86);
  addPoleLineNS(852, 2490, 2890, 86);
  addPoleLineNS(1212, -485, 405, 92);

  addPoleLineEW(-1692, 24, 462, 76);
  addPoleLineEW(-1512, 24, 462, 76);
  addPoleLineEW(-1352, 24, 462, 74);
  addPoleLineEW(-472, 24, 1225, 84);
  addPoleLineEW(-232, -290, 1225, 76);
  addPoleLineEW(-152, -290, 462, 72);
  addPoleLineEW(25, -104, 1440, 70);
  addPoleLineEW(94, -104, 462, 70);
  addPoleLineEW(164, -760, 462, 74);
  addPoleLineEW(268, -120, 1225, 78);
  addPoleLineEW(668, -120, 462, 82);
  addPoleLineEW(1188, -120, 462, 76);
  addPoleLineEW(2488, -120, 855, 76);
  addPoleLineEW(2688, -120, 855, 76);
  addPoleLineEW(2908, -120, 855, 76);

  const uPoleGeo = track(new THREE.CylinderGeometry(0.15, 0.24, 9.2, 7));
  uPoleGeo.translate(0, 4.6, 0);
  const crossarmGeo = track(new THREE.BoxGeometry(2.3, 0.14, 0.14));
  crossarmGeo.translate(0, 8.35, 0);
  const insulatorGeo = track(new THREE.CylinderGeometry(0.06, 0.08, 0.24, 6));
  const transformerGeo = track(new THREE.CylinderGeometry(0.28, 0.28, 0.85, 10));

  const uPoleMat = track(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.9 }));
  const insulatorMat = track(new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35 }));
  const transformerMat = track(new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.52, metalness: 0.35 }));

  const transformerPoles = uPoleList.filter((_, i) => i % 4 === 1);
  const uPoleInst = new THREE.InstancedMesh(uPoleGeo, uPoleMat, uPoleList.length);
  const crossarmInst = new THREE.InstancedMesh(crossarmGeo, signalPoleMat, uPoleList.length);
  const insulatorInst = new THREE.InstancedMesh(insulatorGeo, insulatorMat, uPoleList.length * 3);
  const transformerInst = new THREE.InstancedMesh(transformerGeo, transformerMat, Math.max(1, transformerPoles.length));

  uPoleList.forEach((up, idx) => {
    dummy.position.set(up.x, 0, up.z);
    dummy.rotation.set(0, up.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    uPoleInst.setMatrixAt(idx, dummy.matrix);
    crossarmInst.setMatrixAt(idx, dummy.matrix);

    const cosR = Math.cos(up.rotY);
    const sinR = Math.sin(up.rotY);
    [-0.95, 0, 0.95].forEach((off, oi) => {
      dummy.position.set(up.x + cosR * off, 8.5, up.z - sinR * off);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      insulatorInst.setMatrixAt(idx * 3 + oi, dummy.matrix);
    });
  });

  transformerPoles.forEach((tp, idx) => {
    dummy.position.set(tp.x + Math.sin(tp.rotY) * 0.32, 6.8, tp.z + Math.cos(tp.rotY) * 0.32);
    dummy.rotation.set(0, tp.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    transformerInst.setMatrixAt(idx, dummy.matrix);
  });

  [uPoleInst, crossarmInst, insulatorInst, transformerInst].forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    scene.add(inst);
  });

  // Single batched LineSegments for ALL overhead catenary power lines (1 draw call!)
  const wireVerts: number[] = [];
  for (const chain of poleChains) {
    for (let i = 0; i < chain.length - 1; i++) {
      const p1 = chain[i];
      const p2 = chain[i + 1];
      if (Math.hypot(p2.x - p1.x, p2.z - p1.z) > 130) continue;
      const c1 = Math.cos(p1.rotY);
      const s1 = Math.sin(p1.rotY);
      const c2 = Math.cos(p2.rotY);
      const s2 = Math.sin(p2.rotY);
      for (const off of [-0.95, 0, 0.95]) {
        const ax = p1.x + c1 * off;
        const az = p1.z - s1 * off;
        const bx = p2.x + c2 * off;
        const bz = p2.z - s2 * off;
        const mx = (ax + bx) * 0.5;
        const mz = (az + bz) * 0.5;
        wireVerts.push(ax, 8.6, az, mx, 7.65, mz, mx, 7.65, mz, bx, 8.6, bz);
      }
    }
  }
  if (wireVerts.length > 0) {
    const wireGeo = track(new THREE.BufferGeometry());
    wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wireVerts, 3));
    const wireMat = track(new THREE.LineBasicMaterial({ color: 0x1e293b }));
    scene.add(new THREE.LineSegments(wireGeo, wireMat));
  }

  // --- 9C. COMPLETE COASTAL, TOWN & RESIDENTIAL HOUSE STREETLIGHTS (所有道路/住宅旁路燈) ---
  interface LampSpec {
    x: number;
    y: number;
    z: number;
    rotY: number;
  }
  const lampSpecs: LampSpec[] = [];

  const isNearValidIntersection = (px: number, pz: number): boolean => {
    for (const [ix, iz] of validIntersections) {
      if (Math.abs(px - ix) < 12.5 && Math.abs(pz - iz) < 12.5) return true;
    }
    return false;
  };

  const addLampNS = (roadX: number, zMin: number, zMax: number, step: number, bothSides: boolean) => {
    let idx = 0;
    for (let z = zMin + 18; z <= zMax - 18; z += step) {
      idx++;
      if (z > -76 && z < -24) {
        if ([-104, -38, 24, 92, 168].includes(roadX)) {
          const by = groundHeightAt(roadX, z);
          lampSpecs.push({ x: roadX + 6.6, y: by, z, rotY: 0 });
        }
        continue;
      }
      if (z > 1872 && z < 2268) {
        if (roadX === 168) {
          const by = groundHeightAt(roadX, z);
          lampSpecs.push({ x: roadX + 6.8, y: by, z, rotY: 0 });
        }
        continue;
      }
      if (isNearValidIntersection(roadX, z)) continue;
      if (bothSides || idx % 2 === 0) {
        lampSpecs.push({ x: roadX + 7.2, y: 0, z, rotY: 0 });
      }
      if (bothSides || idx % 2 === 1) {
        lampSpecs.push({ x: roadX - 7.2, y: 0, z, rotY: Math.PI });
      }
    }
  };

  const addLampEW = (roadZ: number, xMin: number, xMax: number, step: number, bothSides: boolean) => {
    let idx = 0;
    for (let x = xMin + 20; x <= xMax - 20; x += step) {
      idx++;
      if (x > 475 && x < 548) continue;
      if (isNearValidIntersection(x, roadZ)) continue;
      if (bothSides || idx % 2 === 0) {
        lampSpecs.push({ x, y: 0, z: roadZ + 7.2, rotY: -Math.PI / 2 });
      }
      if (bothSides || idx % 2 === 1) {
        lampSpecs.push({ x, y: 0, z: roadZ - 7.2, rotY: Math.PI / 2 });
      }
    }
  };

  // All N-S avenues (Budai + Tainan Beimen)
  addLampNS(-125, 156, 1326, 48, false);
  addLampNS(-125, 2474, 3126, 52, false);
  addLampNS(-104, -270, 270, 42, true);
  addLampNS(-38, -270, 380, 42, true);
  addLampNS(24, -520, 1340, 46, true);
  addLampNS(24, -1710, -1340, 50, false);
  addLampNS(24, 2474, 3126, 52, false);
  addLampNS(92, -520, 420, 44, true);
  addLampNS(92, -1710, -1340, 50, false);
  addLampNS(168, -1710, 3160, 48, true);
  addLampNS(280, -1710, 1360, 54, false);
  addLampNS(280, 2474, 3160, 56, false);
  addLampNS(468, -1710, 1360, 54, false);
  addLampNS(468, 2474, 3160, 56, false);
  addLampNS(860, -500, 420, 58, false);
  addLampNS(860, 2474, 2906, 58, false);
  addLampNS(1220, -500, 420, 62, false);

  // All E-W streets + 784m Commercial Port Pier road + County Rd 172 + Tainan Beimen E-W
  addLampEW(-1700, 18, 474, 52, false);
  addLampEW(-1520, 18, 474, 48, false);
  addLampEW(-1360, 18, 474, 46, true);
  addLampEW(-900, 162, 474, 58, false);
  addLampEW(-480, 18, 1240, 60, false);
  addLampEW(-240, -300, 1240, 50, false);
  addLampEW(-160, -300, 474, 46, true);
  addLampEW(-90, -300, 474, 46, false);
  addLampEW(16, -110, 1460, 44, true);
  addLampEW(86, -110, 474, 44, true);
  addLampEW(156, -860, 474, 46, true);
  addLampEW(260, -131, 1240, 52, false);
  addLampEW(410, 468, 1240, 58, false);
  addLampEW(660, -131, 474, 54, false);
  addLampEW(920, -131, 474, 54, false);
  addLampEW(1180, -131, 474, 50, false);
  addLampEW(1320, -131, 474, 50, false);
  addLampEW(2480, -131, 866, 52, true);
  addLampEW(2680, -131, 866, 52, true);
  addLampEW(2900, -131, 866, 52, true);
  addLampEW(3120, -131, 474, 54, false);

  // Add porch/alleyway streetlights right outside residential house rows!
  houseSpecs.forEach(([hx, hz], idx) => {
    if (idx % 3 !== 0) return;
    const lx = hx + (hx % 2 === 0 ? -9.2 : 9.2);
    if (!isWaterAt(lx, hz) && !isNearValidIntersection(lx, hz)) {
      lampSpecs.push({ x: lx, y: 0, z: hz, rotY: hx % 2 === 0 ? Math.PI : 0 });
    }
  });

  // High-Heel Ocean View Park coastal promenade lamps
  for (let lz = -265; lz <= -95; lz += 34) {
    lampSpecs.push({ x: -340, y: 0, z: lz, rotY: Math.PI });
  }

  // Curved Taiwanese Streetlight Geometry (mast + angled outreach arm + cobra head + warm LED emitter)
  const poleGeo = track(new THREE.CylinderGeometry(0.085, 0.145, 6.2, 7));
  poleGeo.translate(0, 3.1, 0);
  const poleArmGeo = track(new THREE.CylinderGeometry(0.06, 0.08, 1.85, 6));
  poleArmGeo.rotateZ(Math.PI / 2 - 0.22);
  poleArmGeo.translate(-0.85, 6.32, 0);
  const headGeo = track(new THREE.BoxGeometry(0.95, 0.2, 0.42));
  headGeo.translate(-1.68, 6.46, 0);
  const bulbGeo = track(new THREE.BoxGeometry(0.75, 0.1, 0.3));
  bulbGeo.translate(-1.68, 6.35, 0);

  const poleMat = track(new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.62, roughness: 0.45 }));
  const bulbMat = track(
    new THREE.MeshStandardMaterial({ color: 0xfffbeb, emissive: 0xf59e0b, emissiveIntensity: 0.45 })
  );
  streetLampGlowMats.push(bulbMat);

  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, lampSpecs.length);
  const armInst = new THREE.InstancedMesh(poleArmGeo, poleMat, lampSpecs.length);
  const headInst = new THREE.InstancedMesh(headGeo, poleMat, lampSpecs.length);
  const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, lampSpecs.length);

  lampSpecs.forEach((ls, idx) => {
    dummy.position.set(ls.x, ls.y, ls.z);
    dummy.rotation.set(0, ls.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(idx, dummy.matrix);
    armInst.setMatrixAt(idx, dummy.matrix);
    headInst.setMatrixAt(idx, dummy.matrix);
    bulbInst.setMatrixAt(idx, dummy.matrix);
  });
  [poleInst, armInst, headInst, bulbInst].forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    scene.add(inst);
  });

  // Painted Roadside Parking Bay Stall Lines (路邊停車格) along Budai & Beimen Streets
  const bayGeo = track(new THREE.BoxGeometry(2.6, 0.03, 5.4));
  const bayMat = track(
    new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.58 })
  );
  const baySpots: Array<[number, number, number]> = [
    [-64, 10.6, Math.PI / 2],
    [-46, 10.6, Math.PI / 2],
    [-22, 10.6, Math.PI / 2],
    [42, 10.6, Math.PI / 2],
    [76, 10.6, Math.PI / 2],
    [130, 10.6, Math.PI / 2],
    [42, 91.2, Math.PI / 2],
    [82, 91.2, Math.PI / 2],
    [-162, -154.6, Math.PI / 2],
    [-196, -154.6, Math.PI / 2],
    [-330, 150.6, Math.PI / 2],
    [-420, 150.6, Math.PI / 2],
    [-32.6, 42, 0],
    [-32.6, 118, 0],
    [173.4, -120, 0],
    [173.4, 240, 0],
    [74, -1354.6, Math.PI / 2],
    [152, -1354.6, Math.PI / 2],
    [10, 1174.6, Math.PI / 2],
    [290, 2485.4, Math.PI / 2],
    [60, 2674.6, Math.PI / 2],
    [-12, 2894.6, Math.PI / 2],
  ];
  const bayInst = new THREE.InstancedMesh(bayGeo, bayMat, baySpots.length);
  baySpots.forEach(([bx, bz, rotY], idx) => {
    dummy.position.set(bx, 0.068, bz);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    bayInst.setMatrixAt(idx, dummy.matrix);
  });
  bayInst.instanceMatrix.needsUpdate = true;
  bayInst.computeBoundingSphere();
  scene.add(bayInst);

  // --- 10. STUNT RAMPS ---
  const rampMat = track(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.72, envMapIntensity: 0.25 }));
  ramps.forEach((r) => {
    const rampShape = new THREE.Shape();
    rampShape.moveTo(-r.halfL, 0);
    rampShape.lineTo(r.halfL, 0);
    rampShape.lineTo(r.halfL, r.height);
    rampShape.closePath();

    const geo = track(new THREE.ExtrudeGeometry(rampShape, { depth: r.halfW * 2, bevelEnabled: false }));
    geo.rotateY(Math.PI / 2);
    geo.translate(-r.halfW, 0, 0);
    const mesh = new THREE.Mesh(geo, rampMat);
    mesh.position.set(r.x, 0, r.z);
    mesh.rotation.y = r.yaw;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  });

  // --- 11. 24 HIDDEN GOLDEN OYSTER PACKAGES ACROSS ALL BUDAI & TAINAN BEIMEN DISTRICTS ---
  const pkgCoords: Array<[number, number]> = [
    [-68, -7],
    [58, -10],
    [-68, 122],
    [58, 52],
    [130, 58],
    [-104, -50],
    [-220, -150],
    [-145, -132],
    [-480, 136],
    [-1190, 287],
    [92, -290],
    [142, -355],
    [58, -1400],
    [180, -1765],
    [520, -680],
    [520, 480],
    [910, 52],
    [58, 625],
    [-26, 1214],
    [0, 1620],
    [520, 2600],
    [315, 2545],
    [-36, 2740],
    [-38, 2985],
  ];

  const pkgGoldMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.85,
      metalness: 0.75,
      roughness: 0.25,
    })
  );
  pkgCoords.forEach(([cx, cz], idx) => {
    const gy = deckHeightAt(cx, cz);
    const g = new THREE.Group();
    const core = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.8, 0)), pkgGoldMat);
    core.position.y = 1.4;
    const ring = new THREE.Mesh(
      track(new THREE.TorusGeometry(1.1, 0.09, 8, 24)),
      track(new THREE.MeshBasicMaterial({ color: 0xfef08a }))
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.14;
    g.add(core, ring);
    g.position.set(cx, gy, cz);
    scene.add(g);
    collectibles.push({ id: idx, x: cx, z: cz, y: gy, mesh: g, collected: false });
  });

  // --- 12. MISSION TRIGGER RINGS ---
  const missionDefs: Array<{
    id:
      | 'oyster_express'
      | 'salt_smuggler'
      | 'high_heel_stunt'
      | 'haomeili_express'
      | 'campus_courier'
      | 'beimen_salt_run'
      | 'puppet_delivery';
    x: number;
    z: number;
    label: string;
    color: number;
  }> = [
    { id: 'oyster_express', x: -86, z: 16, label: '鮮蚵急速外送任務 (按 E 接取)', color: 0x06b6d4 },
    { id: 'salt_smuggler', x: 36, z: -240, label: '洲南鹽場走私任務 (按 E 接取)', color: 0xf59e0b },
    { id: 'high_heel_stunt', x: -165, z: -90, label: '高跟鞋教堂飛車挑戰 (按 E 接取)', color: 0xec4899 },
    { id: 'haomeili_express', x: 168, z: 16, label: '台61線南下好美里直送 (按 E 接取)', color: 0x10b981 },
    { id: 'campus_courier', x: 102, z: 54, label: '布袋全區校際教材急件派送 (按 E 接取)', color: 0xa855f7 },
    { id: 'beimen_salt_run', x: 168, z: 2480, label: '北門井仔腳鹽田急送布袋魚市 (按 E 接取)', color: 0x38bdf8 },
    { id: 'puppet_delivery', x: 24, z: 88, label: '布袋戲偶急送登台 (按 E 接取)', color: 0xf43f5e },
  ];

  const missionTriggers = missionDefs.map((m) => {
    const ringMesh = new THREE.Mesh(
      track(new THREE.CylinderGeometry(2.8, 2.8, 2.4, 24, 1, true)),
      track(
        new THREE.MeshBasicMaterial({
          color: m.color,
          transparent: true,
          opacity: 0.48,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      )
    );
    ringMesh.position.set(m.x, 1.2, m.z);
    scene.add(ringMesh);
    return { id: m.id, x: m.x, z: m.z, label: m.label, ringMesh };
  });

  BUDAI_BUILDING_FOOTPRINTS.splice(0, BUDAI_BUILDING_FOOTPRINTS.length, ...buildingFootprints);

  if (!isMobileProfile && !isSoftwareGl) {
    upgradeWorldMaterialsWithPolyHaven(
      {
        roadMaterials: [sharedRoadMat, interMat, hwyRoadMat],
        concreteMaterials: [quayMat, hwy61DeckMat],
        woodMaterials: [boardwalkMat],
      },
      maxAnisotropy,
      disposables
    );
  }

  return {
    colliders,
    ramps,
    collectibles,
    boats,
    windTurbineRotors,
    paddleWheels,
    interiorZones,
    interiorActions,
    buildingFootprints,
    schoolCampuses: BUDAI_SCHOOL_CAMPUSES,
    studentSpawnSpecs,
    streetLampGlowMats,
    signEmissiveMats,
    facadeMaterials,
    waterMaterial,
    waterNormalTex,
    waterUniforms,
    groundHeightAt,
    isWaterAt,
    isShallowWadingAt,
    updateSignals,
    getDistrictAt,
    sprayZone: { x: 58, z: 120, radius: 6.2 },
    fuelZone: { x: 130, z: 124.5, radius: 5.5 },
    missionTriggers,
    landmarks: BUDAI_LANDMARKS,
    roadAvenuesX: ROAD_AVENUES_X,
    roadStreetsZ: ROAD_STREETS_Z,
    disposables,
  };
}
