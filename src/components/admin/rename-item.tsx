'use client';
import { renameCatalogItem } from '@/app/admin/actions';
import { Field } from '@/components/ui/form';
import { FormDialog } from '@/components/ui/form-dialog';

export function RenameItem({ id, name }: { id: string; name: string }) {
  return (
    <FormDialog
      trigger={
        <>
          Rename<span className="sr-only"> {name}</span>
        </>
      }
      triggerClass="textlink min-h-11 cursor-pointer"
      title="Rename"
      confirm="Save"
      hidden={{ id }}
      initial={{ name }}
      action={renameCatalogItem}
    >
      {(state) => <Field id={`name-${id}`} name="name" label="Name" autoComplete="off" state={state} />}
    </FormDialog>
  );
}
