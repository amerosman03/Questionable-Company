export const ruleset = 'expedition-1'
export const lengths = {
  Quick: {
    finish: 20,
    eye: 8,
    hidden: 2,
    mirrors: 1,
    hall: 1,
    trap: 2,
    altar: 2,
    fork: 1,
    dispute: 1,
  },
  Standard: {
    finish: 35,
    eye: 13,
    hidden: 3,
    mirrors: 2,
    hall: 2,
    trap: 4,
    altar: 3,
    fork: 2,
    dispute: 2,
  },
  Extended: {
    finish: 50,
    eye: 19,
    hidden: 4,
    mirrors: 3,
    hall: 3,
    trap: 6,
    altar: 5,
    fork: 3,
    dispute: 3,
  },
}
export type Length = keyof typeof lengths
export const zones = ['Expedition Camp', 'Forgotten Temple', 'The Catacombs', 'The Final Vault']
export function zone(pos: number, finish: number) {
  return pos >= finish - 6 ? 3 : Math.floor((pos * 3) / (finish - 6))
}
export const inventory = { eye: 3, shield: 1, reroll: 1, sabotage: 1 }
export const seconds = {
  reroll: 15,
  sabotage: 10,
  shield: 18,
  predict: 35,
  answer: 40,
  vote: 45,
  route: 25,
  offline: 45,
}
export const events = {
  hall: 'Hall of Judgment',
  hidden: 'Hidden Catacombs',
  mirrors: 'Chamber of Mirrors',
  altar: 'Confession Altar',
  trap: 'Trap Room',
  fork: 'The Fork',
  dispute: 'Chamber of Dispute',
  cross: 'Crossing Fates',
  eye: 'Eye of Truth',
  ordinary: 'ordinary',
  start: 'Expedition Camp',
  finish: 'Treasure Chamber',
} as const
export type Event = keyof typeof events
export const categories = [
  'Money and Sacrifice',
  'Morality and Ethics',
  'Love and Relationships',
  'Hypothetical Scenarios',
  'Life and Philosophy',
  'Personal Reflection',
  'Anything Goes',
  'Life and Mortality',
]
export const explorers = [
  ['Dempsey', 'American', 'The Maverick'],
  ['Bashir', 'Lebanese', 'The Instigator'],
  ['Kenji', 'Japanese', 'The Strategist'],
  ['Cynthia', 'Mexican', 'The Wildcard'],
  ['Nikolai', 'Russian', 'The Skeptic'],
  ['Matilda', 'Australian', 'The Adventurer'],
  ['Priya', 'Indian', 'The Observer'],
  ['Cheryl', 'British', 'The Sweetheart'],
]
export const traps = [
  ['Falling Boulder', 'Retreat three spaces.', -3],
  ['Secret Passage', 'Advance three spaces.', 3],
  ['Quicksand', 'Retreat two spaces.', -2],
  ['Stolen Map', 'Choose someone to retreat two spaces.', -2],
  ['Ancient Curse', 'Your next die is capped at three.', 0],
  ['Wrong Turn', 'Choose someone to swap places with.', 0],
  ['Hidden Staircase', 'Advance two spaces.', 2],
  ['Collapsing Bridge', 'You and your nearest rival retreat two spaces.', -2],
  ['The Mummy’s Wrath', 'The leader retreats two spaces.', -2],
  ['Lucky Escape', 'Roll one bonus die.', 0],
  ['False Alarm', 'Nothing happens. This time.', 0],
] as const
export const prizes = [
  ['The Final Word', 'Ask the entire group any question.'],
  ['Interrogation', 'Ask one player three questions.'],
  ['Judge and Jury', 'Create a custom group superlative.'],
  ['The Confession', 'Ask everyone to reveal something about themselves.'],
  ['Divide the Room', 'Create one last question for debate.'],
  ['Double Trouble', 'Choose two players and ask them the same question.'],
  ['King’s Choice', 'Choose any other prize on the wheel.'],
]
export type Random = () => number
export const random: Random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32
export const pick = <T>(list: readonly T[], rng: Random) => list[Math.floor(rng() * list.length)]
export function shuffle<T>(list: T[], rng: Random) {
  const a = list.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
