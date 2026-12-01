// src/apis/OpenTDB/openTDBClient.ts
import axios from "axios";
import { TriviaAPI, MultipleChoiceQuestion } from "../BaseTriviaApi";
import { decodeEntities } from "../../utils/decodeEntities";
import { baseUrl, params } from "./constants";
import { Difficulty, DEFAULT_DIFFICULTY } from "../../utils/difficulty";

export const REQUEST_TIMEOUT_MS = 10_000;

const fetchQuestions = async (
  category: string | null,
  difficulty: Difficulty = DEFAULT_DIFFICULTY
): Promise<MultipleChoiceQuestion[]> => {
  if (!category) {
    return [];
  }

  const paramsObj: Record<string, any> = {
    ...params,
    category: params.category[category],
  };
  // "mixed" = no difficulty filter
  if (difficulty === "mixed") delete paramsObj.difficulty;
  else paramsObj.difficulty = difficulty;

  const response = await axios.get(baseUrl, {
    params: paramsObj,
    timeout: REQUEST_TIMEOUT_MS,
  });

  console.log(
    "openTDBApi response.data.results",
    paramsObj,
    response.data.results?.length
  );

  const results = response.data.results || [];

  const mapped: MultipleChoiceQuestion[] = results.map((q: any) => {
    const correct = decodeEntities(String(q.correct_answer));
    const allOptions = [
      ...(q.incorrect_answers || []).map((a: string) => decodeEntities(String(a))),
      correct,
    ];

    // simple shuffle
    for (let i = allOptions.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [allOptions[i], allOptions[j]] = [allOptions[j], allOptions[i]];
    }

    return {
      question: decodeEntities(String(q.question)),
      options: allOptions,
      answer: correct,
      metadata: {
        category: q.category,
        difficulty: q.difficulty,
        type: q.type,
      },
    };
  });

  return mapped;
};

export const openTDBApi: TriviaAPI = {
  id: "openTDB",
  fetchQuestions,
  categories: Object.keys(params.category),
};
