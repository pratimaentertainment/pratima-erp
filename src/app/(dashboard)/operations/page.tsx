import * as React from 'react';
import { getOperationsMetricsAction } from '@/actions/operations.actions';
import { OperationsHubClient } from './operations-hub-client';

export default async function OperationsDashboard() {
  const metricsRes = await getOperationsMetricsAction();
  const metrics = metricsRes.success ? metricsRes.data : { activeProjects: 0, upcomingShoots: 0, pendingTasks: 0 };

  return <OperationsHubClient metrics={metrics} />;
}
