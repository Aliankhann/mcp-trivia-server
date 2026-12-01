import { describe, it, expect, vi, beforeEach } from "vitest";
import axios from "axios";
import { openTDBApi, REQUEST_TIMEOUT_MS } from "../src/apis/OpenTDB/openTDBClient";

vi.mock("axios", () => ({ default: { get: vi.fn() } }));
const get = vi.mocked(axios.get);
const failWith = (e: Error) => get.mockImplementation(async () => { throw e; });

describe("openTDB client", () => {
  beforeEach(() => { get.mockReset(); });

  it("returns [] without calling the API when category is null", async () => {
    expect(await openTDBApi.fetchQuestions(null)).toEqual([]);
    expect(get).not.toHaveBeenCalled();
  });

  it("maps results, includes the answer in shuffled options, decodes entities, sets timeout", async () => {
    get.mockResolvedValue({
      data: {
        results: [
          { question: "Who said &quot;hi&quot;?", correct_answer: "Caf&eacute;", incorrect_answers: ["A", "B", "C"], category: "History", difficulty: "medium", type: "multiple" },
        ],
      },
    });
    const out = await openTDBApi.fetchQuestions("History");
    expect(out).toHaveLength(1);
    expect(out[0].question).toBe('Who said "hi"?');
    expect(out[0].answer).toBe("Café");
    expect([...out[0].options].sort()).toEqual(["A", "B", "C", "Café"]);
    expect(out[0].metadata).toEqual({ category: "History", difficulty: "medium", type: "multiple" });
    const [, cfg] = get.mock.calls[0];
    expect(cfg?.params.category).toBe(23);
    expect(cfg?.timeout).toBe(REQUEST_TIMEOUT_MS);
  });

  it("shuffles options (answer not always first/last)", async () => {
    get.mockResolvedValue({
      data: { results: [{ question: "q", correct_answer: "x", incorrect_answers: ["a", "b", "c"] }] },
    });
    const positions = new Set<number>();
    for (let n = 0; n < 60; n++) positions.add((await openTDBApi.fetchQuestions("Art"))[0].options.indexOf("x"));
    expect(positions.size).toBeGreaterThan(1);
  });

  it("handles missing results", async () => {
    get.mockResolvedValue({ data: { response_code: 1 } });
    expect(await openTDBApi.fetchQuestions("Art")).toEqual([]);
  });

  it("propagates network errors", async () => {
    failWith(new Error("network down"));
    await expect(openTDBApi.fetchQuestions("Art")).rejects.toThrow("network down");
  });

  it("exposes category names", () => {
    expect(openTDBApi.categories).toContain("History");
  });
});
