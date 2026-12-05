-- 1) Follow-up com horário opcional: '' = sem horário definido (registros antigos mantêm o horário salvo).
ALTER TABLE public.prospector_follow_ups DROP CONSTRAINT IF EXISTS prospector_follow_ups_due_time_check;
ALTER TABLE public.prospector_follow_ups
  ADD CONSTRAINT prospector_follow_ups_due_time_check CHECK (due_time = '' OR due_time ~ '^[0-2][0-9]:[0-5][0-9]$');

-- 2) Estado do app por conta (progresso do onboarding e metas pessoais), privado por usuário.
CREATE TABLE IF NOT EXISTS public.prospector_user_state (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  onboarding jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(onboarding) = 'object' AND pg_column_size(onboarding) <= 8192),
  goals jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(goals) = 'array' AND pg_column_size(goals) <= 65536),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.prospector_user_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.prospector_user_state FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.prospector_user_state TO authenticated;
CREATE POLICY "Own rows: select" ON public.prospector_user_state FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "Own rows: insert" ON public.prospector_user_state FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "Own rows: update" ON public.prospector_user_state FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "Own rows: delete" ON public.prospector_user_state FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE TRIGGER prospector_user_state_touch BEFORE UPDATE ON public.prospector_user_state FOR EACH ROW EXECUTE FUNCTION public.prospector_touch_updated_at();
