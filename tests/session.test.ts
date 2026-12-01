import { describe, it, expect } from "vitest";
import { GameSession, normalizeQuestions } from "../src/discord/session";
import { mcq } from "./helpers";

const mk = (n = 2) => new GameSession("g1", "c1", "host", "space", normalizeQuestions(Array.from({ length: n }, (_, i) => mcq(i))));

describe("normalizeQuestions", () => {
  it("drops malformed questions and respects max", () => {
    const out = normalizeQuestions([
      mcq(1),
      mcq(2, { answer: "missing" }),
      mcq(3, { options: ["only"], answer: "only" }),
      mcq(4, { question: "  " }),
      { question: "q", options: "x" as any, answer: "a", metadata: null },
      mcq(5), mcq(6),
    ], 2);
    expect(out.map((q) => q.text)).toEqual(["Question 1?", "Question 5?"]);
  });
  it("caps options at 4, keeping the answer; dedupes", () => {
    const [q] = normalizeQuestions([mcq(1, { options: ["a", "b", "c", "d", "e", "ans", "a"], answer: "ans" })]);
    expect(q.options).toHaveLength(4);
    expect(q.options[q.correctIndex]).toBe("ans");
  });
  it("handles empty input", () => expect(normalizeQuestions([])).toEqual([]));
});

describe("GameSession", () => {
  it("scores the first correct answer and locks players after one answer", () => {
    const s = mk();
    s.nextQuestion();
    expect(s.answer("u1", 0, 1)).toBe("incorrect");
    expect(s.answer("u1", 0, 0)).toBe("duplicate");
    expect(s.answer("u2", 0, 0)).toBe("correct");
    expect(s.questionWinner).toBe("u2");
    expect(s.leaderboard()).toEqual([{ userId: "u2", points: 1 }, { userId: "u1", points: 0 }]);
  });
  it("rejects answers for wrong question index, closed or out-of-range choices", () => {
    const s = mk();
    expect(s.answer("u", 0, 0)).toBe("closed"); // not started
    s.nextQuestion();
    expect(s.answer("u", 1, 0)).toBe("closed");
    expect(s.answer("u", 0, 9)).toBe("closed");
    s.closeQuestion();
    expect(s.answer("u", 0, 0)).toBe("closed");
  });
  it("advances through questions, resets per-question answers, then ends", () => {
    const s = mk(2);
    s.nextQuestion();
    s.answer("u", 0, 1);
    expect(s.nextQuestion()).toBeNull(); // still open
    expect(s.closeQuestion()).toBe(true);
    expect(s.closeQuestion()).toBe(false);
    expect(s.hasMore).toBe(true);
    expect(s.nextQuestion()?.text).toBe("Question 1?");
    expect(s.answer("u", 1, 0)).toBe("correct");
    s.closeQuestion();
    expect(s.hasMore).toBe(false);
    expect(s.nextQuestion()).toBeNull();
    s.finish();
    expect(s.phase).toBe("finished");
    expect(s.current).toBeNull();
  });
});
