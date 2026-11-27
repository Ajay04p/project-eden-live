import * as THREE from 'three';
import type { RobotState } from '../sim/types';

export interface WatcherRobotView {
  update(robot: RobotState, humanX: number, humanZ: number): void;
}

export function buildWatcherRobot(scene: THREE.Scene): WatcherRobotView {
  const group = new THREE.Group();
  scene.add(group);

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.4 });
  const wingMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.5, metalness: 0.3 });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x22d3ee, emissiveIntensity: 1.4 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.52, 0.56), bodyMat);
  body.castShadow = true;
  group.add(body);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.26, 0.08), visorMat);
  visor.position.set(0, 0.02, 0.27);
  group.add(visor);

  const eye = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.05), eyeMat);
  eye.position.set(0, 0.02, 0.31);
  group.add(eye);

  const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.28), wingMat);
  wingL.position.set(-0.44, 0.02, 0);
  const wingR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.28), wingMat);
  wingR.position.set(0.44, 0.02, 0);
  group.add(wingL, wingR);

  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.28, 0.05), wingMat);
  stem.position.set(0, 0.38, 0);
  const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), eyeMat);
  bulb.position.set(0, 0.54, 0);
  group.add(stem, bulb);

  // Translucent 3D tractor beam cylinder
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.24, 1, 12, 1, true), beamMat);
  beam.visible = false;
  scene.add(beam);

  const up = new THREE.Vector3(0, 1, 0);

  return {
    update(robot: RobotState, humanX: number, humanZ: number) {
      group.position.set(robot.x, robot.y, robot.z);
      group.rotation.y = Math.atan2(humanX - robot.x, humanZ - robot.z);

      const eyeHex = robot.beamTimer > 0
        ? robot.beamColor
        : robot.thinking
          ? 0xa855f7
          : robot.boredom > 75
            ? 0xf59e0b
            : 0x22d3ee;
      eyeMat.color.setHex(eyeHex);
      eyeMat.emissive.setHex(eyeHex);
      eyeMat.emissiveIntensity = robot.thinking ? 1.8 + Math.sin(performance.now() * 0.014) * 0.7 : 1.4;

      if (robot.beamTimer > 0) {
        const start = new THREE.Vector3(robot.x, robot.y - 0.1, robot.z);
        const end = new THREE.Vector3(...robot.beamTarget);
        const dir = new THREE.Vector3().subVectors(end, start);
        const len = dir.length();

        beam.visible = true;
        beam.position.copy(start).addScaledVector(dir, 0.5);
        beam.scale.set(1, len, 1);
        beam.quaternion.setFromUnitVectors(up, dir.normalize());
        beamMat.color.setHex(robot.beamColor);
        beamMat.opacity = Math.min(0.55, robot.beamTimer * 0.45);
      } else {
        beam.visible = false;
      }
    },
  };
}
