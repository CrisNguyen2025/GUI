import { TaskDetailApp } from "@/components/TaskDetailApp";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function TaskPage({ params }: PageProps) {
  const { id } = await params;
  return <TaskDetailApp taskId={id} />;
}
