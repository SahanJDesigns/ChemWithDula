-- Restore the user's existing catalogue into the intended categories. Match
-- actual titles, retain original IDs, and preserve prior students' access.
DO $$
DECLARE teacher UUID; target UUID; item RECORD;
BEGIN
  FOR teacher IN SELECT DISTINCT teacher_id FROM public.papers
    WHERE title IN ('Chemistry Paper 01','Chemistry Paper 03','Paper Class Day 02','Christmas Special Paper','Season 1 Paper 1')
  LOOP
    FOR item IN SELECT * FROM (VALUES
      ('Chemistry Paper 01','2027 Term Papers'),('Chemistry Paper 03','2027 Term Papers'),
      ('Paper Class Day 02','2027 Paper Clz Papers'),('Christmas Special Paper','2027 Special Papers'),
      ('Season 1 Paper 1','2027 Paper Clz Papers')
    ) AS mapping(title,group_name)
    LOOP
      IF NOT EXISTS (SELECT 1 FROM public.papers p WHERE p.teacher_id=teacher AND p.title=item.title) THEN CONTINUE; END IF;
      INSERT INTO public.student_groups (teacher_id,name) VALUES (teacher,item.group_name)
        ON CONFLICT (teacher_id,name) DO NOTHING;
      SELECT id INTO target FROM public.student_groups g WHERE g.teacher_id=teacher AND g.name=item.group_name;
      INSERT INTO public.student_group_members (group_id,student_id)
        SELECT DISTINCT target,gm.student_id FROM public.papers p
        JOIN public.paper_groups pg ON pg.paper_id=p.id JOIN public.student_group_members gm ON gm.group_id=pg.group_id
        WHERE p.teacher_id=teacher AND p.title=item.title ON CONFLICT DO NOTHING;
      INSERT INTO public.student_group_members (group_id,student_id)
        SELECT DISTINCT target,s.student_id FROM public.paper_scores s JOIN public.papers p ON p.id=s.paper_id
        JOIN public.users u ON u.id=s.student_id AND u.role='student'
        WHERE p.teacher_id=teacher AND p.title=item.title ON CONFLICT DO NOTHING;
      DELETE FROM public.paper_groups pg USING public.papers p
        WHERE pg.paper_id=p.id AND p.teacher_id=teacher AND p.title=item.title AND pg.group_id<>target;
      INSERT INTO public.paper_groups (paper_id,group_id,teacher_id)
        SELECT p.id,target,teacher FROM public.papers p WHERE p.teacher_id=teacher AND p.title=item.title ON CONFLICT DO NOTHING;
    END LOOP;
  END LOOP;
END;
$$;
