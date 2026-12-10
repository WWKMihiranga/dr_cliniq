import { Tabs } from '@/components/ui/tabs';

const ITEMS = [
  ['/clinic/settings', 'Clinic'],
  ['/clinic/settings/prices', 'Prices'],
  ['/clinic/settings/bills', 'Bills and payments'],
  ['/clinic/settings/notice', 'Patient notice'],
  ['/clinic/settings/backup', 'Your data'],
] as const;
export const SettingsTabs = ({ at }: { at: (typeof ITEMS)[number][0] }) => (
  <Tabs tour="settings-tabs" label="Settings" items={ITEMS.map(([href, text]) => ({ href, text, active: href === at }))} />
);
