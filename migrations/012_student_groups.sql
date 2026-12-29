CREATE TABLE IF NOT EXISTS public.student_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (teacher_id, name),
  UNIQUE (id, teacher_id)
);

CREATE TABLE IF NOT EXISTS public.student_group_members (
  group_id UUID NOT NULL REFERENCES public.student_groups (id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_group_members_student ON public.student_group_members (student_id, group_id);

CREATE UNIQUE INDEX IF NOT EXISTS exams_id_teacher_unique ON public.exams (id, teacher_id);

CREATE TABLE IF NOT EXISTS public.exam_groups (
  exam_id UUID NOT NULL,
  group_id UUID NOT NULL,
  teacher_id UUID NOT NULL,
  PRIMARY KEY (exam_id, group_id),
  FOREIGN KEY (exam_id, teacher_id) REFERENCES public.exams (id, teacher_id) ON DELETE CASCADE,
  FOREIGN KEY (group_id, teacher_id) REFERENCES public.student_groups (id, teacher_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_exam_groups_group ON public.exam_groups (group_id, exam_id);

CREATE OR REPLACE FUNCTION public.validate_student_group () RETURNS TRIGGER AS $$
BEGIN
  IF TG_TABLE_NAME = 'student_groups' THEN
    IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = NEW.teacher_id AND role = 'teacher') THEN
      RAISE EXCEPTION 'Groups must belong to a teacher' USING ERRCODE = '23514';
    END IF;
  ELSIF NOT EXISTS (SELECT 1 FROM public.users WHERE id = NEW.student_id AND role = 'student') THEN
    RAISE EXCEPTION 'Only student accounts can join a group' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS validate_group_owner ON public.student_groups;

CREATE TRIGGER validate_group_owner
BEFORE INSERT OR UPDATE ON public.student_groups FOR EACH ROW
EXECUTE FUNCTION public.validate_student_group ();

DROP TRIGGER IF EXISTS validate_group_member ON public.student_group_members;

CREATE TRIGGER validate_group_member
BEFORE INSERT OR UPDATE ON public.student_group_members FOR EACH ROW
EXECUTE FUNCTION public.validate_student_group ();

CREATE OR REPLACE FUNCTION public.student_can_access_exam (exam UUID, student UUID) RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.exams e
    JOIN public.exam_groups eg ON eg.exam_id = e.id
    JOIN public.student_group_members gm ON gm.group_id = eg.group_id
    JOIN public.users u ON u.id = gm.student_id
    WHERE e.id = exam AND e.is_published = true AND gm.student_id = student AND u.role = 'student'
  );
$$;

-- Seed only newly created migration groups. Re-running this SQL does not
-- overwrite subsequent teacher edits to their existing group memberships.
WITH
  seeded AS (
    INSERT INTO
      public.student_groups (teacher_id, name)
    SELECT
      id,
      'Existing students'
    FROM
      public.users
    WHERE
      role = 'teacher'
    ON CONFLICT (teacher_id, name) DO NOTHING
    RETURNING
      id,
      teacher_id
  ),
  members AS (
    INSERT INTO
      public.student_group_members (group_id, student_id)
    SELECT
      g.id,
      u.id
    FROM
      seeded g
      CROSS JOIN public.users u
    WHERE
      u.role = 'student'
      AND (
        u.is_student = TRUE
        OR EXISTS (
          SELECT
            1
          FROM
            public.exam_attempts a
            JOIN public.exams e ON e.id = a.exam_id
          WHERE
            a.student_id = u.id
            AND e.teacher_id = g.teacher_id
        )
        OR EXISTS (
          SELECT
            1
          FROM
            public.paper_marks m
            JOIN public.progress_papers p ON p.id = m.paper_id
          WHERE
            m.student_id = u.id
            AND p.teacher_id = g.teacher_id
        )
      )
    ON CONFLICT DO NOTHING
    RETURNING
      group_id
  )
INSERT INTO
  public.exam_groups (exam_id, group_id, teacher_id)
SELECT
  e.id,
  g.id,
  g.teacher_id
FROM
  public.exams e
  JOIN seeded g ON g.teacher_id = e.teacher_id
ON CONFLICT DO NOTHING;

-- Keep is_student and the profiles view for compatibility with old deployments.
-- Group membership is authoritative in the updated application.
