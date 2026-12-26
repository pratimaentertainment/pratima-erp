import { notFound } from 'next/navigation';
import { MASTER_CONFIGS, MasterEntityName } from '@/lib/master-config';
import { MasterService } from '@/services/master.service';
import { MasterClient } from './master-client';
import { MasterEntityHeader } from './master-entity-header';

export default async function MasterEntityPage(props: { params: Promise<{ entity: string }> }) {
  const params = await props.params;
  const entity = params.entity as MasterEntityName;
  const config = MASTER_CONFIGS[entity];

  if (!config) {
    notFound();
  }

  const data = await MasterService.findAll(entity);

  return (
    <div className="space-y-6">
      <MasterEntityHeader entity={config.entity} fallbackTitle={config.title} />
      <MasterClient config={config} initialData={data} />
    </div>
  );
}
