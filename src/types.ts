export const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type CefrLevel = (typeof CEFR_LEVELS)[number];

export interface SongInput {
  title: string;
  artist: string;
  sourceLanguage: string;
  targetLanguage: string;
  lyrics: string;
  genre?: string;
  /** Where to hear the song. */
  songUrl?: string;
  /** How well the learner knows sourceLanguage. Without it, lessons are pitched at the song's own level. */
  learnerLevel?: CefrLevel;
}

export interface LyricsMatch {
  title: string;
  artist: string;
  lyrics: string;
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
  /** Empty when the title needs no translation. Missing from lessons made before it was added. */
  titleTranslation?: string;
  /** What the song is about. Missing from lessons made before it was added. */
  songSummary?: string;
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
  /** No other answer is right. Missing from lessons made before it was added. */
  singleAnswer?: boolean;
}

export interface Mark {
  verdict: "right" | "nearly" | "wrong";
  /** The learner's answer with its mistakes fixed; empty when it is right. */
  correction: string;
  feedback: string;
}

/** The latest marked answer to an exercise, numbered from 0 across the whole lesson. */
export interface MarkedAnswer extends Mark {
  exercise: number;
  answer: string;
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

export interface JobMessage {
  jobId: string;
}
