import { GoogleGenerativeAI } from "@google/generative-ai";

let gemini: GoogleGenerativeAI | null = null;

export const getGeminiClient = () => {
  if (!gemini) {
    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    if (!apiKey) {
      throw new Error("Neither GOOGLE_API_KEY nor GEMINI_API_KEY is set");
    }
    gemini = new GoogleGenerativeAI(apiKey);
  }
  return gemini;
};
