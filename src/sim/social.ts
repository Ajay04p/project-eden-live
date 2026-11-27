import type { AnimState, ChatMessage, FeedPost, RoutineId, SpawnableKey, WorldFlags } from './types';

export interface CallerProfile {
  name: string;
  lines: string[];
}

export const CALLERS: CallerProfile[] = [
  { name: 'Mom', lines: ['"Are you eating real food?"', '"Wash your dishes!"', '"When are you visiting?"'] },
  { name: 'Best Friend', lines: ['"Bro are you live rn??"', '"Did you see that drone outside?!"', '"Tacos tonight?"'] },
  { name: 'Boss', lines: ['"Quick sync on tomorrow\'s deck"', '"Why is your Slack away?"', '"Need that report by 5"'] },
  { name: 'Unknown #', lines: ['"*robotic static* ...hello..."', '"Check your dining table"', '"We\'re watching the stream"'] },
];

export const SPAWNABLE_META: Record<SpawnableKey, { name: string; pos: [number, number, number] }> = {
  espresso:  { name: '☕ Espresso Machine', pos: [-2.85, 0.96, -0.25] },
  guitar:    { name: '🎸 Acoustic Guitar',  pos: [ 0.55, 0.45, -2.95] },
  dumbbells: { name: '🏋️ Dumbbells',        pos: [ 1.15, 0.10,  0.45] },
  pizza:     { name: '🍕 Mystery Pizza',    pos: [-0.62, 0.85, -0.65] },
};

const BOT_USERS = ['@pixelcat', '@noodleking', '@cleanfreak99', '@nightowl_tv', '@truman_fan', '@cozyvibes', '@chef_irl'];

export function pickBotChatLine(anim: AnimState, world: WorldFlags, hour: number): ChatMessage {
  const user = BOT_USERS[Math.floor(Math.random() * BOT_USERS.length)];
  const pool: string[] = [];

  if (world.dirtyDishes >= 2) pool.push(`bro wash those ${world.dirtyDishes} dishes 💀`, 'the dishes are multiplying 😭');
  if (anim === 'cook') pool.push('LET HIM COOK 🔥', 'what recipe is that??', 'looks fire tbh');
  if (anim === 'guitar') pool.push('WAIT THIS ACTUALLY SLAPS 🎸', 'play Wonderwall!!', 'drop the album 🔥');
  if (anim === 'type') pool.push('W stream', 'is that a drone outside the window?? 🤖', 'chat moving fast');
  if (hour >= 0 && hour < 5) pool.push('why are we all awake at 2am', 'sleep schedule cooked 💀');
  if (world.stormTimer > 0) pool.push('cozy storm vibes ⛈️', 'hope power stays on');
  if (pool.length === 0) pool.push('hello from chat 👋', 'what are we doing next?', 'W vibes today');

  return { user, text: pool[Math.floor(Math.random() * pool.length)] };
}

export function createFeedPost(
  name: string,
  time: string,
  text: string,
  tag: string,
  cloutTrait: number
): { post: FeedPost; newFollowers: number } {
  const viral = Math.random() < 0.14 + (cloutTrait / 100) * 0.14;
  const likes = viral ? Math.floor(450 + Math.random() * 1900) : Math.floor(6 + Math.random() * 85);
  const newFollowers = viral ? Math.floor(40 + Math.random() * 140) : Math.floor(1 + Math.random() * 8);

  return {
    post: { time, handle: `@${name.toLowerCase()}_live`, text, tag, likes, viral },
    newFollowers,
  };
}

export function parseViewerCommand(text: string, hasPizza: boolean): { nudge?: RoutineId; callViewer?: boolean; reply: string } {
  const low = text.toLowerCase();
  if (low.includes('call') || low.includes('phone')) {
    return { callViewer: true, reply: 'Viewer calling me?! 📞' };
  }
  if (low.includes('cook') || low.includes('food') || low.includes('eat') || low.includes('hungry')) {
    return { nudge: hasPizza ? 'eatPizza' : 'cookMeal', reply: 'Chat says eat... okay! 🍳' };
  }
  if (low.includes('dish') || low.includes('clean') || low.includes('wash')) {
    return { nudge: 'washDishes', reply: 'Okay okay I\'ll wash the dishes 😭' };
  }
  if (low.includes('guitar') || low.includes('music')) {
    return { nudge: 'playGuitar', reply: 'Song request from chat! 🎸' };
  }
  if (low.includes('stream') || low.includes('live')) {
    return { nudge: 'liveStream', reply: 'Going live for chat! 🔴' };
  }
  if (low.includes('coffee') || low.includes('espresso')) {
    return { nudge: 'brewCoffee', reply: 'Espresso time ☕' };
  }
  if (low.includes('workout') || low.includes('lift') || low.includes('gym')) {
    return { nudge: 'workout', reply: 'Chat peer-pressuring me to lift 💪' };
  }
  if (low.includes('sleep') || low.includes('bed')) {
    return { nudge: 'sleepBed', reply: 'Fine chat, heading to bed 😴' };
  }
  return { reply: 'Haha saw that in chat 👀' };
}
