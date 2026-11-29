import type { Vec2 } from './types';

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const length2 = (x: number, z: number): number => Math.hypot(x, z);

export const normalize2 = (x: number, z: number): Vec2 => {
  const length = Math.hypot(x, z);
  return length > 0.0001 ? { x: x / length, z: z / length } : { x: 0, z: 0 };
};

export const distance2 = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.z - b.z);

export const angleDifference = (target: number, current: number): number =>
  Math.atan2(Math.sin(target - current), Math.cos(target - current));

export const approachAngle = (current: number, target: number, maxStep: number): number =>
  current + clamp(angleDifference(target, current), -maxStep, maxStep);

export const isInArc = (attackerPos: Vec2, attackerFacing: number, targetPos: Vec2, range: number, arc: number): boolean => {
  const dx = targetPos.x - attackerPos.x;
  const dz = targetPos.z - attackerPos.z;
  const distance = Math.hypot(dx, dz);
  if (distance > range || distance < 0.0001) return false;
  const targetAngle = Math.atan2(dx, dz);
  return Math.abs(angleDifference(targetAngle, attackerFacing)) <= arc / 2;
};
