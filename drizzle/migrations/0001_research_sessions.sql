CREATE TABLE public.research_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  question text NOT NULL,
  status text NOT NULL DEFAULT 'running',
  sub_questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  sources jsonb NOT NULL DEFAULT '[]'::jsonb,
  disagreements jsonb NOT NULL DEFAULT '[]'::jsonb,
  report text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.research_sessions TO authenticated;
GRANT ALL ON public.research_sessions TO service_role;
ALTER TABLE public.research_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own research select" ON public.research_sessions FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own research insert" ON public.research_sessions FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own research update" ON public.research_sessions FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own research delete" ON public.research_sessions FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE INDEX research_sessions_user_idx ON public.research_sessions(user_id, updated_at DESC);