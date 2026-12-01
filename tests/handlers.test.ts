import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createDeps, handleTrivia, handleStop, handleButton, routeInteraction, clampRounds } from "../src/discord/handlers";
import { fakeCommand, fakeButton, fakeChannel, mcq } from "./helpers";

const deps = (fetchQuestions: any) => createDeps({ fetchQuestions, questionMs: 20_000, betweenMs: 3_000 });
const idOf = (ch: ReturnType<typeof fakeChannel>, n = 0) => ch.messages[n].payload.components[0].components;

describe("discord handlers", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => vi.useRealTimers());

  it("clampRounds", () => {
    expect(clampRounds(null)).toBe(5);
    expect(clampRounds(99)).toBe(5);
    expect(clampRounds(0)).toBe(1);
    expect(clampRounds(3)).toBe(3);
  });

  it("defers before fetching, posts first question, runs full game with timeouts", async () => {
    const ch = fakeChannel();
    const order: string[] = [];
    const fetchQ = vi.fn(async () => { order.push("fetch"); return [mcq(1), mcq(2)]; });
    const d = deps(fetchQ);
    const i = fakeCommand({ channel: ch, opts: { rounds: 2 } });
    i.deferReply.mockImplementation(async () => { order.push("defer"); });
    await handleTrivia(i, d);
    expect(order).toEqual(["defer", "fetch"]);
    expect(fetchQ).toHaveBeenCalledWith("space", 2, "medium");
    expect(ch.messages).toHaveLength(1);
    expect(d.games.has("chan1")).toBe(true);

    await vi.advanceTimersByTimeAsync(20_000); // timeout -> reveal q1
    expect(ch.messages[0].edit).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(3_000); // q2 posted
    expect(ch.messages).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(20_000); // reveal q2 -> leaderboard
    expect(ch.messages).toHaveLength(3);
    expect(ch.messages[2].payload.embeds[0].title).toContain("Final leaderboard");
    expect(d.games.size).toBe(0);
  });

  it("rejects a second game in the same channel (ephemeral), including concurrent starts", async () => {
    const ch = fakeChannel();
    let release!: (v: any) => void;
    const d = deps(() => new Promise((r) => (release = r)));
    const first = handleTrivia(fakeCommand({ channel: ch }), d);
    const second = fakeCommand({ channel: ch });
    await handleTrivia(second, d);
    expect(second.reply).toHaveBeenCalledWith(expect.objectContaining({ flags: 64, content: expect.stringContaining("already running") }));
    expect(second.deferReply).not.toHaveBeenCalled();
    release([mcq(1)]);
    await first;
  });

  it("shows friendly message on API failure and frees the channel", async () => {
    const d = deps(async () => { throw new Error("gemini down"); });
    const i = fakeCommand();
    await handleTrivia(i, d);
    expect(i.editReply).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining("couldn't fetch") }));
    expect(d.games.size).toBe(0);
  });

  it("handles zero questions (and only-malformed questions)", async () => {
    for (const result of [[], [mcq(1, { answer: "nope" })]]) {
      const d = deps(async () => result);
      const i = fakeCommand();
      await handleTrivia(i, d);
      expect(i.editReply).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining("couldn't find any questions") }));
      expect(d.games.size).toBe(0);
    }
  });

  it("frees the channel if posting the question fails", async () => {
    const ch = { send: vi.fn(async () => { throw new Error("Missing Access"); }) };
    const d = deps(async () => [mcq(1)]);
    await handleTrivia(fakeCommand({ channel: ch }), d);
    expect(d.games.size).toBe(0);
  });

  it("rejects when channel is unavailable", async () => {
    const i = fakeCommand({ channel: null });
    i.channel = null;
    await handleTrivia(i, deps(async () => []));
    expect(i.reply).toHaveBeenCalled();
  });

  it("buttons: correct reveals immediately, wrong locks, duplicates blocked, late clicks rejected", async () => {
    const ch = fakeChannel();
    const d = deps(async () => [mcq(1, { options: ["right", "w1", "w2", "w3"] })]);
    await handleTrivia(fakeCommand({ channel: ch }), d);
    const btns = idOf(ch);
    const session = d.games.get("chan1")!.session;
    const correct = btns[session.current!.correctIndex].custom_id;
    const wrong = btns[(session.current!.correctIndex + 1) % 4].custom_id;

    const w = fakeButton(wrong, "u1");
    await handleButton(w as any, d);
    expect(w.reply).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining("Incorrect"), flags: 64 }));
    const w2 = fakeButton(correct, "u1");
    await handleButton(w2 as any, d);
    expect(w2.reply).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining("already answered") }));

    const c = fakeButton(correct, "u2");
    await handleButton(c as any, d);
    expect(c.reply).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining("Correct") }));
    await vi.advanceTimersByTimeAsync(0);
    expect(ch.messages[0].edit).toHaveBeenCalledTimes(1);
    expect(ch.messages[0].edit.mock.calls[0][0].embeds[0].description).toContain("<@u2>");

    // game over (single question) -> late click
    await vi.advanceTimersByTimeAsync(0);
    expect(d.games.size).toBe(0);
    const late = fakeButton(correct, "u3");
    await handleButton(late as any, d);
    expect(late.reply).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining("already ended") }));
    expect(ch.messages[1].payload.embeds[0].description).toContain("<@u2> - 1 point");
  });

  it("button after timeout on a still-running game is 'question over'; unknown/stale ids rejected", async () => {
    const ch = fakeChannel();
    const d = deps(async () => [mcq(1), mcq(2)]);
    await handleTrivia(fakeCommand({ channel: ch }), d);
    const old = idOf(ch)[0].custom_id;
    await vi.advanceTimersByTimeAsync(20_000);
    const b = fakeButton(old, "u1");
    await handleButton(b as any, d);
    expect(b.reply).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining("over") }));
    const junk = fakeButton("garbage", "u1");
    await handleButton(junk as any, d);
    expect(junk.reply).toHaveBeenCalled();
    const stale = fakeButton("trivia:othergame:0:0", "u1");
    await handleButton(stale as any, d);
    expect(stale.reply).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining("already ended") }));
  });

  it("/trivia-stop: no game, non-host denied, host/mod allowed, posts standings and cleans up", async () => {
    const ch = fakeChannel();
    const d = deps(async () => [mcq(1), mcq(2)]);
    const none = fakeCommand({ extra: { commandName: "trivia-stop" } });
    await routeInteraction(none, d);
    expect(none.reply).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining("no active") }));

    await handleTrivia(fakeCommand({ channel: ch }), d);
    const other = fakeCommand({ extra: { commandName: "trivia-stop", user: { id: "rando" } } });
    await handleStop(other, d);
    expect(other.reply).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining("Only") }));
    expect(d.games.size).toBe(1);

    const mod = fakeCommand({ perms: { has: () => true }, extra: { user: { id: "mod" } } });
    await handleStop(mod, d);
    expect(d.games.size).toBe(0);
    expect(ch.messages.at(-1)!.payload.embeds[0].title).toContain("Game stopped");
    // timers cleared: nothing further posted
    const n = ch.messages.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ch.messages.length).toBe(n);
  });

  it("routeInteraction ignores unknown commands", async () => {
    const i = fakeCommand({ extra: { commandName: "other" } });
    await routeInteraction(i, deps(async () => []));
    expect(i.reply).not.toHaveBeenCalled();
  });
});
