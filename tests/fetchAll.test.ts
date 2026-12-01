import { describe, it, expect, vi, beforeEach } from "vitest";

const fetchQuestions = vi.fn();
vi.mock("../src/apis", () => ({
  registeredTriviaAPIs: [
    { id: "a", categories: ["X"], fetchQuestions: (c: any, d: any) => fetchQuestions("a", c, d) },
    { id: "b", categories: ["Y"], fetchQuestions: (c: any, d: any) => fetchQuestions("b", c, d) },
  ],
}));
vi.mock("../src/services/matchCategories", () => ({ matchCategoriesToTopic: vi.fn() }));

import { fetchAllTriviaAPIs } from "../src/services/fetchAllTriviaApis";
import { matchCategoriesToTopic } from "../src/services/matchCategories";

describe("fetchAllTriviaAPIs", () => {
  beforeEach(() => {
    fetchQuestions.mockReset();
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  it("passes matched categories and flattens results", async () => {
    vi.mocked(matchCategoriesToTopic).mockResolvedValue({ a: "X", b: null });
    fetchQuestions.mockImplementation(async (id) => [{ question: id }]);
    const out = await fetchAllTriviaAPIs("t");
    expect(out).toEqual([{ question: "a" }, { question: "b" }]);
    expect(fetchQuestions).toHaveBeenCalledWith("a", "X", "medium");
    expect(fetchQuestions).toHaveBeenCalledWith("b", null, "medium");
  });

  it("passes the requested difficulty to every API", async () => {
    vi.mocked(matchCategoriesToTopic).mockResolvedValue({ a: "X", b: "Y" });
    fetchQuestions.mockResolvedValue([]);
    await fetchAllTriviaAPIs("t", "hard");
    expect(fetchQuestions).toHaveBeenCalledWith("a", "X", "hard");
    expect(fetchQuestions).toHaveBeenCalledWith("b", "Y", "hard");
  });

  it("propagates API errors", async () => {
    vi.mocked(matchCategoriesToTopic).mockResolvedValue({ a: "X", b: "Y" });
    fetchQuestions.mockRejectedValue(new Error("down"));
    await expect(fetchAllTriviaAPIs("t")).rejects.toThrow("down");
  });
});
