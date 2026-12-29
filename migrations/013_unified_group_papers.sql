-- One paper catalogue for online and physical delivery. Preserve the existing
-- question, attempt, answer and mark rows, including their primary keys.
CREATE TABLE IF NOT EXISTS public.papers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
  description TEXT NOT NULL DEFAULT '',
  delivery_mode TEXT NOT NULL DEFAULT 'physical' CHECK (delivery_mode IN ('online', 'physical')),
  paper_date DATE NOT NULL DEFAULT CURRENT_DATE,
  part1_max NUMERIC(8, 2) NOT NULL DEFAULT 50 CHECK (
    part1_max > 0
    AND part1_max <= 10000
  ),
  part2_max NUMERIC(8, 2) NOT NULL DEFAULT 100 CHECK (
    part2_max >= 0
    AND part2_max <= 10000
  ),
  duration_minutes INTEGER NOT NULL DEFAULT 120 CHECK (duration_minutes BETWEEN 1 AND 1440),
  start_time TIMESTAMPTZ,
  end_time TIMESTAMPTZ,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  pdf_url TEXT,
  option_count INTEGER NOT NULL DEFAULT 5 CHECK (option_count BETWEEN 2 AND 5),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, teacher_id)
);

CREATE INDEX IF NOT EXISTS idx_papers_teacher_date ON public.papers (teacher_id, paper_date DESC);

CREATE TABLE IF NOT EXISTS public.paper_groups (
  paper_id UUID NOT NULL,
  group_id UUID NOT NULL,
  teacher_id UUID NOT NULL,
  PRIMARY KEY (paper_id, group_id),
  FOREIGN KEY (paper_id, teacher_id) REFERENCES public.papers (id, teacher_id) ON DELETE CASCADE,
  FOREIGN KEY (group_id, teacher_id) REFERENCES public.student_groups (id, teacher_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_paper_groups_group ON public.paper_groups (group_id, paper_id);

DO $$
DECLARE dependency RECORD; replacement TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_class WHERE oid = to_regclass('public.exams') AND relkind = 'r') THEN
    LOCK TABLE public.exams, public.progress_papers, public.exam_groups,
      public.questions, public.exam_attempts, public.paper_marks IN ACCESS EXCLUSIVE MODE;
    ALTER TABLE public.progress_papers ADD COLUMN IF NOT EXISTS exam_id UUID;
    INSERT INTO public.papers (id, teacher_id, title, description, delivery_mode, paper_date,
      part1_max, part2_max, duration_minutes, start_time, end_time, is_published, pdf_url, option_count, created_at)
    SELECT e.id, e.teacher_id, e.title, coalesce(e.description,''), 'online',
      (coalesce(e.start_time,e.created_at) AT TIME ZONE 'Asia/Colombo')::date,
      coalesce((SELECT nullif(sum(q.points),0) FROM public.questions q WHERE q.exam_id=e.id),50),
      coalesce((SELECT p.part2_max FROM public.progress_papers p WHERE p.exam_id=e.id),0),
      e.duration_minutes,e.start_time,e.end_time,coalesce(e.is_published,false),e.pdf_url,coalesce(e.option_count,5),e.created_at
    FROM public.exams e ON CONFLICT (id) DO NOTHING;
    INSERT INTO public.papers (id,teacher_id,title,delivery_mode,paper_date,part1_max,part2_max,is_published,created_at)
    SELECT p.id,p.teacher_id,p.title,'physical',p.paper_date,p.part1_max,p.part2_max,true,p.created_at
    FROM public.progress_papers p WHERE p.exam_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.exams e WHERE e.id=p.exam_id)
    ON CONFLICT (id) DO NOTHING;
    INSERT INTO public.paper_groups SELECT exam_id,group_id,teacher_id FROM public.exam_groups ON CONFLICT DO NOTHING;
    INSERT INTO public.paper_groups (paper_id,group_id,teacher_id)
    SELECT p.id,g.id,p.teacher_id FROM public.papers p JOIN public.student_groups g ON g.teacher_id=p.teacher_id
    WHERE p.delivery_mode='physical' ON CONFLICT DO NOTHING;

    -- Retarget original FKs without dropping any rows or changing delete rules.
    FOR dependency IN SELECT conrelid::regclass AS relation,conname,pg_get_constraintdef(oid) AS definition,
      confrelid='public.progress_papers'::regclass AS was_progress
      FROM pg_constraint WHERE contype='f' AND confrelid IN ('public.exams'::regclass,'public.progress_papers'::regclass)
    LOOP
      replacement := replace(replace(replace(replace(dependency.definition,
        'REFERENCES public.exams(', 'REFERENCES public.papers('), 'REFERENCES exams(', 'REFERENCES public.papers('),
        'REFERENCES public.progress_papers(', 'REFERENCES public.papers('), 'REFERENCES progress_papers(', 'REFERENCES public.papers(');
      IF replacement=dependency.definition THEN RAISE EXCEPTION 'Unrecognized paper FK %',dependency.conname; END IF;
      EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I',dependency.relation,dependency.conname);
      IF dependency.was_progress AND dependency.relation='public.paper_marks'::regclass THEN
        UPDATE public.paper_marks m SET paper_id=p.exam_id FROM public.progress_papers p
          WHERE m.paper_id=p.id AND p.exam_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.papers canonical WHERE canonical.id=p.exam_id);
      END IF;
      EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I %s',dependency.relation,dependency.conname,replacement);
    END LOOP;
    DROP TABLE public.exam_groups;
    DROP TABLE public.progress_papers;
    DROP TABLE public.exams;
  END IF;
END;
$$;

ALTER TABLE public.questions
ALTER COLUMN correct_option
DROP NOT NULL;

ALTER TABLE public.questions
ADD COLUMN IF NOT EXISTS option_a_image_url TEXT;

ALTER TABLE public.questions
ADD COLUMN IF NOT EXISTS option_b_image_url TEXT;

ALTER TABLE public.questions
ADD COLUMN IF NOT EXISTS option_c_image_url TEXT;

ALTER TABLE public.questions
ADD COLUMN IF NOT EXISTS option_d_image_url TEXT;

ALTER TABLE public.questions
ADD COLUMN IF NOT EXISTS option_e_image_url TEXT;

-- Read projections for archived integrations. The new app uses papers directly.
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
  delivery_mode = 'online';

CREATE OR REPLACE VIEW public.progress_papers AS
SELECT
  id,
  teacher_id,
  title,
  paper_date,
  part1_max,
  part2_max,
  CASE
    WHEN delivery_mode = 'online' THEN id
    ELSE NULL::uuid
  END AS exam_id,
  created_at
FROM
  public.papers;

CREATE OR REPLACE VIEW public.exam_groups AS
SELECT
  paper_id AS exam_id,
  group_id,
  teacher_id
FROM
  public.paper_groups;

CREATE OR REPLACE FUNCTION public.student_can_access_paper (paper UUID, student UUID) RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM public.papers p JOIN public.paper_groups pg ON pg.paper_id=p.id
    JOIN public.student_group_members gm ON gm.group_id=pg.group_id JOIN public.users u ON u.id=gm.student_id
    WHERE p.id=paper AND p.is_published AND gm.student_id=student AND u.role='student');
$$;

CREATE OR REPLACE FUNCTION public.student_can_access_exam (exam UUID, student UUID) RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM public.papers p WHERE p.id=exam AND p.delivery_mode='online'
    AND public.student_can_access_paper(p.id,student));
$$;

CREATE OR REPLACE VIEW public.paper_scores AS
WITH
  recorded AS (
    SELECT
      paper_id,
      student_id
    FROM
      public.paper_marks
    UNION
    SELECT
      exam_id,
      student_id
    FROM
      public.exam_attempts
    WHERE
      submitted_at IS NOT NULL
      OR is_graded = TRUE
  )
SELECT
  r.paper_id,
  r.student_id,
  coalesce(
    m.part1_score,
    CASE
      WHEN p.delivery_mode = 'online'
      AND (
        a.submitted_at IS NOT NULL
        OR a.is_graded = TRUE
      ) THEN a.score
    END
  )::numeric AS part1_score,
  m.part2_score::numeric AS part2_score,
  CASE
    WHEN m.part1_score IS NOT NULL THEN 'manual'
    ELSE 'online'
  END AS part1_source
FROM
  recorded r
  JOIN public.papers p ON p.id = r.paper_id
  LEFT JOIN public.paper_marks m ON m.paper_id = r.paper_id
  AND m.student_id = r.student_id
  LEFT JOIN public.exam_attempts a ON a.exam_id = r.paper_id
  AND a.student_id = r.student_id;

CREATE OR REPLACE FUNCTION public.check_paper_mark_limits () RETURNS TRIGGER AS $$
DECLARE paper public.papers%ROWTYPE;
BEGIN
  SELECT * INTO paper FROM public.papers WHERE id=NEW.paper_id FOR UPDATE;
  IF NEW.part1_score>paper.part1_max OR NEW.part2_score>paper.part2_max
    OR (paper.part2_max=0 AND NEW.part2_score IS NOT NULL) THEN
    RAISE EXCEPTION 'A mark cannot exceed the maximum for its paper part';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION public.check_paper_maximum_changes () RETURNS TRIGGER AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.paper_marks m WHERE m.paper_id=NEW.id
    AND (m.part1_score>NEW.part1_max OR m.part2_score>NEW.part2_max OR (NEW.part2_max=0 AND m.part2_score IS NOT NULL))) THEN
    RAISE EXCEPTION 'Maximum marks cannot be lower than existing results';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS paper_maximum_changes ON public.papers;

CREATE TRIGGER paper_maximum_changes
BEFORE UPDATE ON public.papers FOR EACH ROW
EXECUTE FUNCTION public.check_paper_maximum_changes ();

-- Disable retired duplicate range trigger, retaining one canonical validator.
DROP TRIGGER IF EXISTS trigger_validate_paper_marks ON public.paper_marks;
