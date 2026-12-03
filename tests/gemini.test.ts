import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const generateContent = vi.fn();
vi.mock("@google/generative-ai", () => ({
  GoogleGenerativeAI: vi.fn().mockImplementation(function (this: any, key: string) {
    this.key = key;
    this.getGenerativeModel = () => ({ generateContent });
  }),
}));

const text = (t: string) => ({ response: { text: () => t } });

describe("geminiClient", () => {
  const env = { ...process.env };
  beforeEach(() => vi.resetModules());
  afterEach(() => { process.env = { ...env }; });

  it("falls back to GOOGLE_API_KEY", async () => {
    delete process.env.GEMINI_API_KEY;
    process.env.GOOGLE_API_KEY = "g-key";
    const { getGeminiClient } = await import("../src/clients/geminiClient");
    expect((getGeminiClient() as any).key).toBe("g-key");
  });

  it("prefers GEMINI_API_KEY and throws when none set", async () => {
    process.env.GEMINI_API_KEY = "gem";
    process.env.GOOGLE_API_KEY = "goo";
    let mod = await import("../src/clients/geminiClient");
    expect((mod.getGeminiClient() as any).key).toBe("gem");
    vi.resetModules();
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    mod = await import("../src/clients/geminiClient");
    expect(() => mod.getGeminiClient()).toThrow(/GOOGLE_API_KEY/);
  });
});

describe("matchCategoriesToTopic", () => {
  beforeEach(() => {
    vi.resetModules();
    generateContent.mockReset();
    process.env.GOOGLE_API_KEY = "k";
  });
  const load = async () => (await import("../src/services/matchCategories")).matchCategoriesToTopic;

  it("accepts a valid category", async () => {
    generateContent.mockResolvedValue(text('{"openTDB":"History"}'));
    expect(await (await load())("rome")).toEqual({ openTDB: "History" });
  });
  it("nulls invalid categories", async () => {
    generateContent.mockResolvedValue(text('{"openTDB":"Nonsense"}'));
    expect(await (await load())("rome")).toEqual({ openTDB: null });
  });
  it("parses code-fenced JSON", async () => {
    generateContent.mockResolvedValue(text('```json\n{"openTDB":"Animals"}\n```'));
    expect(await (await load())("cats")).toEqual({ openTDB: "Animals" });
  });
  it("throws on invalid JSON", async () => {
    generateContent.mockResolvedValue(text("not json"));
    await expect((await load())("x")).rejects.toThrow(/Model returned invalid JSON/);
  });
  it("throws when JSON is not an object", async () => {
    generateContent.mockResolvedValue(text("[1]"));
    await expect((await load())("x")).rejects.toThrow(/JSON object/);
  });
});

describe("rateRelevanceToTopic", () => {
  beforeEach(() => {
    vi.resetModules();
    generateContent.mockReset();
    process.env.GOOGLE_API_KEY = "k";
  });
  const load = async () => (await import("../src/services/rateRelevanceToTopic")).rateRelevanceToTopic;
  const q = (n: number) => ({ question: `q${n}`, options: ["a", "b"], answer: "a", metadata: null });

  it("returns [] and skips Gemini when no questions", async () => {
    expect(await (await load())("t", [])).toEqual([]);
    expect(generateContent).not.toHaveBeenCalled();
  });
  it("maps rated items and handles fenced JSON", async () => {
    generateContent.mockResolvedValue(
      text('```\n[{"question":"q1","options":["a","b"],"answer":"a","relevanceScore":4},{"question":"q2","options":["a","b"],"answer":"b"}]\n```')
    );
    const out = await (await load())("t", [q(1), q(2)]);
    expect(out[0].metadata).toEqual({ relevanceScore: 4 });
    expect(out[1].metadata).toEqual({ relevanceScore: null });
  });
  it("asks for min(5, available) questions in the prompt", async () => {
    generateContent.mockResolvedValue(text("[]"));
    await (await load())("t", [q(1), q(2)]);
    expect(generateContent.mock.calls[0][0]).toContain("choose the 2 most relevant questions");
    generateContent.mockClear();
    await (await load())("t", Array.from({ length: 20 }, (_, i) => q(i)), 3);
    expect(generateContent.mock.calls[0][0]).toContain("choose the 3 most relevant");
  });
  it("caps result length", async () => {
    generateContent.mockResolvedValue(text(JSON.stringify([q(1), q(2), q(3)])));
    expect(await (await load())("t", [q(1), q(2), q(3)], 2)).toHaveLength(2);
  });
  it("throws on bad structure / non-array / bad JSON", async () => {
    const f = await load();
    generateContent.mockResolvedValue(text('[{"question":1}]'));
    await expect(f("t", [q(1)])).rejects.toThrow(/Model returned a question with invalid structure/);
    generateContent.mockResolvedValue(text("{}"));
    await expect(f("t", [q(1)])).rejects.toThrow(/array/);
    generateContent.mockResolvedValue(text("oops"));
    await expect(f("t", [q(1)])).rejects.toThrow(/Model returned invalid JSON/);
  });
});
