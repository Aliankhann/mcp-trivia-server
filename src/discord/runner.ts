// src/discord/runner.ts
// Drives one game in one channel: timers, posting, revealing. Talks to Discord only
// through the tiny GameChannel/GameMessage interfaces so it can be tested with fakes.
import { GameSession, AnswerResult } from "./session";
import { NO_MENTIONS, questionMessage, revealMessage, leaderboardMessage } from "./format";

export interface GameMessage {
  edit(payload: unknown): Promise<unknown>;
}
export interface GameChannel {
  send(payload: unknown): Promise<GameMessage>;
}
export interface RunnerOptions {
  questionMs: number;
  betweenMs: number;
  onEnd: () => void;
}

export class GameRunner {
  private message: GameMessage | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private ended = false;
  private stopping = false;

  constructor(
    readonly session: GameSession,
    private channel: GameChannel,
    private opts: RunnerOptions
  ) {}

  get isEnded(): boolean {
    return this.ended;
  }

  /** Posts the first question; throws (after ending the game) if it can't be posted. */
  async start(): Promise<void> {
    await this.ask(true);
  }

  private clear(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private async ask(first = false): Promise<void> {
    if (this.ended) return;
    try {
      if (!this.session.nextQuestion()) return this.finish();
      const msg = await this.channel.send(
        questionMessage(this.session, Math.round(this.opts.questionMs / 1000))
      );
      if (this.ended || this.stopping) {
        // Game ended while the send was in flight: close the orphan question.
        try {
          await msg.edit({ content: "This question is closed.", components: [] });
        } catch {
          /* best effort */
        }
        return;
      }
      this.message = msg;
      this.timer = setTimeout(() => void this.reveal("timeout"), this.opts.questionMs);
    } catch (err) {
      console.error("Failed to post trivia question:", err);
      this.end();
      if (first) throw err;
      try {
        await this.channel.send({
          content: "I couldn't post the next question, so the game ended.",
          allowedMentions: NO_MENTIONS,
        });
      } catch {
        /* best effort */
      }
    }
  }

  answer(userId: string, q: number, choice: number): AnswerResult {
    if (this.ended) return "closed";
    const result = this.session.answer(userId, q, choice);
    if (result === "correct") void this.reveal("correct");
    return result;
  }

  private async reveal(reason: "correct" | "timeout"): Promise<void> {
    if (this.ended || this.stopping || !this.session.closeQuestion()) return;
    this.clear();
    try {
      await this.message?.edit(revealMessage(this.session, reason));
    } catch (err) {
      console.error("Failed to edit trivia message:", err);
    }
    if (this.ended || this.stopping) return;
    if (this.session.hasMore) {
      this.timer = setTimeout(() => void this.ask(), this.opts.betweenMs);
    } else {
      await this.finish();
    }
  }

  private async finish(): Promise<void> {
    if (this.ended || this.stopping) return;
    this.session.finish();
    try {
      await this.channel.send(leaderboardMessage(this.session));
    } catch (err) {
      console.error("Failed to post leaderboard:", err);
    }
    this.end();
  }

  /** Stops the game early, posting standings. */
  async stop(): Promise<void> {
    if (this.ended || this.stopping) return;
    this.stopping = true;
    this.clear();
    const open = this.session.closeQuestion();
    if (open) {
      try {
        await this.message?.edit(revealMessage(this.session, "timeout"));
      } catch {
        /* ignore */
      }
    }
    this.session.finish();
    try {
      await this.channel.send(leaderboardMessage(this.session, "Game stopped. Standings"));
    } catch {
      /* ignore */
    }
    this.end();
  }

  private end(): void {
    if (this.ended) return;
    this.ended = true;
    this.clear();
    this.session.finish();
    this.opts.onEnd();
  }
}
