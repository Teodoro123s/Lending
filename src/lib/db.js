import Dexie from 'dexie'
import { getRemainingCents } from './finance.js'

export const db = new Dexie('LedgerlyLocal')
db.version(1).stores({
  borrowers: 'id, name, archived, createdAt',
  loans: 'id, borrowerId, loanDate, dueDate, repaymentType, createdAt',
  payments: 'id, loanId, borrowerId, date, createdAt',
})

export async function recordPayment({ loanId, amountCents, date, method, notes }) {
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    throw new Error('Enter a payment amount greater than zero.')
  }

  return db.transaction('rw', db.loans, db.payments, async () => {
    const loan = await db.loans.get(loanId)
    if (!loan) throw new Error('The selected loan could not be found.')

    const remaining = getRemainingCents(loan)
    if (amountCents > remaining) {
      throw new Error(`Payment exceeds the remaining balance of ${formatCents(remaining)}.`)
    }

    let unapplied = amountCents
    const installments = (loan.installments ?? []).map((installment) => {
      const due = installment.amountCents - (installment.paidCents ?? 0)
      const applied = Math.min(due, unapplied)
      unapplied -= applied
      return { ...installment, paidCents: (installment.paidCents ?? 0) + applied }
    })

    const payment = {
      id: crypto.randomUUID(),
      loanId,
      borrowerId: loan.borrowerId,
      amountCents,
      date,
      method,
      notes: notes.trim(),
      createdAt: new Date().toISOString(),
    }
    await db.payments.add(payment)
    await db.loans.update(loanId, {
      paidCents: (loan.paidCents ?? 0) + amountCents,
      installments,
      updatedAt: new Date().toISOString(),
    })
    return payment
  })
}

function formatCents(cents) {
  return `$${(cents / 100).toFixed(2)}`
}
