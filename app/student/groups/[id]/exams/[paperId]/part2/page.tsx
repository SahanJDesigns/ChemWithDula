import Part2Upload from '@/components/Part2Upload';
export default function Page({ params }: { params: { id: string; paperId: string } }) {
  return <Part2Upload groupId={params.id} paperId={params.paperId} />;
}
