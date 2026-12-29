import { redirect } from 'next/navigation';
export default function Page() {
  redirect('/teacher/papers?create=1');
}
