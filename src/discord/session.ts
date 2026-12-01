// src/discord/session.ts
// Pure game state machine. No discord.js imports.
import { MultipleChoiceQuestion } from "../apis/BaseTriviaApi";
import { Difficulty, DEFAULT_DIFFICULTY } from "../utils/difficulty";

export const MAX_OPTIONS = 4;
export const MIN_ROUNDS = 1;
export const MAX_ROUNDS = 5;

export interface TriviaQuestion {
  text: string;
  options: string[];
  correctIndex: number;
}

export type AnswerResult = "correct" | "incorrect" | "duplicate" | "closed";
export type Phase = "idle" | "open" | "closed" | "finished";

/** Validates/cleans raw questions: drops malformed ones, caps options at 4 (keeping the answer). */
export const normalizeQuestions = (
  raw: MultipleChoiceQuestion[],
  max: number = MAX_ROUNDS
): TriviaQuestion[] => {
  const out: TriviaQuestion[] = [];
  for (const q of raw) {
    if (out.length >= max) break;
    if (!q || typeof q.question !== "string" || typeof q.answer !== "string") continue;
    if (!Array.isArray(q.options)) continue;
    const text = q.question.trim();
    const rawAnswer = q.answer.trim();
    if (!text || !rawAnswer) continue;
    const unique = [
      ...new Set(
        q.options.filter((o): o is string => typeof o === "string").map((o) => o.trim())
      ),
    ].filter(Boolean);
    const key = (s: string) => s.replace(/\s+/g, " ").toLowerCase();
    const match = unique.find((o) => o === rawAnswer) ?? unique.find((o) => key(o) === key(rawAnswer));
    if (match === undefined || unique.length < 2) continue;
    const answer = match;
    let options = unique;
    if (options.length > MAX_OPTIONS) {
      const wrong = options.filter((o) => o !== answer).slice(0, MAX_OPTIONS - 1);
      options = options.filter((o) => o === answer || wrong.includes(o));
    }
    out.push({ text, options, correctIndex: options.indexOf(answer) });
  }
  return out;
};

export interface ScoreEntry {
  userId: string;
  points: number;
}

export class GameSession {
  readonly questions: TriviaQuestion[];
  phase: Phase = "idle";
  index = -1;
  private scores = new Map<string, number>();
  private answered = new Set<string>();
  private winner: string | null = null;

  constructor(
    readonly id: string,
    readonly channelId: string,
    readonly hostId: string,
    readonly topic: string,
    questions: TriviaQuestion[],
    readonly difficulty: Difficulty = DEFAULT_DIFFICULTY
  ) {
    this.questions = questions;
  }

  get total(): number {
    return this.questions.length;
  }

  get current(): TriviaQuestion | null {
    return this.phase === "open" || this.phase === "closed"
      ? this.questions[this.index] ?? null
      : null;
  }

  get hasMore(): boolean {
    return this.index + 1 < this.questions.length;
  }

  get answeredCount(): number {
    return this.answered.size;
  }

  get questionWinner(): string | null {
    return this.winner;
  }

  /** Opens the next question. Returns null when there are none left or the game is finished. */
  nextQuestion(): TriviaQuestion | null {
    if (this.phase === "finished" || this.phase === "open" || !this.hasMore) return null;
    this.index++;
    this.answered.clear();
    this.winner = null;
    this.phase = "open";
    return this.questions[this.index];
  }

  answer(userId: string, questionIndex: number, choice: number): AnswerResult {
    if (this.phase !== "open" || questionIndex !== this.index) return "closed";
    const q = this.questions[this.index];
    if (!Number.isInteger(choice) || choice < 0 || choice >= q.options.length) return "closed";
    if (this.answered.has(userId)) return "duplicate";
    this.answered.add(userId);
    if (!this.scores.has(userId)) this.scores.set(userId, 0);
    if (choice === q.correctIndex) {
      this.scores.set(userId, (this.scores.get(userId) ?? 0) + 1);
      this.winner = userId;
      return "correct";
    }
    return "incorrect";
  }

  /** Closes the current question (idempotent). Returns false if nothing was open. */
  closeQuestion(): boolean {
    if (this.phase !== "open") return false;
    this.phase = "closed";
    return true;
  }

  finish(): void {
    this.phase = "finished";
  }

  leaderboard(): ScoreEntry[] {
    return [...this.scores.entries()]
      .map(([userId, points]) => ({ userId, points }))
      .sort((a, b) => b.points - a.points);
  }
}
