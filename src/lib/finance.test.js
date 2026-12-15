import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildInstallments,
  calculateInterest,
  getLoanStatus,
  getRemainingCents,
  parseMoney,
} from './finance.js'

test('parses money to integer cents and rejects invalid precision', () => {
  assert.equal(parseMoney('12'), 1200)
  assert.equal(parseMoney('12.3'), 1230)
  assert.equal(parseMoney('12.34'), 1234)
  assert.equal(parseMoney('12.345'), null)
  assert.equal(parseMoney('-1'), null)
  assert.equal(parseMoney('90071992547409.92'), null)
})

test('calculates percentage and fixed interest in cents', () => {
  assert.equal(calculateInterest(12345, 'percentage', 7.5, 0), 926)
  assert.equal(calculateInterest(10000, 'fixed', 0, 299), 299)
  assert.equal(calculateInterest(10000, 'none', 0, 0), 0)
  assert.throws(() => calculateInterest(10000, 'percentage', -1, 0))
})

test('builds exact installment totals including remainder cents', () => {
  const schedule = buildInstallments({
    totalCents: 10001,
    repaymentType: 'installments',
    loanDate: '2026-01-31',
    dueDate: '2026-04-30',
    installmentCount: 3,
    interval: 'monthly',
  })
  assert.deepEqual(schedule.map((item) => item.amountCents), [3334, 3334, 3333])
  assert.deepEqual(schedule.map((item) => item.dueDate), ['2026-02-28', '2026-03-31', '2026-04-30'])
  assert.equal(schedule.reduce((sum, item) => sum + item.amountCents, 0), 10001)
})

test('requires a valid custom schedule that equals the loan total', () => {
  assert.throws(() => buildInstallments({
    totalCents: 1000,
    repaymentType: 'custom',
    loanDate: '2026-01-01',
    dueDate: '2026-02-01',
    customInstallments: [{ dueDate: '2026-02-01', amountCents: 999 }],
  }), /add up/)
})

test('calculates remaining balance and loan status', () => {
  const loan = {
    totalCents: 5000,
    paidCents: 1500,
    loanDate: '2026-01-01',
    dueDate: '2026-02-01',
    installments: [{ dueDate: '2026-02-01', amountCents: 5000, paidCents: 1500 }],
  }
  assert.equal(getRemainingCents(loan), 3500)
  assert.equal(getLoanStatus(loan, '2026-01-30'), 'Partially Paid')
  assert.equal(getLoanStatus(loan, '2026-02-01'), 'Due Today')
  assert.equal(getLoanStatus(loan, '2026-02-02'), 'Overdue')
  assert.equal(getLoanStatus({ ...loan, paidCents: 5000 }, '2026-02-02'), 'Fully Paid')
  assert.equal(getLoanStatus({ ...loan, paidCents: 0 }, '2026-01-30'), 'Upcoming')
})
