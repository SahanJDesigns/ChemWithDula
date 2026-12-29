-- Keep every original question and answer. Removing a question archives it;
-- each attempt retains its original question content, order and point totals.
ALTER TABLE public.questions
ADD COLUMN is_archived BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.papers
ADD COLUMN questions_revision INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.exam_attempts
ADD COLUMN question_snapshot JSONB;

ALTER TABLE public.stored_files
ADD COLUMN paper_id UUID REFERENCES public.papers (id) ON DELETE SET NULL;

ALTER TABLE public.paper_part2_submissions
ADD COLUMN question_pdf_url TEXT;

UPDATE public.exam_attempts a
SET
  question_snapshot = coalesce(
    (
      SELECT
        jsonb_agg(
          to_jsonb(q) - 'is_archived' - 'correct_option'
          ORDER BY
            q.order_index,
            q.id
        )
      FROM
        public.questions q
      WHERE
        q.exam_id = a.exam_id
    ),
    '[]'::jsonb
  );

ALTER TABLE public.exam_attempts
ALTER COLUMN question_snapshot
SET NOT NULL;

ALTER TABLE public.exam_attempts
ADD CONSTRAINT attempt_question_snapshot_array CHECK (jsonb_typeof(question_snapshot) = 'array');

UPDATE public.paper_part2_submissions s
SET
  question_pdf_url = p.part2_pdf_url
FROM
  public.papers p
WHERE
  p.id = s.paper_id;

CREATE INDEX idx_questions_current ON public.questions (exam_id, order_index, id)
WHERE
  NOT is_archived;

CREATE INDEX idx_stored_files_paper ON public.stored_files (paper_id)
WHERE
  paper_id IS NOT NULL;

CREATE FUNCTION public.capture_attempt_questions () RETURNS TRIGGER AS $$
BEGIN
  PERFORM id FROM public.papers WHERE id=NEW.exam_id FOR UPDATE;
  NEW.question_snapshot:=coalesce((SELECT jsonb_agg(to_jsonb(q)-'is_archived'-'correct_option' ORDER BY q.order_index,q.id)
    FROM public.questions q WHERE q.exam_id=NEW.exam_id AND NOT q.is_archived),'[]'::jsonb);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER capture_attempt_questions
BEFORE INSERT ON public.exam_attempts FOR EACH ROW
EXECUTE FUNCTION public.capture_attempt_questions ();

-- Only answer-key corrections change saved attempts. Images, text, order,
-- additions and removals affect the current paper and future attempts.
CREATE OR REPLACE FUNCTION public.sync_exam_grades_on_question_change () RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP<>'UPDATE' THEN
    IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;
  IF OLD.correct_option IS NOT DISTINCT FROM NEW.correct_option THEN RETURN NEW; END IF;

  UPDATE public.student_answers answer SET is_correct=(answer.selected_option IS NOT NULL AND answer.selected_option=NEW.correct_option)
    FROM public.exam_attempts a WHERE a.id=answer.attempt_id AND a.exam_id=NEW.exam_id AND answer.question_id=NEW.id;
  UPDATE public.exam_attempts a SET
    total_points=(SELECT coalesce(sum(q.points),0)::int FROM jsonb_to_recordset(a.question_snapshot) AS q(points int)),
    score=(SELECT coalesce(sum(CASE WHEN answer.selected_option=key.correct_option THEN q.points ELSE 0 END),0)::int
      FROM jsonb_to_recordset(a.question_snapshot) AS q(id uuid,points int)
      JOIN public.questions key ON key.id=q.id
      LEFT JOIN public.student_answers answer ON answer.attempt_id=a.id AND answer.question_id=q.id)
    WHERE a.exam_id=NEW.exam_id AND (a.submitted_at IS NOT NULL OR a.is_graded)
      AND a.question_snapshot @> jsonb_build_array(jsonb_build_object('id',NEW.id));
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- A paper's marking scale stays fixed once results exist. Different question
-- sets retain their raw attempt totals; class comparisons use that scale.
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
      WHEN a.submitted_at IS NOT NULL
      OR a.is_graded = TRUE THEN CASE
        WHEN a.total_points > 0 THEN round(
          a.score::numeric * p.part1_max / a.total_points,
          2
        )
        ELSE a.score
      END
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

COMMENT ON COLUMN public.exam_attempts.question_snapshot IS 'Original question content/order/points, without answer keys. Keys stay on retained question rows; corrections regrade attempts.';

COMMENT ON COLUMN public.questions.is_archived IS 'Removed from the current paper; retained for attempt history and answers.';
