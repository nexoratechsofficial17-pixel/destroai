import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { STUDY_CARDS } from "@/lib/study-cards";
import type { Subject } from "@/lib/study-mode";

export const Route = createFileRoute("/_authenticated/school")({
  head: () => ({ meta: [{ title: "School Mode — Destro AI" }] }),
  component: SchoolPage,
});

function SchoolPage() {
  const [subject, setSubject] = useState<Subject>("mathematics");
  const [lesson, setLesson] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [practice, setPractice] = useState(false);
  const [choice, setChoice] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const cards = STUDY_CARDS[subject];
  const current = cards[lesson];
  const options = cards.map((_, i) => cards[(i + lesson + 1) % cards.length]![1]);
  const correct = options.indexOf(current?.[1] ?? "");
  function changeLesson(index: number) {
    setLesson(index); setShowAnswer(false); setChoice(null);
  }
  function beginPractice() {
    setPractice(true); setScore(0); changeLesson(0);
  }
  return <main className="mx-auto w-full max-w-4xl space-y-5 px-4 py-8 sm:px-6">
    <Link to="/chat" className="text-sm text-muted-foreground">← Back to chats</Link>
    <h1 className="font-display text-3xl font-semibold">School Mode</h1>
    <p className="text-sm text-muted-foreground">Explore short lessons, review explanations, and practice what you learn.</p>
    <section className="glass-card space-y-4 rounded-2xl p-5">
      <label className="block text-sm">Subject
        <select className="mt-1 block w-full rounded-lg border border-border bg-background p-2" value={subject}
          onChange={e => { setSubject(e.target.value as Subject); setPractice(false); setScore(0); changeLesson(0); }}>
          {Object.keys(STUDY_CARDS).map(s => <option key={s} value={s}>{s[0]!.toUpperCase() + s.slice(1)}</option>)}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        <button className="rounded-lg border border-border px-3 py-2 text-sm" onClick={() => { setPractice(false); changeLesson(0); }}>Lessons</button>
        <button className="rounded-lg border border-border px-3 py-2 text-sm" onClick={beginPractice}>Practice quiz</button>
        <Link to="/study" className="rounded-lg border border-border px-3 py-2 text-sm">Flashcards</Link>
      </div>
    </section>
    {current && <section className="glass-card space-y-4 rounded-2xl p-5">
      <p className="text-xs text-muted-foreground">{practice ? "Practice question" : "Lesson"} {lesson + 1} of {cards.length}</p>
      <h2 className="text-xl font-semibold">{current[0]}</h2>
      {practice ? <>
        {options.map((option, i) => <button key={i} disabled={choice !== null}
          className="block w-full rounded-lg border border-border p-3 text-left text-sm hover:bg-accent"
          onClick={() => { setChoice(i); if (i === correct) setScore(s => s + 1); }}>{option}</button>)}
        {choice !== null && <p role="status">{choice === correct ? "Correct." : "Review the answer."} {current[1]}</p>}
      </> : <>
        {showAnswer ? <p>{current[1]}</p> : <button className="btn-gradient rounded-lg px-4 py-2" onClick={() => setShowAnswer(true)}>Show explanation</button>}
      </>}
      <div className="flex gap-3">
        {!practice && lesson > 0 && <button onClick={() => changeLesson(lesson - 1)}>Previous</button>}
        {(!practice || choice !== null) && lesson + 1 < cards.length && <button onClick={() => changeLesson(lesson + 1)}>Next</button>}
        {practice && choice !== null && lesson + 1 === cards.length && <p role="status">Score {score}/{cards.length}</p>}
      </div>
    </section>}
  </main>;
}
