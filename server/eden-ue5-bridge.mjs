import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function loadDotEnv() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const raw of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const k = line.slice(0, eq).trim();
    const v = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (k && process.env[k] === undefined) process.env[k] = v;
  }
}
loadDotEnv();

const PORT = Number(process.env.UE5_BRIDGE_PORT || 8788);

// ============================================================================
// Unreal Engine 5 World Coordinates (centimeters, Z-up, 1m = 100cm)
// Matches Map_CompoundEden layout
// ============================================================================
const ZONES_CM = {
  firepit: [
    { x: -160, y: 120, z: 0 },
    { x: 160, y: 120, z: 0 },
    { x: 0, y: 210, z: 0 },
    { x: -140, y: -130, z: 0 },
    { x: 140, y: -130, z: 0 },
    { x: 0, y: -200, z: 0 },
  ],
  rations: { x: -460, y: -180, z: 0 },
  bunks: [
    { x: -480, y: 190, z: 0 },
    { x: -480, y: 310, z: 0 },
    { x: -340, y: 310, z: 0 },
  ],
  diary_room: { x: 520, y: -320, z: 0 },
  whisper_wall: { x: -120, y: -410, z: 0 },
  arena: [
    { x: 340, y: 180, z: 35 },
    { x: 480, y: 180, z: 35 },
    { x: 610, y: 180, z: 35 },
    { x: 340, y: 340, z: 35 },
    { x: 480, y: 340, z: 35 },
    { x: 610, y: 340, z: 35 },
  ],
};

const CAST_SEED = [
  { id: 'maya', name: 'Maya', fullName: 'Maya Vance', role: 'Strategist', metaHumanPreset: 'MH_MayaVance', voiceId: 'eleven_maya_v1', traits: { loyalty: 30, ambition: 92, deception: 88, survival: 62 } },
  { id: 'marcus', name: 'Marcus', fullName: 'Marcus Cole', role: 'Provider', metaHumanPreset: 'MH_MarcusCole', voiceId: 'eleven_marcus_v1', traits: { loyalty: 88, ambition: 58, deception: 18, survival: 94 } },
  { id: 'zara', name: 'Zara', fullName: 'Zara Lin', role: 'Wildcard', metaHumanPreset: 'MH_ZaraLin', voiceId: 'eleven_zara_v1', traits: { loyalty: 45, ambition: 76, deception: 74, survival: 55 } },
  { id: 'devon', name: 'Devon', fullName: 'Devon Brooks', role: 'Slacker', metaHumanPreset: 'MH_DevonBrooks', voiceId: 'eleven_devon_v1', traits: { loyalty: 52, ambition: 40, deception: 64, survival: 32 } },
  { id: 'elena', name: 'Elena', fullName: 'Elena Novak', role: 'Empath', metaHumanPreset: 'MH_ElenaNovak', voiceId: 'eleven_elena_v1', traits: { loyalty: 90, ambition: 52, deception: 22, survival: 74 } },
  { id: 'kai', name: 'Kai', fullName: 'Kai Sterling', role: 'Lone Wolf', metaHumanPreset: 'MH_KaiSterling', voiceId: 'eleven_kai_v1', traits: { loyalty: 36, ambition: 86, deception: 55, survival: 90 } },
];

// ============================================================================
// Optional LLM line generator (Gemini / OpenAI / Anthropic / Ollama -> fallback)
// ============================================================================
function resolveLlmConfig() {
  const provider = (process.env.LLM_PROVIDER || 'auto').toLowerCase();
  const pick = () => {
    if (provider !== 'auto') return provider;
    if (process.env.GEMINI_API_KEY) return 'gemini';
    if (process.env.OPENAI_API_KEY) return 'openai';
    if (process.env.ANTHROPIC_API_KEY) return 'anthropic';
    if (process.env.LLM_BASE_URL) return 'ollama';
    return 'mock';
  };
  const p = pick();
  const key =
    p === 'gemini' ? process.env.GEMINI_API_KEY || '' :
    p === 'openai' ? process.env.OPENAI_API_KEY || '' :
    p === 'anthropic' ? process.env.ANTHROPIC_API_KEY || '' : '';
  const defaults = { gemini: 'gemini-2.5-flash', openai: 'gpt-4o-mini', anthropic: 'claude-3-5-haiku-latest', ollama: 'llama3.2', mock: 'local-heuristic' };
  const live = p === 'ollama' || (p !== 'mock' && Boolean(key));
  return {
    provider: live ? p : 'mock',
    model: process.env.LLM_MODEL || defaults[p] || 'local-heuristic',
    baseUrl: process.env.LLM_BASE_URL || (p === 'ollama' ? 'http://localhost:11434/v1' : 'https://api.openai.com/v1'),
    apiKey: key,
    live,
  };
}

async function generateConfessionalLine(contestant, ally, rival, sim) {
  const cfg = resolveLlmConfig();
  const fallback =
    contestant.traits.deception > 70 && rival
      ? `${rival.name} thinks we're working together. Meanwhile ${ally ? ally.name + ' and I' : 'my alliance'} already have the votes to blindside them.`
      : sim.rations <= 2
        ? `Down to ${sim.rations} ration crates on Day ${sim.day}. Somebody raided the steel locker and tonight's firepit is going to explode.`
        : `Day ${sim.day} inside Compound Eden. ${ally ? ally.name + ' has my back,' : 'Trust is scarce,'} and I'm watching ${rival ? rival.name : 'everyone'} like a hawk.`;

  if (!cfg.live) return { text: fallback, emotion: contestant.traits.deception > 70 ? 'smirk' : 'nervous', source: 'mock' };

  const systemPrompt = `You write 1 punchy reality-TV Diary Room confessional line (1-2 sentences, max 150 chars) for an autonomous AI contestant in "Project Eden: 90 Days". Return ONLY JSON: {"text":"...","emotion":"neutral"|"happy"|"angry"|"smirk"|"nervous"}`;
  const userPrompt = `Contestant: ${contestant.fullName} (${contestant.role}), traits=${JSON.stringify(contestant.traits)}, Day=${sim.day}/90, Rations=${sim.rations}, TopAlly=${ally?.name || 'none'}, TopRival=${rival?.name || 'none'}, RecentEvents=${JSON.stringify(sim.recentEvents.slice(0, 4))}`;

  try {
    let raw = '';
    if (cfg.provider === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: { temperature: 0.9, maxOutputTokens: 160, responseMimeType: 'application/json' },
        }),
      });
      const data = await res.json();
      raw = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    } else if (cfg.provider === 'anthropic') {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: cfg.model, max_tokens: 160, system: systemPrompt, messages: [{ role: 'user', content: userPrompt }] }),
      });
      const data = await res.json();
      raw = data.content?.find((b) => b.type === 'text')?.text || '';
    } else {
      const headers = { 'Content-Type': 'application/json' };
      if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
      const res = await fetch(`${cfg.baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ model: cfg.model, max_tokens: 160, messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userPrompt }] }),
      });
      const data = await res.json();
      raw = data.choices?.[0]?.message?.content || '';
    }
    const s = raw.indexOf('{'), e = raw.lastIndexOf('}');
    const parsed = JSON.parse(raw.slice(s, e + 1));
    if (parsed?.text) {
      return {
        text: String(parsed.text).slice(0, 180),
        emotion: ['neutral', 'happy', 'angry', 'smirk', 'nervous'].includes(parsed.emotion) ? parsed.emotion : 'smirk',
        source: `${cfg.provider}:${cfg.model}`,
      };
    }
  } catch {
    // Graceful fallback
  }
  return { text: fallback, emotion: 'smirk', source: 'fallback' };
}

// Procedural ARKit/MetaHuman viseme track for immediate Audio2Face-free lip-sync fallback
function generateVisemeTrack(text) {
  const words = text.trim().split(/\s+/);
  const durationSec = Math.max(2.2, Math.min(8.5, words.length * 0.34));
  const frames = [];
  const step = 0.08;
  for (let t = 0; t <= durationSec; t += step) {
    const idx = Math.floor((t / durationSec) * text.length);
    const ch = (text[idx] || ' ').toLowerCase();
    const isVowel = 'aeiou'.includes(ch);
    const isRound = 'ou'.includes(ch);
    const isPause = /[\s,.!?]/.test(ch);
    frames.push({
      t: Number(t.toFixed(2)),
      jawOpen: isPause ? 0.04 : isVowel ? 0.68 : 0.28,
      mouthSmile: ch === 'e' || ch === 'i' ? 0.52 : 0.18,
      mouthFunnel: isRound ? 0.62 : 0.08,
    });
  }
  return { durationSec: Number(durationSec.toFixed(2)), visemes: frames };
}

// ============================================================================
// Project Eden Deterministic Showrunner State
// ============================================================================
class EdenDirectorBridge {
  constructor() {
    this.day = 1;
    this.hour = 19.5;
    this.phase = 'living';
    this.weather = 'clear';
    this.rations = 6;
    this.drama = 46;
    this.viewers = 18420;
    this.activeCamera = 'CAM_01_WIDE';
    this.recentEvents = ['Day 1 lockdown started in Map_CompoundEden.'];
    this.packetLog = [];
    this.ue5Clients = new Map(); // ws -> hello metadata
    this.monitorClients = new Set();
    this.utteranceSeq = 0;

    this.contestants = CAST_SEED.map((c, idx) => ({
      ...c,
      alive: true,
      immune: false,
      hunger: 74 + idx * 3,
      stamina: 82,
      morale: 76,
      zone: 'firepit',
      location: { ...ZONES_CM.firepit[idx] },
      emotion: 'neutral',
    }));

    this.trust = {};
    for (const a of this.contestants) {
      this.trust[a.id] = {};
      for (const b of this.contestants) {
        if (a.id !== b.id) this.trust[a.id][b.id] = 10;
      }
    }
    this.setTrust('maya', 'zara', 64);
    this.setTrust('marcus', 'elena', 68);
    this.setTrust('marcus', 'devon', -44);
    this.setTrust('maya', 'kai', -35);
  }

  formatClock() {
    const m = Math.floor(this.hour * 60);
    const h24 = Math.floor(m / 60) % 24;
    const mm = m % 60;
    return `${String(h24 % 12 || 12).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${h24 >= 12 ? 'PM' : 'AM'}`;
  }

  alive() { return this.contestants.filter((c) => c.alive); }
  byId(id) { return this.contestants.find((c) => c.id === id); }

  setTrust(a, b, val) {
    const cl = Math.max(-100, Math.min(100, Math.round(val)));
    if (this.trust[a]?.[b] !== undefined) this.trust[a][b] = cl;
    if (this.trust[b]?.[a] !== undefined) this.trust[b][a] = cl;
  }

  shiftTrust(a, b, delta) {
    if (this.trust[a]?.[b] !== undefined) this.setTrust(a, b, this.trust[a][b] + delta);
  }

  bestAllyRival(c) {
    const others = this.alive().filter((o) => o.id !== c.id);
    if (!others.length) return { ally: null, rival: null };
    let ally = others[0], rival = others[0];
    for (const o of others) {
      if ((this.trust[c.id][o.id] || 0) > (this.trust[c.id][ally.id] || 0)) ally = o;
      if ((this.trust[c.id][o.id] || 0) < (this.trust[c.id][rival.id] || 0)) rival = o;
    }
    return { ally, rival };
  }

  recordLog(direction, packet) {
    const compact = {
      time: this.formatClock(),
      direction,
      type: packet.type,
      summary:
        packet.type === 'agent.speak'
          ? `${packet.contestantId}: "${packet.text.slice(0, 72)}" (${packet.visemes?.length || 0} visemes)`
          : packet.type === 'agent.move'
            ? `${packet.contestantId} -> ${packet.targetZone} (${packet.location.x}, ${packet.location.y} cm)`
            : packet.type === 'camera.cut'
              ? `${packet.cameraId} (${packet.reason})`
              : packet.type === 'world.event'
                ? `${packet.eventType}: ${packet.label}`
                : packet.type === 'ue5.hello'
                  ? `UE5 ${packet.engineVersion} (${packet.mapName}, ${packet.metahumansLoaded?.length || 0} MetaHumans)`
                  : JSON.stringify(packet).slice(0, 110),
    };
    this.packetLog.unshift(compact);
    if (this.packetLog.length > 40) this.packetLog.pop();
  }

  broadcast(packet) {
    const enriched = { ts: Date.now(), ...packet };
    const raw = JSON.stringify(enriched);
    this.recordLog('OUT -> UE5', enriched);
    for (const ws of this.ue5Clients.keys()) {
      if (ws.readyState === 1) ws.send(raw);
    }
    for (const ws of this.monitorClients) {
      if (ws.readyState === 1) ws.send(raw);
    }
  }

  getSnapshotPacket() {
    return {
      type: 'snapshot',
      ts: Date.now(),
      day: this.day,
      hour: Number(this.hour.toFixed(2)),
      clock: this.formatClock(),
      phase: this.phase,
      weather: this.weather,
      rations: this.rations,
      drama: Math.round(this.drama),
      viewers: this.viewers,
      activeCamera: this.activeCamera,
      contestants: this.contestants.map(({ traits, ...pub }) => pub),
      trust: this.trust,
    };
  }

  cutCamera(cameraId, reason, targetContestantId = undefined, blendTimeSec = 0.65, focalLengthMm = 35) {
    this.activeCamera = cameraId;
    this.broadcast({
      type: 'camera.cut',
      cameraId,
      targetContestantId,
      blendTimeSec,
      focalLengthMm,
      reason,
    });
  }

  pushHud(chyronTag, chyronText) {
    this.broadcast({
      type: 'broadcast.hud',
      day: this.day,
      clock: this.formatClock(),
      viewers: this.viewers,
      drama: Math.round(this.drama),
      rations: this.rations,
      aliveCount: this.alive().length,
      chyronTag,
      chyronText,
    });
  }

  moveAgent(c, targetZone, location, stance = 'walk', lookAt = undefined) {
    c.zone = targetZone;
    c.location = { ...location };
    this.broadcast({
      type: 'agent.move',
      contestantId: c.id,
      targetZone,
      location,
      speedCmPerSec: stance === 'sprint' ? 380 : stance === 'sneak' ? 110 : 185,
      stance,
      lookAt,
    });
  }

  async triggerConfessional(contestantId) {
    const cast = this.alive();
    const c = (contestantId && this.byId(contestantId)?.alive) ? this.byId(contestantId) : cast[Math.floor(Math.random() * cast.length)];
    if (!c) return;
    const { ally, rival } = this.bestAllyRival(c);
    this.phase = 'confessional';

    this.moveAgent(c, 'diary_room', ZONES_CM.diary_room, 'walk');
    const line = await generateConfessionalLine(c, ally, rival, this);
    const { durationSec, visemes } = generateVisemeTrack(line.text);
    const utteranceId = `utt_${++this.utteranceSeq}`;
    c.emotion = line.emotion;

    this.cutCamera('CAM_04_DIARY', `Diary Room interview: ${c.fullName}`, c.id, 0.35, 85);
    this.broadcast({
      type: 'agent.emote',
      contestantId: c.id,
      montage: 'sit_diary',
      emotion: line.emotion,
      intensity: 0.85,
    });
    this.broadcast({
      type: 'agent.speak',
      utteranceId,
      contestantId: c.id,
      text: line.text,
      emotion: line.emotion,
      voiceId: c.voiceId,
      durationSec,
      lipSyncMode: 'audio2face_grpc',
      visemes,
    });
    this.drama = Math.min(100, this.drama + 12);
    this.viewers += 1400;
    this.recentEvents.unshift(`Diary Room (${c.name}): "${line.text}"`);
    this.pushHud(`DIARY ROOM · ${c.fullName.toUpperCase()}`, line.text);
  }

  triggerSurvivalChallenge() {
    const cast = this.alive();
    if (cast.length < 2) return;
    this.phase = 'challenge';
    this.drama = Math.min(100, this.drama + 24);
    this.viewers += 3200;

    this.broadcast({
      type: 'world.event',
      eventType: 'challenge_start',
      location: { x: 480, y: 260, z: 35 },
      fxColor: '#f59e0b',
      durationSec: 12,
      label: "PRISONER'S RATION DILEMMA",
    });
    this.cutCamera('CAM_03_ARENA', "Survival Challenge: Prisoner's Ration Dilemma", undefined, 0.8, 28);
    cast.forEach((c, idx) => {
      c.immune = false;
      this.moveAgent(c, 'arena', ZONES_CM.arena[idx % ZONES_CM.arena.length], 'sprint', { x: 480, y: 260, z: 120 });
    });
    this.pushHud('SURVIVAL CHALLENGE LIVE', "Prisoner's Ration Dilemma — MetaHumans moving to Arena tiles!");
    this.recentEvents.unshift("Launched Prisoner's Ration Dilemma in Challenge Arena.");
  }

  triggerAudienceTwist(twistType, user = 'Investor_VIP', amountUsd = 100) {
    if (twistType === 'supply_drop') {
      this.rations += 4;
      this.broadcast({
        type: 'world.event',
        eventType: 'supply_drop',
        location: ZONES_CM.rations,
        fxColor: '#10b981',
        durationSec: 3.5,
        label: `+4 Rations dropped by ${user} ($${amountUsd})`,
      });
      this.cutCamera('CAM_01_WIDE', 'Sponsored Supply Drop', undefined, 0.5, 24);
      for (const c of this.alive()) {
        this.moveAgent(c, 'rations', { x: ZONES_CM.rations.x + (Math.random() - 0.5) * 140, y: ZONES_CM.rations.y + (Math.random() - 0.5) * 140, z: 0 }, 'sprint');
      }
      this.pushHud(`AUDIENCE DROP ($${amountUsd})`, `${user} beamed +4 emergency ration crates into Compound Eden!`);
      return;
    }

    if (twistType === 'blackout_storm') {
      this.weather = 'storm';
      this.drama = Math.min(100, this.drama + 22);
      this.broadcast({
        type: 'world.event',
        eventType: 'blackout_storm',
        location: { x: 0, y: 0, z: 450 },
        fxColor: '#818cf8',
        durationSec: 18,
        label: `Blackout Storm triggered by ${user} ($${amountUsd})`,
      });
      this.cutCamera('CAM_02_FIREPIT', 'Blackout Storm — camp huddles at firepit', undefined, 0.7, 35);
      this.alive().forEach((c, idx) => {
        this.moveAgent(c, 'firepit', ZONES_CM.firepit[idx % ZONES_CM.firepit.length], 'walk');
        this.broadcast({ type: 'agent.emote', contestantId: c.id, montage: 'shiver', emotion: 'nervous', intensity: 0.7 });
      });
      this.pushHud(`BLACKOUT STORM ($${amountUsd})`, `${user} killed camp floodlights! Rain & thunder active in UE5.`);
      return;
    }

    if (twistType === 'secret_leak') {
      const schemer = [...this.alive()].sort((a, b) => b.traits.deception - a.traits.deception)[0];
      if (!schemer) return;
      const { rival } = this.bestAllyRival(schemer);
      for (const o of this.alive()) if (o.id !== schemer.id) this.shiftTrust(o.id, schemer.id, -25);
      this.drama = Math.min(100, this.drama + 35);
      this.viewers += 4800;

      this.broadcast({
        type: 'world.event',
        eventType: 'secret_leak',
        location: schemer.location,
        fxColor: '#f43f5e',
        durationSec: 4.5,
        label: `Exposed ${schemer.name}'s Diary Room betrayal ($${amountUsd})`,
        payload: { schemerId: schemer.id, rivalId: rival?.id },
      });
      this.cutCamera('CAM_05_DRONE', `Secret leaked on ${schemer.name}`, schemer.id, 0.4, 50);
      this.broadcast({ type: 'agent.emote', contestantId: schemer.id, montage: 'argue', emotion: 'nervous', intensity: 0.95 });
      if (rival) {
        this.moveAgent(rival, 'firepit', { x: schemer.location.x + 95, y: schemer.location.y, z: 0 }, 'sprint', schemer.location);
        this.broadcast({ type: 'agent.emote', contestantId: rival.id, montage: 'argue', emotion: 'angry', intensity: 1.0 });
      }
      this.pushHud(`SECRET LEAKED ($${amountUsd})`, `${user} played ${schemer.name}'s secret Diary Room betrayal over camp speakers!`);
    }
  }

  handleEngineEvent(ws, msg) {
    this.recordLog('IN  <- UE5', msg);
    if (msg.type === 'ue5.hello') {
      this.ue5Clients.set(ws, {
        engineVersion: msg.engineVersion || 'UE5',
        mapName: msg.mapName || 'Map_CompoundEden',
        metahumansLoaded: msg.metahumansLoaded || [],
        audio2faceReady: Boolean(msg.audio2faceReady),
        fps: msg.fps || 60,
        connectedAt: new Date().toISOString(),
      });
      ws.send(JSON.stringify(this.getSnapshotPacket()));
      return;
    }
    if (msg.type === 'ue5.heartbeat') {
      const info = this.ue5Clients.get(ws);
      if (info) {
        info.fps = msg.fps ?? info.fps;
        info.gpuTempC = msg.gpuTempC;
      }
      return;
    }
    if (msg.type === 'agent.arrived') {
      const c = this.byId(msg.contestantId);
      if (c && msg.location) {
        c.location = msg.location;
        c.zone = msg.zone || c.zone;
      }
      return;
    }
    if (msg.type === 'speech.finished') {
      if (this.phase === 'confessional') {
        this.phase = 'living';
        this.cutCamera('CAM_01_WIDE', 'Confessional complete — returning to Compound Wide', undefined, 0.6, 24);
      }
      return;
    }
    if (msg.type === 'audience.twist') {
      if (msg.twistType === 'confessional') void this.triggerConfessional(msg.targetContestantId);
      else if (msg.twistType === 'challenge_start') this.triggerSurvivalChallenge();
      else this.triggerAudienceTwist(msg.twistType, msg.user || 'Viewer', msg.amountUsd || 50);
    }
  }

  stepAutonomousBeat() {
    this.hour += 0.25;
    if (this.hour >= 24) {
      this.hour -= 24;
      this.day = Math.min(90, this.day + 1);
    }
    if (this.phase !== 'living') return;
    const cast = this.alive();
    if (cast.length === 0) return;
    const c = cast[Math.floor(Math.random() * cast.length)];
    const spot = Math.random() < 0.5
      ? ZONES_CM.firepit[Math.floor(Math.random() * ZONES_CM.firepit.length)]
      : ZONES_CM.whisper_wall;
    this.moveAgent(c, spot === ZONES_CM.whisper_wall ? 'whisper_wall' : 'firepit', spot, 'walk');
  }

  getStatus() {
    const llm = resolveLlmConfig();
    return {
      ok: true,
      port: PORT,
      wsUrl: `ws://localhost:${PORT}/ue5`,
      day: this.day,
      clock: this.formatClock(),
      phase: this.phase,
      activeCamera: this.activeCamera,
      rations: this.rations,
      drama: Math.round(this.drama),
      viewers: this.viewers,
      llm: { provider: llm.provider, model: llm.model, live: llm.live },
      ue5Clients: Array.from(this.ue5Clients.values()),
      recentPackets: this.packetLog.slice(0, 18),
    };
  }
}

const bridge = new EdenDirectorBridge();

// Minimal built-in Showrunner & UE5 Telemetry Monitor page at http://localhost:8788
const MONITOR_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Project Eden — UE5 MetaHuman WebSocket Bridge</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, sans-serif; background: #0d111d; color: #f1f5f9; padding: 20px; }
    .wrap { max-width: 1080px; margin: 0 auto; display: grid; gap: 14px; }
    .card { background: #151b2c; border: 1px solid rgba(255,255,255,0.1); border-radius: 12px; padding: 14px; }
    .row { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
    button { background: #26314c; color: #fff; border: 1px solid rgba(255,255,255,0.15); border-radius: 8px; padding: 7px 12px; font-weight: 600; cursor: pointer; }
    button:hover { background: #36466d; }
    button.primary { background: #6366f1; border-color: #818cf8; }
    .pill { font-family: ui-monospace, monospace; font-size: 12px; padding: 3px 8px; border-radius: 999px; background: #1e293b; }
    .pill.ok { background: rgba(16,185,129,0.2); color: #34d399; border: 1px solid rgba(52,211,153,0.4); }
    #log { font-family: ui-monospace, monospace; font-size: 12px; background: #0a0e18; border-radius: 8px; padding: 10px; height: 340px; overflow-y: auto; display: flex; flex-direction: column; gap: 6px; }
    .dir-out { color: #38bdf8; }
    .dir-in { color: #34d399; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card row">
      <div>
        <strong style="font-size:18px;">PROJECT EDEN · UE5 MetaHuman WebSocket Bridge</strong>
        <div style="color:#94a3b8;font-size:13px;margin-top:3px;">UE5 Endpoint: <code>ws://localhost:${PORT}/ue5</code> · Live 24/7 Showrunner Control</div>
      </div>
      <div style="display:flex;gap:8px;align-items:center;">
        <span id="ue5Pill" class="pill">UE5: Waiting...</span>
        <span id="llmPill" class="pill">LLM: ...</span>
      </div>
    </div>

    <div class="card row">
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="primary" onclick="trigger('confessional')">🎙️ Diary Room (Audio2Face)</button>
        <button onclick="trigger('challenge_start')">🏆 Survival Challenge</button>
        <button onclick="trigger('supply_drop')">📦 Supply Drop ($25)</button>
        <button onclick="trigger('blackout_storm')">⛈️ Blackout Storm ($50)</button>
        <button onclick="trigger('secret_leak')">🗡️ Leak Secret ($100)</button>
      </div>
      <span id="hudPill" class="pill">DAY 01 · CAM_01_WIDE</span>
    </div>

    <div class="card">
      <div class="row" style="margin-bottom:8px;">
        <strong>LIVE UE5 PROTOCOL PACKET STREAM</strong>
        <span style="color:#94a3b8;font-size:12px;">Run <code>npm run ue5:mock</code> to connect a simulated UE5.5 MetaHuman client</span>
      </div>
      <div id="log"></div>
    </div>
  </div>
  <script>
    async function trigger(twistType) {
      await fetch('/api/ue5/trigger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ twistType, user: 'Investor_Console', amountUsd: twistType === 'secret_leak' ? 100 : twistType === 'blackout_storm' ? 50 : 25 })
      });
      refresh();
    }
    async function refresh() {
      const r = await (await fetch('/api/ue5/status')).json();
      const ue5 = r.ue5Clients[0];
      const uEl = document.getElementById('ue5Pill');
      uEl.textContent = ue5 ? ('UE5 CONNECTED · ' + ue5.engineVersion + ' · ' + ue5.fps + ' FPS') : 'UE5: 0 clients (waiting)';
      uEl.className = ue5 ? 'pill ok' : 'pill';
      document.getElementById('llmPill').textContent = 'LLM: ' + r.llm.provider + (r.llm.live ? ' (LIVE)' : ' (mock)');
      document.getElementById('hudPill').textContent = 'DAY ' + String(r.day).padStart(2,'0') + ' · ' + r.activeCamera + ' · 👁 ' + r.viewers.toLocaleString();
      document.getElementById('log').innerHTML = r.recentPackets
        .map((p) => '<div><span style="color:#64748b">[' + p.time + ']</span> <span class="' + (p.direction.startsWith('OUT') ? 'dir-out' : 'dir-in') + '">' + p.direction + '</span> <strong>' + p.type + '</strong> — ' + p.summary + '</div>')
        .join('');
    }
    refresh();
    setInterval(refresh, 1000);
  </script>
</body>
</html>`;

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (req.method === 'GET' && urlPath === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(MONITOR_HTML);
    return;
  }
  if (req.method === 'GET' && urlPath === '/api/ue5/status') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify(bridge.getStatus()));
    return;
  }
  if (req.method === 'POST' && urlPath === '/api/ue5/trigger') {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', async () => {
      try {
        const body = raw ? JSON.parse(raw) : {};
        if (body.twistType === 'confessional') await bridge.triggerConfessional(body.targetContestantId);
        else if (body.twistType === 'challenge_start') bridge.triggerSurvivalChallenge();
        else bridge.triggerAudienceTwist(body.twistType || 'supply_drop', body.user || 'API', body.amountUsd || 25);
        res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
        res.end(JSON.stringify({ ok: true, status: bridge.getStatus() }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: String(err) }));
      }
    });
    return;
  }
  res.writeHead(404);
  res.end('Not found');
});

const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath !== '/ue5' && urlPath !== '/monitor') {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit('connection', ws, req, urlPath);
  });
});

wss.on('connection', (ws, _req, urlPath) => {
  if (urlPath === '/monitor') {
    bridge.monitorClients.add(ws);
    ws.send(JSON.stringify(bridge.getSnapshotPacket()));
    ws.on('close', () => bridge.monitorClients.delete(ws));
    return;
  }

  bridge.ue5Clients.set(ws, { engineVersion: 'connecting...', mapName: 'pending', metahumansLoaded: [], audio2faceReady: false, fps: 0 });
  ws.send(JSON.stringify(bridge.getSnapshotPacket()));

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString());
      bridge.handleEngineEvent(ws, msg);
    } catch (err) {
      console.error('[eden-ue5-bridge] invalid JSON from UE5:', err);
    }
  });
  ws.on('close', () => bridge.ue5Clients.delete(ws));
});

// Autonomous camp heartbeat every 5 seconds
const tickTimer = setInterval(() => bridge.stepAutonomousBeat(), 5000);
tickTimer.unref();

server.listen(PORT, () => {
  const llm = resolveLlmConfig();
  console.log(`[Project Eden UE5 Bridge] Control UI: http://localhost:${PORT}`);
  console.log(`[Project Eden UE5 Bridge] UE5 WebSocket: ws://localhost:${PORT}/ue5`);
  console.log(`[Project Eden UE5 Bridge] LLM Mode: ${llm.live ? `LIVE (${llm.provider}/${llm.model})` : 'MOCK fallback'}`);
});
