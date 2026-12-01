import { describe, it, expect, vi, beforeEach } from "vitest";
import axios from "axios";
import { parseDifficulty, isDifficulty } from "../src/utils/difficulty";
import { openTDBApi } from "../src/apis/OpenTDB/openTDBClient";
import { commandDefinitions } from "../src/discord/commands";
import { createDeps, handleTrivia } from "../src/discord/handlers";
import { GameSession, normalizeQuestions } from "../src/discord/session";
import { leaderboardMessage } from "../src/discord/format";
import { fakeCommand, mcq } from "./helpers";

vi.mock("axios", () => ({ default: { get: vi.fn() } }));
const get = vi.mocked(axios.get);

describe("difficulty whitelist", () => {
  it.each([["easy","easy"],["HARD","hard"],[" mixed ","mixed"],["medium","medium"],["insane","medium"],["",  "medium"],[null,"medium"],[5,"medium"],["__proto__","medium"]])(
    "%j -> %s", (i, o) => expect(parseDifficulty(i)).toBe(o));
  it("isDifficulty is strict", () => {
    expect(isDifficulty("easy")).toBe(true);
    expect(isDifficulty("EASY")).toBe(false);
  });
});

describe("OpenTDB difficulty param", () => {
  beforeEach(() => { get.mockReset(); get.mockResolvedValue({ data: { results: [] } }); vi.spyOn(console, "log").mockImplementation(() => {}); });
  it("defaults to medium", async () => {
    await openTDBApi.fetchQuestions("Art");
    expect(get.mock.calls[0][1]?.params.difficulty).toBe("medium");
  });
  it.each(["easy", "hard"] as const)("passes %s", async (d) => {
    await openTDBApi.fetchQuestions("Art", d);
    expect(get.mock.calls[0][1]?.params.difficulty).toBe(d);
  });
  it("omits the param for mixed", async () => {
    await openTDBApi.fetchQuestions("Art", "mixed");
    expect(get.mock.calls[0][1]?.params).not.toHaveProperty("difficulty");
  });
});

describe("command definition", () => {
  it("has a difficulty option with the four choices", () => {
    const opt = (commandDefinitions[0] as any).options.find((o: any) => o.name === "difficulty");
    expect(opt.required).toBeFalsy();
    expect(opt.choices.map((c: any) => c.value)).toEqual(["easy", "medium", "hard", "mixed"]);
  });
});

describe("handler passes difficulty", () => {
  beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));
  const run = async (difficulty: string | null) => {
    const fetchQuestions = vi.fn(async () => [mcq(1)]);
    const i = fakeCommand({ opts: { difficulty } });
    await handleTrivia(i, createDeps({ fetchQuestions, questionMs: 5, betweenMs: 5 }));
    return { fetchQuestions, i };
  };
  it("forwards a valid value and shows it in the start message", async () => {
    const { fetchQuestions, i } = await run("hard");
    expect(fetchQuestions).toHaveBeenCalledWith("space", 5, "hard");
    expect(i.editReply.mock.calls[0][0].content).toContain("difficulty: hard");
  });
  it("defaults to medium when missing, falls back to medium when unknown", async () => {
    expect((await run(null)).fetchQuestions).toHaveBeenCalledWith("space", 5, "medium");
    expect((await run("nightmare")).fetchQuestions).toHaveBeenCalledWith("space", 5, "medium");
  });
});

describe("leaderboard header", () => {
  it("includes difficulty", () => {
    const s = new GameSession("g", "c", "h", "t", normalizeQuestions([mcq(1)]), "hard");
    expect(leaderboardMessage(s).embeds[0].title).toBe("Final leaderboard (hard): t");
  });
});
