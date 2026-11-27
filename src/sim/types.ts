export type AnimState =
  | 'idle'
  | 'walk'
  | 'phoneWalk'
  | 'phone'
  | 'reach'
  | 'cook'
  | 'eat'
  | 'couchEat'
  | 'couchTV'
  | 'couchNap'
  | 'type'
  | 'wash'
  | 'guitar'
  | 'workout'
  | 'sleep';

export type HeldProp = null | 'ingredients' | 'snack' | 'bowl' | 'emptyBowl' | 'phone' | 'guitar' | 'dumbbells';

export type SpawnableKey = 'espresso' | 'guitar' | 'dumbbells' | 'pizza';

export type RoutineId =
  | 'cookMeal'
  | 'eatPizza'
  | 'quickSnack'
  | 'liveStream'
  | 'callFriend'
  | 'watchTV'
  | 'workDesk'
  | 'brewCoffee'
  | 'playGuitar'
  | 'workout'
  | 'washDishes'
  | 'couchNap'
  | 'sleepBed'
  | 'windowGaze';

export interface Traits {
  laziness: number;
  neatness: number;
  nightOwl: number;
  foodie: number;
  clout: number;
  chaos: number;
}

export interface Needs {
  hunger: number;
  energy: number;
  fun: number;
  social: number;
}

export interface Spot {
  x: number;
  z: number;
  yaw: number;
}

export interface BrainCandidate {
  id: RoutineId;
  label: string;
  score: number;
  prob: number;
}

export interface HumanPreset {
  name: string;
  label: string;
  sweaterColor: number;
  traits: Traits;
}

export interface PhoneTurn {
  speaker: string;
  text: string;
  isUser?: boolean;
}

export interface ActiveCallState {
  name: string;
  line: string;
  mode: 'ai_script' | 'live_user';
  transcript: PhoneTurn[];
  waitingReply?: boolean;
  source?: string;
}

export interface WorldFlags {
  fridgeOpen: boolean;
  stoveOn: boolean;
  tvOn: boolean;
  pcMode: 'off' | 'work' | 'stream';
  bowlOnTable: boolean;
  foodFill: number;
  washing: boolean;
  dirtyDishes: number;
  wifiOutTimer: number;
  stormTimer: number;
  liveStreaming: boolean;
  viewers: number;
  activeCall: ActiveCallState | null;
  spawned: Record<SpawnableKey, boolean>;
  pizzaSlices: number;
}

export interface RobotState {
  angle: number;
  x: number;
  y: number;
  z: number;
  boredom: number;
  autoMeddle: boolean;
  aiDirector: boolean;
  thinking: boolean;
  beamTimer: number;
  beamTarget: [number, number, number];
  beamColor: number;
}

export type LlmProvider = 'auto' | 'gemini' | 'openai' | 'anthropic' | 'ollama' | 'mock';

export interface LlmConfig {
  provider: LlmProvider;
  model: string;
  baseUrl: string;
  apiKey: string;
  voiceEnabled: boolean;
}

export interface LlmHealth {
  ok: boolean;
  provider: string;
  model: string;
  live: boolean;
  serverReachable: boolean;
}

export interface SimSnapshot {
  day: number;
  clock: string;
  hour: number;
  name: string;
  label: string;
  traits: Traits;
  needs: Needs;
  currentStatus: string;
  currentAnim: AnimState;
  followers: number;
  world: {
    dirtyDishes: number;
    wifiOutTimer: number;
    stormTimer: number;
    liveStreaming: boolean;
    viewers: number;
    spawned: Record<SpawnableKey, boolean>;
    pizzaSlices: number;
  };
  recentEvents: string[];
}

export interface WatcherDecision {
  action: 'spawn_item' | 'ring_phone' | 'cut_wifi' | 'trigger_storm' | 'wait';
  item?: SpawnableKey;
  caller?: string;
  callReason?: string;
  reason: string;
  announcement: string;
  source: string;
  fallbackError?: string;
}

export interface PhoneScriptResponse {
  turns: PhoneTurn[];
  nudge: RoutineId | null;
  moodDelta: number;
  feedPost: string | null;
  source: string;
  fallbackError?: string;
}

export interface PhoneTurnResponse {
  reply: string;
  thought: string;
  nudge: RoutineId | null;
  socialDelta: number;
  endCall: boolean;
  source: string;
  fallbackError?: string;
}

export interface ChatMessage {
  user: string;
  text: string;
  isUser?: boolean;
  isSystem?: boolean;
}

export interface FeedPost {
  time: string;
  handle: string;
  text: string;
  tag: string;
  likes: number;
  viral: boolean;
}

export interface ActionStep {
  type: 'walk' | 'moveSeat' | 'do' | 'sleep';
  to?: Spot;
  seat?: Spot;
  anim?: AnimState;
  dur?: number;
  wakeTarget?: number;
  thought: string;
  status: string;
  elapsed?: number;
  path?: [number, number][];
  onStart?: () => void;
  onTick?: (simHours: number) => void;
  onEnd?: () => void;
}
