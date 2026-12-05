-- Fase 1: persistência real da carteira e do CRM no Supabase.
-- Cada linha pertence a auth.uid(). RLS em todas as tabelas; anon não tem acesso.
-- Preferências individuais reaproveitam public.prospecting_preferences (sem tabela duplicada).
-- A tabela legada public.prospector_account_data (contas por chave de acesso, máx. 5) não é usada nem alterada.

CREATE OR REPLACE FUNCTION public.prospector_touch_updated_at() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.prospector_touch_updated_at() FROM PUBLIC, anon, authenticated;

-- Preferências individuais (perfil do remetente, meta mensal, e-mails manuais, modelos de mensagem).
ALTER TABLE public.prospecting_preferences
  ALTER COLUMN user_id SET DEFAULT auth.uid(),
  ADD COLUMN IF NOT EXISTS profile jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS monthly_sales_goal numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS manual_emails jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS message_templates jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.prospecting_preferences
  ADD CONSTRAINT prospecting_preferences_profile_check CHECK (jsonb_typeof(profile) = 'object' AND pg_column_size(profile) <= 4096),
  ADD CONSTRAINT prospecting_preferences_goal_check CHECK (monthly_sales_goal >= 0 AND monthly_sales_goal <= 1000000000000),
  ADD CONSTRAINT prospecting_preferences_emails_check CHECK (jsonb_typeof(manual_emails) = 'object' AND pg_column_size(manual_emails) <= 262144),
  ADD CONSTRAINT prospecting_preferences_templates_check CHECK (jsonb_typeof(message_templates) = 'object' AND pg_column_size(message_templates) <= 262144);
DROP TRIGGER IF EXISTS prospecting_preferences_touch ON public.prospecting_preferences;
CREATE TRIGGER prospecting_preferences_touch BEFORE UPDATE ON public.prospecting_preferences FOR EACH ROW EXECUTE FUNCTION public.prospector_touch_updated_at();

-- Carteira privada: um lead por empresa e por usuário.
CREATE TABLE public.prospector_leads (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300),
  status text NOT NULL DEFAULT 'novo' CHECK (status IN ('novo','contatado','respondeu','interessado','negociacao','fechado','perdido')),
  notes text NOT NULL DEFAULT '' CHECK (length(notes) <= 20000),
  saved_at text NOT NULL CHECK (length(saved_at) <= 40),
  last_contact text CHECK (length(last_contact) <= 40),
  next_follow_up text CHECK (length(next_follow_up) <= 40),
  next_action text CHECK (length(next_action) <= 500),
  favorite boolean NOT NULL DEFAULT false,
  tags text[] NOT NULL DEFAULT '{}' CHECK (cardinality(tags) <= 30),
  -- Identidades da empresa (ID da fonte; nome + endereço completo) para bloquear duplicatas.
  source_key text CHECK (length(source_key) <= 500),
  address_key text CHECK (length(address_key) <= 1000),
  business jsonb NOT NULL CHECK (jsonb_typeof(business) = 'object' AND pg_column_size(business) <= 65536),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);
CREATE UNIQUE INDEX prospector_leads_user_source_key ON public.prospector_leads (user_id, source_key) WHERE source_key IS NOT NULL;
CREATE UNIQUE INDEX prospector_leads_user_address_key ON public.prospector_leads (user_id, address_key) WHERE address_key IS NOT NULL;
CREATE INDEX prospector_leads_user_status ON public.prospector_leads (user_id, status);
CREATE TRIGGER prospector_leads_touch BEFORE UPDATE ON public.prospector_leads FOR EACH ROW EXECUTE FUNCTION public.prospector_touch_updated_at();

-- Histórico de contatos e ações de cada lead (somente inclusão no app; some junto com o lead).
CREATE TABLE public.prospector_lead_history (
  user_id uuid NOT NULL DEFAULT auth.uid(),
  lead_id text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 200),
  seq integer NOT NULL CHECK (seq >= 0),
  label text NOT NULL CHECK (length(label) <= 2000),
  occurred_at text NOT NULL CHECK (length(occurred_at) <= 40),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, lead_id, id),
  FOREIGN KEY (user_id, lead_id) REFERENCES public.prospector_leads (user_id, id) ON DELETE CASCADE
);

-- Follow-ups (próximos contatos). Base para os lembretes das próximas fases.
CREATE TABLE public.prospector_follow_ups (
  user_id uuid NOT NULL DEFAULT auth.uid(),
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 200),
  lead_id text NOT NULL,
  due_date date NOT NULL,
  due_time text NOT NULL DEFAULT '09:00' CHECK (due_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  label text NOT NULL CHECK (length(label) <= 500),
  done boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id),
  FOREIGN KEY (user_id, lead_id) REFERENCES public.prospector_leads (user_id, id) ON DELETE CASCADE
);
CREATE INDEX prospector_follow_ups_user_due ON public.prospector_follow_ups (user_id, done, due_date);
CREATE TRIGGER prospector_follow_ups_touch BEFORE UPDATE ON public.prospector_follow_ups FOR EACH ROW EXECUTE FUNCTION public.prospector_touch_updated_at();

-- Vendas do freelancer (dados financeiros privados). O lead pode ser removido sem apagar a venda.
CREATE TABLE public.prospector_sales (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 200),
  lead_id text CHECK (length(lead_id) <= 300),
  client_name text NOT NULL CHECK (length(client_name) <= 300),
  service text NOT NULL CHECK (length(service) <= 300),
  total_value numeric NOT NULL CHECK (total_value >= 0 AND total_value <= 1000000000000),
  received_value numeric NOT NULL CHECK (received_value >= 0 AND received_value <= 1000000000000),
  sale_date text NOT NULL CHECK (length(sale_date) <= 40),
  status text NOT NULL CHECK (status IN ('fechada','pagamento_pendente','cancelada')),
  notes text NOT NULL DEFAULT '' CHECK (length(notes) <= 5000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

-- Pesquisas salvas (atalhos para repetir uma busca; repetir consome cota normalmente).
CREATE TABLE public.prospector_saved_searches (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 200),
  position smallint NOT NULL CHECK (position >= 0),
  searched_at text NOT NULL CHECK (length(searched_at) <= 40),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object' AND pg_column_size(payload) <= 16384),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

-- Atividades recentes do painel (o app mantém as 20 mais novas).
CREATE TABLE public.prospector_activities (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 200),
  position smallint NOT NULL CHECK (position >= 0),
  label text NOT NULL CHECK (length(label) <= 500),
  lead_name text NOT NULL CHECK (length(lead_name) <= 300),
  occurred_at text NOT NULL CHECK (length(occurred_at) <= 40),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

-- Registro permanente de empresas já abordadas (inclusive sem salvar o lead).
CREATE TABLE public.prospector_contacted_marks (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  fingerprint text NOT NULL CHECK (length(fingerprint) BETWEEN 1 AND 1100),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, fingerprint)
);

-- RLS: cada usuário lê e altera somente as próprias linhas.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['prospector_leads','prospector_lead_history','prospector_follow_ups','prospector_sales','prospector_saved_searches','prospector_activities','prospector_contacted_marks'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('CREATE POLICY "Own rows: select" ON public.%I FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()))', t);
    EXECUTE format('CREATE POLICY "Own rows: insert" ON public.%I FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()))', t);
    EXECUTE format('CREATE POLICY "Own rows: update" ON public.%I FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()))', t);
    EXECUTE format('CREATE POLICY "Own rows: delete" ON public.%I FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()))', t);
  END LOOP;
END;
$$;
