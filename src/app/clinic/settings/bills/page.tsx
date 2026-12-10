import type { Metadata } from 'next';
import { BillSettingsForm } from '@/components/billing/settings-forms';
import { SettingsTabs } from '@/components/billing/settings-tabs';
import { Help } from '@/components/guide/manual';
import { FormLayout, PageHead } from '@/components/ui/page';
import { requireClinic } from '@/server/auth/session';
import { methodsOf, readSettings } from '@/server/billing/settings';

export const metadata: Metadata = { title: 'Bill settings' };
const on = (v: boolean) => (v ? 'on' : '');

export default async function Page() {
  const user = await requireClinic('MANAGER');
  const s = await readSettings(user);
  return (
    <>
      <PageHead title="Settings" />
      <SettingsTabs at="/clinic/settings/bills" />
      <FormLayout aside={<Help scope="MANAGER" slug="settings" />}>
        <BillSettingsForm
          initial={{
            version: String(s.version),
            methods: methodsOf(s).join(','),
            cashierMayDiscount: on(s.cashier_may_discount),
            receiptFooter: s.receipt_footer,
            invoicePrefix: s.invoice_prefix,
            receiptPrefix: s.receipt_prefix,
            paymentPrefix: s.payment_prefix,
            creditPrefix: s.credit_prefix,
            taxRegistered: on(s.tax_registered),
            taxNo: s.tax_registration_no ?? '',
            vatRate: s.vat_rate ?? '',
            taxInvoice: on(s.document_mode === 'VAT_TAX_INVOICE'),
          }}
        />
      </FormLayout>
    </>
  );
}
