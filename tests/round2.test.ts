import { describe, it, expect } from "vitest";
import { truncate, cleanTopic } from "../src/discord/format";
import { decodeEntities } from "../src/utils/decodeEntities";
import { normalizeQuestions } from "../src/discord/session";
import { createDeps, handleTrivia } from "../src/discord/handlers";
import { fakeChannel, fakeCommand, mcq } from "./helpers";

describe("round 2 fixes", () => {
  it("truncate never splits a surrogate pair", () => {
    expect(truncate("😀".repeat(10), 4)).toBe("😀…");
  });
  it("cleanTopic collapses newlines and defangs @", () => {
    expect(cleanTopic("a\n@everyone")).toBe("a @​everyone");
  });
  it("decodeEntities leaves invalid code points untouched", () => {
    expect(decodeEntities("&#x1;&#x7f;&#xDC00;&#x110000;")).toBe("&#x1;&#x7f;&#xDC00;&#x110000;");
  });
  it("normalizeQuestions maps answer to the matching option text", () => {
    expect(normalizeQuestions([mcq(1, { options: ["Paris", "Rome"], answer: " paris " })])[0].correctIndex).toBe(0);
  });
  it("first question failure reports a permissions message", async () => {
    const channel = fakeChannel();
    channel.send.mockRejectedValue(new Error("Missing Access"));
    const deps = createDeps({ fetchQuestions: async () => [mcq(1)] });
    const i = fakeCommand({ channel });
    await handleTrivia(i, deps);
    expect(i.editReply.mock.calls.at(-1)[0].content).toMatch(/permissions/);
    expect(deps.games.size).toBe(0);
  });
});
