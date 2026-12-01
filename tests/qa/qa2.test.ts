import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "fs";
import { GameRunner } from "../../src/discord/runner";
import { GameSession, normalizeQuestions } from "../../src/discord/session";
import { mcq } from "../helpers";

describe("QA round 2", () => {
  const bot = readFileSync("src/discord/bot.ts", "utf8");

  it("R2-1: bot must register a client 'error' listener (else EventEmitter throws and crashes process)", () => {
    expect(bot).toMatch(/Events\.Error|["']error["']/);
  });

  it("R2-2: client.login rejection must be handled (bad token => unhandled rejection)", () => {
    expect(bot).toMatch(/login\([^)]*\)\s*\.catch|try\s*\{[^}]*await client\.login/s);
  });

  it("R2-3: /trivia-stop while first question send is in flight must not leave a live orphan question", async () => {
    const qs = normalizeQuestions([mcq(1)], 5);
    const session = new GameSession("g1", "c1", "h", "t", qs);
    let release!: (m: any) => void;
    const edit = vi.fn().mockResolvedValue(undefined);
    const channel = {
      send: vi.fn()
        .mockImplementationOnce(() => new Promise((r) => (release = r)))
        .mockResolvedValue({ edit }),
    };
    const runner = new GameRunner(session, channel as any, { questionMs: 1000, betweenMs: 1, onEnd: () => {} });
    const started = runner.start();
    await new Promise((r) => setTimeout(r, 0));
    await runner.stop();
    release({ edit });
    await started;
    await new Promise((r) => setTimeout(r, 5));
    // the question message that arrived after stop should be disabled/edited
    expect(edit).toHaveBeenCalled();
  });
});
