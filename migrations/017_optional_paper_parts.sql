-- Either paper part can be omitted. Zero maximum means that part is absent;
-- existing papers, attempts, questions, files and marks are left unchanged.
ALTER TABLE public.papers
DROP CONSTRAINT IF EXISTS papers_part1_max_check;

ALTER TABLE public.papers
ADD CONSTRAINT papers_part1_max_check CHECK (
  part1_max >= 0
  AND part1_max <= 10000
);

ALTER TABLE public.papers
ADD CONSTRAINT paper_requires_part CHECK (
  part1_max > 0
  OR part2_max > 0
);

CREATE OR REPLACE FUNCTION public.check_paper_mark_limits () RETURNS TRIGGER AS $$
DECLARE paper public.papers%ROWTYPE;
BEGIN
  SELECT * INTO paper FROM public.papers WHERE id=NEW.paper_id FOR UPDATE;
  IF NEW.part1_score>paper.part1_max OR NEW.part2_score>paper.part2_max
    OR (paper.part1_max=0 AND NEW.part1_score IS NOT NULL)
    OR (paper.part2_max=0 AND NEW.part2_score IS NOT NULL) THEN
    RAISE EXCEPTION 'A mark requires an included part and cannot exceed its maximum';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION public.check_paper_maximum_changes () RETURNS TRIGGER AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.paper_marks m WHERE m.paper_id=NEW.id
    AND (m.part1_score>NEW.part1_max OR m.part2_score>NEW.part2_max
      OR (NEW.part1_max=0 AND m.part1_score IS NOT NULL)
      OR (NEW.part2_max=0 AND m.part2_score IS NOT NULL))) THEN
    RAISE EXCEPTION 'Keep marked parts included and their maximums at or above existing results';
  END IF;
  IF NEW.part1_max=0 AND EXISTS (SELECT 1 FROM public.exam_attempts WHERE exam_id=NEW.id) THEN
    RAISE EXCEPTION 'Keep Part I included to retain access to existing attempts';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Serialize attempt creation against changes to the included parts.
CREATE OR REPLACE FUNCTION public.check_attempt_part_included () RETURNS TRIGGER AS $$
DECLARE maximum NUMERIC;
BEGIN
  SELECT part1_max INTO maximum FROM public.papers WHERE id=NEW.exam_id FOR UPDATE;
  IF maximum=0 THEN RAISE EXCEPTION 'This paper does not include Part I'; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER attempt_part_included
BEFORE INSERT OR UPDATE OF exam_id ON public.exam_attempts FOR EACH ROW
EXECUTE FUNCTION public.check_attempt_part_included ();

CREATE OR REPLACE VIEW public.exams AS
SELECT
  id,
  title,
  description,
  teacher_id,
  duration_minutes,
  start_time,
  end_time,
  is_published,
  created_at,
  pdf_url,
  option_count
FROM
  public.papers
WHERE
  part1_max > 0
  AND delivery_mode = 'online';

CREATE OR REPLACE VIEW public.progress_papers AS
SELECT
  id,
  teacher_id,
  title,
  paper_date,
  part1_max,
  part2_max,
  CASE
    WHEN part1_max > 0
    AND delivery_mode = 'online' THEN id
    ELSE NULL::uuid
  END AS exam_id,
  created_at
FROM
  public.papers;

CREATE OR REPLACE FUNCTION public.student_can_access_exam (exam UUID, student UUID) RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM public.papers p WHERE p.id=exam AND p.part1_max>0 AND p.delivery_mode='online'
    AND public.student_can_access_paper(p.id,student));
$$;

COMMENT ON COLUMN public.papers.part1_max IS 'Zero excludes Part I. At least one part must be included.';

COMMENT ON COLUMN public.papers.part2_max IS 'Zero excludes Part II. At least one part must be included.';
