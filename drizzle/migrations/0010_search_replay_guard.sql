-- Retry técnico (mesmo request_id) só é aceito sem desconto quando repete os mesmos parâmetros
-- em até 2 minutos. Reutilizar um request_id para outra pesquisa ou depois disso é recusado,
-- impedindo pesquisas ilimitadas com um único identificador.
CREATE OR REPLACE FUNCTION public.reserve_search(p_user uuid, p_request uuid, p_country text, p_category text, p_term text, p_city text, p_state text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_limit constant integer := 10;
  v_now timestamptz := clock_timestamp();
  q public.search_quota%ROWTYPE;
  prev public.search_requests%ROWTYPE;
BEGIN
  IF p_user IS NULL OR p_request IS NULL THEN RAISE EXCEPTION 'invalid_arguments'; END IF;
  INSERT INTO public.search_quota(user_id) VALUES (p_user) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO q FROM public.search_quota WHERE user_id = p_user FOR UPDATE;

  IF q.limit_reached_at IS NOT NULL AND v_now >= q.limit_reached_at + interval '24 hours' THEN
    UPDATE public.search_quota SET used = 0, limit_reached_at = NULL, cycle_started_at = v_now, updated_at = v_now WHERE user_id = p_user RETURNING * INTO q;
  END IF;

  SELECT * INTO prev FROM public.search_requests WHERE user_id = p_user AND request_id = p_request;
  IF FOUND AND prev.status IN ('reserved','committed') THEN
    IF prev.created_at > v_now - interval '2 minutes'
       AND prev.country IS NOT DISTINCT FROM upper(left(p_country, 2)) AND prev.category IS NOT DISTINCT FROM left(p_category, 100)
       AND prev.term IS NOT DISTINCT FROM left(p_term, 120) AND prev.city IS NOT DISTINCT FROM left(p_city, 120) AND prev.state IS NOT DISTINCT FROM left(p_state, 120) THEN
      RETURN jsonb_build_object('ok', true, 'replay', true, 'used', q.used, 'limit', v_limit, 'unlock_at', q.limit_reached_at + interval '24 hours');
    END IF;
    RETURN jsonb_build_object('ok', false, 'reason', 'request_reused', 'used', q.used, 'limit', v_limit);
  END IF;

  IF q.limit_reached_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'blocked', 'used', q.used, 'limit', v_limit, 'unlock_at', q.limit_reached_at + interval '24 hours');
  END IF;

  IF q.used >= v_limit THEN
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
  ON CONFLICT (user_id, request_id) DO UPDATE SET status = 'reserved', error_code = NULL, finished_at = NULL, created_at = v_now,
    country = EXCLUDED.country, category = EXCLUDED.category, term = EXCLUDED.term, city = EXCLUDED.city, state = EXCLUDED.state, results_count = NULL;
  RETURN jsonb_build_object('ok', true, 'replay', false, 'used', q.used, 'limit', v_limit);
END $$;
REVOKE ALL ON FUNCTION public.reserve_search(uuid, uuid, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_search(uuid, uuid, text, text, text, text, text) TO service_role;
