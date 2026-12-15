import { useMemo, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import {
  buildInstallments,
  calculateInterest,
  formatMoney,
  localDate,
  parseMoney,
} from '../lib/finance.js'

export function BorrowerForm({ initial, onSave, onCancel }) {
  const [formError, setFormError] = useState('')
  return (
    <form className="form-grid" onSubmit={(event) => {
      event.preventDefault()
      const form = new FormData(event.currentTarget)
      const name = String(form.get('name')).trim()
      if (!name) {
        setFormError('Enter the borrower’s name.')
        return
      }
      setFormError('')
      onSave({
        name,
        phone: String(form.get('phone')).trim(),
        address: String(form.get('address')).trim(),
        notes: String(form.get('notes')).trim(),
      })
    }}>
      <label className="field full">Full name
        <input name="name" required maxLength="120" defaultValue={initial?.name ?? ''} autoFocus />
      </label>
      <label className="field">Contact number
        <input name="phone" type="tel" maxLength="40" defaultValue={initial?.phone ?? ''} />
      </label>
      <label className="field">Address
        <input name="address" maxLength="200" defaultValue={initial?.address ?? ''} />
      </label>
      <label className="field full">Notes
        <textarea name="notes" rows="3" maxLength="1000" defaultValue={initial?.notes ?? ''} />
      </label>
      {formError && <p className="form-error full" role="alert">{formError}</p>}
      <div className="form-actions full">
        <button type="button" className="button button-secondary" onClick={onCancel}>Cancel</button>
        <button className="button button-primary" type="submit">{initial ? 'Save changes' : 'Add borrower'}</button>
      </div>
    </form>
  )
}

export function LoanForm({ borrowers, initialBorrowerId, onSave, onCancel }) {
  const [borrowerMode, setBorrowerMode] = useState(borrowers.length ? 'existing' : 'new')
  const [interestType, setInterestType] = useState('none')
  const [repaymentType, setRepaymentType] = useState('one-time')
  const [principal, setPrincipal] = useState('')
  const [rate, setRate] = useState('0')
  const [fixedInterest, setFixedInterest] = useState('')
  const [installmentCount, setInstallmentCount] = useState('3')
  const [interval, setInterval] = useState('monthly')
  const [downPayment, setDownPayment] = useState('')
  const [customRows, setCustomRows] = useState([
    { amount: '', dueDate: localDate() },
    { amount: '', dueDate: localDate() },
    { amount: '', dueDate: localDate() },
  ])
  const [formError, setFormError] = useState('')
  const [principalDate, setPrincipalDate] = useState(localDate())
  const [dueDate, setDueDate] = useState(() => {
    const date = new Date()
    date.setMonth(date.getMonth() + 1)
    return localDate(date)
  })

  const preview = useMemo(() => {
    const principalCents = parseMoney(principal)
    if (principalCents === null) return { interest: 0, total: 0 }
    try {
      const interestCents = calculateInterest(
        principalCents,
        interestType,
        rate,
        parseMoney(fixedInterest) ?? 0,
      )
      return { interest: interestCents, total: principalCents + interestCents }
    } catch {
      return { interest: 0, total: principalCents }
    }
  }, [principal, interestType, rate, fixedInterest])

  function submit(event) {
    event.preventDefault()
    setFormError('')
    const form = new FormData(event.currentTarget)
    const principalCents = parseMoney(principal)
    if (!principalCents || principalCents < 1) {
      setFormError('Enter a principal amount of at least $0.01.')
      return
    }
    if (!['installments', 'custom'].includes(repaymentType) && (!dueDate || dueDate < principalDate)) {
      setFormError('The due date must be on or after the loan date.')
      return
    }
    if (borrowerMode === 'existing' && !form.get('borrowerId')) {
      setFormError('Select a borrower.')
      return
    }
    let interestCents
    let installments
    try {
      const fixedInterestCents = parseMoney(fixedInterest)
      if (interestType === 'fixed' && fixedInterestCents === null) {
        throw new Error('Enter a valid fixed interest amount with up to two decimal places.')
      }
      interestCents = calculateInterest(
        principalCents,
        interestType,
        rate,
        fixedInterestCents ?? 0,
      )
      if (!Number.isSafeInteger(principalCents + interestCents)) {
        throw new Error('The total payable amount is too large.')
      }
      installments = buildInstallments({
        totalCents: principalCents + interestCents,
        repaymentType,
        loanDate: principalDate,
        dueDate,
        downPaymentCents: parseMoney(downPayment),
        installmentCount,
        interval,
        customInstallments: customRows.map((row) => ({
          amountCents: parseMoney(row.amount),
          dueDate: row.dueDate,
        })),
      })
    } catch (error) {
      setFormError(error.message)
      return
    }
    const newBorrower = borrowerMode === 'new'
      ? {
          name: String(form.get('newName') ?? '').trim(),
          phone: String(form.get('newPhone') ?? '').trim(),
          address: String(form.get('newAddress') ?? '').trim(),
          notes: String(form.get('newBorrowerNotes') ?? '').trim(),
        }
      : null
    if (newBorrower && !newBorrower.name) {
      setFormError('Enter the new borrower’s name.')
      return
    }
    const finalDueDate = ['installments', 'custom'].includes(repaymentType)
      ? installments.reduce((latest, installment) => installment.dueDate > latest ? installment.dueDate : latest, principalDate)
      : dueDate
    onSave({
      borrowerId: borrowerMode === 'existing' ? form.get('borrowerId') : null,
      newBorrower,
      loan: {
        principalCents,
        interestType,
        interestRate: interestType === 'percentage' ? Number(rate) : 0,
        interestCents,
        totalCents: principalCents + interestCents,
        loanDate: principalDate,
        dueDate: finalDueDate,
        repaymentType,
        installments,
        paidCents: 0,
        notes: String(form.get('loanNotes') ?? '').trim(),
        createdAt: new Date().toISOString(),
      },
    })
  }

  return (
    <form className="form-grid loan-form" onSubmit={submit}>
      <div className="field full">
        <span className="field-label">Borrower</span>
        <div className="segmented">
          <button type="button" className={borrowerMode === 'existing' ? 'selected' : ''} disabled={!borrowers.length} onClick={() => setBorrowerMode('existing')}>Existing borrower</button>
          <button type="button" className={borrowerMode === 'new' ? 'selected' : ''} onClick={() => setBorrowerMode('new')}>Register new</button>
        </div>
      </div>
      {borrowerMode === 'existing' && borrowers.length > 0 ? (
        <label className="field full">Select borrower
          <select name="borrowerId" required defaultValue={initialBorrowerId ?? ''}>
            <option value="" disabled>Choose a borrower</option>
            {borrowers.map((borrower) => <option key={borrower.id} value={borrower.id}>{borrower.name}</option>)}
          </select>
        </label>
      ) : borrowerMode === 'existing' ? (
        <div className="notice full">There are no borrowers yet. Register one here to continue.</div>
      ) : (
        <>
          <label className="field">Borrower name
            <input name="newName" required maxLength="120" placeholder="Full name" />
          </label>
          <label className="field">Contact number
            <input name="newPhone" type="tel" maxLength="40" placeholder="Optional" />
          </label>
          <label className="field">Address
            <input name="newAddress" maxLength="200" placeholder="Optional" />
          </label>
          <label className="field">Borrower notes
            <input name="newBorrowerNotes" maxLength="1000" placeholder="Optional" />
          </label>
        </>
      )}

      <div className="field full"><span className="field-label">Loan details</span></div>
      <label className="field">Principal amount
        <span className="input-prefix"><span>$</span><input inputMode="decimal" value={principal} onChange={(event) => setPrincipal(event.target.value)} placeholder="0.00" required /></span>
      </label>
      <label className="field">Loan date
        <input type="date" value={principalDate} onChange={(event) => setPrincipalDate(event.target.value)} required />
      </label>
      {!['installments', 'custom'].includes(repaymentType) ? (
        <label className="field">Due date
          <input type="date" value={dueDate} min={principalDate} onChange={(event) => setDueDate(event.target.value)} required />
        </label>
      ) : (
        <div className="notice field">Due date is set by the payment schedule.</div>
      )}
      <label className="field">Interest type
        <select value={interestType} onChange={(event) => setInterestType(event.target.value)}>
          <option value="none">No interest</option>
          <option value="percentage">Percentage</option>
          <option value="fixed">Fixed amount</option>
        </select>
      </label>
      {interestType === 'percentage' && (
        <label className="field">Interest rate (%)
          <input type="number" min="0" max="10000" step="0.01" value={rate} onChange={(event) => setRate(event.target.value)} required />
        </label>
      )}
      {interestType === 'fixed' && (
        <label className="field">Interest amount
          <span className="input-prefix"><span>$</span><input inputMode="decimal" value={fixedInterest} onChange={(event) => setFixedInterest(event.target.value)} placeholder="0.00" required /></span>
        </label>
      )}
      <div className="total-preview full">
        <span>Interest <strong>{formatMoney(preview.interest)}</strong></span>
        <span>Total payable <strong>{formatMoney(preview.total)}</strong></span>
      </div>

      <label className="field full">Repayment arrangement
        <select value={repaymentType} onChange={(event) => setRepaymentType(event.target.value)}>
          <option value="one-time">One-time payment</option>
          <option value="flexible">Flexible / partial payment</option>
          <option value="down-payment">Down payment + balance</option>
          <option value="installments">Installments</option>
          <option value="custom">Custom payment schedule</option>
        </select>
      </label>
      {repaymentType === 'down-payment' && (
        <label className="field full">Down payment
          <span className="input-prefix"><span>$</span><input inputMode="decimal" value={downPayment} onChange={(event) => setDownPayment(event.target.value)} placeholder="0.00" required /></span>
        </label>
      )}
      {repaymentType === 'installments' && (
        <>
          <label className="field">Number of installments
            <input type="number" min="2" max="120" value={installmentCount} onChange={(event) => setInstallmentCount(event.target.value)} />
          </label>
          <label className="field">Frequency
            <select value={interval} onChange={(event) => setInterval(event.target.value)}>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </label>
        </>
      )}
      {repaymentType === 'custom' && (
        <div className="field full">
          <span className="field-label">Custom installments (must total {formatMoney(preview.total)})</span>
          <div className="custom-schedule">
            {customRows.map((row, index) => (
              <div className="custom-row" key={`custom-${index}`}>
                <input aria-label={`Payment ${index + 1} amount`} inputMode="decimal" placeholder="Amount" value={row.amount} onChange={(event) => setCustomRows((rows) => rows.map((item, rowIndex) => rowIndex === index ? { ...item, amount: event.target.value } : item))} />
                <input aria-label={`Payment ${index + 1} due date`} type="date" value={row.dueDate} onChange={(event) => setCustomRows((rows) => rows.map((item, rowIndex) => rowIndex === index ? { ...item, dueDate: event.target.value } : item))} />
                {customRows.length > 2 && <button type="button" className="icon-button danger" aria-label={`Remove payment ${index + 1}`} onClick={() => setCustomRows((rows) => rows.filter((_, rowIndex) => rowIndex !== index))}><Trash2 size={15} /></button>}
              </div>
            ))}
            <button type="button" className="button button-secondary small" onClick={() => setCustomRows((rows) => [...rows, { amount: '', dueDate: dueDate || localDate() }])}><Plus size={15} /> Add payment</button>
          </div>
        </div>
      )}
      <label className="field full">Notes
        <textarea name="loanNotes" rows="2" maxLength="1000" />
      </label>
      {formError && <p className="form-error full" role="alert">{formError}</p>}
      <div className="form-actions full">
        <button type="button" className="button button-secondary" onClick={onCancel}>Cancel</button>
        <button className="button button-primary" type="submit">Create loan</button>
      </div>
    </form>
  )
}

export function PaymentForm({ remainingCents, onSave, onCancel }) {
  const [amount, setAmount] = useState('')
  const [error, setError] = useState('')
  return (
    <form className="form-grid" onSubmit={(event) => {
      event.preventDefault()
      setError('')
      const form = new FormData(event.currentTarget)
      const amountCents = parseMoney(amount)
      if (!amountCents || amountCents <= 0) {
        setError('Enter a payment amount greater than zero.')
        return
      }
      if (amountCents > remainingCents) {
        setError(`Payment cannot exceed the remaining balance of ${formatMoney(remainingCents)}.`)
        return
      }
      onSave({
        amountCents,
        date: String(form.get('date')),
        method: String(form.get('method')),
        notes: String(form.get('notes') ?? ''),
      })
    }}>
      <div className="balance-callout full"><span>Remaining balance</span><strong>{formatMoney(remainingCents)}</strong></div>
      <label className="field">Payment amount
        <span className="input-prefix"><span>$</span><input autoFocus inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" required /></span>
      </label>
      <label className="field">Payment date
        <input name="date" type="date" defaultValue={localDate()} required />
      </label>
      <label className="field full">Payment method
        <select name="method" defaultValue="Cash">
          <option>Cash</option><option>Bank transfer</option><option>Mobile payment</option><option>Check</option><option>Other</option>
        </select>
      </label>
      <label className="field full">Notes
        <textarea name="notes" rows="2" maxLength="500" />
      </label>
      {error && <p className="form-error full" role="alert">{error}</p>}
      <div className="form-actions full">
        <button type="button" className="button button-secondary" onClick={onCancel}>Cancel</button>
        <button type="submit" className="button button-primary">Record payment</button>
      </div>
    </form>
  )
}
