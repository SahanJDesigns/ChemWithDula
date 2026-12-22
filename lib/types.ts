export interface AuthUser {
  id: string;
  email: string;
}

export type User = AuthUser;

export interface Profile {
  id: string;
  full_name: string;
  role: 'teacher' | 'student';
  phone?: string;
  school: string;
  avatar_url: string | null;
  is_student: boolean;
  created_at: string;
}

export interface StudentProfile extends Profile {
  email: string;
}

export interface ProgressPaper {
  id: string;
  teacher_id: string;
  title: string;
  paper_date: string;
  part1_max: number;
  part2_max: number;
  created_at: string;
}

export interface PaperMark {
  student_id: string;
  full_name: string;
  school: string;
  part1_score: number | null;
  part2_score: number | null;
}

export interface ProgressPoint extends ProgressPaper {
  teacher_name: string;
  part1_score: number | null;
  part2_score: number | null;
  part1_average: number | null;
  part1_highest: number | null;
  part2_average: number | null;
  part2_highest: number | null;
  combined_average: number | null;
  combined_highest: number | null;
  part1_count: number;
  part2_count: number;
  combined_count: number;
}

export interface StudentProgress {
  student: Pick<Profile, 'id' | 'full_name' | 'school' | 'is_student' | 'avatar_url'>;
  points: ProgressPoint[];
}

export interface TopPerformer {
  student_id: string;
  full_name: string;
  school: string;
  avatar_url: string | null;
  score: number;
  rank: number;
}

export interface Exam {
  id: string;
  title: string;
  description: string;
  teacher_id: string;
  duration_minutes: number;
  start_time: string | null;
  end_time: string | null;
  is_published: boolean;
  pdf_url?: string | null;
  option_count?: number;
  created_at: string;
  profiles?: Profile;
  questions?: Question[];
}

export interface Question {
  id: string;
  exam_id: string;
  question_text: string;
  image_url: string | null;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  option_e: string;
  correct_option: 'a' | 'b' | 'c' | 'd' | 'e';
  order_index: number;
  points: number;
  created_at: string;
}

export interface ExamAttempt {
  id: string;
  exam_id: string;
  student_id: string;
  started_at: string;
  submitted_at: string | null;
  score: number | null;
  total_points: number | null;
  is_graded: boolean;
  created_at: string;
  profiles?: Profile;
  exams?: Exam;
}

export interface StudentAnswer {
  id: string;
  attempt_id: string;
  question_id: string;
  selected_option: 'a' | 'b' | 'c' | 'd' | 'e' | null;
  is_correct: boolean | null;
  created_at: string;
}
