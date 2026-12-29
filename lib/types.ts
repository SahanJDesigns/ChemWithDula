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
  has_groups: boolean;
  created_at: string;
}

export interface StudentProfile extends Profile {
  email: string;
  groups?: Pick<StudentGroup, 'id' | 'name'>[];
}

export interface StudentGroup {
  id: string;
  teacher_id: string;
  name: string;
  created_at: string;
  student_count?: number;
  teacher_name?: string;
  paper_count?: number;
  online_count?: number;
  physical_count?: number;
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

export interface Paper extends ProgressPaper {
  questions_revision: number;
  updated_at?: string;
  /** Part I delivery and availability. */
  delivery_mode: 'online' | 'physical';
  part2_delivery_mode: 'online' | 'physical';
  part2_start_time: string | null;
  part2_end_time: string | null;
  part2_pdf_url: string | null;
  part2_submitted_at?: string | null;
  part2_submission_id?: string | null;
  description: string;
  duration_minutes: number;
  start_time: string | null;
  end_time: string | null;
  is_published: boolean;
  pdf_url: string | null;
  option_count: number;
  groups: Pick<StudentGroup, 'id' | 'name'>[];
  question_count?: number;
  question_maximum?: number;
  attempt_count?: number;
  result_count?: number;
  attempt_id?: string | null;
  submitted_at?: string | null;
  attempt_started_at?: string | null;
  part1_score?: number | null;
  part2_score?: number | null;
  score?: number | null;
  total_points?: number | null;
}

export interface PaperQuestion extends Omit<Question, 'correct_option'> {
  is_archived?: boolean;
  correct_option?: 'a' | 'b' | 'c' | 'd' | 'e' | null;
  option_a_image_url?: string | null;
  option_b_image_url?: string | null;
  option_c_image_url?: string | null;
  option_d_image_url?: string | null;
  option_e_image_url?: string | null;
}

export interface OnlinePaperSession {
  paper: Paper;
  attempt: ExamAttempt | null;
  questions: PaperQuestion[];
  answers: {
    question_id: string;
    selected_option: 'a' | 'b' | 'c' | 'd' | 'e' | null;
    is_correct?: boolean | null;
  }[];
  deadline: string | null;
}

export interface PaperMark {
  student_id: string;
  full_name: string;
  school: string;
  email?: string;
  part1_score: number | null;
  part2_score: number | null;
  part1_source?: string | null;
  automatic_part1_score?: number | null;
}

export interface Part2Submission {
  question_pdf_url?: string | null;
  id: string;
  student_id: string;
  file_id: string;
  file_name: string;
  file_size: number;
  submitted_at: string;
  full_name?: string;
  email?: string;
}

export interface ProgressPoint extends ProgressPaper {
  combined_score?: number | null;
  combined_maximum?: number;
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
  group?: StudentGroup;
  student: Pick<Profile, 'id' | 'full_name' | 'school' | 'has_groups' | 'avatar_url'>;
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
  teacher?: Pick<Profile, 'full_name'>;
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
  question_snapshot?: PaperQuestion[];
  id: string;
  exam_id: string;
  student_id: string;
  started_at: string;
  submitted_at: string | null;
  score: number | null;
  total_points: number | null;
  is_graded: boolean;
  created_at: string;
  student?: Pick<Profile, 'full_name'>;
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
