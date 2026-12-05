-- Lote de 10 pesquisas por conta com bloqueio de 24h a partir do instante em que a conta atinge 10/10,
-- histórico privado de pesquisas (parâmetros, sem resultados da TomTom) e proteção global do provedor
-- (limite por segundo/dia e circuit breaker). Escrita somente pelo servidor (service_role);
-- o navegador apenas lê os próprios dados via RLS e funções que usam auth.uid().

CREATE TABLE public.search_quota(
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  used integer NOT NULL DEFAULT 0 CHECK (used BETWEEN 0 AND 10),
  limit_reached_at timestamptz,
  cycle_started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE public.search_requests(
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  request_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('reserved','committed','released')),
  country text CHECK (country IS NULL OR char_length(country) = 2),
  category text CHECK (category IS NULL OR char_length(category) <= 100),
  term text CHECK (term IS NULL OR char_length(term) <= 120),
  city text CHECK (city IS NULL OR char_length(city) <= 120),
  state text CHECK (state IS NULL OR char_length(state) <= 120),
  results_count integer CHECK (results_count IS NULL OR results_count >= 0),
  error_code text CHECK (error_code IS NULL OR char_length(error_code) <= 40),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finished_at timestamptz,
  PRIMARY KEY(user_id, request_id)
);
CREATE INDEX search_requests_user_created_idx ON public.search_requests(user_id, created_at DESC);

CREATE TABLE public.provider_call_windows(
  provider text NOT NULL,
  bucket text NOT NULL CHECK (bucket IN ('second','day')),
  window_start timestamptz NOT NULL,
  calls integer NOT NULL DEFAULT 0,
  PRIMARY KEY(provider, bucket)
);
CREATE TABLE public.provider_health(
  provider text PRIMARY KEY,
  consecutive_failures integer NOT NULL DEFAULT 0,
  open_until timestamptz,
  last_failure_at timestamptz
);

ALTER TABLE public.search_quota ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.search_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_call_windows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_health ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.search_quota, public.search_requests, public.provider_call_windows, public.provider_health FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.search_quota, public.search_requests, public.provider_call_windows, public.provider_health TO service_role;
-- O usuário só lê o próprio contador e o próprio histórico; pode apagar entradas do próprio histórico
-- (isso não altera o contador do lote, que fica em search_quota).
GRANT SELECT ON public.search_quota TO authenticated;
GRANT SELECT, DELETE ON public.search_requests TO authenticated;
CREATE POLICY search_quota_select_own ON public.search_quota FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY search_requests_select_own ON public.search_requests FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY search_requests_delete_own ON public.search_requests FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()) AND status <> 'reserved');

-- Reserva atômica de 1 pesquisa. Idempotente por (usuário, request_id): repetir a mesma requisição
-- (retry técnico) não desconta de novo. Retorna jsonb {ok, reason, used, limit, unlock_at, replay}.
CREATE OR REPLACE FUNCTION public.reserve_search(p_user uuid, p_request uuid, p_country text, p_category text, p_term text, p_city text, p_state text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_limit constant integer := 10;
  v_now timestamptz := clock_timestamp();
  q public.search_quota%ROWTYPE;
  v_status text;
BEGIN
  IF p_user IS NULL OR p_request IS NULL THEN RAISE EXCEPTION 'invalid_arguments'; END IF;
  INSERT INTO public.search_quota(user_id) VALUES (p_user) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO q FROM public.search_quota WHERE user_id = p_user FOR UPDATE;

  -- Novo lote somente após 24 horas completas desde o instante em que a conta atingiu 10/10.
  IF q.limit_reached_at IS NOT NULL AND v_now >= q.limit_reached_at + interval '24 hours' THEN
    UPDATE public.search_quota SET used = 0, limit_reached_at = NULL, cycle_started_at = v_now, updated_at = v_now WHERE user_id = p_user RETURNING * INTO q;
  END IF;

  SELECT status INTO v_status FROM public.search_requests WHERE user_id = p_user AND request_id = p_request;
  IF v_status IN ('reserved','committed') THEN
    RETURN jsonb_build_object('ok', true, 'replay', true, 'used', q.used, 'limit', v_limit, 'unlock_at', q.limit_reached_at + interval '24 hours');
  END IF;

  IF q.limit_reached_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'blocked', 'used', q.used, 'limit', v_limit, 'unlock_at', q.limit_reached_at + interval '24 hours');
  END IF;

  IF q.used >= v_limit THEN
    -- Lote cheio por reservas em andamento. Reserva abandonada há mais de 2 min (instância caída)
    -- é tratada como concluída e o bloqueio começa agora; caso contrário, aguarde a conclusão.
    IF EXISTS (SELECT 1 FROM public.search_requests WHERE user_id = p_user AND status = 'reserved' AND created_at > v_now - interval '2 minutes') THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'pending', 'used', q.used, 'limit', v_limit);
    END IF;
    UPDATE public.search_requests SET status = 'committed', finished_at = v_now WHERE user_id = p_user AND status = 'reserved';
    UPDATE public.search_quota SET limit_reached_at = v_now, updated_at = v_now WHERE user_id = p_user;
    RETURN jsonb_build_object('ok', false, 'reason', 'blocked', 'used', q.used, 'limit', v_limit, 'unlock_at', v_now + interval '24 hours');
  END IF;

  UPDATE public.search_quota SET used = used + 1, updated_at = v_now WHERE user_id = p_user RETURNING * INTO q;
  INSERT INTO public.search_requests(user_id, request_id, status, country, category, term, city, state, created_at)
  VALUES (p_user, p_request, 'reserved', upper(left(p_country, 2)), left(p_category, 100), left(p_term, 120), left(p_city, 120), left(p_state, 120), v_now)
  ON CONFLICT (user_id, request_id) DO UPDATE SET status = 'reserved', error_code = NULL, finished_at = NULL, created_at = v_now;
  RETURN jsonb_build_object('ok', true, 'replay', false, 'used', q.used, 'limit', v_limit);
END $$;

-- Confirma a pesquisa processada. Ao concluir a 10ª, registra o instante exato do limite.
CREATE OR REPLACE FUNCTION public.commit_search(p_user uuid, p_request uuid, p_results integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_now timestamptz := clock_timestamp(); q public.search_quota%ROWTYPE;
BEGIN
  SELECT * INTO q FROM public.search_quota WHERE user_id = p_user FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false); END IF;
  UPDATE public.search_requests SET status = 'committed', results_count = greatest(coalesce(p_results, 0), 0), finished_at = v_now
  WHERE user_id = p_user AND request_id = p_request AND status = 'reserved';
  IF q.used >= 10 AND q.limit_reached_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM public.search_requests WHERE user_id = p_user AND status = 'reserved') THEN
    UPDATE public.search_quota SET limit_reached_at = v_now, updated_at = v_now WHERE user_id = p_user RETURNING * INTO q;
  END IF;
  RETURN jsonb_build_object('ok', true, 'used', q.used, 'limit', 10, 'unlock_at', q.limit_reached_at + interval '24 hours');
END $$;

-- Devolve a unidade quando a pesquisa não foi processada (falha do provedor, rede, timeout). Idempotente.
CREATE OR REPLACE FUNCTION public.release_search(p_user uuid, p_request uuid, p_error text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_now timestamptz := clock_timestamp(); q public.search_quota%ROWTYPE; v_rows integer;
BEGIN
  SELECT * INTO q FROM public.search_quota WHERE user_id = p_user FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false); END IF;
  UPDATE public.search_requests SET status = 'released', error_code = left(p_error, 40), finished_at = v_now
  WHERE user_id = p_user AND request_id = p_request AND status = 'reserved';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows > 0 AND q.limit_reached_at IS NULL THEN
    UPDATE public.search_quota SET used = greatest(used - 1, 0), updated_at = v_now WHERE user_id = p_user RETURNING * INTO q;
  END IF;
  RETURN jsonb_build_object('ok', true, 'released', v_rows > 0, 'used', q.used, 'limit', 10);
END $$;

-- Leitura do próprio lote (navegador). Não escreve: um ciclo vencido aparece como 0/10.
CREATE OR REPLACE FUNCTION public.get_my_search_quota()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_user uuid := auth.uid(); v_now timestamptz := clock_timestamp(); q public.search_quota%ROWTYPE;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  SELECT * INTO q FROM public.search_quota WHERE user_id = v_user;
  IF NOT FOUND OR (q.limit_reached_at IS NOT NULL AND v_now >= q.limit_reached_at + interval '24 hours') THEN
    RETURN jsonb_build_object('used', 0, 'limit', 10, 'blocked', false, 'limit_reached_at', NULL, 'unlock_at', NULL);
  END IF;
  RETURN jsonb_build_object('used', q.used, 'limit', 10, 'blocked', q.limit_reached_at IS NOT NULL,
    'limit_reached_at', q.limit_reached_at, 'unlock_at', q.limit_reached_at + interval '24 hours');
END $$;

-- Limite global de chamadas ao provedor, compartilhado por todas as instâncias do servidor.
-- Retorna 'ok', 'rate' (teto por segundo), 'daily' (teto diário) ou 'open' (circuit breaker aberto).
CREATE OR REPLACE FUNCTION public.reserve_provider_call(p_provider text, p_per_second integer, p_per_day integer)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_now timestamptz := clock_timestamp(); v_open timestamptz; w public.provider_call_windows%ROWTYPE;
BEGIN
  SELECT open_until INTO v_open FROM public.provider_health WHERE provider = p_provider;
  IF v_open IS NOT NULL AND v_open > v_now THEN RETURN 'open'; END IF;

  INSERT INTO public.provider_call_windows(provider, bucket, window_start, calls) VALUES (p_provider, 'day', v_now, 0), (p_provider, 'second', v_now, 0)
  ON CONFLICT (provider, bucket) DO NOTHING;

  SELECT * INTO w FROM public.provider_call_windows WHERE provider = p_provider AND bucket = 'day' FOR UPDATE;
  IF v_now >= w.window_start + interval '24 hours' THEN w.window_start := v_now; w.calls := 0; END IF;
  IF w.calls >= p_per_day THEN RETURN 'daily'; END IF;

  -- Trava a janela de 1s: serializa as reservas e aplica o teto por segundo entre instâncias.
  PERFORM 1 FROM public.provider_call_windows WHERE provider = p_provider AND bucket = 'second' FOR UPDATE;
  UPDATE public.provider_call_windows SET window_start = CASE WHEN v_now >= window_start + interval '1 second' THEN v_now ELSE window_start END,
    calls = CASE WHEN v_now >= window_start + interval '1 second' THEN 0 ELSE calls END
  WHERE provider = p_provider AND bucket = 'second';
  IF (SELECT calls FROM public.provider_call_windows WHERE provider = p_provider AND bucket = 'second') >= p_per_second THEN RETURN 'rate'; END IF;

  UPDATE public.provider_call_windows SET calls = calls + 1 WHERE provider = p_provider AND bucket = 'second';
  UPDATE public.provider_call_windows SET window_start = w.window_start, calls = w.calls + 1 WHERE provider = p_provider AND bucket = 'day';
  RETURN 'ok';
END $$;

-- Circuit breaker: 5 falhas seguidas (5xx/timeout/rede) abrem o circuito por 30 segundos.
CREATE OR REPLACE FUNCTION public.report_provider_result(p_provider text, p_ok boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_now timestamptz := clock_timestamp();
BEGIN
  INSERT INTO public.provider_health(provider) VALUES (p_provider) ON CONFLICT (provider) DO NOTHING;
  IF p_ok THEN
    UPDATE public.provider_health SET consecutive_failures = 0, open_until = NULL WHERE provider = p_provider AND (consecutive_failures <> 0 OR open_until IS NOT NULL);
  ELSE
    UPDATE public.provider_health SET
      consecutive_failures = CASE WHEN consecutive_failures + 1 >= 5 THEN 0 ELSE consecutive_failures + 1 END,
      open_until = CASE WHEN consecutive_failures + 1 >= 5 THEN v_now + interval '30 seconds' ELSE open_until END,
      last_failure_at = v_now
    WHERE provider = p_provider;
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.reserve_search(uuid, uuid, text, text, text, text, text), public.commit_search(uuid, uuid, integer), public.release_search(uuid, uuid, text),
  public.reserve_provider_call(text, integer, integer), public.report_provider_result(text, boolean), public.get_my_search_quota() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_search(uuid, uuid, text, text, text, text, text), public.commit_search(uuid, uuid, integer), public.release_search(uuid, uuid, text),
  public.reserve_provider_call(text, integer, integer), public.report_provider_result(text, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_my_search_quota() TO authenticated;
