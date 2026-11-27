import * as THREE from 'three';
import type { AnimState, HeldProp } from '../sim/types';

function part(w: number, h: number, d: number, color: number, emissive = 0x000000, emissiveIntensity = 0): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({ color, roughness: 0.8, emissive, emissiveIntensity })
  );
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export class HumanRig {
  root = new THREE.Group();
  private bodyPivot = new THREE.Group();
  private hips = new THREE.Group();
  private head = new THREE.Group();
  private lHip = new THREE.Group();
  private rHip = new THREE.Group();
  private lKnee = new THREE.Group();
  private rKnee = new THREE.Group();
  private lArm = new THREE.Group();
  private rArm = new THREE.Group();
  private lHandSlot = new THREE.Group();
  private rHandSlot = new THREE.Group();

  private sweaterMeshes: THREE.Mesh[] = [];
  private rProps: Partial<Record<Exclude<HeldProp, null>, THREE.Object3D>> = {};
  private lDumbbell: THREE.Object3D;
  private torsoGuitar: THREE.Object3D;

  constructor(sweaterColor = 0xe07a5f) {
    this.root.add(this.bodyPivot);
    this.hips.position.y = 0.82;
    this.bodyPivot.add(this.hips);

    const torso = part(0.42, 0.52, 0.24, sweaterColor);
    torso.position.y = 0.28;
    this.hips.add(torso);
    this.sweaterMeshes.push(torso);

    // Held guitar across torso
    const gGroup = new THREE.Group();
    const gBody = part(0.48, 0.30, 0.10, 0xd97706);
    gBody.position.set(0.05, 0.22, 0.22);
    const gNeck = part(0.40, 0.08, 0.05, 0x78350f);
    gNeck.position.set(-0.32, 0.30, 0.22);
    gGroup.add(gBody, gNeck);
    gGroup.visible = false;
    this.hips.add(gGroup);
    this.torsoGuitar = gGroup;

    // Head + hair + eyes
    this.head.position.y = 0.68;
    this.head.add(part(0.30, 0.30, 0.30, 0xf3c6a5));
    const hair = part(0.32, 0.12, 0.32, 0x3b2820);
    hair.position.set(0, 0.13, -0.02);
    this.head.add(hair);
    const lEye = part(0.04, 0.04, 0.02, 0x1e293b);
    lEye.position.set(-0.07, 0.02, 0.155);
    const rEye = part(0.04, 0.04, 0.02, 0x1e293b);
    rEye.position.set(0.07, 0.02, 0.155);
    this.head.add(lEye, rEye);
    this.hips.add(this.head);

    // Arms + hand slots
    this.lArm.position.set(-0.28, 0.48, 0);
    const lArmMesh = part(0.13, 0.44, 0.13, sweaterColor);
    lArmMesh.position.y = -0.22;
    this.lArm.add(lArmMesh);
    this.sweaterMeshes.push(lArmMesh);
    this.lHandSlot.position.set(0, -0.44, 0.08);
    this.lArm.add(this.lHandSlot);
    this.hips.add(this.lArm);

    this.rArm.position.set(0.28, 0.48, 0);
    const rArmMesh = part(0.13, 0.44, 0.13, sweaterColor);
    rArmMesh.position.y = -0.22;
    this.rArm.add(rArmMesh);
    this.sweaterMeshes.push(rArmMesh);
    this.rHandSlot.position.set(0, -0.44, 0.12);
    this.rArm.add(this.rHandSlot);
    this.hips.add(this.rArm);

    // Legs
    const setupLeg = (hip: THREE.Group, knee: THREE.Group, x: number) => {
      hip.position.set(x, 0, 0);
      const thigh = part(0.16, 0.38, 0.16, 0x334155);
      thigh.position.y = -0.20;
      hip.add(thigh);
      knee.position.y = -0.38;
      const shin = part(0.14, 0.40, 0.14, 0x1e293b);
      shin.position.y = -0.20;
      knee.add(shin);
      hip.add(knee);
      this.hips.add(hip);
    };
    setupLeg(this.lHip, this.lKnee, -0.11);
    setupLeg(this.rHip, this.rKnee, 0.11);

    // Hand props
    const bowl = new THREE.Group();
    bowl.add(part(0.26, 0.11, 0.26, 0xf8fafc));
    const food = part(0.18, 0.07, 0.18, 0xf59e0b);
    food.position.y = 0.06;
    bowl.add(food);

    this.rProps = {
      ingredients: part(0.22, 0.18, 0.18, 0x4ade80),
      snack: part(0.20, 0.10, 0.20, 0xfbbf24),
      bowl,
      emptyBowl: part(0.26, 0.10, 0.26, 0xe2e8f0),
      phone: part(0.06, 0.14, 0.03, 0x38bdf8, 0x38bdf8, 0.9),
      dumbbells: part(0.24, 0.10, 0.10, 0x475569),
    };
    Object.values(this.rProps).forEach((p) => {
      if (p) {
        p.visible = false;
        this.rHandSlot.add(p);
      }
    });

    this.lDumbbell = part(0.24, 0.10, 0.10, 0x475569);
    this.lDumbbell.visible = false;
    this.lHandSlot.add(this.lDumbbell);
  }

  setSweaterColor(hex: number) {
    for (const m of this.sweaterMeshes) {
      (m.material as THREE.MeshStandardMaterial).color.setHex(hex);
    }
  }

  getHeadWorldPos(): THREE.Vector3 {
    const pos = new THREE.Vector3();
    this.head.getWorldPosition(pos);
    return pos;
  }

  update(x: number, y: number, z: number, yaw: number, anim: AnimState, t: number, holding: HeldProp, sleeping: boolean) {
    this.root.position.set(x, y, z);
    this.root.rotation.y = yaw;

    if (sleeping) {
      this.bodyPivot.rotation.x = -Math.PI / 2;
      this.bodyPivot.position.set(0, 0.66, 0.55);
    } else {
      this.bodyPivot.rotation.x = 0;
      this.bodyPivot.position.set(0, 0, 0);
    }

    let hipY = 0.82;
    let lHipX = 0, rHipX = 0, lKneeX = 0, rKneeX = 0;
    let lArmX = 0, rArmX = 0, rArmZ = 0, headX = 0;

    if (anim === 'walk' || anim === 'phoneWalk') {
      const s = Math.sin(t * 4.4);
      lHipX = s * 0.6;
      rHipX = -s * 0.6;
      lKneeX = Math.max(0, -s * 0.55);
      rKneeX = Math.max(0, s * 0.55);
      lArmX = -s * 0.45;
      rArmX = anim === 'phoneWalk' ? -2.25 : holding ? -0.85 : s * 0.45;
      hipY = 0.82 + Math.abs(Math.cos(t * 4.4)) * 0.04;
    } else if (anim === 'phone') {
      rArmX = -2.25;
      lArmX = -0.3 + Math.sin(t * 3) * 0.15;
      headX = Math.sin(t * 2) * 0.08;
    } else if (anim === 'reach') {
      rArmX = -1.15;
      lArmX = -0.45;
    } else if (anim === 'cook') {
      rArmX = -1.0 + Math.sin(t * 5) * 0.16;
      rArmZ = Math.cos(t * 5) * 0.18;
      lArmX = -0.65;
    } else if (anim === 'eat' || anim === 'couchEat') {
      hipY = 0.54;
      lHipX = rHipX = -Math.PI * 0.48;
      lKneeX = rKneeX = Math.PI * 0.48;
      const scoop = Math.max(0, Math.sin(t * 3.0));
      rArmX = -0.75 - scoop * 0.85;
      lArmX = -0.55;
      headX = scoop * 0.16;
    } else if (anim === 'couchTV') {
      hipY = 0.52;
      lHipX = rHipX = -Math.PI * 0.46;
      lKneeX = rKneeX = Math.PI * 0.46;
      lArmX = rArmX = -0.35;
    } else if (anim === 'couchNap') {
      hipY = 0.50;
      lHipX = rHipX = -Math.PI * 0.44;
      lKneeX = rKneeX = Math.PI * 0.44;
      headX = 0.35;
    } else if (anim === 'type') {
      hipY = 0.54;
      lHipX = rHipX = -Math.PI * 0.48;
      lKneeX = rKneeX = Math.PI * 0.48;
      lArmX = -0.95 + Math.sin(t * 11) * 0.08;
      rArmX = -0.95 - Math.sin(t * 11) * 0.08;
    } else if (anim === 'wash') {
      lArmX = -0.95 + Math.sin(t * 6) * 0.12;
      rArmX = -0.95 - Math.sin(t * 6) * 0.12;
    } else if (anim === 'guitar') {
      lArmX = -0.95;
      rArmX = -0.85 + Math.sin(t * 8) * 0.25;
      headX = Math.sin(t * 4) * 0.12;
    } else if (anim === 'workout') {
      const curl = (Math.sin(t * 5) + 1) * 0.5;
      lArmX = -0.3 - curl * 1.3;
      rArmX = -0.3 - curl * 1.3;
    }

    this.hips.position.y = hipY;
    this.lHip.rotation.x = lHipX;
    this.rHip.rotation.x = rHipX;
    this.lKnee.rotation.x = lKneeX;
    this.rKnee.rotation.x = rKneeX;
    this.lArm.rotation.x = lArmX;
    this.rArm.rotation.x = rArmX;
    this.rArm.rotation.z = rArmZ;
    this.head.rotation.x = headX;

    this.torsoGuitar.visible = holding === 'guitar';
    this.lDumbbell.visible = holding === 'dumbbells';
    (Object.keys(this.rProps) as Exclude<HeldProp, null>[]).forEach((k) => {
      const p = this.rProps[k];
      if (p) p.visible = holding === k;
    });
  }
}
