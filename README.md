# PROJECT EDEN: 90 DAYS — Autonomous AI Reality Survival Broadcast

**Live Investor Broadcast Demo (GitHub Pages):**  
👉 **https://ajay04p.github.io/project-eden-live/**

An autonomous AI reality survival show platform combining a deterministic survival & social-trust engine, tiered LLM agents (Watcher Host, Diary Room confessionals, live phone calls), an interactive photorealistic multi-cam broadcast demo, a 31-second Day 1→90 time-lapse pitch reel, and a drop-in **Unreal Engine 5.5 MetaHuman + Audio2Face WebSocket bridge**.

---

## What's Inside

- **`docs/`** — Hosted **PROJECT EDEN: 90 DAYS** interactive broadcast demo (5 cameras including photorealistic Diary Room close-ups, Survival Challenges, Trust/Alliance graph, Elimination Voting, Investor 90-Day ROI calculator, and embedded **🎬 90-Day Time-Lapse Reel**).
- **`src/`** — Three.js + TypeScript 3D simulated human apartment (`1s = 1hr`) with Softmax Utility AI, personality traits, hovering Watcher Robot, LiveTube chat, SimFeed, and interactive Phone Calls.
- **`server/llm-server.mjs`** — Provider-agnostic LLM backend (Gemini, OpenAI, Anthropic, Ollama, or local mock fallback) powering the Watcher Robot Game Master and live Phone Calls.
- **`server/eden-ue5-bridge.mjs` & `server/mock-ue5-client.mjs`** — Real-time WebSocket showrunner bridge (`ws://localhost:8788/ue5`) + simulated Unreal Engine 5.5 MetaHuman client.
- **`ue5/Source/ProjectEden/`** — Drop-in Unreal Engine 5.4/5.5 C++ module (`UEdenDirectorSubsystem`, `AEdenMetaHumanController`, `AEdenBroadcastDirector`) for 24/7 MetaHuman + Audio2Face + CineCamera broadcasting. See [`ue5/README.md`](ue5/README.md).

---

## Quick Start Locally

```bash
npm install
cp .env.example .env   # Optional: add GEMINI_API_KEY / OPENAI_API_KEY / ANTHROPIC_API_KEY

# 1) Run 3D Apartment Sim + LLM Watcher & Phone backend
npm run dev:all

# 2) Run Project Eden UE5 MetaHuman WebSocket Bridge + Simulated UE5.5 Client
npm run ue5:bridge
npm run ue5:mock
```
