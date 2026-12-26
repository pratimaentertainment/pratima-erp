import { getBranchesAction } from '@/actions/branch.actions';
import { BranchTable } from './branch-table';
import { BranchesHeader } from './branches-header';
import { redirect } from 'next/navigation';

export default async function BranchesPage() {
  const result = await getBranchesAction();
  
  if (!result.success) {
    redirect('/dashboard');
  }

  const branches = result.data || [];

  return (
    <div className="flex-1 space-y-4 p-8 pt-6">
      <BranchesHeader />
      <BranchTable data={branches} />
    </div>
  );
}
