import { StudentProfile } from '@/lib/types';

// Always project public fields explicitly: users also contains password_hash.
export const USER_PROFILE_COLUMNS =
  'id, email, full_name, role, phone, school, avatar_url, is_student, created_at';
export const USER_PROFILE_COLUMN_NAMES = new Set(USER_PROFILE_COLUMNS.split(', '));
export const USER_PROFILE_SELECT = `${USER_PROFILE_COLUMNS}, EXISTS (
  SELECT 1 FROM student_group_members membership WHERE membership.student_id = users.id
) AS has_groups`;

export function toUserProfile(user: StudentProfile): StudentProfile {
  return {
    id: user.id,
    email: user.email,
    full_name: user.full_name,
    role: user.role,
    phone: user.phone,
    school: user.school,
    avatar_url: user.avatar_url,
    is_student: user.is_student,
    has_groups: user.has_groups === true,
    created_at: user.created_at,
  };
}
