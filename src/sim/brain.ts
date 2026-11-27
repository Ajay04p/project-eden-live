import type { BrainCandidate, HumanPreset, Needs, RoutineId, Traits, WorldFlags } from './types';

export const PRESETS: Record<string, HumanPreset> = {
  streamer: {
    name: 'Kai',
    label: 'Chaotic Streamer',
    sweaterColor: 0xa855f7,
    traits: { laziness: 62, neatness: 25, nightOwl: 85, foodie: 48, clout: 95, chaos: 55 },
  },
  couch: {
    name: 'Sam',
    label: 'Couch Potato',
    sweaterColor: 0x6366f1,
    traits: { laziness: 92, neatness: 15, nightOwl: 75, foodie: 35, clout: 40, chaos: 45 },
  },
  chef: {
    name: 'Marco',
    label: 'Home Chef',
    sweaterColor: 0xe07a5f,
    traits: { laziness: 25, neatness: 85, nightOwl: 35, foodie: 96, clout: 65, chaos: 30 },
  },
  hustler: {
    name: 'Maya',
    label: 'Hustler',
    sweaterColor: 0x0ea5e9,
    traits: { laziness: 15, neatness: 82, nightOwl: 25, foodie: 55, clout: 55, chaos: 25 },
  },
};

const NAMES = ['Alex', 'Riley', 'Jordan', 'Nora', 'Leo', 'Tessa', 'Milo', 'Zoe', 'Eli'];
const COLORS = [0xe07a5f, 0x6366f1, 0x10b981, 0x0ea5e9, 0xec4899, 0xf59e0b, 0xa855f7];

export function createRandomPreset(): HumanPreset {
  const rand = () => Math.floor(Math.random() * 101);
  const traits: Traits = {
    laziness: rand(),
    neatness: rand(),
    nightOwl: rand(),
    foodie: rand(),
    clout: rand(),
    chaos: 25 + Math.floor(Math.random() * 65),
  };
  const label =
    traits.clout > 75 ? 'Clout Chaser' :
    traits.laziness > 72 ? 'Slacker' :
    traits.nightOwl > 75 ? 'Night Owl' :
    traits.foodie > 75 ? 'Foodie' : 'Wildcard';

  return {
    name: NAMES[Math.floor(Math.random() * NAMES.length)],
    label,
    sweaterColor: COLORS[Math.floor(Math.random() * COLORS.length)],
    traits,
  };
}

export interface DecisionResult {
  chosenId: RoutineId;
  wakeTarget: number;
  candidates: BrainCandidate[];
}

export function evaluateBrain(
  needs: Needs,
  traits: Traits,
  world: WorldFlags,
  hour: number,
  chatBiasId?: RoutineId
): DecisionResult {
  const L = traits.laziness / 100;
  const N = traits.neatness / 100;
  const O = traits.nightOwl / 100;
  const F = traits.foodie / 100;
  const C = traits.clout / 100;

  const hasWifi = world.wifiOutTimer <= 0;
  const bedtime = 21.5 + O * 4.5;
  const hWrapped = hour < 12 ? hour + 24 : hour;
  const pastBed = hWrapped >= bedtime && hWrapped < bedtime + 7.5;
  const wakeTarget = (bedtime + 7.5) % 24;

  const hungerNeed = Math.max(0, 100 - needs.hunger);
  const energyNeed = Math.max(0, 100 - needs.energy);
  const funNeed = Math.max(0, 100 - needs.fun);
  const socialNeed = Math.max(0, 100 - needs.social);
  const bias = (id: RoutineId) => (chatBiasId === id ? 55 : 0);

  const allCandidates: { id: RoutineId; label: string; score: number }[] = [
    { id: 'cookMeal',   label: '🍳 Cook meal',      score: (needs.hunger < 76 ? hungerNeed * (0.9 + F * 0.8 - L * 0.4) : 4) + bias('cookMeal') },
    { id: 'eatPizza',   label: '🍕 Mystery pizza',  score: (world.spawned.pizza && world.pizzaSlices > 0 && needs.hunger < 82 ? hungerNeed * 1.35 + 25 : -999) + bias('eatPizza') },
    { id: 'quickSnack', label: '🥪 Fridge snack',   score: (needs.hunger < 78 ? hungerNeed * (0.55 + L * 0.9 - F * 0.4) : 3) + bias('quickSnack') },
    { id: 'liveStream', label: '🎥 Live stream',    score: (hasWifi && needs.energy > 28 ? socialNeed * (0.7 + C * 0.9) + C * 24 : -999) + bias('liveStream') },
    { id: 'callFriend', label: '📞 Call friend',    score: (!pastBed && needs.social < 65 ? socialNeed * (0.7 + C * 0.4) : 4) + bias('callFriend') },
    { id: 'watchTV',    label: '📺 Watch TV',       score: funNeed * (0.6 + L * 0.8) + 10 + bias('watchTV') },
    { id: 'workDesk',   label: '💻 Work at PC',     score: (hasWifi && hour >= 8 && hour < 18 && needs.energy > 30 ? 44 * (1.2 - L * 0.9) : 5) + bias('workDesk') },
    { id: 'brewCoffee', label: '☕ Espresso shot',  score: (world.spawned.espresso && needs.energy < 65 && !pastBed ? energyNeed * 0.95 + 18 : -999) + bias('brewCoffee') },
    { id: 'playGuitar', label: '🎸 Jam on guitar',  score: (world.spawned.guitar ? funNeed * 0.95 + 22 : -999) + bias('playGuitar') },
    { id: 'workout',    label: '🏋️ Dumbbell set',   score: (world.spawned.dumbbells && needs.energy > 35 ? (1 - L) * 45 + 16 : -999) + bias('workout') },
    { id: 'washDishes', label: '🫧 Wash dishes',    score: (world.dirtyDishes > 0 ? world.dirtyDishes * (14 + N * 36 - L * 14) : -999) + bias('washDishes') },
    { id: 'couchNap',   label: '😴 Couch nap',      score: !pastBed && needs.energy < 55 ? energyNeed * (0.4 + L * 0.9) : -999 },
    { id: 'sleepBed',   label: '🛏️ Sleep in bed',   score: (pastBed && needs.energy < 86 ? 64 + energyNeed * 1.1 : needs.energy < 20 ? 95 : 2) + bias('sleepBed') },
    { id: 'windowGaze', label: '🪟 Stare outside',  score: 12 + (world.stormTimer > 0 ? 22 : 0) },
  ];

  const raw = allCandidates.filter((c) => c.score > -100);
  const temp = Math.max(2.0, 3.5 + (traits.chaos / 100) * 34.0);
  const maxS = Math.max(...raw.map((c) => c.score));
  const weights = raw.map((c) => Math.exp((c.score - maxS) / temp));
  const sumW = weights.reduce((a, b) => a + b, 0);

  const candidates: BrainCandidate[] = raw.map((c, i) => ({ ...c, prob: weights[i] / sumW }));
  let chosen = candidates[0];
  let r = Math.random();
  for (const c of candidates) {
    r -= c.prob;
    if (r <= 0) {
      chosen = c;
      break;
    }
  }

  return { chosenId: chosen.id, wakeTarget, candidates };
}
