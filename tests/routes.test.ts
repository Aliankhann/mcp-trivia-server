import { describe, it, expect, vi, beforeEach, afterAll, beforeAll } from "vitest";
import type { AddressInfo } from "net";
import type { Server } from "http";

vi.mock("../src/services/fetchAllTriviaApis", () => ({ fetchAllTriviaAPIs: vi.fn() }));
vi.mock("../src/services/rateRelevanceToTopic", () => ({ rateRelevanceToTopic: vi.fn() }));

import app from "../src/index";
import { fetchAllTriviaAPIs } from "../src/services/fetchAllTriviaApis";
import { rateRelevanceToTopic } from "../src/services/rateRelevanceToTopic";

let server: Server;
let base: string;
beforeAll(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((r) => server.close(r)));

const post = (body: unknown) =>
  fetch(`${base}/generate-questions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

describe("express app", () => {
  beforeEach(() => {
    vi.mocked(fetchAllTriviaAPIs).mockReset();
    vi.mocked(rateRelevanceToTopic).mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  it("GET /health", async () => {
    const r = await fetch(`${base}/health`);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ status: "ok" });
  });

  it("400 without topic", async () => {
    const r = await post({});
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: "Missing topic." });
  });

  it("200 with questions", async () => {
    const qs = [{ question: "q", options: ["a", "b"], answer: "a", metadata: null }];
    vi.mocked(fetchAllTriviaAPIs).mockResolvedValue(qs);
    vi.mocked(rateRelevanceToTopic).mockResolvedValue(qs);
    const r = await post({ topic: "x" });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual(qs);
    expect(rateRelevanceToTopic).toHaveBeenCalledWith("x", qs);
  });

  it("passes a valid difficulty through, defaulting to medium", async () => {
    vi.mocked(fetchAllTriviaAPIs).mockResolvedValue([]);
    vi.mocked(rateRelevanceToTopic).mockResolvedValue([]);
    await post({ topic: "x", difficulty: "hard" });
    expect(fetchAllTriviaAPIs).toHaveBeenLastCalledWith("x", "hard");
    await post({ topic: "x" });
    expect(fetchAllTriviaAPIs).toHaveBeenLastCalledWith("x", "medium");
  });

  it("400 on invalid difficulty without calling the pipeline", async () => {
    for (const d of ["insane", 3, "HARD"]) {
      const r = await post({ topic: "x", difficulty: d });
      expect(r.status).toBe(400);
    }
    expect(fetchAllTriviaAPIs).not.toHaveBeenCalled();
  });

  it("500 when the pipeline throws", async () => {
    vi.mocked(fetchAllTriviaAPIs).mockRejectedValue(new Error("boom"));
    const r = await post({ topic: "x" });
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({ error: "Failed to generate questions." });
  });
});
