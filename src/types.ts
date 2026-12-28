export const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type CefrLevel = (typeof CEFR_LEVELS)[number];

export interface SongInput {
  title: string;
  artist: string;
  sourceLanguage: string;
  targetLanguage: string;
  lyrics: string;
  genre?: string;
  /** How well the learner knows sourceLanguage. Without it, lessons are pitched at the song's own level. */
  learnerLevel?: CefrLevel;
}

export interface VocabItem {
  term: string;
  type: "slang" | "idiom" | "standard" | "colloquial";
  register: "formal" | "neutral" | "informal" | "vulgar" | "archaic";
  definition: string;
  exampleLine: string;
  difficulty: 1 | 2 | 3;
}

export interface GrammarPattern {
  pattern: string;
  explanation: string;
  exampleLine: string;
}

export interface ExtractedConcepts {
  level: CefrLevel;
  vocabulary: VocabItem[];
  grammarPatterns: GrammarPattern[];
  culturalNotes: string[];
}

export interface Exercise {
  type: "gap-fill" | "translation" | "multiple-choice" | "free-write";
  prompt: string;
  answer: string;
  hint?: string;
}

export interface ReviewSchedule {
  initialReviewDays: number;
  intervals: number[];
}

export interface LearningUnit {
  order: number;
  title: string;
  focusType: "vocabulary" | "grammar" | "culture" | "pronunciation";
  items: string[];
  exercises: Exercise[];
  reviewSchedule: ReviewSchedule;
}

export interface LearningPlan {
  summary: string;
  estimatedHours: number;
  units: LearningUnit[];
}

export interface Env {
  DB: D1Database;
  JOB_QUEUE: Queue;
  ANTHROPIC_API_KEY: string;
  ANTHROPIC_MODEL: string;
  OPENAI_API_KEY: string;
  API_KEY: string;
}

export interface JobMessage {
  jobId: string;
}
