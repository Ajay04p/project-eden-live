# Project Eden: Unreal Engine 5 MetaHuman WebSocket Bridge

This module connects our deterministic + LLM showrunner engine (`server/eden-ue5-bridge.mjs`) to **Unreal Engine 5.4 / 5.5 MetaHumans**, **NVIDIA Audio2Face**, and a **24/7 OBS / RTMP live broadcast** pipeline.

## End-to-End 24/7 Live Broadcast Architecture

```mermaid
flowchart LR
  Audience["Twitch / YouTube Chat & Paid Twists"] --> Bridge["Node.js Showrunner & UE5 Bridge (ws://localhost:8788/ue5)"]
  LLM["Tiered LLMs (Gemini Flash / Claude / GPT / Ollama)"] <--> Bridge
  Bridge -- "agent.move / agent.emote / agent.speak / camera.cut / world.event" --> UE5Sub["UE5 EdenDirectorSubsystem (IWebSocket)"]
  UE5Sub -- "ue5.hello / agent.arrived / speech.finished" --> Bridge
  UE5Sub --> MH["6x MetaHumans (EdenMetaHumanController + NavMesh)"]
  UE5Sub --> A2F["NVIDIA Audio2Face + Streaming TTS (Real-Time Lip-Sync)"]
  UE5Sub --> Cam["EdenBroadcastDirector (5x CineCameraActors + Niagara VFX + UMG HUD)"]
  Cam --> OBS["OBS / FFmpeg RTMP (1080p60)"]
  OBS --> Live["YouTube Live / Twitch 24/7 Telecast"]
```

---

## Quick Test (Without UE5 Installed Yet)

You can verify the full bidirectional WebSocket protocol locally right now:

```bash
# Terminal 1: Start the Project Eden UE5 Bridge + Monitor UI (http://localhost:8788)
npm run ue5:bridge

# Terminal 2: Connect the simulated Unreal Engine 5.5 MetaHuman client
npm run ue5:mock
```

Open `http://localhost:8788` (or POST to `/api/ue5/trigger`) to fire live Diary Room confessionals, Survival Challenges, Supply Drops, Blackout Storms, and Secret Leaks and watch the round-trip `agent.move` → `agent.arrived` and `agent.speak` → `speech.finished` commands flow in real time.

---

## Wiring Into a Real Unreal Engine 5.5 Project

1. **Create / Open a UE 5.5 C++ Project** (`ProjectEden`) with **MetaHumans**, **Niagara**, and **LiveLink** plugins enabled.
2. **Copy `ue5/Source/ProjectEden/`** into your UE5 project's `Source/ProjectEden/` directory and regenerate project files.
3. **Import 6 MetaHumans** via Quixel Bridge (`MH_MayaVance`, `MH_MarcusCole`, `MH_ZaraLin`, `MH_DevonBrooks`, `MH_ElenaNovak`, `MH_KaiSterling`):
   - Set each MetaHuman's `AI Controller Class` to a Blueprint subclass of `AEdenMetaHumanController` and set `ContestantId` (`maya`, `marcus`, `zara`, `devon`, `elena`, `kai`).
   - Populate `MontageMap` with Mixamo / Mocap animation montages (`argue`, `whisper`, `sit_firepit`, `sit_diary`, `shiver`, `celebrate`).
   - Implement `BP_PlayAudio2FaceSpeech` to forward `Text` + `VoiceId` + `Emotion` to your TTS + NVIDIA Audio2Face LiveLink stream (or drive the MetaHuman Face AnimBP directly from the included `Visemes` ARKit array).
4. **Place `AEdenBroadcastDirector` in `Map_CompoundEden`**:
   - Map 5 `ACineCameraActor` instances in `BroadcastCameras` to `CAM_01_WIDE`, `CAM_02_FIREPIT`, `CAM_03_ARENA`, `CAM_04_DIARY`, and `CAM_05_DRONE`.
   - Set `BridgeWebSocketUrl` to `ws://<your-bridge-host>:8788/ue5`.
5. **Broadcast 24/7:** Capture the UE5 viewport (or Pixel Streaming / NDI output) into OBS Studio / FFmpeg and stream 1080p60 RTMP to YouTube Live and Twitch.

---

## 90-Day Cloud Production Cost Estimate (2,160 Continuous Hours)

| Component | Recommended Setup | Est. 90-Day Cost |
| :--- | :--- | :--- |
| **UE5 MetaHuman Render GPU** | 1× dedicated RTX 4090 / L40S cloud instance (24/7 @ ~\$1.10–\$1.80/hr) | \$2,400 – \$3,900 *(or \$14.5k w/ hot standby + CDN)* |
| **Tiered LLM Agents** | Gemini Flash / GPT-4o-mini for camp banter + frontier model for betrayals/votes | \$1,800 – \$4,500 |
| **Streaming TTS + Audio2Face** | Cartesia / ElevenLabs streaming voices (6 unique cast voices) | \$2,500 – \$5,000 |
| **Total 90-Day Season COGS** | **Full 24/7 photorealistic AI reality show** | **~\$7k – \$24k total** |
