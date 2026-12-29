ALTER TABLE profiles
ADD COLUMN IF NOT EXISTS school TEXT NOT NULL DEFAULT '';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'profiles' AND column_name = 'is_student') THEN
    ALTER TABLE profiles ADD COLUMN is_student BOOLEAN NOT NULL DEFAULT false;
    -- Backfill only new installations; preserve labels in existing installations.
    UPDATE profiles SET is_student = true WHERE role = 'student';
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS progress_papers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
  paper_date DATE NOT NULL,
  part1_max NUMERIC NOT NULL CHECK (
    part1_max > 0
    AND part1_max <= 10000
  ),
  part2_max NUMERIC NOT NULL CHECK (
    part2_max > 0
    AND part2_max <= 10000
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS paper_marks (
  paper_id UUID NOT NULL REFERENCES progress_papers (id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  part1_score NUMERIC CHECK (
    part1_score >= 0
    AND part1_score <= 10000
  ),
  part2_score NUMERIC CHECK (
    part2_score >= 0
    AND part2_score <= 10000
  ),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (paper_id, student_id),
  CHECK (
    part1_score IS NOT NULL
    OR part2_score IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS idx_progress_papers_teacher_date ON progress_papers (teacher_id, paper_date);

CREATE INDEX IF NOT EXISTS idx_paper_marks_student ON paper_marks (student_id);

-- Protect score ranges even when marks are updated outside the application.
CREATE OR REPLACE FUNCTION check_paper_mark_limits () RETURNS TRIGGER AS $$
DECLARE paper progress_papers%ROWTYPE;
BEGIN
  SELECT * INTO paper FROM progress_papers WHERE id = NEW.paper_id FOR UPDATE;
  IF NEW.part1_score > paper.part1_max OR NEW.part2_score > paper.part2_max THEN
    RAISE EXCEPTION 'A mark cannot exceed the maximum for its paper part';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS paper_mark_limits ON paper_marks;

CREATE TRIGGER paper_mark_limits
BEFORE INSERT OR UPDATE ON paper_marks FOR EACH ROW
EXECUTE FUNCTION check_paper_mark_limits ();

CREATE OR REPLACE FUNCTION check_paper_maximum_changes () RETURNS TRIGGER AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM paper_marks WHERE paper_id = NEW.id
      AND (part1_score > NEW.part1_max OR part2_score > NEW.part2_max)
  ) THEN
    RAISE EXCEPTION 'Maximum marks cannot be lower than marks already recorded';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS paper_maximum_changes ON progress_papers;

CREATE TRIGGER paper_maximum_changes
BEFORE UPDATE ON progress_papers FOR EACH ROW
EXECUTE FUNCTION check_paper_maximum_changes ();
