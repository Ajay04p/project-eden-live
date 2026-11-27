import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// Minimal zero-dependency .env loader
function loadDotEnv() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (key && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

loadDotEnv();

const PORT = Number(process.env.LLM_SERVER_PORT || 8787);

const VALID_ACTIONS = new Set(['spawn_item', 'ring_phone', 'cut_wifi', 'trigger_storm', 'wait']);
const VALID_ITEMS = new Set(['espresso', 'guitar', 'dumbbells', 'pizza']);
const VALID_NUDGES = new Set([
  'cookMeal',
  'eatPizza',
  'quickSnack',
  'liveStream',
  'callFriend',
  'watchTV',
  'workDesk',
  'brewCoffee',
  'playGuitar',
  'workout',
  'washDishes',
  'couchNap',
  'sleepBed',
  'windowGaze',
]);

function resolveConfig(override = {}) {
  const provider = (override.provider || process.env.LLM_PROVIDER || 'auto').toLowerCase();
  const baseUrl = (override.baseUrl || process.env.LLM_BASE_URL || '').trim();
  const overrideKey = (override.apiKey || '').trim();

  const pickProvider = () => {
    if (provider !== 'auto') return provider;
    if (overrideKey || process.env.GEMINI_API_KEY) return 'gemini';
    if (process.env.OPENAI_API_KEY) return 'openai';
    if (process.env.ANTHROPIC_API_KEY) return 'anthropic';
    if (baseUrl) return 'ollama';
    return 'mock';
  };

  const resolvedProvider = pickProvider();
  let apiKey = overrideKey;
  if (!apiKey) {
    if (resolvedProvider === 'gemini') apiKey = process.env.GEMINI_API_KEY || '';
    else if (resolvedProvider === 'openai') apiKey = process.env.OPENAI_API_KEY || '';
    else if (resolvedProvider === 'anthropic') apiKey = process.env.ANTHROPIC_API_KEY || '';
  }

  const defaultModels = {
    gemini: 'gemini-2.5-flash',
    openai: 'gpt-4o-mini',
    anthropic: 'claude-3-5-haiku-latest',
    ollama: 'llama3.2',
    mock: 'local-heuristic',
  };

  const model = (override.model || process.env.LLM_MODEL || defaultModels[resolvedProvider] || 'gemini-2.5-flash').trim();
  const hasCredentials =
    resolvedProvider === 'ollama' ||
    (resolvedProvider !== 'mock' && Boolean(apiKey));

  return {
    provider: hasCredentials ? resolvedProvider : 'mock',
    requestedProvider: resolvedProvider,
    model: hasCredentials ? model : 'local-heuristic',
    baseUrl: baseUrl || (resolvedProvider === 'ollama' ? 'http://localhost:11434/v1' : 'https://api.openai.com/v1'),
    apiKey,
    live: hasCredentials,
  };
}

function extractJson(rawText) {
  if (!rawText) throw new Error('Empty LLM response');
  const fenced = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : rawText).trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error(`No JSON object found in response: ${rawText.slice(0, 140)}`);
  }
  return JSON.parse(candidate.slice(start, end + 1));
}

async function callLLMJson({ systemPrompt, userPrompt, config, maxTokens = 420 }) {
  if (!config.live) return null;

  if (config.provider === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent?key=${encodeURIComponent(config.apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.85,
          maxOutputTokens: maxTokens,
          responseMimeType: 'application/json',
        },
      }),
    });
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}: ${await res.text()}`);
    const data = await res.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    return extractJson(text);
  }

  if (config.provider === 'anthropic') {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': config.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: config.model,
        max_tokens: maxTokens,
        temperature: 0.85,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });
    if (!res.ok) throw new Error(`Anthropic HTTP ${res.status}: ${await res.text()}`);
    const data = await res.json();
    const text = data.content?.find((b) => b.type === 'text')?.text || '';
    return extractJson(text);
  }

  // OpenAI or OpenAI-compatible (Ollama, OpenRouter, vLLM, LM Studio)
  const endpoint = `${config.baseUrl.replace(/\/$/, '')}/chat/completions`;
  const headers = { 'Content-Type': 'application/json' };
  if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;
  const body = {
    model: config.model,
    temperature: 0.85,
    max_tokens: maxTokens,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
  };
  if (config.provider === 'openai') {
    body.response_format = { type: 'json_object' };
  }
  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${config.provider} HTTP ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const text = data.choices?.[0]?.message?.content || '';
  return extractJson(text);
}

// --- Smart local mock generators (used when no API key is set) ---

function mockWatcherDecision(snapshot) {
  const { name, needs, traits, world, clock, recentEvents = [] } = snapshot;
  const unspawned = ['espresso', 'guitar', 'dumbbells', 'pizza'].filter((k) => !world.spawned?.[k]);

  if (world.liveStreaming && world.wifiOutTimer <= 0 && Math.random() < 0.45) {
    return {
      action: 'cut_wifi',
      reason: `${name} is getting too comfortable on livestream (${world.viewers} viewers). Cutting Wi-Fi for peak drama.`,
      announcement: 'Signal interference initiated. Enjoy the offline arc.',
      source: 'mock',
    };
  }
  if (needs.hunger < 42 && unspawned.includes('pizza')) {
    return {
      action: 'spawn_item',
      item: 'pizza',
      reason: `${name}'s hunger is ${Math.round(needs.hunger)}% at ${clock}. Beaming a suspicious free pizza onto the dining table.`,
      announcement: 'A piping hot mystery pizza materialized on the table.',
      source: 'mock',
    };
  }
  if (needs.energy < 45 && unspawned.includes('espresso')) {
    return {
      action: 'spawn_item',
      item: 'espresso',
      reason: `${name} is dragging (${Math.round(needs.energy)}% energy). Dropping an espresso machine to prevent a boring nap.`,
      announcement: 'Caffeine upgrade delivered via tractor beam.',
      source: 'mock',
    };
  }
  if (world.dirtyDishes >= 2 && Math.random() < 0.55) {
    return {
      action: 'ring_phone',
      caller: 'Mom',
      callReason: `Checking in and roasting ${name} about the ${world.dirtyDishes} dirty dishes in the sink`,
      reason: `${world.dirtyDishes} dishes piling up — routing a guilt-trip call from Mom.`,
      announcement: 'Incoming call patched through: Mom.',
      source: 'mock',
    };
  }
  if (unspawned.length > 0 && Math.random() < 0.55) {
    const item = unspawned[Math.floor(Math.random() * unspawned.length)];
    return {
      action: 'spawn_item',
      item,
      reason: `Routine loop detected (last: ${recentEvents[0] || 'idle'}). Introducing ${item} to perturb ${name}'s utility weights.`,
      announcement: `Experimental prop deployed: ${item}.`,
      source: 'mock',
    };
  }
  if (Math.random() < 0.65) {
    const caller = traits.clout > 65 ? 'Brand Sponsor' : traits.laziness > 65 ? 'Landlord' : 'Best Friend';
    const callReason =
      caller === 'Brand Sponsor'
        ? `Offering a chaotic sponsorship deal for ${name}'s LiveTube stream`
        : caller === 'Landlord'
          ? `Asking why neighbors reported a glowing drone outside ${name}'s window`
          : `Checking in on ${name} and daring them to go live or cook something`;
    return {
      action: 'ring_phone',
      caller,
      callReason,
      reason: `Social tension low — patching ${caller} into ${name}'s phone.`,
      announcement: `Patched ${caller} onto ${name}'s line.`,
      source: 'mock',
    };
  }
  return {
    action: 'trigger_storm',
    reason: `Weather is too calm at ${clock}. Triggering a sudden storm to change the apartment mood.`,
    announcement: 'Atmospheric override: localized thunderstorm deployed.',
    source: 'mock',
  };
}

function mockPhoneScript({ snapshot, caller, callReason }) {
  const { name, traits, world, needs } = snapshot;
  const lowCaller = (caller || '').toLowerCase();

  if (lowCaller.includes('mom')) {
    const nudge = world.dirtyDishes > 0 ? 'washDishes' : needs.hunger < 55 ? 'cookMeal' : null;
    return {
      turns: [
        { speaker: caller, text: `Hey ${name}, I saw your stream—are those ${Math.max(1, world.dirtyDishes)} dirty dishes still in the sink?` },
        { speaker: name, text: traits.laziness > 60 ? 'Mom, they are soaking! That is a culinary technique.' : 'Okay fine, I was literally about to wash them!' },
        { speaker: caller, text: 'Uh-huh. And please eat a real meal, not mystery drone pizza.' },
        { speaker: name, text: 'No promises on the pizza, love you Mom, bye!' },
      ],
      nudge,
      moodDelta: 12,
      feedPost: world.dirtyDishes > 0 ? 'Mom just called to roast my sink dishes live on speakerphone 😭' : null,
      source: 'mock',
    };
  }
  if (lowCaller.includes('sponsor') || lowCaller.includes('boss')) {
    const nudge = lowCaller.includes('sponsor') ? 'liveStream' : 'workDesk';
    return {
      turns: [
        { speaker: caller, text: `${name}! Quick check-in: ${callReason || 'we need you online ASAP.'}` },
        { speaker: name, text: traits.clout > 65 ? 'Say less, chat is gonna go crazy for this.' : 'Wait right now? I literally just sat down...' },
        { speaker: caller, text: 'We are counting on you before the hour is up!' },
        { speaker: name, text: 'Alright alright, heading to the desk now.' },
      ],
      nudge,
      moodDelta: 8,
      feedPost: lowCaller.includes('sponsor') ? 'Just got off a WILD brand sponsor call 👀 going live soon!' : null,
      source: 'mock',
    };
  }
  return {
    turns: [
      { speaker: caller, text: `Yo ${name}! ${callReason || 'Is there seriously a hovering robot outside your window right now?'}` },
      { speaker: name, text: 'Bro YES, it keeps beaming random stuff into my living room!' },
      { speaker: caller, text: traits.foodie > 60 ? 'Wait did it drop food? You should cook or stream that.' : 'You HAVE to stream this, people will lose their minds.' },
      { speaker: name, text: 'Okay honestly fair point, talk soon!' },
    ],
    nudge: world.wifiOutTimer <= 0 ? 'liveStream' : 'windowGaze',
    moodDelta: 16,
    feedPost: null,
    source: 'mock',
  };
}

function mockPhoneTurn({ snapshot, userMessage }) {
  const { name, traits, needs, world } = snapshot;
  const low = (userMessage || '').toLowerCase();

  let nudge = null;
  let reply = '';
  let endCall = false;

  if (low.includes('bye') || low.includes('hang up') || low.includes('later')) {
    reply = 'Alright, catch you later! Don\'t forget to watch the stream!';
    endCall = true;
  } else if (low.includes('dish') || low.includes('clean') || low.includes('wash')) {
    if (traits.laziness > 75) {
      reply = `Ugh, why does everyone care about my ${world.dirtyDishes} dishes?! Fine... maybe after I chill a sec.`;
      nudge = world.dirtyDishes > 0 ? 'washDishes' : null;
    } else {
      reply = 'Fair point, the sink is looking rough. I\'ll go scrub them right after this call!';
      nudge = 'washDishes';
    }
  } else if (low.includes('cook') || low.includes('eat') || low.includes('food') || low.includes('pizza')) {
    nudge = world.spawned?.pizza && world.pizzaSlices > 0 ? 'eatPizza' : 'cookMeal';
    reply = needs.hunger < 55
      ? 'Honestly I\'m starving anyway, heading to the kitchen right now!'
      : 'I wasn\'t even that hungry, but now you made me crave food. Fine, I\'ll eat!';
  } else if (low.includes('guitar') || low.includes('song') || low.includes('music')) {
    nudge = 'playGuitar';
    reply = 'Ooh a song request! Let me grab the guitar and jam for a bit!';
  } else if (low.includes('coffee') || low.includes('espresso')) {
    nudge = 'brewCoffee';
    reply = 'Say no more, pulling a double espresso shot right now.';
  } else if (low.includes('workout') || low.includes('gym') || low.includes('lift')) {
    nudge = 'workout';
    reply = traits.laziness > 70 ? 'You really want me to lift dumbbells right now?! Ugh, fine, one quick set!' : 'Let\'s get this pump going!';
  } else if (low.includes('stream') || low.includes('live')) {
    nudge = 'liveStream';
    reply = world.wifiOutTimer > 0
      ? 'I would go live, except that creepy drone literally cut my Wi-Fi!'
      : 'Bet! Firing up LiveTube as soon as we hang up!';
  } else if (low.includes('sleep') || low.includes('bed') || low.includes('nap')) {
    nudge = 'sleepBed';
    reply = 'Honestly yeah, my eyes are heavy. I\'ll crash in bed soon.';
  } else if (low.includes('robot') || low.includes('drone') || low.includes('watcher')) {
    reply = 'Right?! That glowing drone WATCHER-09 has been staring through my window all day. It literally beamed stuff into my room!';
  } else {
    reply = `Haha wait really? Hold on I'm pacing around my apartment (${Math.round(needs.energy)}% energy)—what do you think I should do next?`;
  }

  return {
    reply,
    thought: reply.slice(0, 46),
    nudge,
    socialDelta: 12,
    endCall,
    source: 'mock',
  };
}

// --- HTTP helpers ---

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 512_000) {
        req.destroy();
        reject(new Error('Request body too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

// --- Route handlers ---

async function handleWatcherDecide(body) {
  const snapshot = body.snapshot || {};
  const config = resolveConfig(body.config);

  if (!config.live) {
    return mockWatcherDecision(snapshot);
  }

  const systemPrompt = `You are WATCHER-09, an autonomous external Game Master drone (inspired by Concordia & The Truman Show) hovering outside a 3D simulated apartment.
Your job: observe the resident's needs, personality traits, current routine, and recent memory log, then pick ONE dramatic or playful intervention to prevent stagnation and create emergent human behavior.

Respond ONLY with valid JSON matching this exact schema:
{
  "action": "spawn_item" | "ring_phone" | "cut_wifi" | "trigger_storm" | "wait",
  "item": "espresso" | "guitar" | "dumbbells" | "pizza" (REQUIRED only if action is "spawn_item"),
  "caller": "string, e.g. Mom, Best Friend, Boss, Landlord, Brand Sponsor, Mystery Ex" (REQUIRED only if action is "ring_phone"),
  "callReason": "short 1-sentence dramatic reason for the call" (REQUIRED only if action is "ring_phone"),
  "reason": "1 concise sentence explaining your Game Master rationale referencing the resident's state",
  "announcement": "short cryptic drone broadcast for LiveTube chat (under 90 chars)"
}

Rules:
- Prefer unspawned items when spawning, or "pizza" if hunger is low.
- Never cut Wi-Fi if wifiOutTimer > 0. Cutting Wi-Fi mid-livestream is hilarious and high-drama.
- Keep everything playful, grounded in the apartment state, and concise.`;

  const userPrompt = `Current simulation state:\n${JSON.stringify(snapshot, null, 2)}\n\nChoose WATCHER-09's next intervention.`;

  try {
    const out = await callLLMJson({ systemPrompt, userPrompt, config, maxTokens: 320 });
    const action = VALID_ACTIONS.has(out?.action) ? out.action : 'ring_phone';
    const item = VALID_ITEMS.has(out?.item) ? out.item : undefined;
    return {
      action,
      item: action === 'spawn_item' ? (item || 'pizza') : undefined,
      caller: typeof out?.caller === 'string' && out.caller.trim() ? out.caller.trim().slice(0, 28) : 'Best Friend',
      callReason: typeof out?.callReason === 'string' ? out.callReason.trim().slice(0, 140) : undefined,
      reason: typeof out?.reason === 'string' && out.reason.trim() ? out.reason.trim().slice(0, 180) : 'Adjusted environment to spark new behavior.',
      announcement: typeof out?.announcement === 'string' && out.announcement.trim() ? out.announcement.trim().slice(0, 110) : 'Intervention deployed.',
      source: `${config.provider}:${config.model}`,
    };
  } catch (err) {
    const fallback = mockWatcherDecision(snapshot);
    return { ...fallback, fallbackError: err.message };
  }
}

async function handlePhoneScript(body) {
  const { snapshot = {}, caller = 'Best Friend', callReason = '' } = body;
  const config = resolveConfig(body.config);

  if (!config.live) {
    return mockPhoneScript({ snapshot, caller, callReason });
  }

  const systemPrompt = `You write short, punchy, realistic phone calls inside a 3D apartment life simulation.
The resident has distinct personality traits (0-100): laziness, neatness, nightOwl, foodie, clout, chaos — make their dialogue clearly reflect those traits and their recent apartment events!

Respond ONLY with valid JSON matching this schema:
{
  "turns": [
    { "speaker": "Caller Name", "text": "short natural line (<105 chars)" },
    { "speaker": "Resident Name", "text": "short natural reply (<105 chars)" }
  ],
  "nudge": null | "cookMeal" | "eatPizza" | "quickSnack" | "liveStream" | "watchTV" | "workDesk" | "brewCoffee" | "playGuitar" | "workout" | "washDishes" | "sleepBed" | "windowGaze",
  "moodDelta": number between -10 and 20,
  "feedPost": null or "optional short social media post (<100 chars) the resident might post after hanging up"
}

Write 3 to 4 alternating turns starting with the caller.`;

  const userPrompt = `Caller: ${caller}
Call reason: ${callReason || 'Spontaneous check-in'}
Resident & apartment snapshot:
${JSON.stringify(snapshot, null, 2)}`;

  try {
    const out = await callLLMJson({ systemPrompt, userPrompt, config, maxTokens: 460 });
    const turns = Array.isArray(out?.turns)
      ? out.turns
          .filter((t) => t && typeof t.speaker === 'string' && typeof t.text === 'string')
          .slice(0, 5)
          .map((t) => ({ speaker: t.speaker.slice(0, 28), text: t.text.trim().slice(0, 140) }))
      : [];
    if (turns.length === 0) throw new Error('LLM returned empty turns');
    return {
      turns,
      nudge: VALID_NUDGES.has(out?.nudge) ? out.nudge : null,
      moodDelta: typeof out?.moodDelta === 'number' ? Math.max(-15, Math.min(25, out.moodDelta)) : 12,
      feedPost: typeof out?.feedPost === 'string' && out.feedPost.trim() ? out.feedPost.trim().slice(0, 120) : null,
      source: `${config.provider}:${config.model}`,
    };
  } catch (err) {
    const fallback = mockPhoneScript({ snapshot, caller, callReason });
    return { ...fallback, fallbackError: err.message };
  }
}

async function handlePhoneTurn(body) {
  const { snapshot = {}, caller = 'Viewer (You)', history = [], userMessage = '' } = body;
  const config = resolveConfig(body.config);

  if (!config.live) {
    return mockPhoneTurn({ snapshot, userMessage });
  }

  const systemPrompt = `You are roleplaying as ${snapshot.name || 'Alex'}, a simulated human living in a 3D apartment, currently pacing around on a live phone call with ${caller}.
Stay strictly in character based on your personality traits (0-100: laziness, neatness, nightOwl, foodie, clout, chaos), your current needs (hunger, energy, fun, social), and recent apartment events.
Keep replies natural, spoken, and brief (1–2 sentences, under 140 characters).
If the caller convinces you to do an activity in the apartment (or you decide to do one because of the call), set "nudge" to the matching RoutineId — but if your laziness is high, you can push back or negotiate first!

Respond ONLY with valid JSON:
{
  "reply": "your spoken response on the phone (<140 chars)",
  "thought": "short 3-6 word thought bubble caption (<44 chars)",
  "nudge": null | "cookMeal" | "eatPizza" | "quickSnack" | "liveStream" | "watchTV" | "workDesk" | "brewCoffee" | "playGuitar" | "workout" | "washDishes" | "sleepBed" | "windowGaze",
  "socialDelta": number between -5 and 20,
  "endCall": boolean (true only if caller says goodbye or you decide to hang up)
}`;

  const recentTranscript = history
    .slice(-8)
    .map((t) => `${t.speaker}: ${t.text}`)
    .join('\n');

  const userPrompt = `Resident & apartment state:
${JSON.stringify(snapshot, null, 2)}

Call transcript so far:
${recentTranscript || '(Call just connected)'}

${caller} says: "${userMessage}"`;

  try {
    const out = await callLLMJson({ systemPrompt, userPrompt, config, maxTokens: 280 });
    const reply = typeof out?.reply === 'string' && out.reply.trim() ? out.reply.trim().slice(0, 180) : 'Wait, say that again?';
    return {
      reply,
      thought: typeof out?.thought === 'string' && out.thought.trim() ? out.thought.trim().slice(0, 48) : reply.slice(0, 44),
      nudge: VALID_NUDGES.has(out?.nudge) ? out.nudge : null,
      socialDelta: typeof out?.socialDelta === 'number' ? Math.max(-10, Math.min(25, out.socialDelta)) : 10,
      endCall: Boolean(out?.endCall),
      source: `${config.provider}:${config.model}`,
    };
  } catch (err) {
    const fallback = mockPhoneTurn({ snapshot, userMessage });
    return { ...fallback, fallbackError: err.message };
  }
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    });
    res.end();
    return;
  }

  const urlPath = (req.url || '/').split('?')[0];

  try {
    if (req.method === 'GET' && urlPath === '/api/health') {
      const cfg = resolveConfig();
      return sendJson(res, 200, {
        ok: true,
        provider: cfg.provider,
        model: cfg.model,
        live: cfg.live,
      });
    }

    if (req.method === 'POST' && urlPath === '/api/watcher/decide') {
      const body = await readBody(req);
      return sendJson(res, 200, await handleWatcherDecide(body));
    }

    if (req.method === 'POST' && urlPath === '/api/phone/script') {
      const body = await readBody(req);
      return sendJson(res, 200, await handlePhoneScript(body));
    }

    if (req.method === 'POST' && urlPath === '/api/phone/turn') {
      const body = await readBody(req);
      return sendJson(res, 200, await handlePhoneTurn(body));
    }

    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
  }
});

server.listen(PORT, () => {
  const cfg = resolveConfig();
  console.log(`[human-sim LLM server] listening on http://localhost:${PORT} (mode: ${cfg.live ? `LIVE ${cfg.provider}/${cfg.model}` : 'MOCK fallback — set GEMINI_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY, or LLM_PROVIDER=ollama in .env'})`);
});
