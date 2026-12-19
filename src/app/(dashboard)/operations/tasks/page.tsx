import { getTasksAction } from '@/actions/task.actions';
import { TaskTable } from '@/components/features/operations/tasks/task-table';
import { Info, ArrowRight } from 'lucide-react';
import Link from 'next/link';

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
      <div className="rounded-xl border border-blue-500/25 bg-blue-500/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <span>
            Manage individual project editing tasks inside{' '}
            <strong className="text-foreground">Bookings &amp; Projects → Manage Project → Editing</strong>, or use the multi-project board at{' '}
            <strong className="text-foreground">Post-Production</strong>.
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <Link
            href="/operations/bookings"
            className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
          >
            <span>Bookings &amp; Projects</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <Link
            href="/operations/post-production"
            className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
          >
            <span>Post-Production</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Workflow Tasks</h2>
          <p className="text-muted-foreground">
            Cross-studio list of editing and operational tasks across all bookings
          </p>
        </div>
      </div>

      <TaskTable data={tasks as any} total={total} />
    </div>
  );
}
