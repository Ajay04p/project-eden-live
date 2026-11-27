import type {
  LlmConfig,
  LlmHealth,
  PhoneScriptResponse,
  PhoneTurn,
  PhoneTurnResponse,
  RoutineId,
  SimSnapshot,
  SpawnableKey,
  WatcherDecision,
} from './types';

export const DEFAULT_LLM_CONFIG: LlmConfig = {
  provider: 'auto',
  model: '',
  baseUrl: '',
  apiKey: '',
  voiceEnabled: false,
};

const STORAGE_KEY = 'human_sim_llm_prefs_v1';

export function loadLlmConfig(): LlmConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LLM_CONFIG };
    const parsed = JSON.parse(raw);
    return {
      provider: parsed.provider || 'auto',
      model: parsed.model || '',
      baseUrl: parsed.baseUrl || '',
      apiKey: '', // Never persisted to localStorage
      voiceEnabled: Boolean(parsed.voiceEnabled),
    };
  } catch {
    return { ...DEFAULT_LLM_CONFIG };
  }
}

export function saveLlmConfig(cfg: LlmConfig) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        provider: cfg.provider,
        model: cfg.model,
        baseUrl: cfg.baseUrl,
        voiceEnabled: cfg.voiceEnabled,
      })
    );
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function buildConfigPayload(cfg: LlmConfig) {
  return {
    provider: cfg.provider,
    model: cfg.model || undefined,
    baseUrl: cfg.baseUrl || undefined,
    apiKey: cfg.apiKey || undefined,
  };
}

async function postJson<T>(url: string, body: unknown, timeoutMs = 15000): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function checkLlmHealth(): Promise<LlmHealth> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return {
      ok: Boolean(data.ok),
      provider: data.provider || 'mock',
      model: data.model || 'local-heuristic',
      live: Boolean(data.live),
      serverReachable: true,
    };
  } catch {
    return {
      ok: false,
      provider: 'offline-fallback',
      model: 'browser-heuristic',
      live: false,
      serverReachable: false,
    };
  }
}

function browserFallbackWatcher(snapshot: SimSnapshot): WatcherDecision {
  const keys: SpawnableKey[] = ['espresso', 'guitar', 'dumbbells', 'pizza'];
  const missing = keys.filter((k) => !snapshot.world.spawned[k]);

  if (snapshot.world.liveStreaming && snapshot.world.wifiOutTimer <= 0 && Math.random() < 0.45) {
    return {
      action: 'cut_wifi',
      reason: `${snapshot.name} is streaming smoothly — cutting Wi-Fi for instant drama.`,
      announcement: 'Signal disruption activated.',
      source: 'browser-fallback',
    };
  }
  if (missing.length > 0 && Math.random() < 0.5) {
    const item = missing[Math.floor(Math.random() * missing.length)];
    return {
      action: 'spawn_item',
      item,
      reason: `Dropping ${item} to break ${snapshot.name}'s routine loop.`,
      announcement: `Beamed ${item} into the apartment.`,
      source: 'browser-fallback',
    };
  }
  if (Math.random() < 0.7) {
    const caller = snapshot.world.dirtyDishes >= 2 ? 'Mom' : snapshot.traits.clout > 65 ? 'Brand Sponsor' : 'Best Friend';
    return {
      action: 'ring_phone',
      caller,
      callReason: `Checking up on ${snapshot.name} after ${snapshot.recentEvents[0] || 'a quiet afternoon'}`,
      reason: `Patching ${caller} through to stir up social drama.`,
      announcement: `Incoming call routed: ${caller}.`,
      source: 'browser-fallback',
    };
  }
  return {
    action: 'trigger_storm',
    reason: `Flipping the weather to a thunderstorm at ${snapshot.clock}.`,
    announcement: 'Localized thunderstorm activated.',
    source: 'browser-fallback',
  };
}

function browserFallbackPhoneScript(snapshot: SimSnapshot, caller: string, callReason?: string): PhoneScriptResponse {
  const nudge: RoutineId | null =
    caller.toLowerCase().includes('mom') && snapshot.world.dirtyDishes > 0
      ? 'washDishes'
      : snapshot.world.wifiOutTimer <= 0
        ? 'liveStream'
        : null;
  return {
    turns: [
      { speaker: caller, text: `Hey ${snapshot.name}! ${callReason || 'What are you up to right now?'}` },
      { speaker: snapshot.name, text: 'Just trying to live my life while a glowing robot spies on me!' },
      { speaker: caller, text: nudge === 'washDishes' ? 'Please wash those dishes before it broadcasts them!' : 'You have to stream this, people would watch!' },
      { speaker: snapshot.name, text: 'Haha alright alright, talk soon!' },
    ],
    nudge,
    moodDelta: 14,
    feedPost: null,
    source: 'browser-fallback',
  };
}

function browserFallbackPhoneTurn(snapshot: SimSnapshot, userMessage: string): PhoneTurnResponse {
  const low = userMessage.toLowerCase();
  let nudge: RoutineId | null = null;
  let endCall = false;
  let reply = `Wait seriously? Hold on I'm pacing around the room—what should I do next?`;

  if (low.includes('bye') || low.includes('hang up')) {
    reply = 'Alright talk soon, bye!';
    endCall = true;
  } else if (low.includes('dish') || low.includes('clean') || low.includes('wash')) {
    nudge = 'washDishes';
    reply = `Okay okay I'll wash the dishes right after we hang up!`;
  } else if (low.includes('cook') || low.includes('food') || low.includes('eat')) {
    nudge = snapshot.world.spawned.pizza && snapshot.world.pizzaSlices > 0 ? 'eatPizza' : 'cookMeal';
    reply = 'Ooh good idea, I am actually pretty hungry. Heading to eat soon!';
  } else if (low.includes('guitar') || low.includes('music')) {
    nudge = 'playGuitar';
    reply = 'Say less, I will grab the guitar and play a riff!';
  } else if (low.includes('coffee') || low.includes('espresso')) {
    nudge = 'brewCoffee';
    reply = 'Double espresso coming right up!';
  } else if (low.includes('workout') || low.includes('lift') || low.includes('gym')) {
    nudge = 'workout';
    reply = 'Fine, you talked me into doing a dumbbell set!';
  } else if (low.includes('stream') || low.includes('live')) {
    nudge = 'liveStream';
    reply = 'Bet! Going live on LiveTube right after this call!';
  } else if (low.includes('sleep') || low.includes('bed')) {
    nudge = 'sleepBed';
    reply = 'Yeah honestly I should crash in bed soon.';
  }

  return {
    reply,
    thought: reply.slice(0, 44),
    nudge,
    socialDelta: 12,
    endCall,
    source: 'browser-fallback',
  };
}

export async function requestWatcherDecision(snapshot: SimSnapshot, cfg: LlmConfig): Promise<WatcherDecision> {
  try {
    return await postJson<WatcherDecision>('/api/watcher/decide', {
      snapshot,
      config: buildConfigPayload(cfg),
    });
  } catch {
    return browserFallbackWatcher(snapshot);
  }
}

export async function requestPhoneScript(
  snapshot: SimSnapshot,
  caller: string,
  callReason: string | undefined,
  cfg: LlmConfig
): Promise<PhoneScriptResponse> {
  try {
    return await postJson<PhoneScriptResponse>('/api/phone/script', {
      snapshot,
      caller,
      callReason,
      config: buildConfigPayload(cfg),
    });
  } catch {
    return browserFallbackPhoneScript(snapshot, caller, callReason);
  }
}

export async function requestPhoneTurn(
  snapshot: SimSnapshot,
  caller: string,
  history: PhoneTurn[],
  userMessage: string,
  cfg: LlmConfig
): Promise<PhoneTurnResponse> {
  try {
    return await postJson<PhoneTurnResponse>('/api/phone/turn', {
      snapshot,
      caller,
      history,
      userMessage,
      config: buildConfigPayload(cfg),
    });
  } catch {
    return browserFallbackPhoneTurn(snapshot, userMessage);
  }
}

export function speakPhoneLine(text: string, enabled: boolean, isResident = true) {
  if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.06;
    u.pitch = isResident ? 1.05 : 0.9;
    window.speechSynthesis.speak(u);
  } catch {
    // Ignore browser speech errors
  }
}
