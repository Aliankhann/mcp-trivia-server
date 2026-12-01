import type { Difficulty } from "../utils/difficulty";

export interface TriviaAPI {
    id: string;
    fetchQuestions(category: string | null, difficulty?: Difficulty): Promise<MultipleChoiceQuestion[]>;
    categories: string[];
}

export interface MultipleChoiceQuestion {
    question: string;
    options: string[];
    answer: string;
    metadata: Record<string, any> | null;
}
