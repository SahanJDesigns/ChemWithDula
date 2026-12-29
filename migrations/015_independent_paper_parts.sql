-- Existing delivery_mode/start_time/end_time continue to describe Part I.
-- Historical Part II papers were physical; all original marks remain in place.
ALTER TABLE public.papers
ADD COLUMN IF NOT EXISTS part2_delivery_mode TEXT NOT NULL DEFAULT 'physical' CHECK (part2_delivery_mode IN ('online', 'physical')),
ADD COLUMN IF NOT EXISTS part2_start_time TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS part2_end_time TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS part2_pdf_url TEXT;

ALTER TABLE public.stored_files
ADD COLUMN IF NOT EXISTS is_private BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS public.paper_part2_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  paper_id UUID NOT NULL REFERENCES public.papers (id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  file_id UUID NOT NULL UNIQUE REFERENCES public.stored_files (id),
  file_name TEXT NOT NULL,
  file_size INTEGER NOT NULL CHECK (
    file_size > 0
    AND file_size <= 26214400
  ),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_part2_submissions_paper_student ON public.paper_part2_submissions (paper_id, student_id, submitted_at DESC, id DESC);

ALTER TABLE public.papers
DROP CONSTRAINT IF EXISTS paper_part1_time_range;

ALTER TABLE public.papers
ADD CONSTRAINT paper_part1_time_range CHECK (
  start_time IS NULL
  OR end_time IS NULL
  OR start_time < end_time
) NOT VALID;

ALTER TABLE public.papers
DROP CONSTRAINT IF EXISTS paper_part2_time_range;

ALTER TABLE public.papers
ADD CONSTRAINT paper_part2_time_range CHECK (
  part2_start_time IS NULL
  OR part2_end_time IS NULL
  OR part2_start_time < part2_end_time
);

COMMENT ON COLUMN public.papers.delivery_mode IS 'Part I delivery: online MCQ or physical paper.';

COMMENT ON COLUMN public.papers.start_time IS 'Independent Part I opening time.';

COMMENT ON COLUMN public.papers.end_time IS 'Independent Part I closing time.';

COMMENT ON COLUMN public.papers.part2_delivery_mode IS 'Independent Part II delivery.';
