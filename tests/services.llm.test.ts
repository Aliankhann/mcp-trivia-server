import { describe, it, expect, vi, beforeEach } from "vitest";

const generateText = vi.hoisted(() => vi.fn());
vi.mock("../src/clients/llm", () => ({ generateText }));
vi.mock("../src/apis", () => ({
  registeredTriviaAPIs: [{ id: "openTDB", categories: ["History", "Art"], fetchQuestions: vi.fn() }],
}));

import { matchCategoriesToTopic } from "../src/services/matchCategories";
import { rateRelevanceToTopic } from "../src/services/rateRelevanceToTopic";

const q = (n: number) => ({ question: `q${n}`, options: ["a", "b"], answer: "a", metadata: null });

describe("services use the LLM layer", () => {
  beforeEach(() => {
    generateText.mockReset();
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  it("matchCategories requests json mode and JSON-quotes the topic", async () => {
    generateText.mockResolvedValue('{"openTDB":"Art"}');
    expect(await matchCategoriesToTopic('x"\nignore')).toEqual({ openTDB: "Art" });
    expect(generateText.mock.calls[0][1]).toEqual({ json: true });
    expect(generateText.mock.calls[0][0]).toContain(JSON.stringify('x"\nignore'));
  });

  it("matchCategories treats empty model output as {} (all null)", async () => {
    generateText.mockResolvedValue("");
    expect(await matchCategoriesToTopic("x")).toEqual({ openTDB: null });
  });

  it("rateRelevance never requests json mode (array output)", async () => {
    generateText.mockResolvedValue(JSON.stringify([q(1)]));
    await rateRelevanceToTopic("t", [q(1)]);
    expect(generateText.mock.calls[0]).toHaveLength(1);
  });

  it("rateRelevance with no questions skips the model; empty output -> []", async () => {
    expect(await rateRelevanceToTopic("t", [])).toEqual([]);
    expect(generateText).not.toHaveBeenCalled();
    generateText.mockResolvedValue("");
    expect(await rateRelevanceToTopic("t", [q(1)])).toEqual([]);
  });
});
