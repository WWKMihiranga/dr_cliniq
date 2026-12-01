import { describe, expect, it } from 'vitest';
import { billSettings, money, service } from '@/lib/billing-validation';
import { cashGuesses, cents, dbCents, lineOf, plain, rateFor, rupees, sum, totalsOf } from '@/lib/money';
import { csvCell, csvOf, reportsFor } from '@/lib/reports';

describe('money', () => {
  it('reads what people type and refuses the rest', () => {
    expect(cents('1,500')).toBe(150000n);
    expect(cents(' Rs 1500.5 ')).toBe(150050n);
    expect(cents('0')).toBe(0n);
    for (const bad of ['', '-5', '1.234', '1e3', 'abc', '.5', '9999999999', 'NaN', '٣']) expect(cents(bad), bad).toBeNull();
    expect(money.parse('1,500.5')).toBe('1500.50');
  });
  it('shows it', () => {
    expect(rupees('1234567.80')).toBe('Rs 1,234,567.80');
    expect(rupees('-0.05')).toBe('−Rs 0.05');
    expect(plain(-5n)).toBe('-0.05');
    expect(dbCents('-12.3')).toBe(-1230n);
    expect(sum(['0.10', '0.20', '-0.05'])).toBe('0.25');
  });
  it('never drifts the way ordinary numbers do', () => {
    const l = lineOf({ quantity: 3, unitPrice: '0.10', discount: '', taxRate: null });
    expect(l?.total).toBe(30n);
    const many = Array.from({ length: 1000 }, () => lineOf({ quantity: 1, unitPrice: '0.01', discount: '0', taxRate: null })).filter((x) => x !== null);
    expect(totalsOf(many).total).toBe(1000n);
  });
  it('adds tax after the discount, rounding half a cent up', () => {
    expect(lineOf({ quantity: 1, unitPrice: '100', discount: '10', taxRate: '18' })).toMatchObject({
      gross: 10000n,
      discount: 1000n,
      tax: 1620n,
      total: 10620n,
    });
    expect(lineOf({ quantity: 1, unitPrice: '0.25', discount: '0', taxRate: '18.00' })?.tax).toBe(5n);
    expect(lineOf({ quantity: 1, unitPrice: '0.24', discount: '0', taxRate: '18' })?.tax).toBe(4n);
    expect(lineOf({ quantity: 1, unitPrice: '10', discount: '0', taxRate: '2.5' })?.tax).toBe(25n);
  });
  it('refuses impossible lines', () => {
    for (const bad of [
      { quantity: 0, unitPrice: '1', discount: '0' },
      { quantity: 100, unitPrice: '1', discount: '0' },
      { quantity: 1.5, unitPrice: '1', discount: '0' },
      { quantity: 1, unitPrice: '', discount: '0' },
      { quantity: 1, unitPrice: '1', discount: '1.01' },
    ])
      expect(lineOf({ ...bad, taxRate: null })).toBeNull();
  });
  it('charges VAT only when registered, with a rate, on a taxable item', () => {
    expect(rateFor({ taxRegistered: true, vatRate: '18' }, 'TAXABLE')).toBe('18');
    expect(rateFor({ taxRegistered: false, vatRate: '18' }, 'TAXABLE')).toBeNull();
    expect(rateFor({ taxRegistered: true, vatRate: '18' }, 'EXEMPT')).toBeNull();
    expect(rateFor({ taxRegistered: true, vatRate: null }, 'TAXABLE')).toBeNull();
  });
  it('guesses the notes', () => {
    expect(cashGuesses(183000n).map(plain)).toEqual(['1830.00', '1900.00', '2000.00', '5000.00']);
    expect(cashGuesses(0n)).toEqual([]);
  });
});

describe('billing rules', () => {
  const base = { methods: ['CASH'], invoicePrefix: 'inv', receiptPrefix: 'RCT', paymentPrefix: 'PAY', creditPrefix: 'CN', version: '1' };
  it('keeps settings sensible', () => {
    expect(billSettings.parse(base)).toMatchObject({ invoicePrefix: 'INV', cashierMayDiscount: false });
    for (const bad of [
      { methods: undefined },
      { methods: ['GOLD'] },
      { receiptPrefix: 'INV' },
      { taxRegistered: 'on' },
      { taxInvoice: 'on' },
      { vatRate: '101' },
    ])
      expect(billSettings.safeParse({ ...base, ...bad }).success, JSON.stringify(bad)).toBe(false);
  });
  it('keeps prices sensible', () => {
    expect(service.parse({ name: 'X ray', price: '1,200', category: 'LAB', code: 'x ray' })).toMatchObject({
      price: '1200.00',
      code: 'X_RAY',
      tax: 'UNCLASSIFIED',
    });
    expect(service.safeParse({ name: 'X ray', price: '-1', category: 'LAB' }).success).toBe(false);
  });
});

describe('report files', () => {
  it('cannot carry spreadsheet formulas', () => {
    for (const f of ['=1+1', '+94', '-2+3', '@x', '\tx', '\rx']) expect(csvCell(f).replace(/^"/, '')).toMatch(/^'/);
    expect(csvCell('-12.50')).toBe('-12.50');
    expect(csvCell('a "b", c')).toBe('"a ""b"", c"');
    expect(csvOf({ columns: [{ key: 'a', label: 'A' }], rows: [{ a: 'සිංහල' }] })).toBe('﻿A\r\nසිංහල\r\n');
  });
  it('are only for managers and cashiers', () => {
    expect(reportsFor('RECEPTIONIST')).toEqual([]);
    expect(reportsFor('DOCTOR')).toEqual([]);
    expect(reportsFor('CASHIER')).toEqual(['money', 'bills']);
    expect(reportsFor('MANAGER')).toHaveLength(7);
  });
});
