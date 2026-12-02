import React, { useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMapView,
  MapMouseEvent,
  Pin,
  useAdvancedMarkerRef,
} from '@vis.gl/react-google-maps';
import { Compass, ExternalLink, Globe, GraduationCap, Layers, Loader2, MapPin, Navigation, Search, X } from 'lucide-react';
import {
  BUDAI_BUILDING_FOOTPRINTS,
  BUDAI_FISHPONDS,
  BUDAI_LANDMARKS,
  BUDAI_PADDY_FIELDS,
  BUDAI_SCHOOL_CAMPUSES,
  HWY61_RAMPS,
  WORLD_BOUNDS,
} from '../game/budaiWorld';
import { LandmarkDef } from '../types/game';

interface BudaiFullMapModalProps {
  playerX: number;
  playerZ: number;
  gpsTarget: { x: number; z: number; name: string } | null;
  onSetGps: (x: number, z: number, name: string) => void;
  onFastTravel: (x: number, z: number, name: string) => void;
  onClearGps: () => void;
  onClose: () => void;
  worldClock?: string;
  weatherLabel?: string;
}

const GOOGLE_MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';

// Real-world anchor: Budai Fish Market (-68, -7) <-> (23.3775 N, 120.1558 E)
const ANCHOR_WORLD_X = -68;
const ANCHOR_WORLD_Z = -7;
const ANCHOR_LAT = 23.3775;
const ANCHOR_LNG = 120.1558;
const METERS_PER_DEG_LAT = 110750;
const METERS_PER_DEG_LNG = 102150;

function worldToLatLng(wx: number, wz: number): { lat: number; lng: number } {
  return {
    lat: ANCHOR_LAT - (wz - ANCHOR_WORLD_Z) / METERS_PER_DEG_LAT,
    lng: ANCHOR_LNG + (wx - ANCHOR_WORLD_X) / METERS_PER_DEG_LNG,
  };
}

function latLngToWorld(lat: number, lng: number): { x: number; z: number } {
  const rawX = ANCHOR_WORLD_X + (lng - ANCHOR_LNG) * METERS_PER_DEG_LNG;
  const rawZ = ANCHOR_WORLD_Z - (lat - ANCHOR_LAT) * METERS_PER_DEG_LAT;
  return {
    x: Math.round(Math.max(WORLD_BOUNDS.minX + 40, Math.min(WORLD_BOUNDS.maxX - 40, rawX))),
    z: Math.round(Math.max(WORLD_BOUNDS.minZ + 40, Math.min(WORLD_BOUNDS.maxZ - 40, rawZ))),
  };
}

interface GoogleLandmarkMarkerProps {
  landmark: LandmarkDef;
  isSelected: boolean;
  onSelect: () => void;
  onCloseInfo: () => void;
  onSetGps: () => void;
  onFastTravel: () => void;
}

const GoogleLandmarkMarker: React.FC<GoogleLandmarkMarkerProps> = ({
  landmark,
  isSelected,
  onSelect,
  onCloseInfo,
  onSetGps,
  onFastTravel,
}) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const pos = worldToLatLng(landmark.x, landmark.z);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={pos}
        title={landmark.name}
        onClick={onSelect}
      >
        <Pin background={landmark.color} borderColor="#080c14" glyphColor="#ffffff" scale={0.92} />
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow anchor={marker} onCloseClick={onCloseInfo} maxWidth={240}>
          <div className="p-1 text-slate-900">
            <div className="text-xs font-black text-slate-950">{landmark.name}</div>
            <div className="text-[11px] text-slate-600 mb-2">{landmark.subtitle}</div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onSetGps}
                className="px-2 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold cursor-pointer"
              >
                設為 GPS
              </button>
              <button
                type="button"
                onClick={onFastTravel}
                className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
              >
                立即傳送
              </button>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

interface GroundingPlace {
  title: string;
  uri: string;
  snippets: string[];
}

interface GroundingWebSource {
  title: string;
  uri: string;
}

const PRESET_MAPS_QUERIES = [
  '布袋觀光魚市美食與海鮮攤位',
  '高跟鞋教堂周邊景點與開放資訊',
  '台南北門南鯤鯓代天府與井仔腳瓦盤鹽田介紹',
  '布袋商港搭船前往澎湖資訊',
  '好美里 3D 彩繪村與洲南鹽場介紹',
];

const PRESET_SEARCH_QUERIES = [
  '嘉義縣布袋鎮 11 所國民中小學特色介紹',
  '嘉義布袋洲南鹽場歷史與文化活動',
  '嘉義縣過溝建德宮火燈夜巡傳統',
  '布袋好美寮自然保護區生態介紹',
];

export const BudaiFullMapModal: React.FC<BudaiFullMapModalProps> = ({
  playerX,
  playerZ,
  gpsTarget,
  onSetGps,
  onFastTravel,
  onClearGps,
  onClose,
  worldClock,
  weatherLabel,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mapMode, setMapMode] = useState<'google' | 'tactical'>(
    GOOGLE_MAPS_API_KEY ? 'google' : 'tactical'
  );
  const [googleMapType, setGoogleMapType] = useState<'hybrid' | 'roadmap'>('hybrid');
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string | null>(null);
  const [sideTab, setSideTab] = useState<'landmarks' | 'grounding'>('landmarks');
  const [landmarkFilter, setLandmarkFilter] = useState<'all' | 'schools'>('all');
  const [groundingEngine, setGroundingEngine] = useState<'maps' | 'search'>('maps');
  const [groundingQuery, setGroundingQuery] = useState('布袋觀光魚市美食');
  const [groundingLoading, setGroundingLoading] = useState(false);
  const [groundingError, setGroundingError] = useState<string | null>(null);
  const [groundingResult, setGroundingResult] = useState<{
    mode: 'maps' | 'search';
    text: string;
    places: GroundingPlace[];
    sources: GroundingWebSource[];
  } | null>(null);

  const playerLatLng = worldToLatLng(playerX, playerZ);
  const gpsLatLng = gpsTarget ? worldToLatLng(gpsTarget.x, gpsTarget.z) : null;

  const schoolAsLandmarks: LandmarkDef[] = BUDAI_SCHOOL_CAMPUSES.map((sc) => ({
    id: `school-${sc.id}`,
    name: sc.name,
    subtitle: `${sc.shortName} · ${sc.subtitle}`,
    x: sc.x,
    z: sc.z,
    color: sc.accentColor,
  }));

  const runGroundingSearch = async (queryText: string, modeOverride?: 'maps' | 'search') => {
    const q = queryText.trim();
    const activeEngine = modeOverride ?? groundingEngine;
    if (!q || groundingLoading) return;
    setGroundingQuery(q);
    setSideTab('grounding');
    setGroundingLoading(true);
    setGroundingError(null);
    try {
      const endpoint = activeEngine === 'search' ? '/api/search-grounding' : '/api/maps-grounding';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q,
          latitude: playerLatLng.lat,
          longitude: playerLatLng.lng,
        }),
      });
      const data = (await resp.json()) as {
        text?: string;
        places?: GroundingPlace[];
        sources?: GroundingWebSource[];
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || `查詢失敗 (${resp.status})`);
      }
      setGroundingResult({
        mode: activeEngine,
        text: data.text || '',
        places: Array.isArray(data.places) ? data.places : [],
        sources: Array.isArray(data.sources) ? data.sources : [],
      });
    } catch (err: unknown) {
      setGroundingError(
        err instanceof Error
          ? err.message
          : activeEngine === 'search'
            ? '布袋網頁搜尋查詢失敗'
            : 'Google Maps 實景情報查詢失敗'
      );
    } finally {
      setGroundingLoading(false);
    }
  };

  useEffect(() => {
    if (mapMode !== 'tactical') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 580;
    const H = 760;
    canvas.width = W;
    canvas.height = H;

    const worldW = WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX;
    const worldH = WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ;
    const toX = (wx: number) => ((wx - WORLD_BOUNDS.minX) / worldW) * W;
    const toY = (wz: number) => ((wz - WORLD_BOUNDS.minZ) / worldH) * H;

    // Taiwan Strait ocean
    ctx.fillStyle = '#0c3554';
    ctx.fillRect(0, 0, W, H);

    // Eastern rural plain (Budai + Beimen)
    ctx.fillStyle = '#1b2b24';
    ctx.fillRect(toX(550), toY(-1880), toX(1500) - toX(550), toY(1880) - toY(-1880));
    ctx.fillRect(toX(550), toY(2260), toX(1500) - toX(550), toY(3320) - toY(2260));

    // Downtown + South Coastal landmass
    ctx.fillStyle = '#243042';
    ctx.fillRect(toX(-140), toY(-28), toX(550) - toX(-140), toY(1420) - toY(-28));

    // North Salt Field, Aquaculture & Guogou Plate
    ctx.fillRect(toX(-88), toY(-1880), toX(550) - toX(-88), toY(-72) - toY(-1880));

    // Tainan Beimen Coastal Landmass (z: 2260..3320)
    ctx.fillRect(toX(-140), toY(2260), toX(550) - toX(-140), toY(3320) - toY(2260));

    // Haomeiliao East bank
    ctx.fillStyle = '#1f3028';
    ctx.fillRect(toX(140), toY(1420), toX(550) - toX(140), toY(1880) - toY(1420));

    // Outer Sandbar (外傘頂洲南端)
    ctx.fillStyle = '#9c8c69';
    ctx.fillRect(toX(-1340), toY(-1280), toX(-1140) - toX(-1340), toY(-480) - toY(-1280));

    // High-Heel Ocean View Park Peninsula
    ctx.fillStyle = '#2b4f3a';
    ctx.fillRect(toX(-360), toY(-290), toX(-88) - toX(-360), toY(-72) - toY(-290));

    // Budai Commercial Port 784m Pier & Breakwaters
    ctx.fillStyle = '#334155';
    ctx.fillRect(toX(-880), toY(110), toX(-96) - toX(-880), toY(280) - toY(110));
    ctx.fillRect(toX(-1240), toY(92), toX(-840) - toX(-1240), toY(112) - toY(92));
    ctx.fillRect(toX(-1240), toY(278), toX(-840) - toX(-1240), toY(298) - toY(278));

    // Zhounan Salt Field + Jingzijiao Tile-Paved Salt Field + Crystal Church reflecting pool
    ctx.fillStyle = '#38647c';
    ctx.fillRect(toX(37), toY(-450), toX(287) - toX(37), toY(-260) - toY(-450));
    ctx.fillRect(toX(-113), toY(2920), toX(37) - toX(-113), toY(3050) - toY(2920));
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(toX(-62), toY(2719), toX(-10) - toX(-62), toY(2761) - toY(2719));
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.25)';
    ctx.lineWidth = 0.8;
    for (let gx = 62; gx < 285; gx += 45) {
      ctx.beginPath();
      ctx.moveTo(toX(gx), toY(-450));
      ctx.lineTo(toX(gx), toY(-260));
      ctx.stroke();
    }
    for (let gz = -415; gz < -265; gz += 38) {
      ctx.beginPath();
      ctx.moveTo(toX(37), toY(gz));
      ctx.lineTo(toX(287), toY(gz));
      ctx.stroke();
    }

    // Paddy Fields
    ctx.fillStyle = '#33572a';
    for (const [px, pz, pw, pd] of BUDAI_PADDY_FIELDS) {
      ctx.fillRect(
        toX(px - pw / 2),
        toY(pz - pd / 2),
        toX(px + pw / 2) - toX(px - pw / 2),
        toY(pz + pd / 2) - toY(pz - pd / 2)
      );
    }

    // Aquaculture & Solar Fishponds
    for (const [px, pz, pw, pd, hasSolar] of BUDAI_FISHPONDS) {
      ctx.fillStyle = '#115e59';
      ctx.fillRect(
        toX(px - pw / 2),
        toY(pz - pd / 2),
        toX(px + pw / 2) - toX(px - pw / 2),
        toY(pz + pd / 2) - toY(pz - pd / 2)
      );
      if (hasSolar) {
        ctx.fillStyle = '#1d4ed8';
        ctx.fillRect(
          toX(px - pw * 0.36),
          toY(pz - pd * 0.4),
          toX(px + pw * 0.36) - toX(px - pw * 0.36),
          toY(pz - pd * 0.18) - toY(pz - pd * 0.4)
        );
      }
    }

    // All 11 Real Budai School Campuses (Pads + Tracks/Courts)
    for (const sc of BUDAI_SCHOOL_CAMPUSES) {
      const sx0 = toX(sc.x - sc.w / 2);
      const sy0 = toY(sc.z - sc.d / 2);
      const sw = Math.max(5, toX(sc.x + sc.w / 2) - sx0);
      const sd = Math.max(5, toY(sc.z + sc.d / 2) - sy0);
      ctx.fillStyle = '#365314';
      ctx.fillRect(sx0, sy0, sw, sd);
      ctx.strokeStyle = sc.accentColor;
      ctx.lineWidth = 1;
      ctx.strokeRect(sx0, sy0, sw, sd);
      if (sc.hasTrack) {
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(sx0 + sw / 2, sy0 + sd * 0.62, Math.max(2, sw * 0.25), Math.max(1.5, sd * 0.17), 0, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#2563eb';
        ctx.fillRect(sx0 + sw * 0.3, sy0 + sd * 0.54, sw * 0.4, sd * 0.24);
      }
    }

    // Longgong Creek & Haomeiliao Lagoon
    ctx.fillStyle = '#0c3554';
    ctx.fillRect(toX(-350), toY(-72), toX(1350) - toX(-350), toY(-28) - toY(-72));
    ctx.fillRect(toX(-145), toY(1420), toX(140) - toX(-145), toY(1880) - toY(1420));

    // Haomeiliao Wetland Boardwalk & Oyster Racks
    ctx.fillStyle = '#78563a';
    ctx.fillRect(toX(-8), toY(1340), toX(8) - toX(-8), toY(1770) - toY(1340));
    ctx.fillRect(toX(-95), toY(1595), toX(95) - toX(-95), toY(1635) - toY(1595));

    // Roads
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2.4;
    const line = (x1: number, z1: number, x2: number, z2: number) => {
      ctx.beginPath();
      ctx.moveTo(toX(x1), toY(z1));
      ctx.lineTo(toX(x2), toY(z2));
      ctx.stroke();
    };
    line(-125, 156, -125, 1326);
    line(-125, 2474, -125, 3126);
    line(-104, -270, -104, 270);
    line(-38, -270, -38, 380);
    line(24, -520, 24, 1340);
    line(24, -1710, 24, -1340);
    line(24, 2474, 24, 3126);
    line(92, -520, 92, 420);
    line(92, -1710, 92, -1340);
    line(168, -1710, 168, 1880);
    line(168, 2260, 168, 3160);
    [280, 468].forEach((ax) => line(ax, -1710, ax, 1360));
    [280, 468].forEach((ax) => line(ax, 2474, ax, 3160));
    [860, 1220].forEach((ax) => line(ax, -500, ax, 420));
    line(860, 2474, 860, 2906);

    line(18, -1700, 474, -1700);
    line(18, -1520, 474, -1520);
    line(18, -1360, 474, -1360);
    line(162, -900, 474, -900);
    line(18, -480, 1240, -480);
    line(-300, -240, 1240, -240);
    line(-300, -160, 474, -160);
    line(-300, -90, 474, -90);
    line(-110, 16, 1460, 16);
    line(-110, 86, 474, 86);
    line(-860, 156, 474, 156);
    line(-131, 260, 1240, 260);
    line(468, 410, 1240, 410);
    line(-131, 660, 474, 660);
    line(-131, 920, 474, 920);
    line(-131, 1180, 474, 1180);
    line(-131, 1320, 474, 1320);
    line(-131, 2480, 866, 2480);
    line(-131, 2680, 866, 2680);
    line(-131, 2900, 866, 2900);
    line(-131, 3120, 474, 3120);

    // Hwy 61 Viaduct (x = 520, z: -1950..3250) + 5 Interchanges (x = 493.5)
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 4.2;
    line(520, -1950, 520, 3250);
    ctx.lineWidth = 2.8;
    for (const ramp of HWY61_RAMPS) {
      line(468, ramp.zGround, 493.5, ramp.zGround);
      line(493.5, ramp.zGround, 493.5, ramp.zMergeEnd);
    }

    // 8 Canal Bridges + 五王跨海大橋 + Buxin Bridge
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 3.0;
    [-38, 24, 92, 168, 280, 468, 860, 1220].forEach((bx) => line(bx, -74, bx, -26));
    ctx.lineWidth = 3.6;
    line(168, 1875, 168, 2265);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 4.0;
    line(-104, -76, -104, -24);

    // Building Footprints
    for (const fp of BUDAI_BUILDING_FOOTPRINTS) {
      const fx = toX(fp.x - fp.w / 2);
      const fy = toY(fp.z - fp.d / 2);
      const fw = Math.max(2.2, toX(fp.x + fp.w / 2) - fx);
      const fd = Math.max(2.2, toY(fp.z + fp.d / 2) - fy);
      ctx.fillStyle = fp.color;
      ctx.fillRect(fx, fy, fw, fd);
    }

    // District & Road Watermarks
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 12px "Noto Sans TC", sans-serif';
    ctx.fillStyle = 'rgba(186, 230, 253, 0.42)';
    ctx.fillText('臺灣海峽', toX(-880), toY(-1500));
    ctx.fillText('外傘頂洲南端沙洲', toX(-1060), toY(-880));
    ctx.fillText('臺灣海峽', toX(-880), toY(1100));

    ctx.fillStyle = 'rgba(226, 232, 240, 0.5)';
    ctx.fillText('過溝村聚落', toX(180), toY(-1420));
    ctx.fillText('北岸風力海岸', toX(260), toY(-1780));
    ctx.fillText('洲南鹽場', toX(160), toY(-360));
    ctx.fillText('高跟鞋海景公園', toX(-230), toY(-195));
    ctx.fillText('布袋市區', toX(55), toY(90));
    ctx.fillText('布袋商港 · 784m長堤', toX(-540), toY(200));
    ctx.fillText('大寮 · 振寮農漁區', toX(1040), toY(-100));
    ctx.fillText('龍江漁村', toX(150), toY(660));
    ctx.fillText('好美里彩繪村', toX(40), toY(1220));
    ctx.fillText('好美寮自然保護區', toX(0), toY(1640));
    ctx.fillText('八掌溪 / 急水溪出海口', toX(-60), toY(2070));
    ctx.fillText('臺南市北門區 · 南鯤鯓 · 水晶教堂', toX(180), toY(2580));
    ctx.fillText('井仔腳瓦盤鹽田', toX(40), toY(3020));

    ctx.font = 'bold 9px "Noto Sans TC", sans-serif';
    ctx.fillStyle = 'rgba(110, 231, 183, 0.78)';
    ctx.fillText('台61線西濱快速公路', toX(605), toY(-720));
    ctx.fillStyle = 'rgba(248, 250, 252, 0.65)';
    ctx.fillText('台17線', toX(168), toY(-940));
    ctx.fillText('台17線五王跨海大橋', toX(210), toY(2070));
    ctx.fillText('縣道172往義竹', toX(1040), toY(45));

    // All 11 School Short Labels
    ctx.textAlign = 'center';
    ctx.font = 'bold 8.5px "Noto Sans TC", sans-serif';
    ctx.fillStyle = '#fbbf24';
    for (const sc of BUDAI_SCHOOL_CAMPUSES) {
      ctx.fillText(sc.shortName, toX(sc.x), toY(sc.z) - 5);
    }

    // Landmarks + labels
    ctx.textAlign = 'left';
    ctx.font = 'bold 9.5px "Noto Sans TC", sans-serif';
    for (const lm of BUDAI_LANDMARKS) {
      const lx = toX(lm.x);
      const ly = toY(lm.z);
      ctx.fillStyle = lm.color;
      ctx.beginPath();
      ctx.arc(lx, ly, 4.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#080c14';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      if (
        [
          'fish_market',
          'high_heel',
          'commercial_port',
          'lighthouse',
          'zhounan_salt',
          'guogou_temple',
          'xinwen_village',
          'guogou_wind',
          'daliao_village',
          'longjiang_port',
          'haomeili',
          'wetland',
          'hwy61',
          'beimen_nankunshen',
          'beimen_visitor',
          'beimen_crystal_church',
          'beimen_jingzijiao_salt',
        ].includes(lm.id)
      ) {
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(
          lm.name
            .replace(' (可進入)', '')
            .replace(' (可曬鹽賺錢)', '')
            .replace(' (延至台南北門 5交流道)', ''),
          lx + 6,
          ly
        );
      }
    }

    // Real-World Scale Bar (500m)
    const barW = (500 / worldW) * W;
    ctx.fillStyle = 'rgba(8, 12, 20, 0.78)';
    ctx.fillRect(14, H - 36, barW + 76, 24);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(22, H - 20, barW, 3);
    ctx.font = 'bold 10px monospace';
    ctx.fillText('500m (全區約 2.9km × 5.5km)', 22, H - 28);

    // GPS target
    if (gpsTarget) {
      const gx = toX(gpsTarget.x);
      const gy = toY(gpsTarget.z);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(gx, gy, 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(gx - 14, gy);
      ctx.lineTo(gx + 14, gy);
      ctx.moveTo(gx, gy - 14);
      ctx.lineTo(gx, gy + 14);
      ctx.stroke();
    }

    // Player marker
    const px = toX(playerX);
    const py = toY(playerZ);
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(px, py, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#080c14';
    ctx.lineWidth = 2;
    ctx.stroke();
  }, [mapMode, playerX, playerZ, gpsTarget]);

  const handleSelectLandmark = (lm: LandmarkDef) => {
    onSetGps(lm.x, lm.z, lm.name);
    onClose();
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    const worldW = WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX;
    const worldH = WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ;
    const wx = Math.round(
      Math.max(WORLD_BOUNDS.minX + 40, Math.min(WORLD_BOUNDS.maxX - 40, WORLD_BOUNDS.minX + nx * worldW))
    );
    const wz = Math.round(
      Math.max(WORLD_BOUNDS.minZ + 40, Math.min(WORLD_BOUNDS.maxZ - 40, WORLD_BOUNDS.minZ + ny * worldH))
    );
    onSetGps(wx, wz, `自訂標記 (${wx}, ${wz})`);
    onClose();
  };

  const handleGoogleMapClick = (ev: MapMouseEvent) => {
    const latLng = ev.detail.latLng;
    if (!latLng) return;
    const { x, z } = latLngToWorld(latLng.lat, latLng.lng);
    onSetGps(x, z, `實景地圖座標 (${latLng.lat.toFixed(4)}, ${latLng.lng.toFixed(4)})`);
    setSelectedLandmarkId(null);
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#060911]/85 p-3 sm:p-4 pointer-events-auto">
      <div className="w-full max-w-5xl bg-[#0f172a] border border-white/15 rounded-2xl p-4 sm:p-5 shadow-2xl flex flex-col lg:flex-row gap-4 max-h-[94vh] overflow-y-auto">
        <div className="flex-1 flex flex-col items-center">
          <div className="w-full flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div>
              <div className="text-xs font-bold text-amber-400">
                嘉義縣布袋鎮 ↔ 台南市北門區實景與 3D 地圖同步系統 (點擊地圖設 GPS · 約 2.9km × 5.5km)
              </div>
              {(worldClock || weatherLabel) && (
                <div className="mt-1 flex items-center gap-2 text-[11px] font-mono-num text-slate-300">
                  {worldClock && <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10">{worldClock}</span>}
                  {weatherLabel && <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10">{weatherLabel}</span>}
                </div>
              )}
              <h3 className="text-lg font-black text-white">布袋鎮 × 台南北門地標、聚落與完整路網圖</h3>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMapMode('google')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border cursor-pointer transition-colors ${
                  mapMode === 'google'
                    ? 'bg-sky-600 border-sky-400 text-white'
                    : 'bg-[#080c14] border-white/15 text-slate-300 hover:text-white'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Google 實景地圖</span>
              </button>
              <button
                type="button"
                onClick={() => setMapMode('tactical')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border cursor-pointer transition-colors ${
                  mapMode === 'tactical'
                    ? 'bg-amber-600 border-amber-400 text-white'
                    : 'bg-[#080c14] border-white/15 text-slate-300 hover:text-white'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>3D 戰術圖</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="h-8 w-8 rounded-lg bg-[#080c14] border border-white/15 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {mapMode === 'google' ? (
            <div className="w-full flex flex-col gap-2">
              <div className="flex items-center justify-between text-[11px] text-slate-300 px-1">
                <span className="flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-amber-400" />
                  目前位置：{playerLatLng.lat.toFixed(4)}°N, {playerLatLng.lng.toFixed(4)}°E（點擊地圖任意處設 GPS）
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setGoogleMapType('hybrid')}
                    className={`px-2 py-0.5 rounded border text-[11px] font-bold cursor-pointer ${
                      googleMapType === 'hybrid'
                        ? 'bg-emerald-700 border-emerald-400 text-white'
                        : 'bg-[#080c14] border-white/15 text-slate-400'
                    }`}
                  >
                    衛星+街道
                  </button>
                  <button
                    type="button"
                    onClick={() => setGoogleMapType('roadmap')}
                    className={`px-2 py-0.5 rounded border text-[11px] font-bold cursor-pointer ${
                      googleMapType === 'roadmap'
                        ? 'bg-emerald-700 border-emerald-400 text-white'
                        : 'bg-[#080c14] border-white/15 text-slate-400'
                    }`}
                  >
                    街道圖
                  </button>
                </div>
              </div>

              {GOOGLE_MAPS_API_KEY ? (
                <div className="w-full h-[460px] sm:h-[540px] rounded-xl overflow-hidden border border-white/15 bg-[#080c14]">
                  <APIProvider
                    apiKey={GOOGLE_MAPS_API_KEY}
                    language="zh-TW"
                    region="TW"
                    libraries={['marker']}
                  >
                    <GoogleMapView
                      mapId="DEMO_MAP_ID"
                      defaultCenter={playerLatLng}
                      defaultZoom={14}
                      mapTypeId={googleMapType}
                      gestureHandling="greedy"
                      onClick={handleGoogleMapClick}
                      internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                      style={{ width: '100%', height: '100%' }}
                    >
                      {/* Player Live Position Pin */}
                      <AdvancedMarker position={playerLatLng} title="目前玩家位置">
                        <div className="flex items-center justify-center w-6 h-6 rounded-full bg-amber-400 border-2 border-slate-950 shadow-lg">
                          <div className="w-2.5 h-2.5 rounded-full bg-slate-950" />
                        </div>
                      </AdvancedMarker>

                      {/* Active GPS Destination Pin */}
                      {gpsLatLng && (
                        <AdvancedMarker position={gpsLatLng} title={`GPS 目的地：${gpsTarget?.name}`}>
                          <Pin background="#0ea5e9" borderColor="#082f49" glyphColor="#ffffff" scale={1.1} />
                        </AdvancedMarker>
                      )}

                      {/* All Budai Township Landmarks */}
                      {BUDAI_LANDMARKS.map((lm) => (
                        <GoogleLandmarkMarker
                          key={lm.id}
                          landmark={lm}
                          isSelected={selectedLandmarkId === lm.id}
                          onSelect={() => setSelectedLandmarkId(lm.id)}
                          onCloseInfo={() => setSelectedLandmarkId(null)}
                          onSetGps={() => handleSelectLandmark(lm)}
                          onFastTravel={() => {
                            onFastTravel(lm.x, lm.z, lm.name);
                            onClose();
                          }}
                        />
                      ))}

                      {/* All 11 Real Budai School Campus Markers */}
                      {schoolAsLandmarks.map((scLm) => (
                        <GoogleLandmarkMarker
                          key={scLm.id}
                          landmark={scLm}
                          isSelected={selectedLandmarkId === scLm.id}
                          onSelect={() => setSelectedLandmarkId(scLm.id)}
                          onCloseInfo={() => setSelectedLandmarkId(null)}
                          onSetGps={() => handleSelectLandmark(scLm)}
                          onFastTravel={() => {
                            onFastTravel(scLm.x, scLm.z, scLm.name);
                            onClose();
                          }}
                        />
                      ))}
                    </GoogleMapView>
                  </APIProvider>
                </div>
              ) : (
                <div className="w-full h-[460px] rounded-xl border border-amber-400/30 bg-[#080c14] flex flex-col items-center justify-center p-6 text-center gap-2">
                  <Globe className="w-8 h-8 text-amber-400" />
                  <div className="text-sm font-bold text-white">尚未偵測到 Google Maps API 金鑰環境變數</div>
                  <div className="text-xs text-slate-400">
                    請確認環境變數 VITE_GOOGLE_MAPS_API_KEY 已設定，或先使用「3D 戰術圖」檢視完整布袋鎮路網與建築。
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="w-full max-w-[540px] rounded-xl overflow-hidden border border-white/15 bg-[#080c14]">
              <canvas
                ref={canvasRef}
                onClick={handleCanvasClick}
                title="點擊地圖任意位置設定 GPS 導航"
                className="w-full h-auto block cursor-crosshair"
              />
            </div>
          )}
        </div>

        <div className="w-full lg:w-88 flex flex-col gap-2.5">
          {/* Sidebar Tab Switcher: Landmarks Teleport vs Google Maps Grounding */}
          <div className="grid grid-cols-2 gap-1.5 bg-[#080c14] p-1 rounded-xl border border-white/10">
            <button
              type="button"
              onClick={() => setSideTab('landmarks')}
              className={`py-1.5 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                sideTab === 'landmarks'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>地標導航傳送</span>
            </button>
            <button
              type="button"
              onClick={() => setSideTab('grounding')}
              className={`py-1.5 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                sideTab === 'grounding'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              <span>布袋實景情報</span>
            </button>
          </div>

          {sideTab === 'landmarks' ? (
            <>
              <div className="flex items-center justify-between gap-1.5">
                <button
                  type="button"
                  onClick={() => setLandmarkFilter('all')}
                  className={`flex-1 py-1 px-2 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                    landmarkFilter === 'all'
                      ? 'bg-sky-900/70 border-sky-400 text-sky-100'
                      : 'bg-[#080c14] border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  重要地標 ({BUDAI_LANDMARKS.length})
                </button>
                <button
                  type="button"
                  onClick={() => setLandmarkFilter('schools')}
                  className={`flex-1 py-1 px-2 rounded-lg text-[11px] font-bold border flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                    landmarkFilter === 'schools'
                      ? 'bg-amber-600/80 border-amber-300 text-white'
                      : 'bg-[#080c14] border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  <GraduationCap className="w-3.5 h-3.5" />
                  <span>全鎮 11 所學校</span>
                </button>
              </div>
              <div className="text-[11px] font-bold text-slate-400 flex items-center gap-1.5">
                <Navigation className="w-3.5 h-3.5 text-sky-400" />
                <span>點選設定 GPS 或直接「傳送」前往校園／地標</span>
              </div>
              <div className="grid grid-cols-1 gap-1.5 max-h-[470px] overflow-y-auto pr-1">
                {(landmarkFilter === 'schools' ? schoolAsLandmarks : BUDAI_LANDMARKS).map((lm) => (
                  <div
                    key={lm.id}
                    className="px-2.5 py-2 rounded-lg bg-[#080c14] border border-white/10 hover:border-sky-400/50 transition-colors flex items-center gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectLandmark(lm)}
                      className="flex-1 min-w-0 text-left flex items-center gap-2 cursor-pointer"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: lm.color }}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">{lm.name}</div>
                        <div className="text-[10px] text-slate-400 truncate">{lm.subtitle}</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onFastTravel(lm.x, lm.z, lm.name);
                        onClose();
                      }}
                      title="快速傳送至此處"
                      className="shrink-0 px-2 py-1 rounded bg-sky-950/70 hover:bg-sky-800/80 border border-sky-400/40 text-sky-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Compass className="w-3 h-3" />
                      <span>傳送</span>
                    </button>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-2.5 max-h-[540px] overflow-y-auto pr-1">
              <div className="grid grid-cols-2 gap-1.5 bg-[#080c14] p-1 rounded-lg border border-white/10">
                <button
                  type="button"
                  onClick={() => setGroundingEngine('maps')}
                  className={`py-1 px-2 rounded text-[11px] font-bold cursor-pointer ${
                    groundingEngine === 'maps'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Google Maps 實景
                </button>
                <button
                  type="button"
                  onClick={() => setGroundingEngine('search')}
                  className={`py-1 px-2 rounded text-[11px] font-bold cursor-pointer ${
                    groundingEngine === 'search'
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  布袋深度網頁搜尋
                </button>
              </div>

              <div className="text-[11px] text-slate-300 leading-snug">
                {groundingEngine === 'maps'
                  ? '透過 Google Maps Grounding 即時查詢真實布袋鎮美食、景點與交通資訊：'
                  : '透過 Google Search Grounding 查詢布袋鎮各級學校、漁村文化與在地深度資料：'}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runGroundingSearch(groundingQuery);
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={groundingQuery}
                  onChange={(e) => setGroundingQuery(e.target.value)}
                  placeholder={
                    groundingEngine === 'maps' ? '輸入布袋地點問題...' : '搜尋布袋學校或在地文化...'
                  }
                  className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#080c14] border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                />
                <button
                  type="submit"
                  disabled={groundingLoading}
                  className="h-9 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs font-black flex items-center gap-1 cursor-pointer shrink-0"
                >
                  {groundingLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  <span>查詢</span>
                </button>
              </form>

              <div className="flex flex-wrap gap-1.5">
                {(groundingEngine === 'maps' ? PRESET_MAPS_QUERIES : PRESET_SEARCH_QUERIES).map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={groundingLoading}
                    onClick={() => void runGroundingSearch(q, groundingEngine)}
                    className="px-2 py-1 rounded-md bg-[#080c14] hover:bg-slate-800 border border-white/12 text-[11px] text-amber-300 cursor-pointer text-left"
                  >
                    {q}
                  </button>
                ))}
              </div>

              {groundingError && (
                <div className="p-2.5 rounded-lg bg-rose-950/70 border border-rose-400/40 text-xs text-rose-200">
                  {groundingError}
                </div>
              )}

              {groundingResult && (
                <div className="flex flex-col gap-2 bg-[#080c14] border border-white/10 rounded-xl p-3">
                  {groundingResult.text && (
                    <p className="text-xs text-slate-200 whitespace-pre-line leading-relaxed">
                      {groundingResult.text}
                    </p>
                  )}

                  {groundingResult.places.length > 0 && (
                    <div className="border-t border-white/10 pt-2 flex flex-col gap-1.5">
                      <div className="text-[11px] font-bold text-amber-400">
                        Google Maps 真實地點來源
                      </div>
                      {groundingResult.places.map((pl, idx) => (
                        <div
                          key={`${pl.uri}-${idx}`}
                          className="p-2 rounded-lg bg-[#0f172a] border border-white/10 flex flex-col gap-1"
                        >
                          <a
                            href={pl.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-bold text-sky-300 hover:text-sky-200 flex items-center gap-1"
                          >
                            <span className="truncate">{pl.title}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                          {pl.snippets.map((sn, si) => (
                            <p key={si} className="text-[11px] text-slate-400 leading-snug">
                              「{sn}」
                            </p>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}

                  {groundingResult.sources.length > 0 && (
                    <div className="border-t border-white/10 pt-2 flex flex-col gap-1.5">
                      <div className="text-[11px] font-bold text-sky-400">
                        Google 搜尋參考網頁來源
                      </div>
                      {groundingResult.sources.map((src, idx) => (
                        <a
                          key={`${src.uri}-${idx}`}
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-2 rounded-lg bg-[#0f172a] border border-white/10 text-xs font-bold text-sky-300 hover:text-sky-200 flex items-center justify-between gap-2"
                        >
                          <span className="truncate">{src.title}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {gpsTarget && (
            <button
              type="button"
              onClick={onClearGps}
              className="mt-1 py-2 px-3 rounded-lg bg-rose-950/60 border border-rose-400/40 text-rose-200 text-xs font-bold cursor-pointer"
            >
              清除導航：{gpsTarget.name}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
