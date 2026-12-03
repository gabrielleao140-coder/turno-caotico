import { describe, expect, it } from "vitest";
import {
  CABIN_MAX_PITCH,
  CABIN_MAX_YAW,
  clampCabinEye,
  clampCabinLook,
  createCabinLook,
  forkliftCabinEye,
  forkliftTiltPitch,
  smoothAngle,
  stepCabinLook,
} from "./cameraMath";

describe("câmera da cabine da empilhadeira", () => {
  it("limita o olhar ao redor em ±70° horizontal e ±25° vertical", () => {
    const over = clampCabinLook(Math.PI, -Math.PI);
    expect(over.yaw).toBeCloseTo(CABIN_MAX_YAW, 6);
    expect(over.pitch).toBeCloseTo(-CABIN_MAX_PITCH, 6);

    let look = createCabinLook();
    for (let i = 0; i < 40; i++) {
      look = stepCabinLook(look, -200, -200, 1 / 60);
    }
    expect(look.yaw).toBeCloseTo(CABIN_MAX_YAW, 6);
    expect(look.pitch).toBeCloseTo(CABIN_MAX_PITCH, 6);

    for (let i = 0; i < 80; i++) {
      look = stepCabinLook(look, 200, 200, 1 / 60);
    }
    expect(look.yaw).toBeCloseTo(-CABIN_MAX_YAW, 6);
    expect(look.pitch).toBeCloseTo(-CABIN_MAX_PITCH, 6);
  });

  it("retorna suavemente ao centro após soltar o controle do olhar", () => {
    let look = stepCabinLook(createCabinLook(), -180, -80, 1 / 60);
    expect(look.yaw).toBeGreaterThan(0);
    expect(look.pitch).toBeGreaterThan(0);

    // Durante o pequeno atraso de soltura mantém próximo do ângulo atual
    look = stepCabinLook(look, 0, 0, 0.05);
    const heldYaw = look.yaw;
    expect(heldYaw).toBeGreaterThan(0);

    // Após soltar continuamente volta ao centro (0, 0)
    for (let i = 0; i < 90; i++) {
      look = stepCabinLook(look, 0, 0, 1 / 30);
    }
    expect(look.yaw).toBe(0);
    expect(look.pitch).toBe(0);
  });

  it("inclina câmera ao elevar garfo acima de 0,9 e respeita reduced", () => {
    expect(forkliftTiltPitch(0.5, false)).toBe(0);
    expect(forkliftTiltPitch(0.9, false)).toBe(0);
    expect(forkliftTiltPitch(1.2, false)).toBeGreaterThan(0);
    expect(forkliftTiltPitch(1.2, true)).toBe(0);
  });

  it("suaviza heading pelo menor arco e protege a cabine contra colisão em paredes", () => {
    const a = smoothAngle(Math.PI - 0.1, -Math.PI + 0.1, 10, 0.05);
    expect(Math.abs(a)).toBeGreaterThan(2.9);

    const eye = forkliftCabinEye(10, 5, 0);
    expect(eye.y).toBe(1.25);
    expect(eye.z).toBeCloseTo(4.9, 5);

    // Parede em tx = 10, tz = 4 (ocupando 3.5..4.5) mantém margem de segurança
    const clamped = clampCabinEye(10, 5, 10, 4.9, (tx, tz) => tx === 10 && tz === 4, 0.28);
    expect(clamped.z).toBeGreaterThanOrEqual(4.78);
  });
});
