import { describe, it, expect, vi } from "vitest";
import { createDeps, handleTrivia, handleStop } from "../../src/discord/handlers";
import { GameRunner } from "../../src/discord/runner";
import { GameSession, normalizeQuestions } from "../../src/discord/session";
import { buttonLabel, questionMessage } from "../../src/discord/format";
import { decodeEntities } from "../../src/utils/decodeEntities";
import { fakeChannel, fakeCommand, mcq } from "../helpers";

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("QA", () => {
  it("QA1: first question post failure must tell the user", async () => {
    const channel = fakeChannel();
    channel.send.mockRejectedValue(new Error("Missing Access"));
    const deps = createDeps({ fetchQuestions: async () => [mcq(1)] });
    const i = fakeCommand({ channel });
    vi.spyOn(console, "error").mockImplementation(() => {});
    await handleTrivia(i, deps);
    await flush();
    const texts = i.editReply.mock.calls.map((c: any) => String(c[0]));
    // expected: a final failure message after the optimistic "Starting trivia"
    expect(texts[texts.length - 1]).not.toMatch(/Starting trivia/);
  });

  it("QA2: button label must not end in a lone surrogate (emoji cut)", () => {
    const label = buttonLabel(0, "x" + "😀".repeat(100));
    expect(label.length).toBeLessThanOrEqual(80);
    expect(JSON.stringify(label)).not.toMatch(/\\ud[89ab][0-9a-f]{2}(?!\\ud[c-f])/i);
  });

  it("QA3: topic mentions must not ping in editReply", async () => {
    const deps = createDeps({ fetchQuestions: async () => [mcq(1)], questionMs: 5, betweenMs: 5 });
    const i = fakeCommand({ opts: { topic: "<@123456789012345678> @everyone" } });
    await handleTrivia(i, deps);
    const arg = i.editReply.mock.calls.at(-1)[0];
    const hasGuard = typeof arg === "object" && arg.allowedMentions;
    expect(hasGuard).toBeTruthy();
    deps.games.get("chan1")?.stop();
  });

  it("QA4: stop during reveal edit must not post two leaderboards / leak timers", async () => {
    const channel = fakeChannel();
    let release!: () => void;
    const s = new GameSession("g", "c", "h", "t", normalizeQuestions([mcq(1), mcq(2)]));
    const r = new GameRunner(s, channel as any, { questionMs: 1000, betweenMs: 10, onEnd: () => {} });
    await r.start();
    channel.messages[0].edit.mockImplementation(() => new Promise<void>((res) => (release = res)));
    r.answer("u", 0, 0); // correct -> reveal awaiting edit
    await r.stop();
    release();
    await new Promise((r) => setTimeout(r, 50));
    const boards = channel.send.mock.calls.filter((c: any) => JSON.stringify(c[0]).includes("leaderboard") || JSON.stringify(c[0]).includes("Standings"));
    expect(boards.length).toBe(1);
    expect(channel.send.mock.calls.length).toBe(2); // q1 + one board, no q2
  });

  it("QA5: decodeEntities must not emit NUL/lone surrogates", () => {
    expect(decodeEntities("a&#0;b")).not.toContain("\u0000");
    expect(decodeEntities("&#xD800;")).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/);
    expect(decodeEntities("&amp;quot;")).toBe("&quot;");
  });

  it("QA6: case/whitespace-different answer is dropped silently (Gemini rewrite)", () => {
    const q = normalizeQuestions([mcq(1, { options: ["Paris", "Rome", "Oslo"], answer: "paris" })]);
    expect(q.length).toBe(1);
  });

  it("QA7: fetch hang must eventually release channel", async () => {
    vi.useFakeTimers();
    const deps = createDeps({ fetchQuestions: () => new Promise(() => {}) });
    handleTrivia(fakeCommand(), deps);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(deps.games.size).toBe(0);
    vi.useRealTimers();
  });

  it("QA8: /trivia-stop during fetch should be able to cancel", async () => {
    const deps = createDeps({ fetchQuestions: () => new Promise(() => {}) });
    handleTrivia(fakeCommand(), deps);
    await flush();
    const st = fakeCommand({ extra: { commandName: "trivia-stop" } });
    await handleStop(st, deps);
    expect(st.reply.mock.calls[0][0].content).not.toMatch(/no active/i);
  });

  it("QA9: embed total under 6000 with huge topic/options", () => {
    const s = new GameSession("g", "c", "h", "x".repeat(5000), normalizeQuestions([mcq(1, { question: "q".repeat(9000), options: ["a".repeat(900), "b".repeat(900), "c", "d"], answer: "c" })]));
    s.nextQuestion();
    const e = questionMessage(s, 20).embeds[0];
    expect(e.title.length + e.description.length + e.footer.text.length).toBeLessThanOrEqual(6000);
  });
});
