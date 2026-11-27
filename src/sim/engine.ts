import { evaluateBrain } from './brain';
import {
  loadLlmConfig,
  requestPhoneScript,
  requestPhoneTurn,
  requestWatcherDecision,
  saveLlmConfig,
  speakPhoneLine,
} from './llm';
import { findPath, SPOTS } from './pathfinding';
import { CALLERS, type CallerProfile, createFeedPost, parseViewerCommand, pickBotChatLine, SPAWNABLE_META } from './social';
import type {
  ActionStep,
  AnimState,
  BrainCandidate,
  ChatMessage,
  FeedPost,
  HeldProp,
  HumanPreset,
  LlmConfig,
  Needs,
  RobotState,
  RoutineId,
  SimSnapshot,
  SpawnableKey,
  Traits,
  WorldFlags,
} from './types';

function lerpAngle(a: number, b: number, t: number): number {
  return a + (((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * t;
}

export class SimEngine {
  day = 1;
  hour = 8.0;
  paused = false;
  speed = 1;

  name = 'Alex';
  label = 'Balanced';
  sweaterColor = 0xe07a5f;
  followers = 124;

  traits: Traits = { laziness: 50, neatness: 45, nightOwl: 55, foodie: 60, clout: 70, chaos: 45 };
  needs: Needs = { hunger: 52, energy: 85, fun: 62, social: 46 };

  human = {
    x: 0.9,
    y: 0,
    z: -1.7,
    yaw: -0.7,
    anim: 'idle' as AnimState,
    animTime: 0,
    thought: 'Waking up ☀️',
    status: 'Starting the day...',
    holding: null as HeldProp,
    seated: false,
    sleeping: false,
    couchNap: false,
    caffeineTimer: 0,
  };

  world: WorldFlags = {
    fridgeOpen: false,
    stoveOn: false,
    tvOn: false,
    pcMode: 'off',
    bowlOnTable: false,
    foodFill: 1,
    washing: false,
    dirtyDishes: 0,
    wifiOutTimer: 0,
    stormTimer: 0,
    liveStreaming: false,
    viewers: 0,
    activeCall: null,
    spawned: { espresso: false, guitar: false, dumbbells: false, pizza: false },
    pizzaSlices: 0,
  };

  robot: RobotState = {
    angle: 0.4,
    x: 4.5,
    y: 2.75,
    z: 2.2,
    boredom: 22,
    autoMeddle: true,
    aiDirector: true,
    thinking: false,
    beamTimer: 0,
    beamTarget: [0, 0.8, 0],
    beamColor: 0x22d3ee,
  };

  llmConfig: LlmConfig = loadLlmConfig();
  lastBrain: BrainCandidate[] = [];
  lastChosen: RoutineId = 'cookMeal';
  chat: ChatMessage[] = [];
  feed: FeedPost[] = [];
  robotLog: { time: string; msg: string; source?: string }[] = [];
  eventMemory: string[] = [];

  private queue: ActionStep[] = [];
  private current: ActionStep | null = null;
  private chatBias: { id: RoutineId; expires: number } | null = null;
  private chatTickAccum = 0;
  private callSessionId = 0;

  constructor() {
    this.addChat({ user: '🤖 WATCHER-09', text: 'Observation started. Monitoring resident...', isSystem: true });
    this.postToFeed('Just moved in! Why is a drone hovering outside my window? 🤖', '#day1');
    this.remember('Moved into the apartment; noticed WATCHER-09 hovering outside.');
    this.decideNext();
  }

  updateLlmConfig(patch: Partial<LlmConfig>) {
    this.llmConfig = { ...this.llmConfig, ...patch };
    saveLlmConfig(this.llmConfig);
  }

  formatClock(): string {
    const m = Math.floor(this.hour * 60);
    const h24 = Math.floor(m / 60) % 24;
    const mm = m % 60;
    return `${String(h24 % 12 || 12).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${h24 >= 12 ? 'PM' : 'AM'}`;
  }

  remember(event: string) {
    this.eventMemory.unshift(`[Day ${this.day} ${this.formatClock()}] ${event}`);
    if (this.eventMemory.length > 10) this.eventMemory.pop();
  }

  getSnapshot(): SimSnapshot {
    return {
      day: this.day,
      clock: this.formatClock(),
      hour: Number(this.hour.toFixed(2)),
      name: this.name,
      label: this.label,
      traits: { ...this.traits },
      needs: {
        hunger: Math.round(this.needs.hunger),
        energy: Math.round(this.needs.energy),
        fun: Math.round(this.needs.fun),
        social: Math.round(this.needs.social),
      },
      currentStatus: this.human.status,
      currentAnim: this.human.anim,
      followers: this.followers,
      world: {
        dirtyDishes: this.world.dirtyDishes,
        wifiOutTimer: Number(this.world.wifiOutTimer.toFixed(1)),
        stormTimer: Number(this.world.stormTimer.toFixed(1)),
        liveStreaming: this.world.liveStreaming,
        viewers: this.world.viewers,
        spawned: { ...this.world.spawned },
        pizzaSlices: this.world.pizzaSlices,
      },
      recentEvents: this.eventMemory.slice(0, 6),
    };
  }

  addChat(msg: ChatMessage) {
    this.chat.push(msg);
    if (this.chat.length > 26) this.chat.shift();
  }

  postToFeed(text: string, tag: string) {
    const { post, newFollowers } = createFeedPost(this.name, this.formatClock(), text, tag, this.traits.clout);
    this.followers += newFollowers;
    if (post.viral) {
      this.needs.social = Math.min(100, this.needs.social + 22);
      this.needs.fun = Math.min(100, this.needs.fun + 14);
      this.addChat({ user: 'SYSTEM', text: `🔥 ${this.name}'s post went VIRAL (+${newFollowers} followers!)`, isSystem: true });
      this.remember(`SimFeed post went viral (+${newFollowers} followers): "${text.slice(0, 48)}"`);
    }
    this.feed.unshift(post);
    if (this.feed.length > 12) this.feed.pop();
  }

  private logRobot(msg: string, source?: string) {
    this.robotLog.unshift({ time: this.formatClock(), msg, source });
    if (this.robotLog.length > 12) this.robotLog.pop();
  }

  private fireBeam(target: [number, number, number], color: number, msg: string, source?: string) {
    this.robot.beamTarget = target;
    this.robot.beamColor = color;
    this.robot.beamTimer = 1.6;
    this.robot.boredom = Math.max(0, this.robot.boredom - 65);
    this.logRobot(msg, source);
  }

  private applyNudge(nudge: RoutineId | null | undefined, sourceLabel?: string) {
    if (!nudge) return;
    if (nudge === 'playGuitar') this.world.spawned.guitar = true;
    if (nudge === 'brewCoffee') this.world.spawned.espresso = true;
    if (nudge === 'workout') this.world.spawned.dumbbells = true;
    if (nudge === 'eatPizza' && (!this.world.spawned.pizza || this.world.pizzaSlices <= 0)) {
      this.world.spawned.pizza = true;
      this.world.pizzaSlices = 2;
    }
    this.chatBias = { id: nudge, expires: 5 };
    if (sourceLabel) {
      this.addChat({ user: 'SYSTEM', text: `🎯 ${sourceLabel} nudged ${this.name} → ${nudge}`, isSystem: true });
    }
  }

  async triggerWatcherAI() {
    if (this.robot.thinking || this.human.sleeping || this.world.activeCall?.mode === 'live_user') return;
    this.robot.thinking = true;
    this.logRobot('Scanning resident state & planning next intervention...');

    try {
      const decision = await requestWatcherDecision(this.getSnapshot(), this.llmConfig);
      this.robot.thinking = false;

      if (decision.fallbackError) {
        this.logRobot(`Fallback used (${decision.fallbackError.slice(0, 60)})`, 'fallback');
      }
      this.logRobot(decision.reason, decision.source);

      if (decision.action === 'spawn_item') {
        this.robotSpawnItem(decision.item, decision.announcement, decision.source);
      } else if (decision.action === 'ring_phone') {
        const callerName = decision.caller || 'Best Friend';
        this.robotRingPhone(
          { name: callerName, lines: [decision.callReason || '"Hey, got a second?"'] },
          decision.callReason,
          decision.announcement,
          decision.source
        );
      } else if (decision.action === 'cut_wifi') {
        if (this.world.wifiOutTimer <= 0) {
          this.robotCutWifi(decision.announcement, decision.source);
        } else {
          this.robotTriggerStorm(decision.announcement, decision.source);
        }
      } else if (decision.action === 'trigger_storm') {
        this.robotTriggerStorm(decision.announcement, decision.source);
      } else {
        this.robot.boredom = Math.max(0, this.robot.boredom - 35);
        this.addChat({ user: '🤖 WATCHER-09', text: decision.announcement || 'Observing quietly...', isSystem: true });
      }
    } catch {
      this.robot.thinking = false;
      this.robot.boredom = Math.max(0, this.robot.boredom - 30);
    }
  }

  robotSpawnItem(forcedItem?: SpawnableKey, announcement?: string, source?: string) {
    const keys = Object.keys(SPAWNABLE_META) as SpawnableKey[];
    const missing = keys.filter((k) => !this.world.spawned[k]);
    const pick = forcedItem ?? (missing.length > 0 ? missing[Math.floor(Math.random() * missing.length)] : 'pizza');
    this.world.spawned[pick] = true;
    if (pick === 'pizza') this.world.pizzaSlices = 4;
    const item = SPAWNABLE_META[pick];
    this.fireBeam(item.pos, 0x22d3ee, `Beamed ${item.name} into apartment!`, source);
    this.addChat({ user: '🤖 WATCHER-09', text: announcement || `Dropped ${item.name} in the room.`, isSystem: true });
    this.postToFeed(`Did a glowing drone just drop ${item.name} in my apartment?? 😳`, '#weird');
    this.remember(`WATCHER-09 beamed ${item.name} into the apartment.`);
  }

  robotCutWifi(announcement?: string, source?: string) {
    this.world.wifiOutTimer = 3.2;
    this.fireBeam([2.85, 1.15, 1.6], 0xf97316, 'Cut the apartment Wi-Fi for 3 hours!', source);
    this.remember('WATCHER-09 cut the apartment Wi-Fi for 3 hours.');
    if (this.world.liveStreaming) {
      this.world.liveStreaming = false;
      this.world.viewers = 0;
      this.needs.fun = Math.max(0, this.needs.fun - 18);
      this.addChat({ user: 'SYSTEM', text: '⚠️ STREAM DISCONNECTED — Wi-Fi dropped!', isSystem: true });
      this.postToFeed('My Wi-Fi just died mid-stream I am losing it 😤', '#offline');
      this.interrupt('NOOO my Wi-Fi died!! 📡');
    } else {
      this.addChat({ user: '🤖 WATCHER-09', text: announcement || 'Disabled Wi-Fi. Go cook or touch grass.', isSystem: true });
    }
  }

  robotTriggerStorm(announcement?: string, source?: string) {
    this.world.stormTimer = 3.0;
    this.fireBeam([-0.35, 1.75, -3.2], 0x818cf8, 'Summoned a sudden thunderstorm!', source);
    this.addChat({ user: '🤖 WATCHER-09', text: announcement || 'Weather override: thunderstorm activated ⛈️', isSystem: true });
    this.remember('A sudden thunderstorm rolled in outside.');
  }

  robotRingPhone(customCaller?: CallerProfile, callReason?: string, announcement?: string, source?: string) {
    if (this.human.sleeping) return;
    const c = customCaller ?? CALLERS[Math.floor(Math.random() * CALLERS.length)];
    const fallbackLine = c.lines[Math.floor(Math.random() * c.lines.length)];
    this.fireBeam([this.human.x, 1.4, this.human.z], 0x34d399, `Routed incoming call from ${c.name}!`, source);
    if (announcement) {
      this.addChat({ user: '🤖 WATCHER-09', text: announcement, isSystem: true });
    }
    this.startAiPhoneCall(c.name, fallbackLine, callReason, true);
  }

  private startAiPhoneCall(callerName: string, fallbackLine: string, callReason?: string, interruptNow = true) {
    const sessionId = ++this.callSessionId;
    const snapshot = this.getSnapshot();

    const buildQueue = (
      turns: { speaker: string; text: string }[],
      nudge: RoutineId | null,
      moodDelta: number,
      feedPost: string | null,
      scriptSource: string
    ) => {
      const steps: ActionStep[] = [];
      const spots = [SPOTS.paceA, SPOTS.paceB, SPOTS.paceA];

      turns.forEach((turn, idx) => {
        const isFirst = idx === 0;
        const caption = `${turn.speaker}: ${turn.text}`;
        const onStart = () => {
          this.human.holding = 'phone';
          if (this.world.activeCall) {
            this.world.activeCall.line = turn.text;
            this.world.activeCall.source = scriptSource;
            this.world.activeCall.transcript.push(turn);
          }
          speakPhoneLine(turn.text, this.llmConfig.voiceEnabled, turn.speaker === this.name);
        };

        if (isFirst || idx === turns.length - 1) {
          steps.push({
            type: 'do',
            anim: 'phone',
            dur: 0.72,
            thought: caption.slice(0, 56),
            status: `On phone with ${callerName}`,
            onStart,
            onTick: (dt) => {
              this.needs.social = Math.min(100, this.needs.social + dt * 26);
            },
            onEnd:
              idx === turns.length - 1
                ? () => {
                    this.human.holding = null;
                    this.world.activeCall = null;
                    this.needs.fun = Math.max(0, Math.min(100, this.needs.fun + moodDelta * 0.4));
                    this.needs.social = Math.max(0, Math.min(100, this.needs.social + Math.max(4, moodDelta)));
                    this.addChat({ user: 'SYSTEM', text: `📞 Finished call with ${callerName}`, isSystem: true });
                    this.remember(`Had a phone call with ${callerName}: "${turns[0]?.text.slice(0, 48) || fallbackLine}"`);
                    if (feedPost) this.postToFeed(feedPost, '#phonecall');
                    this.applyNudge(nudge, `📞 ${callerName}`);
                  }
                : undefined,
          });
        } else {
          steps.push({
            type: 'walk',
            to: spots[idx % spots.length],
            thought: caption.slice(0, 56),
            status: `Pacing on phone with ${callerName}`,
            onStart,
            onTick: (dt) => {
              this.needs.social = Math.min(100, this.needs.social + dt * 26);
            },
          });
        }
      });

      return steps;
    };

    const kickOff = () => {
      this.human.holding = 'phone';
      this.world.activeCall = {
        name: callerName,
        line: 'Ringing...',
        mode: 'ai_script',
        transcript: [],
        waitingReply: true,
      };
      this.queue = [
        {
          type: 'do',
          anim: 'phone',
          dur: 0.45,
          thought: `Answering ${callerName}... 📞`,
          status: `Picking up call from ${callerName}`,
          onStart: () => {
            this.human.holding = 'phone';
          },
        },
        ...buildQueue(
          [
            { speaker: callerName, text: fallbackLine },
            { speaker: this.name, text: 'Wait seriously?! Alright talk soon!' },
          ],
          null,
          12,
          null,
          'default'
        ),
      ];
    };

    if (interruptNow) {
      this.interrupt(`Phone ringing (${callerName})! 📞`, kickOff);
    } else {
      kickOff();
    }

    // Fetch dynamic AI dialogue asynchronously and splice it into the live call
    void requestPhoneScript(snapshot, callerName, callReason, this.llmConfig).then((script) => {
      if (sessionId !== this.callSessionId || !this.world.activeCall || this.world.activeCall.mode !== 'ai_script') {
        return;
      }
      this.world.activeCall.waitingReply = false;
      this.world.activeCall.source = script.source;
      const newSteps = buildQueue(script.turns, script.nudge, script.moodDelta, script.feedPost, script.source);
      // Replace upcoming fallback turns with AI turns while preserving current answering animation
      if (this.world.activeCall.transcript.length === 0) {
        this.queue = newSteps;
      }
    });
  }

  startUserPhoneCall(openingMessage?: string) {
    const sessionId = ++this.callSessionId;
    const greeting =
      this.traits.laziness > 70
        ? `Yo? Who is this... I was literally just chilling.`
        : this.traits.clout > 70
          ? `Yooo what's up?! Hold on, you're live on speakerphone!`
          : `Hey! What's up? Just hanging out in the apartment.`;

    this.interrupt('Phone ringing (You)! 📞', () => {
      this.human.holding = 'phone';
      this.world.activeCall = {
        name: 'You',
        line: greeting,
        mode: 'live_user',
        transcript: [{ speaker: this.name, text: greeting }],
        waitingReply: false,
      };
      this.addChat({ user: 'SYSTEM', text: `📞 You called ${this.name}! Use the Phone Call panel to talk live.`, isSystem: true });
      this.remember('Picked up a live phone call from a viewer.');
      speakPhoneLine(greeting, this.llmConfig.voiceEnabled, true);
      this.enqueueLiveCallPaceLoop();
    });

    if (openingMessage && openingMessage.trim() && sessionId === this.callSessionId) {
      void this.sendPhoneReply(openingMessage.trim());
    }
  }

  private enqueueLiveCallPaceLoop() {
    this.queue = [
      {
        type: 'walk',
        to: SPOTS.paceA,
        thought: this.world.activeCall?.line.slice(0, 52) || 'On live call 📞',
        status: 'On live phone call with You',
        onStart: () => {
          this.human.holding = 'phone';
        },
        onTick: (dt) => {
          this.needs.social = Math.min(100, this.needs.social + dt * 10);
        },
      },
      {
        type: 'do',
        anim: 'phone',
        dur: 1.4,
        thought: this.world.activeCall?.line.slice(0, 52) || 'Listening... 📞',
        status: 'Talking on phone with You',
        onStart: () => {
          this.human.holding = 'phone';
        },
      },
      {
        type: 'walk',
        to: SPOTS.paceB,
        thought: this.world.activeCall?.line.slice(0, 52) || 'Pacing on call 📞',
        status: 'Pacing on live phone call',
        onStart: () => {
          this.human.holding = 'phone';
        },
        onEnd: () => {
          if (this.world.activeCall?.mode === 'live_user') {
            this.enqueueLiveCallPaceLoop();
          }
        },
      },
    ];
  }

  async sendPhoneReply(userText: string) {
    const clean = userText.trim();
    if (!clean) return;
    if (!this.world.activeCall || this.world.activeCall.mode !== 'live_user') {
      this.startUserPhoneCall(clean);
      return;
    }
    if (this.world.activeCall.waitingReply) return;

    const sessionId = this.callSessionId;
    const call = this.world.activeCall;
    call.transcript.push({ speaker: 'You', text: clean, isUser: true });
    call.waitingReply = true;
    this.human.thought = 'Listening... 📞';

    const res = await requestPhoneTurn(
      this.getSnapshot(),
      'You',
      call.transcript,
      clean,
      this.llmConfig
    );

    if (sessionId !== this.callSessionId || !this.world.activeCall || this.world.activeCall.mode !== 'live_user') {
      return;
    }

    this.world.activeCall.waitingReply = false;
    this.world.activeCall.source = res.source;
    this.world.activeCall.line = res.reply;
    this.world.activeCall.transcript.push({ speaker: this.name, text: res.reply });
    this.human.thought = res.thought || res.reply.slice(0, 44);
    this.needs.social = Math.max(0, Math.min(100, this.needs.social + res.socialDelta));
    speakPhoneLine(res.reply, this.llmConfig.voiceEnabled, true);

    if (res.nudge) {
      this.applyNudge(res.nudge, '📞 Phone call');
    }

    if (res.endCall) {
      this.remember(`Finished live call with You: "${clean.slice(0, 42)}"`);
      window.setTimeout(() => {
        if (sessionId === this.callSessionId && this.world.activeCall?.mode === 'live_user') {
          this.hangUpPhoneCall();
        }
      }, 1200);
    }
  }

  hangUpPhoneCall() {
    if (!this.world.activeCall) return;
    const who = this.world.activeCall.name;
    this.callSessionId++;
    this.world.activeCall = null;
    this.human.holding = null;
    this.addChat({ user: 'SYSTEM', text: `📞 Call with ${who} ended.`, isSystem: true });
    this.remember(`Hung up phone call with ${who}.`);
    this.queue = [];
    this.current = null;
    this.decideNext();
  }

  sendViewerChat(text: string) {
    this.addChat({ user: 'You', text, isUser: true });
    const parsed = parseViewerCommand(text, this.world.spawned.pizza && this.world.pizzaSlices > 0);
    if (parsed.callViewer) {
      this.startUserPhoneCall(text);
      return;
    }
    this.needs.social = Math.min(100, this.needs.social + 10);
    this.human.thought = parsed.reply;
    if (parsed.nudge) {
      this.applyNudge(parsed.nudge);
      this.addChat({ user: 'SYSTEM', text: `💬 ${this.name} read your chat and will do that next!`, isSystem: true });
    }
  }

  applyPreset(preset: HumanPreset) {
    this.name = preset.name;
    this.label = preset.label;
    this.sweaterColor = preset.sweaterColor;
    this.traits = { ...preset.traits };
    this.addChat({ user: 'SYSTEM', text: `✨ New resident: ${preset.name} (${preset.label})`, isSystem: true });
    this.remember(`Switched resident to ${preset.name} (${preset.label}).`);
    this.interrupt(`Hi, I'm ${preset.name}!`);
  }

  interrupt(thought: string, customQueue?: () => void) {
    if (this.human.sleeping) {
      this.human.sleeping = false;
      this.human.x = SPOTS.bedApproach.x;
      this.human.z = SPOTS.bedApproach.z;
    }
    if (this.human.seated) {
      this.human.seated = false;
      this.human.couchNap = false;
      this.human.x = 0.45;
      this.human.z = 1.15;
    }
    this.world.fridgeOpen = false;
    this.world.stoveOn = false;
    this.world.tvOn = false;
    this.world.pcMode = 'off';
    this.world.bowlOnTable = false;
    this.world.washing = false;
    this.world.liveStreaming = false;
    this.world.activeCall = null;
    this.human.holding = null;
    this.human.thought = thought;
    this.queue = [];
    this.current = null;
    if (customQueue) customQueue();
    else this.decideNext();
  }

  private decideNext() {
    const biasId = this.chatBias && this.chatBias.expires > 0 ? this.chatBias.id : undefined;
    const res = evaluateBrain(this.needs, this.traits, this.world, this.hour, biasId);
    this.lastBrain = res.candidates;
    this.lastChosen = res.chosenId;
    if (this.chatBias && this.chatBias.id === res.chosenId) this.chatBias = null;
    this.enqueueRoutine(res.chosenId, res.wakeTarget);
  }

  private enqueueRoutine(id: RoutineId, wakeTarget: number) {
    const L = this.traits.laziness / 100;
    const N = this.traits.neatness / 100;
    const F = this.traits.foodie / 100;
    const C = this.traits.clout / 100;
    const leaveDish = Math.random() < Math.max(0.05, Math.min(0.95, L * 0.85 - N * 0.5 + 0.15));

    if (id === 'cookMeal') {
      const meal = this.hour < 11 ? 'breakfast' : this.hour < 16 ? 'lunch' : 'dinner';
      const streamCooking = this.world.wifiOutTimer <= 0 && Math.random() < C * 0.55;
      this.queue = [
        { type: 'walk', to: SPOTS.fridge, thought: `Making ${meal} 🧊`, status: `Walking to fridge for ${meal}` },
        {
          type: 'do', anim: 'reach', dur: 0.35, thought: 'Grabbing groceries 🥦', status: 'Opening fridge',
          onStart: () => { this.world.fridgeOpen = true; },
          onEnd: () => { this.world.fridgeOpen = false; this.human.holding = 'ingredients'; },
        },
        { type: 'walk', to: SPOTS.stove, thought: streamCooking ? 'Cooking stream! 🎥' : 'Time to cook!', status: 'Heading to stove' },
        {
          type: 'do', anim: 'cook', dur: 1.0 + F * 0.5, thought: `Cooking ${meal} 🍳`, status: `Cooking ${meal}`,
          onStart: () => {
            this.world.stoveOn = true;
            this.human.holding = null;
            if (streamCooking) {
              this.world.liveStreaming = true;
              this.world.viewers = 25 + Math.floor(Math.random() * 60);
              this.addChat({ user: 'SYSTEM', text: `🔴 ${this.name} started a cooking stream!`, isSystem: true });
            }
          },
          onTick: (dt) => { if (streamCooking) this.needs.social = Math.min(100, this.needs.social + dt * 14); },
          onEnd: () => {
            this.world.stoveOn = false;
            this.world.liveStreaming = false;
            this.world.viewers = 0;
            this.human.holding = 'bowl';
            this.world.foodFill = 1;
            if (Math.random() < 0.45 + C * 0.35) this.postToFeed(`Cooked ${meal} from scratch 🍳✨`, '#homecooked');
          },
        },
        { type: 'walk', to: SPOTS.chairApproach, thought: 'Dinner is ready 🍜', status: 'Walking to table' },
        {
          type: 'moveSeat', seat: SPOTS.chairSeat, dur: 0.22, anim: 'eat', thought: 'Sitting down', status: 'Sitting at table',
          onStart: () => { this.human.seated = true; this.human.holding = null; this.world.bowlOnTable = true; },
        },
        {
          type: 'do', anim: 'eat', dur: 1.35 + F * 0.35, thought: `Eating ${meal} 😋`, status: `Eating ${meal}`,
          onTick: (dt) => {
            this.needs.hunger = Math.min(100, this.needs.hunger + dt * 42);
            this.needs.fun = Math.min(100, this.needs.fun + dt * (5 + F * 10));
            this.world.foodFill = Math.max(0.05, this.world.foodFill - dt / (1.35 + F * 0.35));
          },
        },
        {
          type: 'moveSeat', seat: SPOTS.chairApproach, dur: 0.22, anim: 'idle',
          thought: leaveDish ? 'Dishes later 😅' : 'Washing up',
          status: 'Standing up',
          onEnd: () => {
            this.human.seated = false;
            this.world.bowlOnTable = false;
            if (leaveDish) this.world.dirtyDishes = Math.min(5, this.world.dirtyDishes + 1);
            else this.human.holding = 'emptyBowl';
          },
        },
      ];
      if (!leaveDish) {
        this.queue.push(
          { type: 'walk', to: SPOTS.sink, thought: 'Washing dish 🫧', status: 'Walking to sink' },
          {
            type: 'do', anim: 'wash', dur: 0.6, thought: 'Scrubbing clean 🫧', status: 'Washing dishes',
            onStart: () => { this.world.washing = true; this.human.holding = null; },
            onEnd: () => { this.world.washing = false; },
          }
        );
      }
      return;
    }

    if (id === 'eatPizza') {
      this.queue = [
        { type: 'walk', to: SPOTS.chairApproach, thought: 'FREE PIZZA?! 🍕', status: 'Heading to mystery pizza' },
        {
          type: 'moveSeat', seat: SPOTS.chairSeat, dur: 0.2, anim: 'eat', thought: 'Robot pizza slaps 🍕', status: 'Eating mystery pizza',
          onStart: () => { this.human.seated = true; },
        },
        {
          type: 'do', anim: 'eat', dur: 1.0, thought: 'Best mystery pizza 🍕', status: 'Eating pizza slices',
          onTick: (dt) => { this.needs.hunger = Math.min(100, this.needs.hunger + dt * 55); this.needs.fun = Math.min(100, this.needs.fun + dt * 16); },
          onEnd: () => {
            this.world.pizzaSlices = Math.max(0, this.world.pizzaSlices - 2);
            if (this.world.pizzaSlices <= 0) this.world.spawned.pizza = false;
          },
        },
        {
          type: 'moveSeat', seat: SPOTS.chairApproach, dur: 0.2, anim: 'idle', thought: 'So good', status: 'Standing up',
          onEnd: () => { this.human.seated = false; },
        },
      ];
      return;
    }

    if (id === 'liveStream') {
      this.queue = [
        { type: 'walk', to: SPOTS.deskApproach, thought: 'Going LIVE! 🔴🎥', status: 'Heading to desk to stream' },
        {
          type: 'moveSeat', seat: SPOTS.deskSeat, dur: 0.22, anim: 'type', thought: 'Yo chat!! 🎥', status: 'Live streaming',
          onStart: () => {
            this.human.seated = true;
            this.world.pcMode = 'stream';
            this.world.liveStreaming = true;
            this.world.viewers = 18 + Math.floor(this.followers * 0.22 + Math.random() * 45);
            this.addChat({ user: 'SYSTEM', text: `🔴 ${this.name} is LIVE! (${this.world.viewers} watching)`, isSystem: true });
          },
        },
        {
          type: 'do', anim: 'type', dur: 1.8 + C * 1.2, thought: 'Chatting with viewers 🎥', status: 'Live streaming at desk',
          onTick: (dt) => {
            this.needs.social = Math.min(100, this.needs.social + dt * 28);
            this.needs.fun = Math.min(100, this.needs.fun + dt * 18);
            this.needs.energy = Math.max(0, this.needs.energy - dt * 3);
            this.robot.boredom = Math.max(0, this.robot.boredom - dt * 6);
          },
          onEnd: () => {
            const peak = this.world.viewers;
            this.world.liveStreaming = false;
            this.world.viewers = 0;
            this.world.pcMode = 'off';
            this.addChat({ user: 'SYSTEM', text: `Stream ended (peaked at ${peak} viewers)`, isSystem: true });
            this.postToFeed(`Thanks for hanging out on stream! Peaked at ${peak} viewers 🎥💜`, '#livestream');
            this.remember(`Wrapped up a livestream peaking at ${peak} viewers.`);
          },
        },
        {
          type: 'moveSeat', seat: SPOTS.deskApproach, dur: 0.2, anim: 'idle', thought: 'Great stream!', status: 'Standing up',
          onEnd: () => { this.human.seated = false; },
        },
      ];
      return;
    }

    if (id === 'callFriend') {
      const c = CALLERS[Math.floor(Math.random() * 2)];
      const line = c.lines[Math.floor(Math.random() * c.lines.length)];
      this.startAiPhoneCall(c.name, line, `${this.name} spontaneously called ${c.name} to catch up`, false);
      return;
    }

    if (id === 'brewCoffee') {
      this.queue = [
        { type: 'walk', to: SPOTS.espresso, thought: 'Need espresso ☕', status: 'Walking to espresso machine' },
        {
          type: 'do', anim: 'reach', dur: 0.65, thought: 'Brewing double shot ☕', status: 'Pulling espresso shot',
          onEnd: () => {
            this.needs.energy = Math.min(100, this.needs.energy + 34);
            this.human.caffeineTimer = 4.0;
            this.postToFeed('Double espresso from the mystery robot machine ☕⚡', '#coffee');
          },
        },
      ];
      return;
    }

    if (id === 'playGuitar') {
      const goLive = this.world.wifiOutTimer <= 0 && Math.random() < C * 0.7;
      this.queue = [
        { type: 'walk', to: SPOTS.guitarSpot, thought: 'Time to jam 🎸', status: 'Picking up guitar' },
        {
          type: 'do', anim: 'guitar', dur: 1.5, thought: goLive ? 'LIVE acoustic set 🎸🔴' : 'Strumming chords 🎸', status: 'Playing guitar',
          onStart: () => {
            this.human.holding = 'guitar';
            if (goLive) {
              this.world.liveStreaming = true;
              this.world.viewers = 45 + Math.floor(Math.random() * 90);
              this.addChat({ user: 'SYSTEM', text: `🔴 ${this.name} went LIVE playing guitar!`, isSystem: true });
            }
          },
          onTick: (dt) => {
            this.needs.fun = Math.min(100, this.needs.fun + dt * 28);
            if (goLive) this.needs.social = Math.min(100, this.needs.social + dt * 20);
          },
          onEnd: () => {
            this.human.holding = null;
            this.world.liveStreaming = false;
            this.world.viewers = 0;
            this.postToFeed('Learned a new riff on the mystery guitar 🎸✨', '#music');
          },
        },
      ];
      return;
    }

    if (id === 'workout') {
      this.queue = [
        { type: 'walk', to: SPOTS.workoutSpot, thought: 'Time to lift 🏋️', status: 'Grabbing dumbbells' },
        {
          type: 'do', anim: 'workout', dur: 1.1, thought: 'Getting a pump 💪', status: 'Working out',
          onStart: () => { this.human.holding = 'dumbbells'; },
          onTick: (dt) => { this.needs.fun = Math.min(100, this.needs.fun + dt * 16); this.needs.energy = Math.max(0, this.needs.energy - dt * 5); },
          onEnd: () => {
            this.human.holding = null;
            this.traits.laziness = Math.max(0, this.traits.laziness - 3);
            this.postToFeed('Quick apartment dumbbell session done 💪🔥', '#fitness');
          },
        },
      ];
      return;
    }

    if (id === 'quickSnack') {
      this.queue = [
        { type: 'walk', to: SPOTS.fridge, thought: 'Quick snack 🥪', status: 'Raiding fridge' },
        {
          type: 'do', anim: 'reach', dur: 0.3, thought: 'Cold leftovers', status: 'Grabbing snack',
          onStart: () => { this.world.fridgeOpen = true; },
          onEnd: () => { this.world.fridgeOpen = false; this.human.holding = 'snack'; },
        },
        { type: 'walk', to: SPOTS.couchApproach, thought: 'Couch + snack', status: 'Walking to couch' },
        {
          type: 'moveSeat', seat: SPOTS.couchSeat, dur: 0.2, anim: 'couchEat', thought: 'Snack + TV 📺', status: 'Snacking on couch',
          onStart: () => { this.human.seated = true; this.world.tvOn = true; },
        },
        {
          type: 'do', anim: 'couchEat', dur: 1.0, thought: 'Munching 🥪📺', status: 'Eating cold snack on couch',
          onTick: (dt) => { this.needs.hunger = Math.min(100, this.needs.hunger + dt * 35); this.needs.fun = Math.min(100, this.needs.fun + dt * 12); },
          onEnd: () => { this.human.holding = null; if (leaveDish) this.world.dirtyDishes = Math.min(5, this.world.dirtyDishes + 1); },
        },
        {
          type: 'moveSeat', seat: SPOTS.couchApproach, dur: 0.2, anim: 'idle', thought: 'Nice', status: 'Getting up',
          onEnd: () => { this.human.seated = false; this.world.tvOn = false; },
        },
      ];
      return;
    }

    if (id === 'watchTV') {
      this.queue = [
        { type: 'walk', to: SPOTS.couchApproach, thought: 'TV time 📺', status: 'Heading to couch' },
        {
          type: 'moveSeat', seat: SPOTS.couchSeat, dur: 0.2, anim: 'couchTV', thought: 'Watching TV 📺', status: 'Lounging on couch',
          onStart: () => { this.human.seated = true; this.world.tvOn = true; },
        },
        {
          type: 'do', anim: 'couchTV', dur: 1.3 + L * 1.2, thought: 'Binging a show 🍿', status: 'Watching TV',
          onTick: (dt) => { this.needs.fun = Math.min(100, this.needs.fun + dt * 20); this.robot.boredom = Math.min(100, this.robot.boredom + dt * 11); },
        },
        {
          type: 'moveSeat', seat: SPOTS.couchApproach, dur: 0.2, anim: 'idle', thought: 'Okay enough TV', status: 'Standing up',
          onEnd: () => { this.human.seated = false; this.world.tvOn = false; },
        },
      ];
      return;
    }

    if (id === 'workDesk') {
      this.queue = [
        { type: 'walk', to: SPOTS.deskApproach, thought: 'Work mode 💻', status: 'Walking to desk' },
        {
          type: 'moveSeat', seat: SPOTS.deskSeat, dur: 0.2, anim: 'type', thought: 'Focusing 💻', status: 'Working at PC',
          onStart: () => { this.human.seated = true; this.world.pcMode = 'work'; },
        },
        {
          type: 'do', anim: 'type', dur: 1.6 + (1 - L) * 1.1, thought: 'Typing away 💻', status: 'Working at computer',
          onTick: (dt) => { this.needs.fun = Math.max(0, this.needs.fun - dt * 4.5); this.needs.energy = Math.max(0, this.needs.energy - dt * 3.5); },
        },
        {
          type: 'moveSeat', seat: SPOTS.deskApproach, dur: 0.2, anim: 'idle', thought: 'Break time', status: 'Standing up',
          onEnd: () => { this.human.seated = false; this.world.pcMode = 'off'; },
        },
      ];
      return;
    }

    if (id === 'washDishes') {
      const cnt = this.world.dirtyDishes;
      this.queue = [
        { type: 'walk', to: SPOTS.sink, thought: 'Cleaning mess 🫧', status: 'Walking to sink' },
        {
          type: 'do', anim: 'wash', dur: 0.5 + cnt * 0.28, thought: `Washing ${cnt} dishes 🫧`, status: 'Washing dishes',
          onStart: () => { this.world.washing = true; },
          onEnd: () => { this.world.washing = false; this.world.dirtyDishes = 0; },
        },
      ];
      return;
    }

    if (id === 'couchNap') {
      this.queue = [
        { type: 'walk', to: SPOTS.couchApproach, thought: 'Power nap 😴', status: 'Heading to couch for nap' },
        {
          type: 'moveSeat', seat: SPOTS.couchSeat, dur: 0.2, anim: 'couchNap', thought: 'Snoozing 💤', status: 'Napping on couch',
          onStart: () => { this.human.seated = true; this.human.couchNap = true; },
        },
        {
          type: 'do', anim: 'couchNap', dur: 1.6 + L, thought: 'Couch nap 💤', status: 'Napping',
          onTick: (dt) => { this.needs.energy = Math.min(100, this.needs.energy + dt * 15); this.robot.boredom = Math.min(100, this.robot.boredom + dt * 12); },
        },
        {
          type: 'moveSeat', seat: SPOTS.couchApproach, dur: 0.2, anim: 'idle', thought: 'Yawn...', status: 'Waking up',
          onEnd: () => { this.human.seated = false; this.human.couchNap = false; },
        },
      ];
      return;
    }

    if (id === 'sleepBed') {
      this.queue = [
        { type: 'walk', to: SPOTS.bedApproach, thought: 'Bedtime 🌙', status: 'Walking to bed' },
        {
          type: 'sleep', dur: 7.2 + L * 1.4, wakeTarget, thought: 'Sleeping 💤', status: 'Sleeping in bed',
          onTick: (dt) => { this.needs.energy = Math.min(100, this.needs.energy + dt * 14); this.robot.boredom = Math.min(100, this.robot.boredom + dt * 5); },
        },
      ];
      return;
    }

    this.queue = [
      { type: 'walk', to: SPOTS.windowSpot, thought: 'Wait... is that a robot?! 🤖', status: 'Looking out window' },
      {
        type: 'do', anim: 'idle', dur: 1.1, thought: 'Watching outside 🪟', status: 'Staring out window',
        onTick: (dt) => { this.needs.fun = Math.min(100, this.needs.fun + dt * 7); },
      },
    ];
  }

  private startNext() {
    if (this.queue.length === 0) this.decideNext();
    const act = this.queue.shift()!;
    this.current = act;
    act.elapsed = 0;
    this.human.thought = act.thought;
    this.human.status = act.status;
    if (act.type === 'walk' && act.to) {
      act.path = findPath(this.human.x, this.human.z, act.to.x, act.to.z);
      this.human.anim = this.world.activeCall ? 'phoneWalk' : 'walk';
    } else if ((act.type === 'do' || act.type === 'moveSeat') && act.anim) {
      this.human.anim = act.anim;
    } else if (act.type === 'sleep') {
      this.human.sleeping = true;
      this.human.anim = 'sleep';
    }
    act.onStart?.();
  }

  step(simHours: number, realDt: number) {
    this.hour += simHours;
    if (this.hour >= 24) {
      this.hour -= 24;
      this.day += 1;
    }

    this.needs.hunger = Math.max(0, this.needs.hunger - simHours * (this.human.sleeping ? 1.6 : 4.0));
    if (!this.human.sleeping && !this.human.couchNap) this.needs.energy = Math.max(0, this.needs.energy - simHours * 4.0);
    this.needs.fun = Math.max(0, this.needs.fun - simHours * (2.2 + this.world.dirtyDishes * (this.traits.neatness / 100) * 1.8));
    this.needs.social = Math.max(0, this.needs.social - simHours * (1.8 + (this.traits.clout / 100) * 2.2));
    if (this.human.caffeineTimer > 0) this.human.caffeineTimer = Math.max(0, this.human.caffeineTimer - simHours);
    if (this.world.wifiOutTimer > 0) this.world.wifiOutTimer = Math.max(0, this.world.wifiOutTimer - simHours);
    if (this.world.stormTimer > 0) this.world.stormTimer = Math.max(0, this.world.stormTimer - simHours);
    if (this.chatBias) this.chatBias.expires -= simHours;

    // Watcher Robot orbit & autonomous meddling
    this.robot.angle += realDt * 0.55;
    this.robot.x = Math.cos(this.robot.angle) * 4.55;
    this.robot.z = Math.sin(this.robot.angle) * 4.55;
    this.robot.y = 2.75 + Math.sin(this.robot.angle * 3.1) * 0.25;
    if (this.robot.beamTimer > 0) this.robot.beamTimer = Math.max(0, this.robot.beamTimer - realDt);
    this.robot.boredom = Math.min(100, this.robot.boredom + simHours * 7.5);

    if (
      this.robot.autoMeddle &&
      this.robot.boredom >= 100 &&
      !this.human.sleeping &&
      !this.robot.thinking &&
      this.world.activeCall?.mode !== 'live_user'
    ) {
      if (this.robot.aiDirector) {
        void this.triggerWatcherAI();
      } else {
        const roll = Math.random();
        if (roll < 0.42) this.robotSpawnItem();
        else if (roll < 0.70) this.robotRingPhone();
        else if (roll < 0.86 && this.world.wifiOutTimer <= 0) this.robotCutWifi();
        else this.robotTriggerStorm();
      }
    }

    // Reactive live stream chat
    if (this.world.liveStreaming) {
      this.chatTickAccum += simHours;
      this.world.viewers = Math.max(8, Math.round(this.world.viewers + (Math.random() - 0.43) * 12));
      if (this.chatTickAccum >= 0.35) {
        this.chatTickAccum = 0;
        this.addChat(pickBotChatLine(this.human.anim, this.world, this.hour));
      }
    }

    const walkMult = this.human.caffeineTimer > 0 ? 1.45 : 1.0;
    this.human.animTime += simHours * 3.4 * walkMult;

    if (!this.current) this.startNext();
    const act = this.current!;

    if (act.type === 'walk' && act.path && act.to) {
      let rem = 6.8 * walkMult * simHours;
      act.onTick?.(simHours);
      while (rem > 0 && act.path.length > 0) {
        const [wx, wz] = act.path[0];
        const dx = wx - this.human.x;
        const dz = wz - this.human.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.001) this.human.yaw = lerpAngle(this.human.yaw, Math.atan2(dx, dz), Math.min(1, simHours * 16));
        if (d <= rem) {
          this.human.x = wx;
          this.human.z = wz;
          rem -= d;
          act.path.shift();
        } else {
          this.human.x += (dx / d) * rem;
          this.human.z += (dz / d) * rem;
          rem = 0;
        }
      }
      if (act.path.length === 0) {
        this.human.yaw = act.to.yaw;
        act.onEnd?.();
        this.current = null;
      }
    } else if (act.type === 'moveSeat' && act.seat && act.dur) {
      act.elapsed = (act.elapsed ?? 0) + simHours;
      const p = Math.min(1, act.elapsed / act.dur);
      this.human.x += (act.seat.x - this.human.x) * Math.min(1, p * 0.5 + 0.3);
      this.human.z += (act.seat.z - this.human.z) * Math.min(1, p * 0.5 + 0.3);
      this.human.yaw = lerpAngle(this.human.yaw, act.seat.yaw, 0.45);
      if (act.elapsed >= act.dur) {
        this.human.x = act.seat.x;
        this.human.z = act.seat.z;
        this.human.yaw = act.seat.yaw;
        act.onEnd?.();
        this.current = null;
      }
    } else if (act.type === 'sleep' && act.dur) {
      act.elapsed = (act.elapsed ?? 0) + simHours;
      this.human.x = SPOTS.bedSleep.x;
      this.human.z = SPOTS.bedSleep.z;
      this.human.yaw = SPOTS.bedSleep.yaw;
      act.onTick?.(simHours);
      if ((act.wakeTarget !== undefined && Math.abs(this.hour - act.wakeTarget) < 0.6 && act.elapsed > 3.5) || act.elapsed >= act.dur || this.needs.energy >= 99) {
        this.human.sleeping = false;
        this.human.x = SPOTS.bedApproach.x;
        this.human.z = SPOTS.bedApproach.z;
        this.current = null;
      }
    } else if (act.type === 'do' && act.dur) {
      act.elapsed = (act.elapsed ?? 0) + simHours;
      act.onTick?.(simHours);
      if (act.elapsed >= act.dur) {
        act.onEnd?.();
        this.current = null;
      }
    }
  }
}
