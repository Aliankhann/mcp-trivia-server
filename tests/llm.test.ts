import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const create = vi.hoisted(() => vi.fn());
const ctor = vi.hoisted(() => vi.fn());
const generateContent = vi.hoisted(() => vi.fn());
const getGenerativeModel = vi.hoisted(() => vi.fn());

vi.mock("openai", () => ({
  default: class {
    chat = { completions: { create } };
    constructor(opts: unknown) {
      ctor(opts);
    }
  },
}));
vi.mock("../src/clients/geminiClient", () => ({
  getGeminiClient: () => ({ getGenerativeModel }),
}));

import { generateText } from "../src/clients/llm";

const KEYS = ["LLM_PROVIDER", "LLM_BASE_URL", "LLM_API_KEY", "LLM_MODEL", "LLM_GEMINI_MODEL"];
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  KEYS.forEach((k) => {
    saved[k] = process.env[k];
    delete process.env[k];
  });
  vi.clearAllMocks();
  getGenerativeModel.mockReturnValue({ generateContent });
  generateContent.mockResolvedValue({ response: { text: () => "gem" } });
  create.mockResolvedValue({ choices: [{ message: { content: "oa" } }] });
});
afterEach(() => {
  KEYS.forEach((k) => {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  });
});

const openai = (env: Record<string, string> = {}) =>
  Object.assign(process.env, {
    LLM_PROVIDER: "openai-compatible",
    LLM_BASE_URL: "https://api.groq.com/openai/v1",
    LLM_API_KEY: "k",
    LLM_MODEL: "m",
    ...env,
  });

describe("generateText", () => {
  it("defaults to gemini with gemini-2.5-pro and 30s timeout", async () => {
    expect(await generateText("hi")).toBe("gem");
    expect(getGenerativeModel).toHaveBeenCalledWith({ model: "gemini-2.5-pro" }, { timeout: 30000 });
    expect(generateContent).toHaveBeenCalledWith("hi");
    expect(create).not.toHaveBeenCalled();
  });

  it("honors LLM_GEMINI_MODEL", async () => {
    process.env.LLM_GEMINI_MODEL = "gemini-x";
    await generateText("hi");
    expect(getGenerativeModel.mock.calls[0][0]).toEqual({ model: "gemini-x" });
  });

  it("rejects unknown provider", async () => {
    process.env.LLM_PROVIDER = "nope";
    await expect(generateText("hi")).rejects.toThrow(/Unknown LLM_PROVIDER/);
  });

  it("sends the expected openai-compatible request", async () => {
    openai();
    expect(await generateText("hi")).toBe("oa");
    expect(ctor).toHaveBeenCalledWith({
      apiKey: "k",
      baseURL: "https://api.groq.com/openai/v1",
      timeout: 30000,
      maxRetries: 1,
    });
    expect(create).toHaveBeenCalledWith({
      model: "m",
      messages: [{ role: "user", content: "hi" }],
      temperature: 0.2,
    });
  });

  it("adds json_object response_format only when json is requested", async () => {
    openai();
    await generateText("hi", { json: true });
    expect(create.mock.calls[0][0].response_format).toEqual({ type: "json_object" });
  });

  it("retries once without response_format when the provider rejects it", async () => {
    openai();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    create.mockRejectedValueOnce(Object.assign(new Error("bad"), { status: 400 }));
    expect(await generateText("hi", { json: true })).toBe("oa");
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[0][0].response_format).toEqual({ type: "json_object" });
    expect(create.mock.calls[1][0]).not.toHaveProperty("response_format");
  });

  it("does not retry non-rejection errors, and never retries twice", async () => {
    openai();
    create.mockRejectedValueOnce(Object.assign(new Error("down"), { status: 500 }));
    await expect(generateText("hi", { json: true })).rejects.toThrow("down");
    expect(create).toHaveBeenCalledTimes(1);
    create.mockReset();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    create.mockRejectedValue(Object.assign(new Error("still"), { status: 422 }));
    await expect(generateText("hi", { json: true })).rejects.toThrow("still");
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("does not use response_format (or retry) when json is not requested", async () => {
    openai();
    create.mockRejectedValue(Object.assign(new Error("bad"), { status: 400 }));
    await expect(generateText("hi")).rejects.toThrow("bad");
    expect(create).toHaveBeenCalledTimes(1);
  });

  it.each(["127.0.0.1", "[::1]"])("uses dummy key for %s", async (h) => {
    openai({ LLM_BASE_URL: `http://${h}:11434/v1` });
    delete process.env.LLM_API_KEY;
    await generateText("hi");
    expect(ctor.mock.calls[0][0].apiKey).toBe("ollama");
  });

  it("does not give a dummy key to non-local hosts", async () => {
    openai({ LLM_BASE_URL: "https://localhost.evil.com/v1" });
    delete process.env.LLM_API_KEY;
    await expect(generateText("hi")).rejects.toThrow("LLM_API_KEY");
  });

  it.each(["LLM_BASE_URL", "LLM_MODEL", "LLM_API_KEY"])("errors when %s is missing", async (k) => {
    openai();
    delete process.env[k];
    await expect(generateText("hi")).rejects.toThrow(k);
    expect(create).not.toHaveBeenCalled();
  });

  it("trims base url, model and key", async () => {
    openai({ LLM_BASE_URL: "https://x.test/v1\n", LLM_MODEL: " m2 ", LLM_API_KEY: "k2\n" });
    await generateText("hi");
    expect(ctor).toHaveBeenCalledWith({ apiKey: "k2", baseURL: "https://x.test/v1", timeout: 30000, maxRetries: 1 });
    expect(create.mock.calls[0][0].model).toBe("m2");
  });

  it.each(["LLM_BASE_URL", "LLM_MODEL", "LLM_API_KEY"])("treats whitespace-only %s as missing", async (k) => {
    openai({ [k]: "  \n" });
    await expect(generateText("hi")).rejects.toThrow(k);
    expect(create).not.toHaveBeenCalled();
  });

  it("uses dummy key for localhost (Ollama)", async () => {
    openai({ LLM_BASE_URL: "http://localhost:11434/v1" });
    delete process.env.LLM_API_KEY;
    await generateText("hi");
    expect(ctor.mock.calls[0][0].apiKey).toBe("ollama");
  });

  it("keeps an explicit key for localhost", async () => {
    openai({ LLM_BASE_URL: "http://localhost:11434/v1", LLM_API_KEY: "real" });
    await generateText("hi");
    expect(ctor.mock.calls[0][0].apiKey).toBe("real");
  });

  it.each([
    ["null content", { choices: [{ message: { content: null } }] }],
    ["no choices", { choices: [] }],
  ])("returns empty string for %s", async (_n, resp) => {
    openai();
    create.mockResolvedValue(resp);
    expect(await generateText("hi")).toBe("");
  });
});
