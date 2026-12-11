CREATE TABLE IF NOT EXISTS public.website_health_events (
  hour timestamptz NOT NULL,
  event text NOT NULL CHECK (event IN ('signup','login','verify','resend','reset','server_error','otp_delivery')),
  outcome text NOT NULL CHECK (outcome IN ('accepted','provider','captcha','rate_limit','credentials','verification','unknown')),
  count integer NOT NULL DEFAULT 1 CHECK (count BETWEEN 1 AND 5000),
  PRIMARY KEY (hour,event,outcome)
);
ALTER TABLE public.website_health_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.website_health_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.website_health_events TO service_role;
CREATE OR REPLACE FUNCTION public.record_website_health_event(_event text, _outcome text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.website_health_events(hour,event,outcome)
  VALUES (date_trunc('hour',now()),_event,_outcome)
  ON CONFLICT (hour,event,outcome) DO UPDATE
    SET count = LEAST(website_health_events.count + 1, 5000)
    WHERE website_health_events.count < 5000;
  DELETE FROM public.website_health_events WHERE hour < now() - interval '7 days';
END; $$;
REVOKE ALL ON FUNCTION public.record_website_health_event(text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_website_health_event(text,text) TO service_role;
