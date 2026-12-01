// src/discord/format.ts
// Pure builders for Discord message payloads (plain API JSON, no discord.js needed).
import { GameSession, ScoreEntry } from "./session";

export const EPHEMERAL_FLAG = 64;
export const LIMITS = {
  buttonLabel: 80,
  embedTitle: 256,
  embedDescription: 4096,
  buttonsPerRow: 5,
};
const LETTERS = ["A", "B", "C", "D", "E"];
const OPTION_LINE_MAX = 200;
const QUESTION_MAX = 1500;

const BTN_PRIMARY = 1;
const BTN_SECONDARY = 2;
const BTN_SUCCESS = 3;

export const NO_MENTIONS = { parse: [] as string[] };

/** Truncates to at most `max` UTF-16 units without splitting a surrogate pair. */
export const truncate = (s: string, max: number): string => {
  if (s.length <= max) return s;
  let cut = s.slice(0, Math.max(0, max - 1));
  if (/[\ud800-\udbff]$/.test(cut)) cut = cut.slice(0, -1);
  return cut.trimEnd() + "…";
};

/** Single-line, mention-defanged topic for display. */
export const cleanTopic = (s: string): string =>
  s.replace(/[\u200B-\u200F\u2060\uFEFF]/g, "").replace(/\s+/g, " ").trim().replace(/@/g, "@\u200b");

export const letter = (i: number): string => LETTERS[i] ?? String(i + 1);

export const customId = (gameId: string, q: number, choice: number): string =>
  `trivia:${gameId}:${q}:${choice}`;

export const parseCustomId = (
  id: string
): { gameId: string; q: number; choice: number } | null => {
  const m = /^trivia:([\w-]+):(\d+):(\d+)$/.exec(id);
  return m ? { gameId: m[1], q: Number(m[2]), choice: Number(m[3]) } : null;
};

export const buttonLabel = (i: number, option: string): string =>
  truncate(`${letter(i)}. ${option}`.replace(/\s+/g, " "), LIMITS.buttonLabel);

const optionLines = (options: string[]): string =>
  options
    .map((o, i) => `**${letter(i)}.** ${truncate(o.replace(/\s+/g, " "), OPTION_LINE_MAX)}`)
    .join("\n");

const rows = (
  game: GameSession,
  options: string[],
  q: number,
  style: (i: number) => number,
  disabled: boolean
) => {
  const buttons = options.map((o, i) => ({
    type: 2,
    style: style(i),
    label: buttonLabel(i, o),
    custom_id: customId(game.id, q, i),
    disabled,
  }));
  const out = [];
  for (let i = 0; i < buttons.length; i += LIMITS.buttonsPerRow) {
    out.push({ type: 1, components: buttons.slice(i, i + LIMITS.buttonsPerRow) });
  }
  return out;
};

const title = (game: GameSession): string =>
  truncate(`Trivia: ${game.topic} (${game.index + 1}/${game.total})`, LIMITS.embedTitle);

export const questionMessage = (game: GameSession, seconds: number) => {
  const q = game.current!;
  return {
    embeds: [
      {
        title: title(game),
        description: truncate(
          `${truncate(q.text, QUESTION_MAX)}\n\n${optionLines(q.options)}`,
          LIMITS.embedDescription
        ),
        color: 0x5865f2,
        footer: { text: `You have ${seconds}s. One answer per player.` },
      },
    ],
    components: rows(game, q.options, game.index, () => BTN_PRIMARY, false),
    allowedMentions: NO_MENTIONS,
  };
};

export const revealMessage = (game: GameSession, reason: "correct" | "timeout") => {
  const q = game.current!;
  const winner = game.questionWinner;
  const result =
    reason === "correct" && winner
      ? `<@${winner}> got it first!`
      : "Time's up! Nobody got it.";
  return {
    embeds: [
      {
        title: title(game),
        description: truncate(
          `${truncate(q.text, QUESTION_MAX)}\n\n${optionLines(q.options)}\n\n` +
            `${result}\nAnswer: **${letter(q.correctIndex)}. ${truncate(
              q.options[q.correctIndex],
              OPTION_LINE_MAX
            )}**`,
          LIMITS.embedDescription
        ),
        color: reason === "correct" ? 0x57f287 : 0xed4245,
        footer: { text: `${game.answeredCount} player(s) answered` },
      },
    ],
    components: rows(
      game,
      q.options,
      game.index,
      (i) => (i === q.correctIndex ? BTN_SUCCESS : BTN_SECONDARY),
      true
    ),
    allowedMentions: NO_MENTIONS,
  };
};

export const leaderboardText = (entries: ScoreEntry[], limit = 10): string => {
  if (entries.length === 0) return "No one answered.";
  const medals = ["🥇", "🥈", "🥉"];
  return entries
    .slice(0, limit)
    .map(
      (e, i) =>
        `${medals[i] ?? `${i + 1}.`} <@${e.userId}> - ${e.points} point${e.points === 1 ? "" : "s"}`
    )
    .join("\n");
};

export const leaderboardMessage = (
  game: GameSession,
  heading = "Final leaderboard"
) => ({
  embeds: [
    {
      title: truncate(`${heading} (${game.difficulty}): ${game.topic}`, LIMITS.embedTitle),
      description: truncate(leaderboardText(game.leaderboard()), LIMITS.embedDescription),
      color: 0xfee75c,
    },
  ],
  allowedMentions: NO_MENTIONS,
});
