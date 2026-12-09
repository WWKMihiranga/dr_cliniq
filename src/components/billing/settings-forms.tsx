'use client';
import { useActionState, useState } from 'react';
import { changeService, createService, storeBillSettings, storeDetails, storePatientNotice } from '@/app/clinic/billing-actions';
import { Field, FormMessage, Submit } from '@/components/ui/form';
import { Choices, Select, TextArea } from '@/components/ui/inputs';
import type { ActionState } from '@/lib/action-state';
import { METHOD, SERVICE_KIND, TAX_KIND } from '@/lib/labels';

type Values = Record<string, string>;
const list = (o: Record<string, string>) => Object.entries(o).map(([value, label]) => ({ value, label }));

function Check({ name, label, hint, state, onChange }: { name: string; label: string; hint?: string; state: ActionState; onChange?: (on: boolean) => void }) {
  const on = state.values?.[name] === 'on';
  const error = state.errors?.[name];
  return (
    <div className="px-5 py-3">
      <label className="flex min-h-8 cursor-pointer items-start gap-3">
        <input
          key={String(on)}
          type="checkbox"
          name={name}
          defaultChecked={on}
          className="checkbox mt-0.5"
          aria-invalid={Boolean(error)}
          onChange={(e) => onChange?.(e.target.checked)}
        />
        <span>
          {label}
          {hint ? <span className="block text-sm text-mute">{hint}</span> : null}
        </span>
      </label>
      {error ? (
        <p role="alert" className="mt-1.5 text-sm font-semibold text-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function DetailsForm({ initial }: { initial: Values }) {
  const [state, run] = useActionState(storeDetails, { values: initial } as ActionState);
  const shown = state.ok ? { ...state, values: initial } : state;
  return (
    <form action={run} className="grid max-w-2xl gap-5" noValidate>
      <input type="hidden" name="version" value={initial.version} />
      <Field name="displayName" label="Clinic name" state={shown} />
      <TextArea name="address" label="Address" rows={3} state={shown} />
      <Field name="contact" label="Phone numbers" placeholder="081 222 3344" state={shown} />
      <FormMessage state={state} />
      <Submit className="btn btn-primary sm:justify-self-start">Save</Submit>
    </form>
  );
}

export function NoticeForm({ initial }: { initial: Values }) {
  const [state, run] = useActionState(storePatientNotice, { values: initial } as ActionState);
  const shown = state.ok ? { ...state, values: initial } : state;
  return (
    <form action={run} className="grid max-w-2xl gap-5" noValidate>
      <input type="hidden" name="version" value={initial.version} />
      <Field
        name="privacyContact"
        label="Who patients ask about their information"
        hint="A name or job. Leave empty for “the manager”."
        autoComplete="off"
        state={shown}
      />
      <TextArea
        name="recordsKept"
        label="How long you keep records (if decided)"
        hint="For example: 10 years after the last visit. Ask your lawyer."
        state={shown}
      />
      <FormMessage state={state} />
      <Submit className="btn btn-plain sm:justify-self-start">Save</Submit>
    </form>
  );
}

export function BillSettingsForm({ initial }: { initial: Values }) {
  const [state, run] = useActionState(storeBillSettings, { values: initial } as ActionState);
  const shown = state.ok ? { ...state, values: initial } : state;
  const [tax, setTax] = useState(initial.taxRegistered === 'on');
  return (
    <form action={run} className="grid max-w-2xl gap-section" noValidate>
      <input type="hidden" name="version" value={initial.version} />
      <Choices name="methods" label="Payments you take" options={list(METHOD)} multiple columns="grid-cols-1 sm:grid-cols-3" state={shown} />
      <div className="panel">
        <Check name="cashierMayDiscount" label="Cashiers can give discounts" hint="Otherwise only a manager can charge less than the price." state={shown} />
      </div>
      <TextArea name="receiptFooter" label="Message at the bottom of receipts (if any)" state={shown} />
      <fieldset>
        <legend className="mb-3 text-[1.1875rem] font-semibold">Letters before each number</legend>
        <div className="grid grid-cols-2 gap-4">
          <Field name="invoicePrefix" label="Bills" autoComplete="off" state={shown} />
          <Field name="receiptPrefix" label="Receipts" autoComplete="off" state={shown} />
          <Field name="paymentPrefix" label="Payments" autoComplete="off" state={shown} />
          <Field name="creditPrefix" label="Credit notes" autoComplete="off" state={shown} />
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-3 text-[1.1875rem] font-semibold">VAT</legend>
        <div className="panel">
          <Check name="taxRegistered" label="This clinic is registered for VAT" state={shown} onChange={setTax} />
        </div>
        {tax ? (
          <div className="mt-4 grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field name="taxNo" label="VAT registration number" autoComplete="off" state={shown} />
              <Field name="vatRate" label="Rate (%)" inputMode="decimal" autoComplete="off" state={shown} />
            </div>
            <div className="panel">
              <Check name="taxInvoice" label="Print bills as tax invoices" hint="Ask your accountant before turning this on." state={shown} />
            </div>
          </div>
        ) : null}
      </fieldset>
      <FormMessage state={state} />
      <Submit className="btn btn-primary sm:justify-self-start">Save</Submit>
    </form>
  );
}

export function ServiceForm({ initial, showTax }: { initial?: Values; showTax: boolean }) {
  const [state, run] = useActionState(initial ? changeService : createService, {
    values: initial ?? { category: 'OTHER', tax: 'UNCLASSIFIED' },
  } as ActionState);
  return (
    <form action={run} className="grid max-w-2xl gap-5" noValidate>
      {initial ? <input type="hidden" name="id" value={initial.id} /> : null}
      <Field name="name" label="Name" placeholder="Wound dressing" autoComplete="off" state={state} />
      <Field name="price" label="Price (Rs)" inputMode="decimal" hint="Use 0 if the price is different each time." autoComplete="off" state={state} />
      <Select name="category" label="Kind" options={list(SERVICE_KIND)} state={state} />
      {showTax ? (
        <Select name="tax" label="VAT" options={list(TAX_KIND)} state={state} />
      ) : (
        <input type="hidden" name="tax" value={initial?.tax ?? 'UNCLASSIFIED'} />
      )}
      <div className="panel">
        <Check name="onEveryVisit" label="Add to every visit’s bill" hint="The cashier can still remove it." state={state} />
      </div>
      <details open={Boolean(state.errors?.code || state.errors?.description)}>
        <summary className="min-h-11 cursor-pointer content-center font-semibold">More</summary>
        <div className="grid gap-5 pt-2">
          <TextArea name="description" label="Description (if any)" state={state} />
          <Field name="code" label="Short code (if any)" hint="Made for you when left empty." autoComplete="off" state={state} />
        </div>
      </details>
      <FormMessage state={state} />
      <Submit className="btn btn-primary sm:justify-self-start">{initial ? 'Save' : 'Add price'}</Submit>
    </form>
  );
}
