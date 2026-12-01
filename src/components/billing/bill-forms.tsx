'use client';
import { useState } from 'react';
import { creditNote, payBill, refundPayment } from '@/app/clinic/billing-actions';
import { Field } from '@/components/ui/form';
import { FormDialog } from '@/components/ui/form-dialog';
import { Choices } from '@/components/ui/inputs';
import { METHOD } from '@/lib/labels';
import type { PayMethod } from '@/server/db/clinic-types';

const choices = (list: PayMethod[]) => list.map((value) => ({ value, label: METHOD[value] }));

export function PayForm({ id, left, methods }: { id: string; left: string; methods: PayMethod[] }) {
  const [how, setHow] = useState<string>(methods[0] ?? 'CASH');
  return (
    <FormDialog
      trigger="Take payment"
      triggerClass="btn btn-primary"
      title="Take payment"
      confirm="Save payment"
      hidden={{ id }}
      initial={{ amount: left, method: methods[0] ?? '' }}
      action={payBill}
    >
      {(state) => (
        <>
          <Field name="amount" label="Amount" inputMode="decimal" autoComplete="off" state={state} />
          <div onChange={(e) => e.target instanceof HTMLInputElement && setHow(e.target.value)}>
            <Choices name="method" label="How did they pay?" options={choices(methods)} state={state} columns="grid-cols-1 sm:grid-cols-3" />
          </div>
          {how === 'CASH' ? null : <Field name="reference" label="Slip or reference number (if any)" autoComplete="off" state={state} />}
        </>
      )}
    </FormDialog>
  );
}

export function RefundForm({ id, left, method }: { id: string; left: string; method: PayMethod }) {
  return (
    <FormDialog
      trigger="Give back"
      title="Give money back"
      confirm="Give back"
      danger
      hidden={{ id }}
      initial={{ amount: left, method }}
      action={refundPayment}
    >
      {(state) => (
        <>
          <Field name="amount" label="Amount" inputMode="decimal" autoComplete="off" state={state} />
          <Choices
            name="method"
            label="How is it given back?"
            options={choices(['CASH', 'CARD_EXTERNAL', 'BANK_TRANSFER'])}
            state={state}
            columns="grid-cols-1 sm:grid-cols-3"
          />
          <Field name="reason" label="Why?" autoComplete="off" state={state} />
        </>
      )}
    </FormDialog>
  );
}

export function CreditForm({ id, left }: { id: string; left: string }) {
  return (
    <FormDialog trigger="Reduce the bill" title="Reduce the bill" confirm="Reduce" danger hidden={{ id }} initial={{ amount: left }} action={creditNote}>
      {(state) => (
        <>
          <p className="text-mute">A credit note is added. The bill itself does not change. To return money as well, use Give back.</p>
          <Field name="amount" label="Reduce by" inputMode="decimal" autoComplete="off" state={state} />
          <Field name="reason" label="Why?" autoComplete="off" state={state} />
        </>
      )}
    </FormDialog>
  );
}
