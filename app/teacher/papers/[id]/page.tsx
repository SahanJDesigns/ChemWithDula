import TeacherPaperEditor from '@/components/TeacherPaperEditor';
export default function Page({ params }: { params: { id: string } }) {
  return <TeacherPaperEditor paperId={params.id} />;
}
