import 'fake-indexeddb/auto'
import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { db, recordPayment } from './db.js'

beforeEach(async () => {
  await db.delete()
  await db.open()
  await db.borrowers.add({
    id: 'borrower-1',
    name: 'Test Borrower',
    archived: false,
    createdAt: new Date().toISOString(),
  })
  await db.loans.add({
    id: 'loan-1',
    borrowerId: 'borrower-1',
    principalCents: 10000,
    interestCents: 0,
    totalCents: 10000,
    paidCents: 0,
    installments: [
      { number: 1, dueDate: '2026-01-01', amountCents: 5000, paidCents: 0 },
      { number: 2, dueDate: '2026-02-01', amountCents: 5000, paidCents: 0 },
    ],
  })
})

test('records payments and allocates partial amounts to unpaid installments atomically', async () => {
  await recordPayment({
    loanId: 'loan-1',
    amountCents: 2500,
    date: '2026-01-15',
    method: 'Cash',
    notes: '',
  })
  const loan = await db.loans.get('loan-1')
  assert.equal(loan.paidCents, 2500)
  assert.equal(loan.installments[0].paidCents, 2500)
  assert.equal(await db.payments.count(), 1)
})

test('rejects payments above the balance without changing history or loan totals', async () => {
  await assert.rejects(recordPayment({
    loanId: 'loan-1',
    amountCents: 10001,
    date: '2026-01-15',
    method: 'Cash',
    notes: '',
  }), /exceeds the remaining balance/)
  assert.equal((await db.loans.get('loan-1')).paidCents, 0)
  assert.equal(await db.payments.count(), 0)
})
