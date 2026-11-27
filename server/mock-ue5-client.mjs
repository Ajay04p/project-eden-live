import WebSocket from 'ws';

const WS_URL = process.env.UE5_BRIDGE_WS || 'ws://localhost:8788/ue5';
const ws = new WebSocket(WS_URL);

const METAHUMANS = ['maya', 'marcus', 'zara', 'devon', 'elena', 'kai'];
let fps = 60;

ws.on('open', () => {
  console.log(`[Mock UE5.5 MetaHuman Client] Connected to ${WS_URL}`);
  ws.send(
    JSON.stringify({
      type: 'ue5.hello',
      engineVersion: 'Unreal Engine 5.5.1',
      mapName: 'Map_CompoundEden',
      metahumansLoaded: METAHUMANS,
      audio2faceReady: true,
      fps,
    })
  );
});

ws.on('message', (raw) => {
  const msg = JSON.parse(raw.toString());

  if (msg.type === 'snapshot') {
    console.log(`[UE5] Synced World Snapshot: Day ${msg.day}, ${msg.contestants.length} MetaHumans, Cam=${msg.activeCamera}`);
  } else if (msg.type === 'agent.move') {
    console.log(`[UE5 NavMesh] MoveToLocation(${msg.contestantId}) -> ${msg.targetZone} (${msg.location.x}, ${msg.location.y} cm) [${msg.stance}]`);
    setTimeout(() => {
      if (ws.readyState === 1) {
        ws.send(JSON.stringify({ type: 'agent.arrived', contestantId: msg.contestantId, zone: msg.targetZone, location: msg.location }));
      }
    }, 650);
  } else if (msg.type === 'agent.emote') {
    console.log(`[UE5 MetaHuman Rig] ${msg.contestantId} montage=${msg.montage} emotion=${msg.emotion} (${msg.intensity})`);
  } else if (msg.type === 'agent.speak') {
    console.log(`[UE5 Audio2Face] ${msg.contestantId} speaking (${msg.durationSec}s, ${msg.visemes.length} viseme frames): "${msg.text}"`);
    setTimeout(() => {
      if (ws.readyState === 1) {
        ws.send(JSON.stringify({ type: 'speech.finished', contestantId: msg.contestantId, utteranceId: msg.utteranceId }));
      }
    }, Math.min(2500, Math.round(msg.durationSec * 1000)));
  } else if (msg.type === 'camera.cut') {
    console.log(`[UE5 CineCamera] SetViewTargetWithBlend -> ${msg.cameraId} (${msg.focalLengthMm}mm, blend ${msg.blendTimeSec}s) — ${msg.reason}`);
  } else if (msg.type === 'world.event') {
    console.log(`[UE5 Niagara VFX] Spawn ${msg.eventType} @ (${msg.location.x}, ${msg.location.y}, ${msg.location.z}) color=${msg.fxColor} — ${msg.label}`);
  } else if (msg.type === 'broadcast.hud') {
    console.log(`[UE5 UMG Broadcast HUD] DAY ${msg.day} · 👁 ${msg.viewers} · ${msg.chyronTag}: ${msg.chyronText}`);
  }
});

const hb = setInterval(() => {
  if (ws.readyState === 1) {
    fps = 58 + Math.floor(Math.random() * 4);
    ws.send(JSON.stringify({ type: 'ue5.heartbeat', fps, gpuTempC: 66 }));
  }
}, 5000);
hb.unref();

ws.on('close', () => {
  console.log('[Mock UE5.5 MetaHuman Client] Disconnected');
  clearInterval(hb);
});
