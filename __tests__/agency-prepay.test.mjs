// Pago adelantado de varios meses desde la web (1, 3, 6 o 12) con descuento.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepayQuote, PREPAY_DISCOUNTS, markMonthlyPaid, firstPaymentTerms, approveMonthlyPayment } from '../karen-agency-vercel/api/_shared/agency-finance.mjs';
import { calculateQuotePrice } from '../agency-manager.mjs';

test('prepayQuote aplica 0/5/10/15% y redondea a dólares enteros', () => {
  assert.deepEqual(prepayQuote(168, 1), { months: 1, discountPct: 0, grossUSD: 168, discountUSD: 0, totalUSD: 168 });
  assert.deepEqual(prepayQuote(140, 3), { months: 3, discountPct: 5, grossUSD: 420, discountUSD: 21, totalUSD: 399 });
  assert.deepEqual(prepayQuote(70, 6), { months: 6, discountPct: 10, grossUSD: 420, discountUSD: 42, totalUSD: 378 });
  assert.deepEqual(prepayQuote(168, 12), { months: 12, discountPct: 15, grossUSD: 2016, discountUSD: 302, totalUSD: 1714 });
});

test('prepayQuote: meses no ofrecidos o basura → 1 mes sin descuento', () => {
  for (const m of [0, 2, 5, 24, -3, 'abc', undefined, null, '12x']) {
    const q = prepayQuote(100, m);
    assert.equal(q.months, 1, `meses ${m}`);
    assert.equal(q.totalUSD, 100);
  }
  assert.equal(prepayQuote(100, '6').months, 6, 'acepta el número como texto');
  assert.equal(prepayQuote(-50, 12).totalUSD, 0, 'nunca negativo');
});

test('los descuentos coinciden con los que muestra la web', async () => {
  assert.deepEqual({ ...PREPAY_DISCOUNTS }, { 1: 0, 3: 5, 6: 10, 12: 15 });
  const src = await import('node:fs').then(fs => fs.readFileSync(new URL('../karen-agency-vercel/public/agency-assets/ks-offers.js', import.meta.url), 'utf8'));
  for (const [m, pct] of Object.entries(PREPAY_DISCOUNTS)) {
    assert.match(src, new RegExp(`months: ${m}, discountPct: ${pct}\\b`), `ks-offers.js ${m} meses`);
  }
});

test('calculateQuotePrice devuelve el pago adelantado sobre el total mensual', () => {
  const p = calculateQuotePrice({ postsPerMonth: 4, reelsPerMonth: 0, storiesPerDay: 0, billingMonths: 6 });
  assert.equal(p.totalUSD, 168);
  assert.deepEqual(p.prepay, prepayQuote(168, 6));
  assert.equal(calculateQuotePrice({ postsPerMonth: 4, reelsPerMonth: 0, storiesPerDay: 0 }).prepay.months, 1);
});

test('aprobar un pago de 12 meses corre el vencimiento 11 meses más', () => {
  const NOW = Date.parse('2026-12-23T15:00:00Z');
  const client = { status: 'pending_setup', billing: { dueDate: '2027-01-22' } };
  markMonthlyPaid(client, { now: NOW, advanceMonths: 11 });
  assert.equal(client.billing.dueDate, '2027-12-22');
  assert.equal(client.billing.paymentStatus, 'paid');
  assert.equal(client.status, 'active');
});

test('primer pago de la web: monto y meses los pone el servidor', () => {
  const client = { billing: { firstPaymentPending: true, prepaidMonths: 6, firstPaymentUSD: 907 } };
  assert.deepEqual(firstPaymentTerms(client), { months: 6, amountUSD: 907, advanceMonths: 5 });
  assert.equal(firstPaymentTerms({ billing: { prepaidMonths: 6, firstPaymentUSD: 907 } }), null, 'sin marca → no aplica');
  assert.deepEqual(firstPaymentTerms({ billing: { firstPaymentPending: true, firstPaymentUSD: 168 } }), { months: 1, amountUSD: 168, advanceMonths: 0 });
});

test('aprobación tardía de un prepago: el período arranca el día que se aprueba y no se repite', () => {
  const client = { status: 'pending_setup', billing: { dueDate: '2027-01-31', firstPaymentPending: true, prepaidMonths: 3 } };
  const NOW = Date.parse('2027-03-15T15:00:00Z');
  approveMonthlyPayment(client, { advanceMonths: 2 }, { now: NOW });
  assert.equal(client.billing.dueDate, '2027-06-15');
  assert.equal(client.billing.firstPaymentPending, false);
  // un segundo comprobante del mismo primer pago no vuelve a sumar meses
  approveMonthlyPayment(client, { advanceMonths: 2 }, { now: NOW });
  assert.equal(client.billing.dueDate, '2027-06-15');
});
