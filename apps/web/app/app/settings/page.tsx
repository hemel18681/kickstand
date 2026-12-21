'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { ProfileTab } from '@/components/settings/profile';
import { SecurityTab } from '@/components/settings/security';
import { WorkspaceTab } from '@/components/settings/workspace';
import { PageHead, Tabs } from '@/components/ui';

type Tab = 'profile' | 'security' | 'workspace';
const TABS: { id: Tab; label: string }[] = [
  { id: 'profile', label: 'Profile' },
  { id: 'security', label: 'Security' },
  { id: 'workspace', label: 'Workspaces' },
];

function Settings() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const asked = params.get('tab');
  const tab: Tab = TABS.some((t) => t.id === asked) ? (asked as Tab) : 'profile';

  return (
    <div className="stack" style={{ gap: 24, maxWidth: 760 }}>
      <PageHead title="Settings">Your profile, how you sign in, and your workspaces.</PageHead>
      <Tabs label="Settings sections" value={tab} tabs={TABS} onChange={(t) => router.replace(`${pathname}?tab=${t}`, { scroll: false })} />
      <div role="tabpanel">
        {tab === 'profile' && <ProfileTab />}
        {tab === 'security' && <SecurityTab />}
        {tab === 'workspace' && <WorkspaceTab />}
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense>
      <Settings />
    </Suspense>
  );
}
