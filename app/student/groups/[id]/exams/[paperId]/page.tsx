import OnlinePaper from '@/components/OnlinePaper';
export default function Page({ params }: { params: { id: string; paperId: string } }) {
  return <OnlinePaper groupId={params.id} paperId={params.paperId} />;
}
