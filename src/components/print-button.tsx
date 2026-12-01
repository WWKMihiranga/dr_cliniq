'use client';
import { Printer } from 'lucide-react';

export function PrintButton() {
  return (
    <div className="mb-6 flex gap-3 print:hidden">
      <button type="button" className="btn btn-primary" onClick={() => print()}>
        <Printer className="size-4" aria-hidden /> Print or save as PDF
      </button>
    </div>
  );
}
