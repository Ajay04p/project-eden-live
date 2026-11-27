import * as THREE from 'three';
import type { HeldProp, WorldFlags } from '../sim/types';

function makeBox(
  w: number,
  h: number,
  d: number,
  color: number,
  emissive = 0x000000,
  emissiveIntensity = 0
): THREE.Mesh {
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.85,
    metalness: 0.05,
    emissive,
    emissiveIntensity,
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export interface ApartmentView {
  update(world: WorldFlags, hour: number, animTime: number, holding: HeldProp): void;
}

export function buildApartment(scene: THREE.Scene): ApartmentView {
  const root = new THREE.Group();
  scene.add(root);

  const add = (m: THREE.Object3D, x: number, y: number, z: number) => {
    m.position.set(x, y, z);
    root.add(m);
    return m;
  };

  const hemi = new THREE.HemisphereLight(0xfff4e0, 0x3b4252, 0.85);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff1d6, 1.3);
  sun.position.set(6, 10, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  scene.add(sun);

  const lampLight = new THREE.PointLight(0xffd166, 0, 7);
  lampLight.position.set(1.32, 1.15, -3.02);
  scene.add(lampLight);

  // Floor & rugs
  const floor = makeBox(7.2, 0.2, 7.2, 0xb88b5a);
  floor.castShadow = false;
  add(floor, 0, -0.1, 0);
  add(makeBox(3.1, 0.015, 1.9, 0x3b485e), -1.65, 0.01, 2.35);
  add(makeBox(2.1, 0.015, 1.9, 0x7c6a58), -0.35, 0.01, -0.35);

  // Cutaway walls + window
  add(makeBox(7.3, 3.1, 0.16, 0xe2d9c8), 0, 1.45, -3.62);
  add(makeBox(0.16, 3.1, 7.3, 0xd8cebc), -3.62, 1.45, 0);
  add(makeBox(1.85, 1.2, 0.08, 0xf8fafc), -0.35, 1.78, -3.51);
  const windowGlass = makeBox(1.65, 1.0, 0.04, 0x7dd3fc, 0x7dd3fc, 0.5);
  add(windowGlass, -0.35, 1.78, -3.48);

  // Fridge + door
  add(makeBox(0.85, 1.9, 0.88, 0xe2e8f0), -3.02, 0.95, -2.55);
  const fridgeDoorPivot = new THREE.Group();
  fridgeDoorPivot.position.set(-2.59, 0.95, -2.99);
  const fridgeDoor = makeBox(0.08, 1.82, 0.86, 0xf8fafc);
  fridgeDoor.position.set(0, 0, 0.43);
  fridgeDoorPivot.add(fridgeDoor);
  root.add(fridgeDoorPivot);

  // Stove
  add(makeBox(0.88, 0.9, 1.05, 0xcbd5e1), -3.02, 0.45, -1.05);
  add(makeBox(0.90, 0.05, 1.07, 0x334155), -3.02, 0.92, -1.05);
  const burner = makeBox(0.34, 0.02, 0.34, 0x475569, 0xfb923c, 0);
  add(burner, -2.86, 0.96, -1.05);
  add(makeBox(0.32, 0.11, 0.32, 0x1e293b), -2.86, 1.03, -1.05);
  const cookingFood = makeBox(0.22, 0.06, 0.22, 0xf59e0b);
  add(cookingFood, -2.86, 1.08, -1.05);

  // Sink
  add(makeBox(0.88, 0.9, 1.15, 0x94a3b8), -3.02, 0.45, 0.55);
  add(makeBox(0.92, 0.06, 1.18, 0xe2e8f0), -3.02, 0.92, 0.55);
  const sinkWater = makeBox(0.48, 0.05, 0.56, 0x64748b);
  add(sinkWater, -2.96, 0.94, 0.55);

  // Dining table & chair
  add(makeBox(1.25, 0.08, 0.88, 0x9c6644), -0.35, 0.78, -0.65);
  for (const lx of [-0.54, 0.54]) for (const lz of [-0.36, 0.36]) add(makeBox(0.07, 0.76, 0.07, 0x7f5539), -0.35 + lx, 0.38, -0.65 + lz);
  const tableBowl = new THREE.Group();
  tableBowl.position.set(-0.35, 0.88, -0.38);
  tableBowl.add(makeBox(0.26, 0.11, 0.26, 0xf8fafc));
  const tableFood = makeBox(0.19, 0.08, 0.19, 0xf59e0b);
  tableFood.position.y = 0.06;
  tableBowl.add(tableFood);
  root.add(tableBowl);

  add(makeBox(0.50, 0.06, 0.48, 0x7f5539), -0.35, 0.46, 0.28);
  add(makeBox(0.50, 0.56, 0.06, 0x7f5539), -0.35, 0.78, 0.50);
  for (const lx of [-0.20, 0.20]) for (const lz of [-0.19, 0.19]) add(makeBox(0.055, 0.44, 0.055, 0x5c3d28), -0.35 + lx, 0.22, 0.28 + lz);

  // Dirty dishes
  const dirtyMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const dish = makeBox(0.22, 0.08, 0.22, 0xcbd5e1);
    if (i < 2) dish.position.set(-0.08 + i * 0.24, 0.86, -0.78);
    else dish.position.set(-2.85, 0.99 + (i - 2) * 0.09, 0.98);
    dish.visible = false;
    root.add(dish);
    dirtyMeshes.push(dish);
  }

  // TV & Couch
  add(makeBox(0.55, 0.56, 1.35, 0x475569), -3.05, 0.28, 2.35);
  add(makeBox(0.10, 0.72, 1.18, 0x0f172a), -2.98, 0.96, 2.35);
  const tvScreen = makeBox(0.03, 0.60, 1.06, 0x1e293b, 0x38bdf8, 0);
  add(tvScreen, -2.92, 0.96, 2.35);

  add(makeBox(0.86, 0.36, 1.55, 0x4f46e5), -0.52, 0.28, 2.35);
  add(makeBox(0.22, 0.68, 1.55, 0x4338ca), -0.15, 0.62, 2.35);
  add(makeBox(0.86, 0.38, 0.18, 0x4338ca), -0.52, 0.50, 1.62);
  add(makeBox(0.86, 0.38, 0.18, 0x4338ca), -0.52, 0.50, 3.08);

  // PC Desk + Ring Light
  add(makeBox(0.85, 0.07, 1.45, 0x64748b), 2.78, 0.76, 1.60);
  for (const lx of [-0.36, 0.36]) for (const lz of [-0.64, 0.64]) add(makeBox(0.06, 0.74, 0.06, 0x334155), 2.78 + lx, 0.37, 1.60 + lz);
  add(makeBox(0.08, 0.48, 0.78, 0x0f172a), 2.92, 1.15, 1.60);
  const pcScreen = makeBox(0.03, 0.40, 0.68, 0x1e293b, 0x38bdf8, 0);
  add(pcScreen, 2.87, 1.15, 1.60);
  const ringLight = makeBox(0.06, 0.16, 0.16, 0xfef08a, 0xfef08a, 1.2);
  ringLight.visible = false;
  add(ringLight, 2.88, 1.50, 1.60);
  add(makeBox(0.48, 0.06, 0.48, 0x1e293b), 1.88, 0.46, 1.60);
  add(makeBox(0.07, 0.58, 0.46, 0x334155), 1.64, 0.78, 1.60);
  add(makeBox(0.08, 0.42, 0.08, 0x64748b), 1.88, 0.24, 1.60);

  // Bed & Lamp
  add(makeBox(1.38, 0.26, 1.88, 0x7f5539), 2.45, 0.24, -2.35);
  add(makeBox(1.26, 0.22, 1.76, 0xf8fafc), 2.45, 0.45, -2.35);
  add(makeBox(1.28, 0.16, 1.15, 0x0ea5e9), 2.45, 0.51, -2.05);
  add(makeBox(0.82, 0.14, 0.36, 0xe2e8f0), 2.45, 0.60, -2.95);
  add(makeBox(1.40, 0.88, 0.08, 0x5c3d28), 2.45, 0.65, -3.28);
  add(makeBox(0.52, 0.56, 0.48, 0x7f5539), 1.32, 0.28, -3.02);
  const lampShade = makeBox(0.28, 0.22, 0.28, 0xf1f5f9, 0xfde047, 0);
  add(lampShade, 1.32, 0.86, -3.02);

  // Plant
  add(makeBox(0.34, 0.36, 0.34, 0xc2410c), -1.70, 0.18, -3.12);
  add(makeBox(0.44, 0.38, 0.44, 0x22c55e), -1.70, 0.52, -3.12);

  // ---- SPAWNABLE ROBOT ITEMS ----
  const espressoMesh = makeBox(0.34, 0.34, 0.30, 0xdc2626);
  espressoMesh.visible = false;
  add(espressoMesh, -2.95, 1.10, -0.25);

  const pizzaGroup = new THREE.Group();
  pizzaGroup.position.set(-0.65, 0.85, -0.65);
  pizzaGroup.add(makeBox(0.42, 0.06, 0.42, 0xfef3c7));
  const pepperoni = makeBox(0.30, 0.03, 0.30, 0xef4444);
  pepperoni.position.y = 0.04;
  pizzaGroup.add(pepperoni);
  pizzaGroup.visible = false;
  root.add(pizzaGroup);

  const guitarGroup = new THREE.Group();
  guitarGroup.position.set(0.55, 0.35, -3.25);
  guitarGroup.add(makeBox(0.34, 0.46, 0.12, 0xd97706));
  const neck = makeBox(0.09, 0.48, 0.06, 0x78350f);
  neck.position.y = 0.45;
  guitarGroup.add(neck);
  guitarGroup.visible = false;
  root.add(guitarGroup);

  const dumbbellsGroup = new THREE.Group();
  const db1 = makeBox(0.32, 0.12, 0.12, 0x475569);
  db1.position.set(1.05, 0.08, 0.45);
  const db2 = makeBox(0.32, 0.12, 0.12, 0x475569);
  db2.position.set(1.25, 0.08, 0.62);
  dumbbellsGroup.add(db1, db2);
  dumbbellsGroup.visible = false;
  root.add(dumbbellsGroup);

  const tvPalette = [0x38bdf8, 0xa855f7, 0xf59e0b, 0x34d399];

  return {
    update(world: WorldFlags, hour: number, animTime: number, holding: HeldProp) {
      const isNight = hour < 6 || hour >= 19.5;
      const storm = world.stormTimer > 0;
      const angle = ((hour - 6) / 12) * Math.PI;
      const sunH = Math.sin(angle);
      const dayAmt = Math.max(0, Math.min(1, (sunH + 0.15) / 0.65));
      const dim = storm ? 0.5 : 1;

      sun.intensity = (0.25 + dayAmt * 1.25) * dim;
      sun.position.set(Math.cos(angle) * 8, Math.max(2.5, sunH * 10 + 2), 5);
      hemi.intensity = (0.45 + dayAmt * 0.5) * dim;
      lampLight.intensity = isNight || storm ? 2.2 : 0;
      (lampShade.material as THREE.MeshStandardMaterial).emissiveIntensity = isNight || storm ? 0.9 : 0;

      const winMat = windowGlass.material as THREE.MeshStandardMaterial;
      const skyCol = storm ? 0x312e81 : isNight ? 0x162038 : (hour > 17 && hour < 19.5) || (hour >= 6 && hour < 8) ? 0xf59e56 : 0x7dd3fc;
      winMat.color.setHex(skyCol);
      winMat.emissive.setHex(skyCol);
      scene.background = new THREE.Color(storm ? 0x0e1222 : isNight ? 0x111521 : 0x1b2232);

      fridgeDoorPivot.rotation.y += ((world.fridgeOpen ? -1.1 : 0) - fridgeDoorPivot.rotation.y) * 0.25;
      (burner.material as THREE.MeshStandardMaterial).emissiveIntensity = world.stoveOn ? 1.1 : 0;
      cookingFood.visible = world.stoveOn;
      (sinkWater.material as THREE.MeshStandardMaterial).color.setHex(world.washing ? 0x38bdf8 : 0x64748b);

      tableBowl.visible = world.bowlOnTable;
      tableFood.visible = world.foodFill > 0.08;
      tableFood.scale.set(0.5 + 0.5 * world.foodFill, Math.max(0.1, world.foodFill), 0.5 + 0.5 * world.foodFill);

      const tvMat = tvScreen.material as THREE.MeshStandardMaterial;
      tvMat.emissiveIntensity = world.tvOn ? 1.0 : 0;
      if (world.tvOn) tvMat.emissive.setHex(tvPalette[Math.floor(animTime * 2) % tvPalette.length]);

      const pcMat = pcScreen.material as THREE.MeshStandardMaterial;
      pcMat.emissiveIntensity = world.pcMode !== 'off' ? 1.0 : 0;
      pcMat.emissive.setHex(world.pcMode === 'stream' ? 0xec4899 : 0x38bdf8);
      ringLight.visible = world.liveStreaming;

      dirtyMeshes.forEach((m, i) => { m.visible = i < world.dirtyDishes; });

      // Spawnable item visibility
      espressoMesh.visible = world.spawned.espresso;
      pizzaGroup.visible = world.spawned.pizza && world.pizzaSlices > 0;
      guitarGroup.visible = world.spawned.guitar && holding !== 'guitar';
      dumbbellsGroup.visible = world.spawned.dumbbells && holding !== 'dumbbells';
    },
  };
}
