import type { Spot } from './types';

const GRID = 14; // Covers [-3.5, 3.5] x [-3.5, 3.5] at 0.5m resolution
const blocked = new Set<string>();

function markBlocked(x0: number, z0: number, x1: number, z1: number) {
  for (let gx = 0; gx < GRID; gx++) {
    for (let gz = 0; gz < GRID; gz++) {
      const wx = -3.25 + gx * 0.5;
      const wz = -3.25 + gz * 0.5;
      if (wx >= x0 && wx <= x1 && wz >= z0 && wz <= z1) {
        blocked.add(`${gx},${gz}`);
      }
    }
  }
}

// Furniture collision footprints
markBlocked(-3.5, -3.2, -2.35, 1.35);  // Kitchen wall (fridge, stove, sink)
markBlocked(-3.5, 1.75, -2.35, 3.10);  // TV stand
markBlocked(-1.05, 1.65, -0.05, 3.05); // Couch
markBlocked(-0.95, -1.2, 0.25, -0.15); // Dining table
markBlocked(1.65, -3.45, 3.45, -1.35); // Bed & nightstand
markBlocked(2.25, 0.85, 3.45, 2.35);   // Computer desk

export const SPOTS: Record<string, Spot> = {
  fridge:        { x: -1.95, z: -2.55, yaw: -Math.PI / 2 },
  stove:         { x: -1.95, z: -1.05, yaw: -Math.PI / 2 },
  espresso:      { x: -1.95, z: -0.25, yaw: -Math.PI / 2 },
  sink:          { x: -1.95, z:  0.55, yaw: -Math.PI / 2 },
  chairApproach: { x: -0.35, z:  0.90, yaw: Math.PI },
  chairSeat:     { x: -0.35, z:  0.28, yaw: Math.PI },
  couchApproach: { x:  0.30, z:  2.35, yaw: -Math.PI / 2 },
  couchSeat:     { x: -0.52, z:  2.35, yaw: -Math.PI / 2 },
  deskApproach:  { x:  1.15, z:  1.60, yaw: Math.PI / 2 },
  deskSeat:      { x:  1.88, z:  1.60, yaw: Math.PI / 2 },
  bedApproach:   { x:  1.15, z: -1.95, yaw: Math.PI / 2 },
  bedSleep:      { x:  2.45, z: -2.25, yaw: 0 },
  windowSpot:    { x: -0.35, z: -2.65, yaw: Math.PI },
  guitarSpot:    { x:  0.45, z: -2.35, yaw: 0.3 },
  workoutSpot:   { x:  0.75, z:  0.45, yaw: -0.6 },
  paceA:         { x:  0.65, z: -0.80, yaw: 0 },
  paceB:         { x:  0.65, z:  1.05, yaw: Math.PI },
};

function worldToGrid(x: number, z: number): [number, number] {
  return [
    Math.max(0, Math.min(GRID - 1, Math.floor((x + 3.5) * 2))),
    Math.max(0, Math.min(GRID - 1, Math.floor((z + 3.5) * 2))),
  ];
}

function gridToWorld(gx: number, gz: number): [number, number] {
  return [-3.25 + gx * 0.5, -3.25 + gz * 0.5];
}

export function findPath(sx: number, sz: number, tx: number, tz: number): [number, number][] {
  const start = worldToGrid(sx, sz);
  const goal = worldToGrid(tx, tz);
  const key = (g: [number, number]) => `${g[0]},${g[1]}`;

  const open: [number, number][] = [start];
  const cameFrom = new Map<string, [number, number]>();
  const gScore = new Map<string, number>([[key(start), 0]]);
  const fScore = new Map<string, number>([[key(start), Math.hypot(goal[0] - start[0], goal[1] - start[1])]]);

  const dirs: [number, number][] = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [1, 1], [-1, 1], [1, -1], [-1, -1],
  ];

  while (open.length > 0) {
    open.sort((a, b) => (fScore.get(key(a)) ?? 1e9) - (fScore.get(key(b)) ?? 1e9));
    const cur = open.shift()!;
    if (cur[0] === goal[0] && cur[1] === goal[1]) {
      const path: [number, number][] = [[tx, tz]];
      let k = key(cur);
      while (cameFrom.has(k)) {
        const prev = cameFrom.get(k)!;
        path.unshift(gridToWorld(prev[0], prev[1]));
        k = key(prev);
      }
      if (path.length > 1) path.shift();
      return path;
    }

    for (const [dx, dz] of dirs) {
      const nx = cur[0] + dx;
      const nz = cur[1] + dz;
      if (nx < 0 || nz < 0 || nx >= GRID || nz >= GRID) continue;
      const nk = `${nx},${nz}`;
      if (blocked.has(nk) && !(nx === goal[0] && nz === goal[1])) continue;
      if (dx && dz && (blocked.has(`${cur[0] + dx},${cur[1]}`) || blocked.has(`${cur[0]},${cur[1] + dz}`))) {
        continue;
      }
      const ng = (gScore.get(key(cur)) ?? 1e9) + Math.hypot(dx, dz);
      if (ng < (gScore.get(nk) ?? 1e9)) {
        cameFrom.set(nk, cur);
        gScore.set(nk, ng);
        fScore.set(nk, ng + Math.hypot(goal[0] - nx, goal[1] - nz));
        if (!open.some(([ox, oz]) => ox === nx && oz === nz)) open.push([nx, nz]);
      }
    }
  }

  return [[tx, tz]];
}
