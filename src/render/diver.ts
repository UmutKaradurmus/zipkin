/**
 * The diver, drawn in local units facing +x with her back towards -y. A wave runs from the hips to the fin tips, so the
 * whole body swims rather than a sprite sliding.
 */
import { disc, oval, PAL, stroke, type Ctx } from './paint';

const SKIN = '#e0a578';
const SKIN_DARK = '#b9774f';
const SUIT = '#d94a3a';
const SUIT_DARK = '#a82f30';
const FIN = '#1d4e63';
const FIN_LIGHT = '#3d7c8c';

function limb(g: Ctx, x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, w0: number, w1: number, color: string): void {
  g.strokeStyle = color;
  g.lineCap = 'round';
  g.lineWidth = w0;
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
  g.lineWidth = w1;
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.stroke();
}

function leg(g: Ctx, phase: number, kick: number, far: boolean): void {
  const a = Math.sin(phase);
  const b = Math.sin(phase - 0.9);
  const c = Math.sin(phase - 1.8);
  const kx = -1.35;
  const ky = 0.1 + a * 0.32 * kick;
  const fx = -2.25;
  const fy = 0.08 + b * 0.55 * kick;
  limb(g, -0.55, 0.05, kx, ky, fx, fy, 0.48, 0.34, far ? SKIN_DARK : SKIN);
  // Long fin, trailing the ankle's motion.
  const tx = fx - 1.65;
  const ty = fy + c * 0.62 * kick + 0.02;
  g.fillStyle = far ? FIN : FIN_LIGHT;
  g.beginPath();
  g.moveTo(fx + 0.22, fy - 0.17);
  g.quadraticCurveTo(fx - 0.7, fy - 0.2, tx, ty - 0.44);
  g.quadraticCurveTo(tx + 0.22, ty, tx + 0.02, ty + 0.34);
  g.quadraticCurveTo(fx - 0.6, fy + 0.3, fx + 0.22, fy + 0.19);
  g.closePath();
  g.fill();
  stroke(g, [fx, fy, fx - 0.7, fy + 0.04, tx + 0.2, ty - 0.12], far ? '#163f52' : FIN, 0.09);
}

/**
 * `phase` advances with swimming, `kick` 0..1 is how hard, `aim` is true while the line is out,
 * `carry` the number of slots in the net.
 */
export function drawDiver(g: Ctx, phase: number, kick: number, aim: boolean, carry: number): void {
  leg(g, phase + Math.PI, kick, true);
  // Far arm, back along the body.
  const sway = Math.sin(phase * 0.5) * 0.12;
  if (aim) limb(g, 0.6, 0.05, 1.3, 0.34, 2.0, 0.22, 0.3, 0.24, SKIN_DARK);
  else limb(g, 0.55, 0.1, 0.0, 0.55 + sway, -0.75, 0.55 + sway, 0.3, 0.24, SKIN_DARK);
  leg(g, phase, kick, false);

  // Net of finds at the hip.
  if (carry > 0) {
    const s = 0.34 + Math.min(8, carry) * 0.07;
    stroke(g, [-0.4, 0.25, -0.7, 0.55, -0.85, 0.6 + s * 0.4], '#c9a86a', 0.07);
    oval(g, -0.9, 0.62 + s * 0.7, s, s * 0.82, 'rgba(201,168,106,.55)', 0.2);
    disc(g, -0.98, 0.66 + s * 0.6, s * 0.42, '#c8764a');
    g.strokeStyle = '#e3c98f';
    g.lineWidth = 0.05;
    for (let k = -1; k <= 1; k++) {
      g.beginPath();
      g.ellipse(-0.9, 0.62 + s * 0.7, s * Math.abs(k * 0.55) + 0.02, s * 0.82, 0.2, 0, Math.PI * 2);
      g.stroke();
    }
  }

  // Torso: a smooth red suit.
  g.fillStyle = SUIT;
  g.beginPath();
  g.moveTo(0.95, -0.32);
  g.bezierCurveTo(0.45, -0.52, -0.2, -0.2, -0.75, -0.28);
  g.quadraticCurveTo(-1.02, -0.02, -0.8, 0.3);
  g.bezierCurveTo(-0.3, 0.3, 0.2, 0.55, 0.85, 0.36);
  g.quadraticCurveTo(1.12, 0.05, 0.95, -0.32);
  g.fill();
  stroke(g, [-0.72, 0.16, 0.0, 0.36, 0.86, 0.2], SUIT_DARK, 0.17);
  stroke(g, [-0.55, -0.16, 0.1, -0.2, 0.75, -0.3], '#f58a6c', 0.11);
  // Weight belt.
  stroke(g, [-0.5, -0.24, -0.56, 0.04, -0.47, 0.29], PAL.ink, 0.17);
  disc(g, -0.53, 0.0, 0.11, '#c9d5d6');

  // Head in profile.
  limb(g, 0.9, -0.02, 1.12, -0.04, 1.3, -0.05, 0.34, 0.34, SKIN);
  disc(g, 1.5, -0.1, 0.44, SKIN);
  // Hair streaming back from under the cap.
  const h = Math.sin(phase * 0.8) * 0.12;
  g.fillStyle = '#4a2a22';
  g.beginPath();
  g.moveTo(1.45, -0.42);
  g.bezierCurveTo(0.95, -0.56, 0.7, -0.22 + h, 0.2, -0.46 - h);
  g.bezierCurveTo(0.62, -0.02 + h, 0.98, 0.1, 1.28, -0.02);
  g.closePath();
  g.fill();
  // Cap.
  g.fillStyle = SUIT;
  g.beginPath();
  g.arc(1.49, -0.14, 0.47, Math.PI * 0.95, Math.PI * 1.93);
  g.quadraticCurveTo(1.55, -0.36, 1.03, -0.07);
  g.fill();
  stroke(g, [1.22, -0.46, 1.5, -0.6, 1.76, -0.46], PAL.foam, 0.075);
  // Old oval mask and strap.
  stroke(g, [1.1, -0.2, 1.4, -0.16, 1.7, -0.1], PAL.ink, 0.11);
  oval(g, 1.83, -0.08, 0.23, 0.29, PAL.ink, -0.12);
  oval(g, 1.86, -0.08, 0.17, 0.22, '#8fdbd5', -0.12);
  oval(g, 1.9, -0.16, 0.055, 0.09, PAL.foam, 0.5);
  stroke(g, [1.72, 0.22, 1.8, 0.21], '#8a3f35', 0.07);

  // Near arm and the speargun.
  const ax = aim ? 2.05 : 1.95;
  const ay = aim ? 0.34 : 0.45 + sway * 0.5;
  limb(g, 0.55, 0.08, 1.12, 0.5 + sway * 0.3, ax, ay, 0.34, 0.26, SKIN);
  stroke(g, [ax - 0.55, ay + 0.02, ax + 1.15, ay - 0.06], '#7a4a2b', 0.17);
  stroke(g, [ax - 0.2, ay, ax - 0.3, ay + 0.32], '#7a4a2b', 0.14);
  stroke(g, [ax - 0.4, ay - 0.09, ax + (aim ? 1.2 : 1.75), ay - (aim ? 0.12 : 0.16)], '#c9d5d6', 0.07);
  if (!aim) {
    stroke(g, [ax + 1.55, ay - 0.3, ax + 1.82, ay - 0.16, ax + 1.55, ay - 0.04], '#eef6f5', 0.08);
    stroke(g, [ax - 0.1, ay - 0.14, ax + 1.1, ay - 0.16], PAL.ochre, 0.06);
  }
  disc(g, ax, ay, 0.15, SKIN);
}
