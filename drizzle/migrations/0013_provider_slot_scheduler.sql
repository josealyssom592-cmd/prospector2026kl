-- Agendador global de chamadas ao provedor (TomTom), compartilhado por todas as instâncias.
-- Causa dos erros com 25 pesquisas simultâneas: reserve_provider_call usa janela fixa de 1s
-- com sondagem aleatória (sem ordem de chegada). Cada pesquisa precisa de 2 chamadas
-- (geocodificação + busca); a primeira era aceita e a segunda perdia a disputa e expirava,
-- desperdiçando a chamada já feita. Aqui cada pedido recebe horários fixos (FIFO), todos de
-- uma vez para a pesquisa inteira, ou é recusado na hora sem gastar nada.
ALTER TABLE public.provider_call_windows DROP CONSTRAINT IF EXISTS provider_call_windows_bucket_check;
ALTER TABLE public.provider_call_windows ADD CONSTRAINT provider_call_windows_bucket_check CHECK (bucket IN ('second','day','slot'));

CREATE OR REPLACE FUNCTION public.reserve_provider_slots(p_provider text, p_count integer, p_per_second integer, p_per_day integer, p_max_wait_ms integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_open timestamptz;
  d public.provider_call_windows%ROWTYPE;
  s public.provider_call_windows%ROWTYPE;
  v_interval interval;
  v_first timestamptz;
  v_last timestamptz;
BEGIN
  IF p_count IS NULL OR p_count < 1 OR p_count > 5 THEN RAISE EXCEPTION 'invalid count'; END IF;
  IF p_per_second IS NULL OR p_per_second < 1 OR p_per_second > 100 THEN RAISE EXCEPTION 'invalid rate'; END IF;
  IF p_max_wait_ms IS NULL OR p_max_wait_ms < 0 OR p_max_wait_ms > 30000 THEN RAISE EXCEPTION 'invalid wait'; END IF;

  SELECT open_until INTO v_open FROM public.provider_health WHERE provider = p_provider;
  IF v_open IS NOT NULL AND v_open > v_now THEN RETURN jsonb_build_object('status', 'open'); END IF;

  INSERT INTO public.provider_call_windows(provider, bucket, window_start, calls)
  VALUES (p_provider, 'day', v_now, 0), (p_provider, 'slot', v_now, 0)
  ON CONFLICT (provider, bucket) DO NOTHING;

  -- Ordem fixa de travas (day, depois slot) em todas as chamadas: sem deadlock.
  SELECT * INTO d FROM public.provider_call_windows WHERE provider = p_provider AND bucket = 'day' FOR UPDATE;
  IF v_now >= d.window_start + interval '24 hours' THEN d.window_start := v_now; d.calls := 0; END IF;
  IF d.calls + p_count > p_per_day THEN RETURN jsonb_build_object('status', 'daily'); END IF;

  SELECT * INTO s FROM public.provider_call_windows WHERE provider = p_provider AND bucket = 'slot' FOR UPDATE;
  v_interval := make_interval(secs => 1.0 / p_per_second);
  v_first := greatest(v_now, s.window_start);
  v_last := v_first + v_interval * (p_count - 1);
  IF v_last > v_now + make_interval(secs => p_max_wait_ms / 1000.0) THEN
    -- Fila cheia: nada é reservado; informa quando haverá vaga.
    RETURN jsonb_build_object('status', 'busy', 'retry_after_ms', ceil(extract(epoch FROM (v_last - v_now)) * 1000 - p_max_wait_ms)::int);
  END IF;

  UPDATE public.provider_call_windows SET window_start = v_last + v_interval, calls = calls + p_count WHERE provider = p_provider AND bucket = 'slot';
  UPDATE public.provider_call_windows SET window_start = d.window_start, calls = d.calls + p_count WHERE provider = p_provider AND bucket = 'day';
  RETURN jsonb_build_object(
    'status', 'ok',
    'first_wait_ms', greatest(0, ceil(extract(epoch FROM (v_first - v_now)) * 1000))::int,
    'interval_ms', ceil(1000.0 / p_per_second)::int
  );
END $$;

REVOKE ALL ON FUNCTION public.reserve_provider_slots(text, integer, integer, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_provider_slots(text, integer, integer, integer, integer) TO service_role;
