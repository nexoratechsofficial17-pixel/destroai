/**
 * Destro AI – Study Mode
 * Tutor prompts, flashcard generation, and quiz system
 * Built on top of existing chat engine + AI Memory.
 * 
 * All secrets remain server-side only.
 */

/** Educational levels supported */
export type EducationalLevel = 
  | "primary"
  | "secondary" 
  | "high_school"
  | "undergraduate"
  | "graduate"
  | "general";

/** Subject areas */
export type Subject = 
  | "mathematics"
  | "physics"
  | "chemistry"
  | "biology"
  | "history"
  | "geography"
  | "english"
  | "programming"
  | "business"
  | "general";

/** Flashcard interface */
export interface Flashcard {
  id: string;
  question: string;
  answer: string;
  subject: Subject;
  level: EducationalLevel;
  created_at: string;
  category: string;
}

/** Quiz question interface */
export interface QuizQuestion {
  id: string;
  question: string;
  options: string[]; // 4 options
  correctIndex: number; // Which option is correct (0-3)
  subject: Subject;
  level: EducationalLevel;
  category: string;
  explanation?: string;
}

/** Quiz result interface */
export interface QuizResult {
  score: number; // number correct
  total: number;
  percentage: number;
  wrong_questions: QuizQuestion[];
  completed_at: string;
}

/** Study session state */
export interface StudySession {
  id: string;
  subject: Subject;
  level: EducationalLevel;
  started_at: string;
  finished_at?: string;
  flashcards: Flashcard[];
  current_card_index: number;
  correct_count: number;
  incorrect_count: number;
  quiz_history: QuizResult[];
}

/** Generate a tutor prompt based on subject and level */
export function generateTutorPrompt(
  subject: Subject,
  level: EducationalLevel,
  topic: string,
  context?: string
): string {
  const templates: Record<Subject, Record<EducationalLevel, string>> = {
    general: {
      primary: "Explain {topic} simply.",
      secondary: "Explain {topic} with examples.",
      high_school: "Explain {topic} clearly.",
      undergraduate: "Explain {topic} in detail.",
      graduate: "Explain {topic} with advanced examples.",
      general: "Explain {topic} clearly.",
    },
    mathematics: {
      primary: "Explain {topic} in simple terms a 10-year-old can understand, with examples.",
      secondary: "Explain {topic} with step-by-step solutions and formulas.",
      high_school: "Explain {topic} with derivations and real-world applications.",
      undergraduate: "Explain {topic} with mathematical rigor and proofs.",
      graduate: "Explain {topic} with advanced concepts and current research.",
      general: "Explain {topic} clearly and comprehensively.",
    },
    programming: {
      primary: "Explain {topic} with simple code examples for beginners.",
      secondary: "Explain {topic} with best practices and common pitfalls.",
      high_school: "Explain {topic} with architecture diagrams and use cases.",
      undergraduate: "Explain {topic} with design patterns and scalability considerations.",
      graduate: "Explain {topic} with system design and trade-off analysis.",
      general: "Explain {topic} for developers.",
    },
    physics: {
      primary: "Explain {topic} using everyday examples.",
      secondary: "Explain {topic} with formulas and calculations.",
      high_school: "Explain {topic} with derivations and real-world applications.",
      undergraduate: "Explain {topic} with mathematical rigor.",
      graduate: "Explain {topic} with advanced theoretical concepts.",
      general: "Explain {topic} clearly.",
    },
    chemistry: {
      primary: "Explain {topic} with basic concepts and examples.",
      secondary: "Explain {topic} with chemical equations and reactions.",
      high_school: "Explain {topic} with stoichiometry and patterns.",
      undergraduate: "Explain {topic} with thermodynamics and kinetics.",
      graduate: "Explain {topic} with quantum chemistry and research.",
      general: "Explain {topic} clearly.",
    },
    biology: {
      primary: "Explain {topic} with simple diagrams and examples.",
      secondary: "Explain {topic} with cell processes and systems.",
      high_school: "Explain {topic} with evolution and ecosystems.",
      undergraduate: "Explain {topic} with molecular biology and genetics.",
      graduate: "Explain {topic} with systems biology and research.",
      general: "Explain {topic} clearly.",
    },
    history: {
      primary: "Explain {topic} in simple story format.",
      secondary: "Explain {topic} with key dates and events.",
      high_school: "Explain {topic} with causes and consequences.",
      undergraduate: "Explain {topic} with historiographical context.",
      graduate: "Explain {topic} with primary source analysis.",
      general: "Explain {topic} clearly.",
    },
    geography: {
      primary: "Explain {topic} with maps and basic facts.",
      secondary: "Explain {topic} with regions, climate, and economy.",
      high_school: "Explain {topic} with physical and human geography.",
      undergraduate: "Explain {topic} with spatial analysis and GIS.",
      graduate: "Explain {topic} with geographic theory and research.",
      general: "Explain {topic} clearly.",
    },
    english: {
      primary: "Explain {topic} grammar rules with examples.",
      secondary: "Explain {topic} writing techniques and style.",
      high_school: "Explain {topic} literary devices and analysis.",
      undergraduate: "Explain {topic} literary criticism and theory.",
      graduate: "Explain {topic} with advanced theoretical frameworks.",
      general: "Explain {topic} clearly.",
    },
    business: {
      primary: "Explain {topic} with basic business concepts.",
      secondary: "Explain {topic} with case studies and strategies.",
      high_school: "Explain {topic} with business models and plans.",
      undergraduate: "Explain {topic} with market analysis and finance.",
      graduate: "Explain {topic} with organizational behavior and strategy.",
      general: "Explain {topic} clearly.",
    },
  };

  const template = templates[subject]?.[level] || templates.general.general;
  if (!template) {
    return `Explain ${topic} clearly and comprehensively.`;
  }
  return template.replace("{topic}", topic);
};

/** Generate a flashcard from text content */
export function generateFlashcard(
  text: string,
  subject: Subject,
  level: EducationalLevel,
  topic?: string
): Flashcard {
  const cardId = `fc-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const createdAt = new Date().toISOString();
  
  const category = topic || extractTopic(text, subject);
  
  const question = generateTutorPrompt(subject, level, category);
  const answer = extractKeyAnswer(text, subject, level);
  
  return {
    id: cardId,
    question,
    answer,
    subject,
    level,
    created_at: createdAt,
    category,
  };
};

/** Extract topic from text */
function extractTopic(text: string, subject: Subject): string {
  const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 10);
  return sentences[0] || "general concept";
};

/** Extract key answer from text */
function extractKeyAnswer(text: string, subject: Subject, level: EducationalLevel): string {
  const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 0);
  if (sentences.length === 0) return "";
  if (sentences.length === 1) return sentences[0] ?? "";
  return sentences.slice(0, 3).join(". ") + ".";
};

/** Generate distractors for a quiz question */
function generateDistractors(
  correctAnswer: string,
  allFlashcards: Flashcard[]
): string[] {
  const distractors: string[] = [];
  const otherFlashcards = allFlashcards.filter(f => f.answer !== correctAnswer);
  const candidates = otherFlashcards.slice(0, 3).map(f => f.answer);
  return candidates.slice(0, 3);
}

/** Shuffle array using Fisher-Yates */
function shuffleArray<T>(array: T[]): T[] {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
};

/** Generate a quiz from flashcards */
export function generateQuiz(
  flashcards: Flashcard[],
  numQuestions: number = 5
): QuizQuestion[] {
  const questions: QuizQuestion[] = [];
  const usedIndices = new Set<number>();
  
  const questionsToGenerate = Math.min(numQuestions, flashcards.length);
  
  for (let i = 0; i < questionsToGenerate; i++) {
    let randomIdx: number;
    do {
      randomIdx = Math.floor(Math.random() * flashcards.length);
    } while (usedIndices.has(randomIdx));
    
    usedIndices.add(randomIdx);
    const fc = flashcards[randomIdx]!;
    
    const distractors = generateDistractors(fc.answer, flashcards);
    const allOptions = shuffleArray([fc.answer, ...distractors]);
    
    questions.push({
      id: `qz-${Date.now()}-${i}`,
      question: fc.question,
      options: allOptions,
      correctIndex: allOptions.indexOf(fc.answer),
      subject: fc.subject,
      level: fc.level,
      category: fc.category,
      explanation: fc.answer,
    });
  }
  
  return questions;
};

/** Generate quiz from text */
export function generateQuizFromText(
  text: string,
  subject: Subject,
  level: EducationalLevel,
  numQuestions: number = 5
): { flashcards: Flashcard[]; quiz: QuizQuestion[] } {
  const flashcards: Flashcard[] = [];
  const numFlashcards = Math.min(5, Math.max(1, Math.floor(text.split(/[.!?]+/).length / 3)));
  
  for (let i = 0; i < numFlashcards; i++) {
    flashcards.push(generateFlashcard(text, subject, level));
  }
  
  const quiz = generateQuiz(flashcards, numQuestions);
  
  return { flashcards, quiz };
}

/** Study session manager (localStorage) */
export class StudySessionManager {
  private static STORAGE_KEY = "destro_study_sessions";
  
  static saveSession(session: StudySession): void {
    try {
      const sessions = this.getAllSessions();
      sessions.push(session);
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(sessions));
    } catch (e) {
      console.error("Could not save study session", e);
    }
  }
  
  static getAllSessions(): StudySession[] {
    try {
      const data = localStorage.getItem(this.STORAGE_KEY);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      return [];
    }
  }
  
  static getSession(sessionId: string): StudySession | undefined {
    return this.getAllSessions().find(s => s.id === sessionId);
  }
  
  static updateSession(updatedSession: StudySession): void {
    const sessions = this.getAllSessions();
    const index = sessions.findIndex(s => s.id === updatedSession.id);
    if (index >= 0) {
      sessions[index] = updatedSession;
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(sessions));
    }
  }
  
  static deleteSession(sessionId: string): void {
    const sessions = this.getAllSessions().filter(s => s.id !== sessionId);
    localStorage.setItem(this.STORAGE_KEY, JSON.stringify(sessions));
  }
}