import { redirect } from 'next/navigation';
export default function Page({ params }: { params: { id: string } }) {
  redirect('/teacher/papers/' + params.id);
}
