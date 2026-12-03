// src/clients/llm.ts
// Provider-agnostic text generation. LLM_PROVIDER = gemini (default) | openai-compatible.
import OpenAI from "openai";
import { getGeminiClient } from "./geminiClient";

export const LLM_TIMEOUT_MS = 30_000;

export interface GenerateTextOptions {
  /** Ask for a JSON object. Only for prompts returning an object, never an array. */
  json?: boolean;
}

const isLocalUrl = (url: string): boolean => {
  try {
    const host = new URL(url).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  } catch {
    return false;
  }
};

const generateWithGemini = async (prompt: string): Promise<string> => {
  const model = getGeminiClient().getGenerativeModel(
    { model: process.env.LLM_GEMINI_MODEL || "gemini-2.5-pro" },
    { timeout: LLM_TIMEOUT_MS }
  );
  const result = await model.generateContent(prompt);
  return result.response.text() ?? "";
};

const isRejection = (err: unknown): boolean => {
  const status = (err as { status?: unknown } | null)?.status;
  return status === 400 || status === 422;
};

const generateWithOpenAICompatible = async (
  prompt: string,
  opts: GenerateTextOptions
): Promise<string> => {
  const baseURL = process.env.LLM_BASE_URL?.trim();
  const model = process.env.LLM_MODEL?.trim();
  if (!baseURL) throw new Error("LLM_BASE_URL is not set (required when LLM_PROVIDER=openai-compatible)");
  if (!model) throw new Error("LLM_MODEL is not set (required when LLM_PROVIDER=openai-compatible)");
  const apiKey = process.env.LLM_API_KEY?.trim() || (isLocalUrl(baseURL) ? "ollama" : "");
  if (!apiKey) throw new Error("LLM_API_KEY is not set (required unless LLM_BASE_URL is localhost)");

  const client = new OpenAI({ apiKey, baseURL, timeout: LLM_TIMEOUT_MS, maxRetries: 1 });
  const base = {
    model,
    messages: [{ role: "user" as const, content: prompt }],
    temperature: 0.2,
  };
  let completion;
  if (opts.json) {
    try {
      completion = await client.chat.completions.create({
        ...base,
        response_format: { type: "json_object" as const },
      });
    } catch (err) {
      if (!isRejection(err)) throw err;
      console.warn("Provider rejected response_format; retrying once without it.");
      completion = await client.chat.completions.create(base);
    }
  } else {
    completion = await client.chat.completions.create(base);
  }
  return completion.choices?.[0]?.message?.content ?? "";
};

export const generateText = async (
  prompt: string,
  opts: GenerateTextOptions = {}
): Promise<string> => {
  const provider = (process.env.LLM_PROVIDER || "gemini").trim().toLowerCase();
  switch (provider) {
    case "gemini":
      return generateWithGemini(prompt);
    case "openai-compatible":
      return generateWithOpenAICompatible(prompt, opts);
    default:
      throw new Error(`Unknown LLM_PROVIDER "${provider}". Use "gemini" or "openai-compatible".`);
  }
};
