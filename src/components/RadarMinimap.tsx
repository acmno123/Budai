import React, { useEffect, useRef } from 'react';
import {
  BUDAI_BUILDING_FOOTPRINTS,
  BUDAI_FISHPONDS,
  BUDAI_LANDMARKS,
  BUDAI_PADDY_FIELDS,
  BUDAI_SCHOOL_CAMPUSES,
  HWY61_RAMPS,
} from '../game/budaiWorld';
import { MinimapBlip } from '../types/game';

interface RadarMinimapProps {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  camYaw?: number;
  blips: MinimapBlip[];
  size: number;
  health: number;
  armor: number;
  onOpenMap?: () => void;
}

export const RadarMinimap: React.FC<RadarMinimapProps> = ({
  playerX,
  playerZ,
  playerYaw,
  camYaw,
  blips,
  size,
  health,
  armor,
  onOpenMap,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const r = size / 2;
    const scale = size / 560; // ~560m visible radar diameter for real-scale coastal navigation

    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(r, r, r - 2, 0, Math.PI * 2);
    ctx.clip();

    // Sea base
    ctx.fillStyle = '#0c3554';
    ctx.fillRect(0, 0, size, size);

    const sx = (wx: number) => r + (wx - playerX) * scale;
    const sy = (wz: number) => r + (wz - playerZ) * scale;

    // Eastern rural plain (Budai + Beimen)
    ctx.fillStyle = '#1b2b24';
    ctx.fillRect(sx(550), sy(-1880), 1100 * scale, 3760 * scale);
    ctx.fillRect(sx(550), sy(2260), 1100 * scale, 1060 * scale);

    // Downtown + South Coastal landmass (x: -140..550, z: -28..1420)
    ctx.fillStyle = '#202b3c';
    ctx.fillRect(sx(-140), sy(-28), 690 * scale, 1448 * scale);

    // North Salt Field, Aquaculture & Guogou Plate (x: -88..550, z: -1880..-72)
    ctx.fillRect(sx(-88), sy(-1880), 638 * scale, 1808 * scale);

    // Tainan Beimen Landmass (x: -140..550, z: 2260..3320)
    ctx.fillRect(sx(-140), sy(2260), 690 * scale, 1060 * scale);

    // Haomeiliao East bank
    ctx.fillStyle = '#1f3028';
    ctx.fillRect(sx(140), sy(1420), 410 * scale, 460 * scale);

    // Outer Sandbar (外傘頂洲)
    ctx.fillStyle = '#9c8c69';
    ctx.fillRect(sx(-1340), sy(-1280), 200 * scale, 800 * scale);

    // High-Heel Ocean View Park Peninsula (x: -360..-88, z: -290..-72)
    ctx.fillStyle = '#264232';
    ctx.fillRect(sx(-360), sy(-290), 272 * scale, 218 * scale);

    // Budai Commercial Port 784m Pier & Breakwaters
    ctx.fillStyle = '#283548';
    ctx.fillRect(sx(-880), sy(110), 784 * scale, 170 * scale);
    ctx.fillRect(sx(-1240), sy(92), 400 * scale, 20 * scale);
    ctx.fillRect(sx(-1240), sy(278), 400 * scale, 20 * scale);

    // Zhounan Salt Field (37..-450, 250x190) + Jingzijiao Tile-Paved Salt Field (-113..37, 2920..3050)
    ctx.fillStyle = '#33576b';
    ctx.fillRect(sx(37), sy(-450), 250 * scale, 190 * scale);
    ctx.fillRect(sx(-113), sy(2920), 150 * scale, 130 * scale);
    // Beimen Crystal Church reflecting pool
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(sx(-62), sy(2719), 52 * scale, 42 * scale);
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.25)';
    ctx.lineWidth = 0.8;
    for (let gx = 62; gx < 285; gx += 45) {
      ctx.beginPath();
      ctx.moveTo(sx(gx), sy(-450));
      ctx.lineTo(sx(gx), sy(-260));
      ctx.stroke();
    }
    for (let gz = -415; gz < -265; gz += 38) {
      ctx.beginPath();
      ctx.moveTo(sx(37), sy(gz));
      ctx.lineTo(sx(287), sy(gz));
      ctx.stroke();
    }

    // Paddy Fields
    ctx.fillStyle = '#2d4a26';
    for (const [px, pz, pw, pd] of BUDAI_PADDY_FIELDS) {
      ctx.fillRect(sx(px - pw / 2), sy(pz - pd / 2), pw * scale, pd * scale);
    }

    // Aquaculture & Solar Fishponds
    for (const [px, pz, pw, pd, hasSolar] of BUDAI_FISHPONDS) {
      ctx.fillStyle = '#134e4a';
      ctx.fillRect(sx(px - pw / 2), sy(pz - pd / 2), pw * scale, pd * scale);
      if (hasSolar) {
        ctx.fillStyle = '#1e3a8a';
        ctx.fillRect(sx(px - pw * 0.36), sy(pz - pd * 0.4), pw * 0.72 * scale, pd * 0.22 * scale);
      }
    }

    // All 11 School Campuses + Tracks / Courts
    for (const sc of BUDAI_SCHOOL_CAMPUSES) {
      ctx.fillStyle = '#36532e';
      ctx.fillRect(
        sx(sc.x - sc.w / 2),
        sy(sc.z - sc.d / 2),
        Math.max(4, sc.w * scale),
        Math.max(4, sc.d * scale)
      );
      if (sc.hasTrack) {
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = Math.max(1.2, 3.2 * scale);
        ctx.beginPath();
        ctx.ellipse(
          sx(sc.x),
          sy(sc.z + sc.d * 0.14),
          Math.max(2.5, sc.w * 0.24 * scale),
          Math.max(1.5, sc.d * 0.16 * scale),
          0,
          0,
          Math.PI * 2
        );
        ctx.stroke();
      } else {
        ctx.fillStyle = '#1d4ed8';
        ctx.fillRect(
          sx(sc.x - sc.w * 0.2),
          sy(sc.z + sc.d * 0.04),
          Math.max(3, sc.w * 0.4 * scale),
          Math.max(2, sc.d * 0.22 * scale)
        );
      }
    }

    // Longgong Creek & Haomeiliao Lagoon
    ctx.fillStyle = '#0c3554';
    ctx.fillRect(sx(-350), sy(-72), 1700 * scale, 44 * scale);
    ctx.fillRect(sx(-145), sy(1420), 285 * scale, 460 * scale);

    // Haomeiliao Wetland Wooden Boardwalk
    ctx.fillStyle = '#6b4f35';
    ctx.fillRect(sx(-8), sy(1340), 16 * scale, 430 * scale);
    ctx.fillRect(sx(-95), sy(1595), 190 * scale, 40 * scale);

    // Roads (Budai + Tainan Beimen)
    const roadSegments: Array<[number, number, number, number]> = [
      [-125, 156, -125, 1326],
      [-125, 2474, -125, 3126],
      [-104, -270, -104, 270],
      [-38, -270, -38, 380],
      [24, -520, 24, 1340],
      [24, -1710, 24, -1340],
      [24, 2474, 24, 3126],
      [92, -520, 92, 420],
      [92, -1710, 92, -1340],
      [168, -1710, 168, 1880],
      [168, 2260, 168, 3160],
      [280, -1710, 280, 1360],
      [280, 2474, 280, 3160],
      [468, -1710, 468, 1360],
      [468, 2474, 468, 3160],
      [860, -500, 860, 420],
      [860, 2474, 860, 2906],
      [1220, -500, 1220, 420],
      [18, -1700, 474, -1700],
      [18, -1520, 474, -1520],
      [18, -1360, 474, -1360],
      [162, -900, 474, -900],
      [18, -480, 1240, -480],
      [-300, -240, 1240, -240],
      [-300, -160, 474, -160],
      [-300, -90, 474, -90],
      [-110, 16, 1460, 16],
      [-110, 86, 474, 86],
      [-860, 156, 474, 156],
      [-131, 260, 1240, 260],
      [468, 410, 1240, 410],
      [-131, 660, 474, 660],
      [-131, 920, 474, 920],
      [-131, 1180, 474, 1180],
      [-131, 1320, 474, 1320],
      [-131, 2480, 866, 2480],
      [-131, 2680, 866, 2680],
      [-131, 2900, 866, 2900],
      [-131, 3120, 474, 3120],
    ];
    const drawLine = (x1: number, z1: number, x2: number, z2: number) => {
      ctx.beginPath();
      ctx.moveTo(sx(x1), sy(z1));
      ctx.lineTo(sx(x2), sy(z2));
      ctx.stroke();
    };
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = Math.max(2.2, 13 * scale);
    for (const [x1, z1, x2, z2] of roadSegments) {
      drawLine(x1, z1, x2, z2);
    }
    // Crisp road center lane lines
    ctx.save();
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.22)';
    ctx.lineWidth = 0.7;
    ctx.setLineDash([3, 3]);
    for (const [x1, z1, x2, z2] of roadSegments) {
      drawLine(x1, z1, x2, z2);
    }
    ctx.restore();

    // 台61線 Elevated Expressway (x = 520, z: -1950..3250) + 5 Ramps (x = 493.5)
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = Math.max(2.4, 22 * scale);
    drawLine(520, -1950, 520, 3250);
    ctx.lineWidth = Math.max(1.8, 16 * scale);
    for (const ramp of HWY61_RAMPS) {
      drawLine(468, ramp.zGround, 493.5, ramp.zGround);
      drawLine(493.5, ramp.zGround, 493.5, ramp.zMergeEnd);
    }

    // 8 Canal Bridges + 五王跨海大橋 + 布新橋 highlight
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = Math.max(1.8, 12 * scale);
    [-38, 24, 92, 168, 280, 468, 860, 1220].forEach((bx) => drawLine(bx, -74, bx, -26));
    drawLine(168, 1875, 168, 2265);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = Math.max(2.2, 12 * scale);
    drawLine(-104, -76, -104, -24);

    // Building Footprints
    for (const fp of BUDAI_BUILDING_FOOTPRINTS) {
      ctx.fillStyle = fp.color;
      ctx.fillRect(
        sx(fp.x - fp.w / 2),
        sy(fp.z - fp.d / 2),
        Math.max(2, fp.w * scale),
        Math.max(2, fp.d * scale)
      );
    }

    // Landmarks
    for (const lm of BUDAI_LANDMARKS) {
      ctx.fillStyle = lm.color;
      ctx.fillRect(sx(lm.x) - 1.8, sy(lm.z) - 1.8, 3.6, 3.6);
    }

    // Camera FOV Cone
    const viewYaw = camYaw !== undefined ? camYaw : playerYaw;
    ctx.save();
    ctx.translate(r, r);
    ctx.rotate(-viewYaw + Math.PI);
    ctx.fillStyle = 'rgba(248, 250, 252, 0.14)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r * 0.62, -Math.PI / 2 - 0.38, -Math.PI / 2 + 0.38);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Dynamic Blips with Distinct Shapes per Category
    for (const b of blips) {
      const dx = (b.x - playerX) * scale;
      const dy = (b.z - playerZ) * scale;
      const dist = Math.hypot(dx, dy);
      const maxDist = r - 9;
      const clampedDist = Math.min(dist, maxDist);
      const angle = Math.atan2(dy, dx);
      const bx = r + Math.cos(angle) * clampedDist;
      const by = r + Math.sin(angle) * clampedDist;

      ctx.save();
      ctx.translate(bx, by);
      const emph = b.emphasis ? 1.6 : 1;
      ctx.scale(emph, emph);
      ctx.fillStyle = b.color;
      ctx.strokeStyle = '#080c14';
      ctx.lineWidth = 1.4;
      if (dist > maxDist) {
        // 超出範圍：標記釘在雷達邊緣，外圈加一圈光環讓它更醒目
        ctx.save();
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(0, 0, 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (b.type === 'story') {
        // Diamond beacon
        ctx.beginPath();
        ctx.moveTo(0, -5);
        ctx.lineTo(4.6, 0);
        ctx.lineTo(0, 5);
        ctx.lineTo(-4.6, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (b.type === 'mission') {
        // 4-point star
        ctx.beginPath();
        ctx.moveTo(0, -5.2);
        ctx.lineTo(1.7, -1.7);
        ctx.lineTo(5.2, 0);
        ctx.lineTo(1.7, 1.7);
        ctx.lineTo(0, 5.2);
        ctx.lineTo(-1.7, 1.7);
        ctx.lineTo(-5.2, 0);
        ctx.lineTo(-1.7, -1.7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (b.type === 'school') {
        // Crisp square campus badge
        ctx.fillRect(-3.2, -3.2, 6.4, 6.4);
        ctx.strokeRect(-3.2, -3.2, 6.4, 6.4);
      } else if (b.type === 'salt') {
        // Hexagonal white salt crystal badge
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const ang = (k * Math.PI) / 3;
          const vx = Math.cos(ang) * 4.2;
          const vy = Math.sin(ang) * 4.2;
          if (k === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (b.type === 'spray' || b.type === 'gas') {
        ctx.fillRect(-3.4, -3.4, 6.8, 6.8);
        ctx.strokeRect(-3.4, -3.4, 6.8, 6.8);
      } else if (b.type === 'gps') {
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 2.1, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.type === 'player') {
        ctx.fillStyle = b.color || '#22d3ee';
        ctx.beginPath();
        ctx.moveTo(0, -5.2);
        ctx.lineTo(4.4, 4.2);
        ctx.lineTo(0, 1.8);
        ctx.lineTo(-4.4, 4.2);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else if (b.type === 'police') {
        ctx.beginPath();
        ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Player Arrow
    ctx.save();
    ctx.translate(r, r);
    ctx.rotate(-playerYaw + Math.PI);
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#080c14';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -6.8);
    ctx.lineTo(5, 5.5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-5, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }, [playerX, playerZ, playerYaw, camYaw, blips, size]);

  return (
    <div className="relative flex flex-col items-center gap-1.5" style={{ width: size }}>
      <button
        type="button"
        onClick={onOpenMap}
        title="點擊開啟布袋鎮全區地圖"
        className="pointer-events-auto relative rounded-full border-2 border-slate-300/60 hover:border-amber-400 bg-[#0b111c] shadow-lg overflow-hidden cursor-pointer transition-colors"
        style={{ width: size, height: size }}
      >
        <canvas ref={canvasRef} style={{ width: size, height: size }} />
        <div className="absolute top-1 left-1/2 -translate-x-1/2 text-[10px] font-bold tracking-wider text-slate-300 bg-[#080c14]/85 px-1.5 rounded">
          N
        </div>
      </button>

      <div className="w-full grid grid-cols-2 gap-1.5 px-1">
        <div className="h-2 bg-[#0b111c] border border-white/15 rounded-sm overflow-hidden">
          <div
            className="h-full bg-emerald-500 transition-[width] duration-150"
            style={{ width: `${Math.max(0, Math.min(100, health))}%` }}
          />
        </div>
        <div className="h-2 bg-[#0b111c] border border-white/15 rounded-sm overflow-hidden">
          <div
            className="h-full bg-sky-400 transition-[width] duration-150"
            style={{ width: `${Math.max(0, Math.min(100, armor))}%` }}
          />
        </div>
      </div>
    </div>
  );
};
