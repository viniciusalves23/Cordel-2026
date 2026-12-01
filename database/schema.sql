-- Execute este arquivo no SQL Editor do Supabase antes de usar a plataforma.
CREATE TABLE IF NOT EXISTS public.cordel_booklets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  cover_image_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.cordel_booklets
  ADD COLUMN IF NOT EXISTS cover_image_url text;

CREATE TABLE IF NOT EXISTS public.cordel_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booklet_id uuid NOT NULL REFERENCES public.cordel_booklets(id) ON DELETE CASCADE,
  page_number integer NOT NULL CHECK (page_number > 0),
  page_type text NOT NULL CHECK (page_type IN ('frente', 'verso')),
  image_url text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS cordel_pages_booklet_order_idx
  ON public.cordel_pages (booklet_id, page_number);

ALTER TABLE public.cordel_booklets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cordel_pages ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.cordel_booklets, public.cordel_pages TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'cordel_booklets'
      AND policyname = 'Public can read cordel booklets'
  ) THEN
    CREATE POLICY "Public can read cordel booklets"
      ON public.cordel_booklets FOR SELECT TO anon, authenticated USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'cordel_pages'
      AND policyname = 'Public can read cordel pages'
  ) THEN
    CREATE POLICY "Public can read cordel pages"
      ON public.cordel_pages FOR SELECT TO anon, authenticated USING (true);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS update_cordel_booklets_updated_at ON public.cordel_booklets;
CREATE TRIGGER update_cordel_booklets_updated_at
  BEFORE UPDATE ON public.cordel_booklets
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_cordel_pages_updated_at ON public.cordel_pages;
CREATE TRIGGER update_cordel_pages_updated_at
  BEFORE UPDATE ON public.cordel_pages
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE OR REPLACE FUNCTION public.reorder_cordel_pages(p_booklet_id uuid, p_page_ids uuid[])
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  page_count integer;
  largest_page_number integer;
  shift_amount integer;
BEGIN
  SELECT count(*), coalesce(max(page_number), 0)
    INTO page_count, largest_page_number
    FROM public.cordel_pages
    WHERE booklet_id = p_booklet_id;

  IF cardinality(p_page_ids) IS NULL
     OR cardinality(p_page_ids) <> page_count
     OR (SELECT count(DISTINCT submitted.page_id)
         FROM unnest(p_page_ids) AS submitted(page_id)) <> page_count
     OR (SELECT count(*) FROM public.cordel_pages
         WHERE booklet_id = p_booklet_id AND id = ANY(p_page_ids)) <> page_count THEN
    RAISE EXCEPTION 'A lista deve conter todas as páginas do livreto uma única vez.';
  END IF;

  IF page_count = 0 THEN
    RETURN;
  END IF;

  shift_amount := largest_page_number + page_count + 1;
  UPDATE public.cordel_pages
    SET page_number = page_number + shift_amount
    WHERE booklet_id = p_booklet_id;

  UPDATE public.cordel_pages AS page
    SET page_number = ordered.ordinality
    FROM unnest(p_page_ids) WITH ORDINALITY AS ordered(page_id, ordinality)
    WHERE page.id = ordered.page_id AND page.booklet_id = p_booklet_id;
END;
$$;

REVOKE ALL ON FUNCTION public.reorder_cordel_pages(uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reorder_cordel_pages(uuid, uuid[]) TO service_role;

GRANT SELECT ON public.cordel_booklets, public.cordel_pages TO anon, authenticated;

INSERT INTO storage.buckets (id, name, public)
VALUES ('cordel-pages', 'cordel-pages', true)
ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public;
