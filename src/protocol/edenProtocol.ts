/**
 * Project Eden: 90 Days — Shared WebSocket Protocol (Server <-> Unreal Engine 5 MetaHuman)
 * Coordinates use Unreal Engine centimeters (1 meter = 100 cm, Z-up).
 */

export type EdenCameraId =
  | 'CAM_01_WIDE'
  | 'CAM_02_FIREPIT'
  | 'CAM_03_ARENA'
  | 'CAM_04_DIARY'
  | 'CAM_05_DRONE';

export type MetaHumanEmotion = 'neutral' | 'happy' | 'angry' | 'smirk' | 'nervous';

export type MetaHumanMontage =
  | 'idle_camp'
  | 'sit_firepit'
  | 'sit_diary'
  | 'argue'
  | 'whisper'
  | 'eat_ration'
  | 'celebrate'
  | 'shiver';

export interface Vec3Cm {
  x: number;
  y: number;
  z: number;
}

export interface VisemeFrame {
  /** Offset from speech start in seconds */
  t: number;
  /** ARKit / MetaHuman blendshape weights (0..1) */
  jawOpen: number;
  mouthSmile: number;
  mouthFunnel: number;
}

export interface ContestantState {
  id: string;
  name: string;
  fullName: string;
  role: string;
  metaHumanPreset: string;
  voiceId: string;
  alive: boolean;
  immune: boolean;
  hunger: number;
  stamina: number;
  morale: number;
  zone: string;
  location: Vec3Cm;
  emotion: MetaHumanEmotion;
}

// --- Server -> Unreal Engine 5 Commands ---

export type DirectorCommand =
  | {
      type: 'snapshot';
      ts: number;
      day: number;
      hour: number;
      clock: string;
      phase: 'living' | 'challenge' | 'confessional' | 'vote';
      weather: 'clear' | 'storm';
      rations: number;
      drama: number;
      viewers: number;
      activeCamera: EdenCameraId;
      contestants: ContestantState[];
      trust: Record<string, Record<string, number>>;
    }
  | {
      type: 'agent.move';
      ts: number;
      contestantId: string;
      targetZone: string;
      location: Vec3Cm;
      speedCmPerSec: number;
      stance: 'walk' | 'sneak' | 'sprint';
      lookAt?: Vec3Cm;
    }
  | {
      type: 'agent.emote';
      ts: number;
      contestantId: string;
      montage: MetaHumanMontage;
      emotion: MetaHumanEmotion;
      intensity: number;
    }
  | {
      type: 'agent.speak';
      ts: number;
      utteranceId: string;
      contestantId: string;
      text: string;
      emotion: MetaHumanEmotion;
      voiceId: string;
      durationSec: number;
      lipSyncMode: 'audio2face_grpc' | 'viseme_stream';
      visemes: VisemeFrame[];
    }
  | {
      type: 'camera.cut';
      ts: number;
      cameraId: EdenCameraId;
      targetContestantId?: string;
      blendTimeSec: number;
      focalLengthMm: number;
      reason: string;
    }
  | {
      type: 'world.event';
      ts: number;
      eventType: 'supply_drop' | 'blackout_storm' | 'secret_leak' | 'challenge_start' | 'eviction';
      location: Vec3Cm;
      fxColor: string;
      durationSec: number;
      label: string;
      payload?: Record<string, unknown>;
    }
  | {
      type: 'broadcast.hud';
      ts: number;
      day: number;
      clock: string;
      viewers: number;
      drama: number;
      rations: number;
      aliveCount: number;
      chyronTag: string;
      chyronText: string;
    };

// --- Unreal Engine 5 -> Server Events ---

export type EngineEvent =
  | {
      type: 'ue5.hello';
      engineVersion: string;
      mapName: string;
      metahumansLoaded: string[];
      audio2faceReady: boolean;
      fps: number;
    }
  | {
      type: 'ue5.heartbeat';
      fps: number;
      gpuTempC?: number;
      activeCamera?: EdenCameraId;
    }
  | {
      type: 'agent.arrived';
      contestantId: string;
      zone: string;
      location: Vec3Cm;
    }
  | {
      type: 'speech.finished';
      contestantId: string;
      utteranceId: string;
    }
  | {
      type: 'audience.twist';
      source: 'twitch' | 'youtube' | 'investor_ui';
      user: string;
      twistType: 'supply_drop' | 'blackout_storm' | 'secret_leak' | 'challenge_start' | 'confessional';
      amountUsd?: number;
      targetContestantId?: string;
      message?: string;
    };
