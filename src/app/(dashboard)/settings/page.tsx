import { buildContextAndAuthorize } from '@/lib/application/utils/context';
import { SettingsHubClient } from './settings-hub-client';

export default async function SettingsPage() {
  await buildContextAndAuthorize('Tenants:View');

  return <SettingsHubClient />;
}
