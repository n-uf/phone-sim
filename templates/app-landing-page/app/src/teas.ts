// Six teas, and what somebody wrote about theirs.

export interface Tea {
  /** Its name in an address: `#tea/oolong`. */
  readonly id: string;
  readonly name: string;
  readonly say: string;
  /** The color it has in the glass, and that of words on it. */
  readonly color: string;
  readonly on: string;
  readonly water: string;
  /** How long it draws, in seconds. */
  readonly time: number;
}

export const TEAS: readonly Tea[] = [
  { id: "sencha", name: "Sencha", say: "One spoon, water off the boil", color: "#86a01c", on: "#1a2004", water: "70 °C", time: 90 },
  { id: "oolong", name: "Oolong", say: "Good for a second cup", color: "#d07c14", on: "#1f1002", water: "90 °C", time: 180 },
  { id: "hibiscus", name: "Hibiscus", say: "Sour, red, no caffeine", color: "#c0123f", on: "#ffffff", water: "100 °C", time: 360 },
  { id: "butterfly-pea", name: "Butterfly pea", say: "Blue, and purple with lemon", color: "#2f3fc0", on: "#ffffff", water: "95 °C", time: 300 },
  { id: "chamomile", name: "Chamomile", say: "For the last hour of the day", color: "#e3b10f", on: "#241a00", water: "95 °C", time: 330 },
  { id: "assam", name: "Assam", say: "Takes milk well", color: "#8c2f10", on: "#ffffff", water: "100 °C", time: 240 },
];
export const FIRST = 1;

/** The shortest and the longest time, and how high the tea stands then, from the top of the screen. */
export const [SHORTEST, LONGEST] = [60, 480] as const;
export const [LOW, HIGH] = [0.75, 0.42] as const;

export interface Note {
  readonly tea: number;
  readonly time: number;
  readonly day: string;
  readonly text: string;
}
export const NOTES: readonly Note[] = [
  { tea: 1, time: 180, day: "Yesterday", text: "Sweeter than last time. Keep it." },
  { tea: 0, time: 75, day: "Tuesday", text: "Water was too hot again." },
  { tea: 5, time: 270, day: "Sunday", text: "With milk. Perfect." },
  { tea: 2, time: 360, day: "Saturday", text: "Mia had two cups." },
  { tea: 4, time: 330, day: "Friday", text: "Fell asleep before it was empty." },
  { tea: 3, time: 300, day: "Thursday", text: "Lemon at the table, big success." },
  { tea: 1, time: 210, day: "Wednesday", text: "A bit strong." },
];

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const clamp = (x: number, low: number, high: number): number => Math.min(high, Math.max(low, x));
export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
/** Where the tea stands for a time, as a share of the screen's height. */
export const levelOf = (seconds: number): number => lerp(LOW, HIGH, (seconds - SHORTEST) / (LONGEST - SHORTEST));
export const secondsAt = (level: number): number => clamp(lerp(SHORTEST, LONGEST, (level - LOW) / (HIGH - LOW)), SHORTEST, LONGEST);
