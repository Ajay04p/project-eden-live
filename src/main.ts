import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { HumanRig } from './character/humanRig';
import { createRandomPreset, PRESETS } from './sim/brain';
import { SimEngine } from './sim/engine';
import { checkLlmHealth } from './sim/llm';
import type { LlmHealth, LlmProvider, Traits } from './sim/types';
import { buildApartment } from './world/apartment';
import { buildWatcherRobot } from './world/watcherRobot';

function esc(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const viewport = document.getElementById('viewport')!;
const bubble = document.getElementById('bubble')!;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, viewport.clientWidth / viewport.clientHeight, 0.1, 100);
camera.position.set(9.2, 7.6, 9.2);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(viewport.clientWidth, viewport.clientHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
viewport.prepend(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2.1;
controls.target.set(0, 1.0, -0.1);

window.addEventListener('resize', () => {
  camera.aspect = viewport.clientWidth / viewport.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(viewport.clientWidth, viewport.clientHeight);
});

const apartment = buildApartment(scene);
const watcherRobot = buildWatcherRobot(scene);
const sim = new SimEngine();
const rig = new HumanRig(sim.sweaterColor);
scene.add(rig.root);

// Personality sliders
const TRAITS_META: { key: keyof Traits; label: string }[] = [
  { key: 'laziness', label: 'Laziness' },
  { key: 'neatness', label: 'Neatness' },
  { key: 'nightOwl', label: 'Night Owl' },
  { key: 'foodie', label: 'Foodie' },
  { key: 'clout', label: 'Clout / Social' },
  { key: 'chaos', label: 'Randomness' },
];

const slidersBox = document.getElementById('slidersBox')!;
const sliderRefs = new Map<keyof Traits, { input: HTMLInputElement; val: HTMLElement }>();

for (const { key, label } of TRAITS_META) {
  const wrap = document.createElement('label');
  wrap.innerHTML = `<div class="row"><span class="muted">${label}</span><span class="mono" id="v_${key}">${sim.traits[key]}</span></div><input type="range" min="0" max="100" value="${sim.traits[key]}" />`;
  const input = wrap.querySelector('input')!;
  const val = wrap.querySelector(`#v_${key}`) as HTMLElement;
  input.addEventListener('input', () => {
    sim.traits[key] = parseInt(input.value, 10);
    val.textContent = input.value;
    sim.label = 'Custom';
  });
  slidersBox.appendChild(wrap);
  sliderRefs.set(key, { input, val });
}

function syncSliders() {
  for (const [key, { input, val }] of sliderRefs) {
    input.value = String(sim.traits[key]);
    val.textContent = String(sim.traits[key]);
  }
  rig.setSweaterColor(sim.sweaterColor);
}

// LLM backend settings & health pill
let serverHealth: LlmHealth = {
  ok: false,
  provider: 'checking',
  model: '',
  live: false,
  serverReachable: false,
};

const llmStatusPill = document.getElementById('llmStatusPill')!;
const llmProviderEl = document.getElementById('llmProvider') as HTMLSelectElement;
const llmModelEl = document.getElementById('llmModel') as HTMLInputElement;
const llmBaseUrlEl = document.getElementById('llmBaseUrl') as HTMLInputElement;
const llmApiKeyEl = document.getElementById('llmApiKey') as HTMLInputElement;

llmProviderEl.value = sim.llmConfig.provider;
llmModelEl.value = sim.llmConfig.model;
llmBaseUrlEl.value = sim.llmConfig.baseUrl;

function updateLlmStatusPill() {
  const cfg = sim.llmConfig;
  const clientOverrideLive =
    cfg.provider === 'ollama' ||
    (cfg.provider !== 'auto' && cfg.provider !== 'mock' && cfg.apiKey.trim().length > 0);

  if (!serverHealth.serverReachable) {
    llmStatusPill.textContent = 'Browser Fallback';
    llmStatusPill.className = 'pill mock';
    return;
  }
  if (cfg.provider === 'mock') {
    llmStatusPill.textContent = 'Mock Mode';
    llmStatusPill.className = 'pill mock';
    return;
  }
  if (clientOverrideLive) {
    llmStatusPill.textContent = `LIVE · ${cfg.provider}`;
    llmStatusPill.className = 'pill live';
    return;
  }
  if (serverHealth.live) {
    llmStatusPill.textContent = `LIVE · ${serverHealth.provider}`;
    llmStatusPill.className = 'pill live';
  } else {
    llmStatusPill.textContent = 'Server Mock';
    llmStatusPill.className = 'pill mock';
  }
}

void checkLlmHealth().then((h) => {
  serverHealth = h;
  updateLlmStatusPill();
});

llmProviderEl.onchange = () => {
  sim.updateLlmConfig({ provider: llmProviderEl.value as LlmProvider });
  updateLlmStatusPill();
};
llmModelEl.oninput = () => sim.updateLlmConfig({ model: llmModelEl.value.trim() });
llmBaseUrlEl.oninput = () => sim.updateLlmConfig({ baseUrl: llmBaseUrlEl.value.trim() });
llmApiKeyEl.oninput = () => {
  sim.updateLlmConfig({ apiKey: llmApiKeyEl.value.trim() });
  updateLlmStatusPill();
};

// Sim controls
const playBtn = document.getElementById('playBtn')!;
playBtn.onclick = () => {
  sim.paused = !sim.paused;
  playBtn.textContent = sim.paused ? 'Resume' : 'Pause';
};

document.querySelectorAll<HTMLButtonElement>('.speed-btn').forEach((btn) => {
  btn.onclick = () => {
    sim.speed = parseFloat(btn.dataset.speed || '1');
    sim.paused = false;
    playBtn.textContent = 'Pause';
    document.querySelectorAll('.speed-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
  };
});

document.querySelectorAll<HTMLButtonElement>('.preset-btn').forEach((btn) => {
  btn.onclick = () => {
    const p = PRESETS[btn.dataset.preset!];
    if (p) {
      sim.applyPreset(p);
      syncSliders();
    }
  };
});

document.getElementById('randomBtn')!.onclick = () => {
  sim.applyPreset(createRandomPreset());
  syncSliders();
};

// Watcher Robot controls
const btnWatcherAI = document.getElementById('btnWatcherAI') as HTMLButtonElement;
const btnAutoAI = document.getElementById('btnAutoAI') as HTMLButtonElement;

btnWatcherAI.onclick = () => {
  void sim.triggerWatcherAI();
  renderHUD();
};
btnAutoAI.onclick = () => {
  sim.robot.aiDirector = !sim.robot.aiDirector;
  btnAutoAI.textContent = `Auto AI: ${sim.robot.aiDirector ? 'ON' : 'OFF'}`;
  btnAutoAI.classList.toggle('active', sim.robot.aiDirector);
};
document.getElementById('btnSpawn')!.onclick = () => sim.robotSpawnItem();
document.getElementById('btnCall')!.onclick = () => sim.robotRingPhone();
document.getElementById('btnWifi')!.onclick = () => sim.robotCutWifi();
document.getElementById('btnStorm')!.onclick = () => sim.robotTriggerStorm();

// Phone controls
const btnVoice = document.getElementById('btnVoice') as HTMLButtonElement;
const btnCallLive = document.getElementById('btnCallLive') as HTMLButtonElement;
const btnHangUp = document.getElementById('btnHangUp') as HTMLButtonElement;

function syncVoiceBtn() {
  btnVoice.textContent = sim.llmConfig.voiceEnabled ? '🔊 Voice' : '🔇 Voice';
  btnVoice.classList.toggle('active', sim.llmConfig.voiceEnabled);
}
syncVoiceBtn();

btnVoice.onclick = () => {
  sim.updateLlmConfig({ voiceEnabled: !sim.llmConfig.voiceEnabled });
  syncVoiceBtn();
};

btnCallLive.onclick = () => {
  sim.startUserPhoneCall();
  (document.getElementById('phoneInput') as HTMLInputElement).focus();
  renderHUD();
};

btnHangUp.onclick = () => {
  sim.hangUpPhoneCall();
  renderHUD();
};

document.getElementById('phoneForm')!.addEventListener('submit', (e) => {
  e.preventDefault();
  const input = document.getElementById('phoneInput') as HTMLInputElement;
  const txt = input.value.trim();
  if (!txt) return;
  input.value = '';
  void sim.sendPhoneReply(txt);
  renderHUD();
});

// LiveTube chat
document.getElementById('chatForm')!.addEventListener('submit', (e) => {
  e.preventDefault();
  const input = document.getElementById('chatInput') as HTMLInputElement;
  const txt = input.value.trim();
  if (!txt) return;
  input.value = '';
  sim.sendViewerChat(txt);
  renderHUD();
});

let lastChatLen = 0;
let lastPhoneKey = '';
let lastRobotLogKey = '';

function renderHUD() {
  document.getElementById('nameLabel')!.textContent = `${sim.name} · ${sim.label}`;
  document.getElementById('clockLabel')!.textContent = `Day ${sim.day} · ${sim.formatClock()}`;
  document.getElementById('statusLabel')!.textContent = sim.human.status;
  document.getElementById('robotBoredLabel')!.textContent = sim.robot.thinking
    ? '🧠 Thinking...'
    : `Boredom ${Math.round(sim.robot.boredom)}%`;
  btnWatcherAI.disabled = sim.robot.thinking || sim.human.sleeping || sim.world.activeCall?.mode === 'live_user';
  document.getElementById('followerLabel')!.textContent = `👥 ${sim.followers}`;

  const badges: string[] = [];
  if (sim.world.liveStreaming) badges.push(`<span class="badge live">● LIVE · ${sim.world.viewers}</span>`);
  if (sim.world.activeCall) badges.push(`<span class="badge call">📞 ${esc(sim.world.activeCall.name)}</span>`);
  if (sim.robot.thinking) badges.push(`<span class="badge ai">🧠 Watcher AI</span>`);
  if (sim.world.wifiOutTimer > 0) badges.push(`<span class="badge warn">📡 No Wi-Fi</span>`);
  if (sim.world.stormTimer > 0) badges.push(`<span class="badge">⛈️ Storm</span>`);
  badges.push(`<span class="badge">🍽️ ${sim.world.dirtyDishes}</span>`);
  document.getElementById('hudBadges')!.innerHTML = badges.join('');

  // Phone Call panel
  const call = sim.world.activeCall;
  const phoneCard = document.getElementById('phoneCard')!;
  const phoneStatus = document.getElementById('phoneStatus')!;
  const phoneSendBtn = document.getElementById('phoneSendBtn') as HTMLButtonElement;

  phoneCard.classList.toggle('phone-active', Boolean(call));
  btnCallLive.textContent = `Call ${sim.name}`;
  btnCallLive.style.display = call?.mode === 'live_user' ? 'none' : '';
  btnHangUp.style.display = call ? '' : 'none';
  phoneSendBtn.disabled = Boolean(call?.waitingReply);

  if (!call) {
    phoneStatus.textContent = `Idle — click "Call ${sim.name}" to talk live, or type below to dial.`;
  } else if (call.mode === 'live_user') {
    phoneStatus.textContent = call.waitingReply
      ? `📞 Live with ${sim.name} — listening & thinking...`
      : `📞 Live call with ${sim.name}${call.source ? ` (${call.source})` : ''}`;
  } else {
    phoneStatus.textContent = `📞 Incoming AI call: ${call.name}${call.source ? ` (${call.source})` : ''}`;
  }

  const phoneKey = call
    ? `${call.name}|${call.mode}|${call.waitingReply}|${call.transcript.length}|${call.transcript[call.transcript.length - 1]?.text || ''}`
    : 'idle';
  if (phoneKey !== lastPhoneKey) {
    lastPhoneKey = phoneKey;
    const box = document.getElementById('phoneTranscript')!;
    if (!call || call.transcript.length === 0) {
      box.innerHTML = `<div class="muted" style="font-style:italic">${call ? 'Connecting line...' : 'No active call transcript yet.'}</div>`;
    } else {
      box.innerHTML = call.transcript
        .map(
          (t) =>
            `<div><strong style="color:${t.isUser ? '#34d399' : t.speaker === sim.name ? '#f59e0b' : '#38bdf8'}">${esc(t.speaker)}:</strong> ${esc(t.text)}</div>`
        )
        .join('') + (call.waitingReply ? `<div class="muted" style="font-style:italic">${esc(sim.name)} is responding...</div>` : '');
      box.scrollTop = box.scrollHeight;
    }
  }

  // Watcher Robot GM reasoning log
  const logKey = sim.robotLog.map((r) => `${r.time}:${r.msg}`).join('|');
  if (logKey !== lastRobotLogKey) {
    lastRobotLogKey = logKey;
    const rBox = document.getElementById('robotLogBox')!;
    rBox.innerHTML =
      sim.robotLog.length === 0
        ? `<div class="muted" style="font-style:italic">No GM interventions yet. Click "🧠 AI Decide" to run WATCHER-09.</div>`
        : sim.robotLog
            .map(
              (r) =>
                `<div><span class="mono muted">${esc(r.time)}</span> ${esc(r.msg)}${r.source ? ` <span class="pill">${esc(r.source)}</span>` : ''}</div>`
            )
            .join('');
  }

  // Needs bars
  const bars = [
    { name: 'Hunger', val: sim.needs.hunger, color: '#f59e0b' },
    { name: 'Energy', val: sim.needs.energy, color: '#38bdf8' },
    { name: 'Fun', val: sim.needs.fun, color: '#a855f7' },
    { name: 'Social', val: sim.needs.social, color: '#ec4899' },
  ];
  document.getElementById('needsBox')!.innerHTML = bars
    .map((b) => `<div><div class="row"><span class="muted">${b.name}</span><span class="mono">${Math.round(b.val)}%</span></div><div class="bar-bg"><div class="bar-fill" style="width:${Math.round(b.val)}%;background:${b.val < 26 ? '#ef4444' : b.color}"></div></div></div>`)
    .join('');

  if (sim.chat.length !== lastChatLen) {
    lastChatLen = sim.chat.length;
    const chatBox = document.getElementById('chatBox')!;
    chatBox.innerHTML = sim.chat
      .map((m) => (m.isSystem ? `<div style="color:#22d3ee;font-style:italic">${esc(m.text)}</div>` : `<div><strong style="color:${m.isUser ? '#34d399' : '#818cf8'}">${esc(m.user)}:</strong> ${esc(m.text)}</div>`))
      .join('');
    chatBox.scrollTop = chatBox.scrollHeight;
  }

  document.getElementById('feedBox')!.innerHTML = sim.feed
    .map((p) => `<div class="post"><div class="row"><strong>${esc(p.handle)}</strong><span class="mono muted">${esc(p.time)}</span></div><div style="margin:3px 0">${esc(p.text)}</div><div class="row muted"><span>${esc(p.tag)}</span><span class="mono">❤️ ${p.likes}${p.viral ? ' 🔥' : ''}</span></div></div>`)
    .join('');
}

const clock = new THREE.Clock();
let hudAccum = 0;

function animate() {
  requestAnimationFrame(animate);
  const realDt = Math.min(clock.getDelta(), 0.05);

  if (!sim.paused) {
    sim.step(realDt * sim.speed, realDt);
  }

  apartment.update(sim.world, sim.hour, sim.human.animTime, sim.human.holding);
  watcherRobot.update(sim.robot, sim.human.x, sim.human.z);
  rig.update(
    sim.human.x,
    sim.human.y,
    sim.human.z,
    sim.human.yaw,
    sim.human.anim,
    sim.human.animTime,
    sim.human.holding,
    sim.human.sleeping
  );

  const headPos = rig.getHeadWorldPos();
  headPos.y += 0.45;
  headPos.project(camera);
  bubble.textContent = sim.human.thought;
  bubble.style.left = `${(headPos.x * 0.5 + 0.5) * viewport.clientWidth}px`;
  bubble.style.top = `${(-headPos.y * 0.5 + 0.5) * viewport.clientHeight}px`;

  controls.update();
  renderer.render(scene, camera);

  hudAccum += realDt;
  if (hudAccum >= 0.12) {
    hudAccum = 0;
    renderHUD();
  }
}

renderHUD();
animate();
