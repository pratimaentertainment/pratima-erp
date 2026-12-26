import { getTasksAction } from '@/actions/task.actions';
import { TaskTable } from '@/components/features/operations/tasks/task-table';
import { TasksHeaderBanner } from '@/components/features/operations/tasks/tasks-header-banner';

export default async function TasksPage({
  searchParams,
}: {
  searchParams: { [key: string]: string | string[] | undefined };
}) {
  const result = await getTasksAction({});
  const tasks = result.success && Array.isArray(result.data) ? result.data : [];
  const total = tasks.length;

  return (
    <div className="space-y-5 p-8">
      <TasksHeaderBanner />
      <TaskTable data={tasks as any} total={total} />
    </div>
  );
}
