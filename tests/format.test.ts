import { describe, it, expect } from "vitest";
import { GameSession, normalizeQuestions } from "../src/discord/session";
import { questionMessage, revealMessage, leaderboardMessage, buttonLabel, truncate, parseCustomId, customId, LIMITS } from "../src/discord/format";
import { mcq } from "./helpers";

const open = (over = {}, topic = "space") => {
  const s = new GameSession("g1", "c", "h", topic, normalizeQuestions([mcq(1, over)]));
  s.nextQuestion();
  return s;
};

describe("format", () => {
  it("truncate", () => {
    expect(truncate("abc", 5)).toBe("abc");
    expect(truncate("abcdefgh", 5)).toHaveLength(5);
  });
  it("button labels never exceed 80 chars", () => {
    expect(buttonLabel(0, "x".repeat(500)).length).toBeLessThanOrEqual(LIMITS.buttonLabel);
    expect(buttonLabel(1, "short")).toBe("B. short");
  });
  it("question message respects Discord limits", () => {
    const long = "y".repeat(5000);
    const s = open({ question: long, options: [long + "1", long + "2", long + "3", "right"], answer: "right" }, "t".repeat(400));
    const m = questionMessage(s, 20);
    expect(m.embeds[0].description.length).toBeLessThanOrEqual(LIMITS.embedDescription);
    expect(m.embeds[0].title.length).toBeLessThanOrEqual(LIMITS.embedTitle);
    expect(m.components.length).toBe(1);
    expect(m.components[0].components.length).toBeLessThanOrEqual(5);
    for (const b of m.components[0].components) {
      expect(b.label.length).toBeLessThanOrEqual(80);
      expect(b.label.length).toBeGreaterThan(0);
      expect(b.custom_id.length).toBeLessThanOrEqual(100);
    }
    expect(m.allowedMentions).toEqual({ parse: [] });
  });
  it("reveal disables buttons and marks the correct one", () => {
    const s = open();
    s.answer("u1", 0, s.current!.correctIndex);
    s.closeQuestion();
    const m = revealMessage(s, "correct");
    expect(m.components[0].components.every((b) => b.disabled)).toBe(true);
    expect(m.components[0].components.filter((b) => b.style === 3)).toHaveLength(1);
    expect(m.embeds[0].description).toContain("<@u1>");
    expect(revealMessage(s, "timeout").embeds[0].description).toContain("Time's up");
  });
  it("leaderboard handles empty and populated", () => {
    const s = open();
    expect(leaderboardMessage(s).embeds[0].description).toBe("No one answered.");
    s.answer("u1", 0, s.current!.correctIndex);
    expect(leaderboardMessage(s).embeds[0].description).toContain("<@u1> - 1 point");
  });
  it("customId round trip", () => {
    expect(parseCustomId(customId("abc-1", 3, 2))).toEqual({ gameId: "abc-1", q: 3, choice: 2 });
    expect(parseCustomId("other:thing")).toBeNull();
  });
});
