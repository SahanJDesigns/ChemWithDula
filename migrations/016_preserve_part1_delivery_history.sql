-- Delivery selects how students take Part I now. Existing online attempt
-- scores remain results if the teacher changes its delivery to physical.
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
      OR a.is_graded = TRUE THEN a.score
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
