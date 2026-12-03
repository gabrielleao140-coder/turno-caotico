// Funções puras de câmera da fase logística (sem React, sem three.js).
export const CABIN_FOV = 75;
export const WAREHOUSE_FOV = 68;
export const CABIN_EYE_LOCAL = { x: 0, y: 1.25, z: -0.1 } as const;
export const CABIN_MAX_YAW = (70 * Math.PI) / 180;
export const CABIN_MAX_PITCH = (25 * Math.PI) / 180;
export const CABIN_BASE_PITCH = -0.13;
export const CABIN_RETURN_DELAY = 0.12;
export const CABIN_RETURN_SPEED = 7;

export interface CabinLook {
  yaw: number;
  pitch: number;
  idle: number;
}

export function createCabinLook(): CabinLook {
  return { yaw: 0, pitch: 0, idle: 0 };
}

export function clampCabinLook(yaw: number, pitch: number): { yaw: number; pitch: number } {
  return {
    yaw: Math.max(-CABIN_MAX_YAW, Math.min(CABIN_MAX_YAW, yaw)),
    pitch: Math.max(-CABIN_MAX_PITCH, Math.min(CABIN_MAX_PITCH, pitch)),
  };
}

export function stepCabinLook(
  state: CabinLook,
  lookX: number,
  lookY: number,
  dt: number,
): CabinLook {
  const hasInput = Math.abs(lookX) > 0.01 || Math.abs(lookY) > 0.01;
  if (hasInput) {
    // Em coordenadas do veículo (+Z = frente), olhar à direita (lookX > 0) reduz o desvio angular.
    const clamped = clampCabinLook(state.yaw - lookX * 0.003, state.pitch - lookY * 0.0025);
    return { yaw: clamped.yaw, pitch: clamped.pitch, idle: 0 };
  }
  const idle = state.idle + dt;
  if (idle < CABIN_RETURN_DELAY) {
    return { yaw: state.yaw, pitch: state.pitch, idle };
  }
  const decay = Math.exp(-CABIN_RETURN_SPEED * dt);
  const nextYaw = state.yaw * decay;
  const nextPitch = state.pitch * decay;
  return {
    yaw: Math.abs(nextYaw) < 0.002 ? 0 : nextYaw,
    pitch: Math.abs(nextPitch) < 0.002 ? 0 : nextPitch,
    idle,
  };
}

export function smoothAngle(current: number, target: number, rate: number, dt: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-rate * dt));
}

export function forkliftTiltPitch(forkHeight: number, reduced: boolean): number {
  if (reduced || forkHeight <= 0.9) return 0;
  const frac = Math.min(1, Math.max(0, (forkHeight - 0.9) / 0.45));
  return frac * 0.25;
}

export function forkliftCabinEye(fx: number, fz: number, heading: number) {
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  return {
    x: fx + CABIN_EYE_LOCAL.x * cos + CABIN_EYE_LOCAL.z * sin,
    y: CABIN_EYE_LOCAL.y,
    z: fz - CABIN_EYE_LOCAL.x * sin + CABIN_EYE_LOCAL.z * cos,
  };
}

/** Mantém o olho da câmera fora de paredes/estantes sem atravessar obstáculos. */
export function clampCabinEye(
  vx: number,
  vz: number,
  ex: number,
  ez: number,
  isBlockedTile: (tx: number, tz: number) => boolean,
  margin = 0.28,
): { x: number; z: number } {
  let rx = ex;
  let rz = ez;
  const dx = ex - vx;
  const dz = ez - vz;
  const dist = Math.hypot(dx, dz);
  if (dist > 0.001) {
    const ux = dx / dist;
    const uz = dz / dist;
    for (let d = 0.05; d <= dist + margin; d += 0.05) {
      const px = vx + ux * d;
      const pz = vz + uz * d;
      if (isBlockedTile(Math.round(px), Math.round(pz))) {
        const safe = Math.max(0, d - margin - 0.02);
        rx = vx + ux * Math.min(dist, safe);
        rz = vz + uz * Math.min(dist, safe);
        break;
      }
    }
  }
  const cx = Math.round(rx);
  const cz = Math.round(rz);
  for (let dzOff = -1; dzOff <= 1; dzOff++) {
    for (let dxOff = -1; dxOff <= 1; dxOff++) {
      const tx = cx + dxOff;
      const tz = cz + dzOff;
      if (!isBlockedTile(tx, tz)) continue;
      const qx = Math.max(tx - 0.5, Math.min(tx + 0.5, rx));
      const qz = Math.max(tz - 0.5, Math.min(tz + 0.5, rz));
      let ox = rx - qx;
      let oz = rz - qz;
      const d = Math.hypot(ox, oz);
      if (d >= margin) continue;
      if (d < 0.0001) {
        ox = vx - tx || 1;
        oz = vz - tz;
      }
      const len = Math.hypot(ox, oz) || 1;
      rx += (ox / len) * (margin - d + 0.001);
      rz += (oz / len) * (margin - d + 0.001);
    }
  }
  return { x: rx, z: rz };
}
