// src/utils/difficulty.ts
export const DIFFICULTIES = ["easy", "medium", "hard", "mixed"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
export const DEFAULT_DIFFICULTY: Difficulty = "medium";

export const isDifficulty = (v: unknown): v is Difficulty =>
  typeof v === "string" && (DIFFICULTIES as readonly string[]).includes(v);

/** Whitelists untrusted input; anything unknown becomes the default (medium). */
export const parseDifficulty = (v: unknown): Difficulty =>
  typeof v === "string" && isDifficulty(v.trim().toLowerCase())
    ? (v.trim().toLowerCase() as Difficulty)
    : DEFAULT_DIFFICULTY;
