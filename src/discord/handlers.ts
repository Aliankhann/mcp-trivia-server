// src/discord/handlers.ts
// Slash command + button handlers, written against minimal interaction interfaces.
import { randomUUID } from "crypto";
import { MultipleChoiceQuestion } from "../apis/BaseTriviaApi";
import { fetchAllTriviaAPIs } from "../services/fetchAllTriviaApis";
import { rateRelevanceToTopic } from "../services/rateRelevanceToTopic";
import { Difficulty, parseDifficulty } from "../utils/difficulty";
import { GameSession, normalizeQuestions, MAX_ROUNDS, MIN_ROUNDS } from "./session";
import { GameRunner, GameChannel } from "./runner";
import { EPHEMERAL_FLAG, NO_MENTIONS, cleanTopic, parseCustomId, truncate } from "./format";

export type FetchQuestions = (
  topic: string,
  rounds: number,
  difficulty: Difficulty
) => Promise<MultipleChoiceQuestion[]>;

export const defaultFetchQuestions: FetchQuestions = async (topic, rounds, difficulty) => {
  const raw = await fetchAllTriviaAPIs(topic, difficulty);
  if (raw.length === 0) return [];
  return rateRelevanceToTopic(topic, raw, rounds);
};

export interface Deps {
  games: Map<string, GameRunner>; // by channelId
  fetchQuestions: FetchQuestions;
  questionMs: number;
  betweenMs: number;
  fetchTimeoutMs: number;
}

export const createDeps = (overrides: Partial<Deps> = {}): Deps => ({
  games: new Map(),
  fetchQuestions: defaultFetchQuestions,
  questionMs: 20_000,
  betweenMs: 3_000,
  fetchTimeoutMs: 60_000,
  ...overrides,
});

interface Reply {
  content?: string;
  flags?: number;
  allowedMentions?: { parse: string[] };
}
export interface CommandInteractionLike {
  commandName: string;
  channelId: string | null;
  user: { id: string };
  channel: GameChannel | null;
  memberPermissions?: { has(perm: string): boolean } | null;
  options: {
    getString(name: string): string | null;
    getInteger(name: string): number | null;
  };
  reply(o: Reply): Promise<unknown>;
  deferReply(o?: Reply): Promise<unknown>;
  editReply(o: Reply): Promise<unknown>;
}
export interface ButtonInteractionLike {
  customId: string;
  channelId: string | null;
  user: { id: string };
  reply(o: Reply): Promise<unknown>;
}

const ephemeral = (content: string): Reply => ({
  content,
  flags: EPHEMERAL_FLAG,
  allowedMentions: NO_MENTIONS,
});
const plain = (content: string): Reply => ({ content, allowedMentions: NO_MENTIONS });

/** Placeholder stored in deps.games while questions are being fetched. */
interface Pending {
  session?: undefined;
  hostId: string;
  cancelled: boolean;
}

const withTimeout = <T>(p: Promise<T>, ms: number): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`Timed out after ${ms}ms`)), ms);
    p.then(resolve, reject).finally(() => clearTimeout(t));
  });

export const clampRounds = (n: number | null): number =>
  Math.min(MAX_ROUNDS, Math.max(MIN_ROUNDS, Math.trunc(n ?? MAX_ROUNDS)));

export const handleTrivia = async (i: CommandInteractionLike, deps: Deps): Promise<void> => {
  const channelId = i.channelId;
  if (!channelId || !i.channel) {
    await i.reply(ephemeral("I can't post in this channel. Try a regular server text channel."));
    return;
  }
  const topic = cleanTopic(i.options.getString("topic") ?? "");
  if (!topic) {
    await i.reply(ephemeral("Please provide a topic."));
    return;
  }
  if (deps.games.has(channelId)) {
    await i.reply(ephemeral("A trivia game is already running in this channel. Use /trivia-stop to end it."));
    return;
  }
  const rounds = clampRounds(i.options.getInteger("rounds"));
  const difficulty = parseDifficulty(i.options.getString("difficulty"));

  // Reserve the channel synchronously so concurrent commands are rejected.
  const pending: Pending = { hostId: i.user.id, cancelled: false };
  let owner = pending as unknown as GameRunner;
  deps.games.set(channelId, owner);
  const release = () => {
    if (deps.games.get(channelId) === owner) deps.games.delete(channelId);
  };

  try {
    await i.deferReply();
  } catch (err) {
    console.error("deferReply failed:", err);
    release();
    return;
  }

  let questions;
  try {
    const raw = await withTimeout(deps.fetchQuestions(topic, rounds, difficulty), deps.fetchTimeoutMs);
    questions = normalizeQuestions(raw, rounds);
  } catch (err) {
    console.error("Failed to fetch trivia questions:", err);
    release();
    if (!pending.cancelled) {
      await i.editReply(plain("Sorry, I couldn't fetch trivia questions right now. Please try again in a moment."));
    }
    return;
  }
  if (pending.cancelled) {
    await i.editReply(plain("Trivia was cancelled."));
    return;
  }
  if (questions.length === 0) {
    release();
    await i.editReply(plain(`I couldn't find any questions for "${truncate(topic, 100)}". Try a different topic.`));
    return;
  }

  const session = new GameSession(randomUUID().slice(0, 8), channelId, i.user.id, topic, questions, difficulty);
  const runner = new GameRunner(session, i.channel, {
    questionMs: deps.questionMs,
    betweenMs: deps.betweenMs,
    onEnd: release,
  });
  owner = runner;
  deps.games.set(channelId, runner);

  try {
    await i.editReply(
      plain(
        `Starting trivia on **${truncate(topic, 100).replace(/[*_`~|>]/g, "")}**: ${questions.length} question${questions.length === 1 ? "" : "s"} (difficulty: ${difficulty}). Good luck!`
      )
    );
  } catch (err) {
    console.error("Failed to start game:", err);
    release();
    return;
  }
  try {
    await runner.start();
  } catch (err) {
    console.error("Failed to start game:", err);
    release();
    await i.editReply(plain("I couldn't post in this channel. Check my permissions.")).catch(() => {});
  }
};

export const handleStop = async (i: CommandInteractionLike, deps: Deps): Promise<void> => {
  const runner = i.channelId ? deps.games.get(i.channelId) : undefined;
  if (!runner) {
    await i.reply(ephemeral("There is no active trivia game in this channel."));
    return;
  }
  const hostId = runner.session ? runner.session.hostId : (runner as unknown as Pending).hostId;
  const allowed =
    hostId === i.user.id ||
    !!i.memberPermissions?.has("ManageMessages");
  if (!allowed) {
    await i.reply(ephemeral("Only the person who started the game or a moderator can stop it."));
    return;
  }
  if (!runner.session) {
    (runner as unknown as Pending).cancelled = true;
    deps.games.delete(i.channelId!);
    await i.reply(plain("Cancelled. No trivia game will start."));
    return;
  }
  await i.reply(plain("Stopping the game..."));
  await runner.stop();
};

export const handleButton = async (i: ButtonInteractionLike, deps: Deps): Promise<void> => {
  const parsed = parseCustomId(i.customId);
  if (!parsed) {
    await i.reply(ephemeral("Unknown button."));
    return;
  }
  const runner = i.channelId ? deps.games.get(i.channelId) : undefined;
  if (!runner || !runner.session || runner.session.id !== parsed.gameId || runner.isEnded) {
    await i.reply(ephemeral("This game has already ended."));
    return;
  }
  const result = runner.answer(i.user.id, parsed.q, parsed.choice);
  const text = {
    correct: "Correct! 🎉",
    incorrect: "Incorrect. Your answer is locked in.",
    duplicate: "You already answered this question.",
    closed: "This question is already over.",
  }[result];
  await i.reply(ephemeral(text));
};

export const routeInteraction = async (
  i: CommandInteractionLike,
  deps: Deps
): Promise<void> => {
  if (i.commandName === "trivia") return handleTrivia(i, deps);
  if (i.commandName === "trivia-stop") return handleStop(i, deps);
};
