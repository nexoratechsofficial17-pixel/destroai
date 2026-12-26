import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowLeft, BookOpen } from "lucide-react";
import { STUDY_CARDS } from "@/lib/study-cards";
import { StudyTutor } from "@/components/study-tutor";
import { StudySessionManager, type EducationalLevel, type Subject, type StudySession, type QuizQuestion } from "@/lib/study-mode";

export const Route = createFileRoute("/_authenticated/study")({
  head: () => ({ meta: [{ title: "Study Mode — Destro AI" }] }),
  component: StudyPage,
});

function StudyPage() {
  const [subject, setSubject] = useState<Subject>("mathematics");
  const [level, setLevel] = useState<EducationalLevel>("general");
  const [session, setSession] = useState<StudySession | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [quiz, setQuiz] = useState<QuizQuestion[]>([]);
  const [quizIndex, setQuizIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [quizDone, setQuizDone] = useState(false);

  function start() {
    const now = new Date().toISOString();
    const cards = STUDY_CARDS[subject].map(([question, answer], i) => ({
      id: `card-${i}`, question, answer, subject, level, created_at: now, category: subject,
    }));
    setSession({ id: `study-${Date.now()}`, subject, level, started_at: now,
      flashcards: cards, current_card_index: 0, correct_count: 0, incorrect_count: 0, quiz_history: [] });
    setRevealed(false); setQuiz([]); setQuizDone(false); setScore(0); setQuizIndex(0);
  }

  function review(correct: boolean) {
    if (!session) return;
    const next = { ...session, current_card_index: session.current_card_index + 1,
      correct_count: session.correct_count + Number(correct),
      incorrect_count: session.incorrect_count + Number(!correct) };
    if (next.current_card_index >= next.flashcards.length) {
      next.finished_at = new Date().toISOString();
      StudySessionManager.saveSession(next);
    }
    setSession(next); setRevealed(false);
  }

  function beginQuiz() {
    if (!session) return;
    const cards = session.flashcards;
    setQuiz(cards.map((card, index) => {
      const options = [...cards.slice(index), ...cards.slice(0, index)].map(c => c.answer);
      return { id: card.id, question: card.question, options, correctIndex: 0,
        subject, level, category: subject, explanation: card.answer };
    }).map((q, index) => {
      const options = [...q.options.slice(0, index + 1), ...q.options.slice(index + 1)];
      const correct = options.shift()!;
      options.splice(index % q.options.length, 0, correct);
      return { ...q, options, correctIndex: index % q.options.length };
    }));
    setQuizIndex(0); setScore(0); setQuizDone(false);
  }

  function answer(index: number) {
    const current = quiz[quizIndex];
    if (!current) return;
    if (index === current.correctIndex) setScore(s => s + 1);
    if (quizIndex + 1 === quiz.length) setQuizDone(true);
    else setQuizIndex(i => i + 1);
  }

  const card = session?.flashcards[session.current_card_index];
  const question = quiz[quizIndex];
  const button = "btn-gradient rounded-xl px-4 py-2 text-sm font-medium";
  return <div className="mx-auto w-full max-w-4xl overflow-y-auto px-4 py-8">
    <Link to="/chat" className="inline-flex items-center gap-2 text-sm text-muted-foreground"><ArrowLeft className="h-4 w-4" /> Back to chats</Link>
    <h1 className="mt-5 flex items-center gap-3 font-display text-3xl font-semibold"><BookOpen /> Study Mode</h1>
    <p className="mt-2 text-sm text-muted-foreground">Study with an AI tutor, review flashcards and test your understanding.</p>
    <StudyTutor subject={subject} level={level} />
    <div className="mt-6 grid gap-5 lg:grid-cols-[260px_1fr]">
      <aside className="glass-card space-y-4 rounded-2xl p-4">
        <label className="block text-sm">Subject
          <select className="mt-1 w-full rounded-lg border border-border bg-background p-2" value={subject}
            onChange={e => { setSubject(e.target.value as Subject); setSession(null); setQuiz([]); }}>
            {Object.keys(STUDY_CARDS).map(s => <option key={s} value={s}>{s[0]!.toUpperCase() + s.slice(1)}</option>)}
          </select>
        </label>
        <label className="block text-sm">Level
          <select className="mt-1 w-full rounded-lg border border-border bg-background p-2" value={level}
            onChange={e => { setLevel(e.target.value as EducationalLevel); setSession(null); setQuiz([]); }}>
            {["primary", "secondary", "high_school", "undergraduate", "graduate", "general"].map(l =>
              <option key={l} value={l}>{l.replace("_", " ")}</option>)}
          </select>
        </label>
        <p className="text-xs text-muted-foreground">Starter cards cover the same core concepts at every level.</p>
        <button className={button} onClick={start}>{session ? "Restart cards" : "Start flashcards"}</button>
      </aside>
      <section className="glass-card space-y-4 rounded-2xl p-5">
        {!session && <p className="text-muted-foreground">Choose a subject to begin.</p>}
        {session && !quiz.length && card && <>
          <p className="text-xs text-muted-foreground">Card {session.current_card_index + 1} of {session.flashcards.length}</p>
          <h2 className="text-xl font-semibold">{card.question}</h2>
          {revealed ? <>
            <p>{card.answer}</p>
            <div className="flex gap-3">
              <button className={button} onClick={() => review(true)}>Got it</button>
              <button className="rounded-xl border border-border px-4 py-2" onClick={() => review(false)}>Need practice</button>
            </div>
          </> : <button className={button} onClick={() => setRevealed(true)}>Show answer</button>}
        </>}
        {session && !quiz.length && !card && <>
          <h2 className="text-xl font-semibold">Review complete</h2>
          <p>{session.correct_count} of {session.flashcards.length} remembered.</p>
          <button className={button} onClick={beginQuiz}>Start quiz</button>
        </>}
        {!!quiz.length && !quizDone && question && <>
          <p className="text-xs text-muted-foreground">Question {quizIndex + 1} of {quiz.length}</p>
          <h2 className="text-xl font-semibold">{question.question}</h2>
          {question.options.map((option, i) => <button key={i} onClick={() => answer(i)}
            className="block w-full rounded-xl border border-border p-3 text-left hover:bg-accent">{option}</button>)}
        </>}
        {quizDone && <><h2 className="text-xl font-semibold">Quiz complete</h2><p>Score {score}/{quiz.length}</p>
          <button className={button} onClick={beginQuiz}>Retry quiz</button></>}
      </section>
    </div>
  </div>;
}
