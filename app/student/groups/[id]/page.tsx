import GroupWorkspace from '@/components/GroupWorkspace';
export default function Page({ params }: { params: { id: string } }) {
  return <GroupWorkspace groupId={params.id} />;
}
