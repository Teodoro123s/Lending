export function parseMoney(value) {
  const text = String(value ?? '').trim()
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null
  const [whole, fraction = ''] = text.split('.')
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))
  return cents <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(cents) : null
}

export function formatMoney(cents) {
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
  }).format((cents ?? 0) / 100)
}

export function calculateInterest(principalCents, interestType, rate, fixedInterestCents) {
  if (interestType === 'percentage') {
    const percentage = Number(rate)
    if (!Number.isFinite(percentage) || percentage < 0 || percentage > 10000) {
      throw new Error('Interest rate must be between 0 and 10,000%.')
    }
    const basisPoints = Math.round(percentage * 100)
    if (Math.abs(percentage * 100 - basisPoints) > 1e-8) {
      throw new Error('Interest rates can have up to two decimal places.')
    }
    const interest = Number((BigInt(principalCents) * BigInt(basisPoints) + 5000n) / 10000n)
    if (!Number.isSafeInteger(interest)) throw new Error('Calculated interest is too large.')
    return interest
  }
  if (interestType === 'fixed') {
    if (!Number.isSafeInteger(fixedInterestCents) || fixedInterestCents < 0) {
      throw new Error('Enter a valid fixed interest amount.')
    }
    return fixedInterestCents
  }
  return 0
}

export function getRemainingCents(loan) {
  return Math.max(0, loan.totalCents - (loan.paidCents ?? 0))
}

export function getLoanStatus(loan, today = localDate()) {
  const remaining = getRemainingCents(loan)
  if (remaining === 0) return 'Fully Paid'
  const nextDueDate = (loan.installments ?? [])
    .filter((installment) => (installment.paidCents ?? 0) < installment.amountCents)
    .map((installment) => installment.dueDate)
    .sort()[0] ?? loan.dueDate
  if (nextDueDate < today) return 'Overdue'
  if (nextDueDate === today) return 'Due Today'
  if ((loan.paidCents ?? 0) > 0) return 'Partially Paid'
  if (nextDueDate > today || loan.loanDate > today) return 'Upcoming'
  return 'Unpaid'
}

export function localDate(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function addMonths(dateString, count) {
  const date = new Date(`${dateString}T12:00:00`)
  const day = date.getDate()
  date.setDate(1)
  date.setMonth(date.getMonth() + count)
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  date.setDate(Math.min(day, lastDay))
  return localDate(date)
}

function addWeeks(dateString, count) {
  const date = new Date(`${dateString}T12:00:00`)
  date.setDate(date.getDate() + count * 7)
  return localDate(date)
}

function splitCents(totalCents, count) {
  const base = Math.floor(totalCents / count)
  const remainder = totalCents % count
  return Array.from({ length: count }, (_, index) => base + (index < remainder ? 1 : 0))
}

export function buildInstallments({
  totalCents,
  repaymentType,
  loanDate,
  dueDate,
  downPaymentCents = 0,
  installmentCount = 1,
  interval = 'monthly',
  customInstallments = [],
}) {
  if (!Number.isSafeInteger(totalCents) || totalCents <= 0) {
    throw new Error('Total payable must be a positive amount.')
  }
  if (repaymentType === 'flexible') return []
  if (repaymentType === 'custom') {
    const rows = customInstallments.map((item, index) => ({
      number: index + 1,
      dueDate: item.dueDate,
      amountCents: item.amountCents,
      paidCents: 0,
    }))
    if (!rows.length || rows.some((item) => item.amountCents <= 0 || !item.dueDate)) {
      throw new Error('Add valid amounts and due dates for every custom payment.')
    }
    if (rows.some((item) => item.dueDate < loanDate)
      || rows.some((item, index) => index > 0 && item.dueDate < rows[index - 1].dueDate)) {
      throw new Error('Custom payment dates must be on or after the loan date and in chronological order.')
    }
    if (rows.reduce((sum, item) => sum + item.amountCents, 0) !== totalCents) {
      throw new Error('Custom payment amounts must add up to the total payable.')
    }
    return rows
  }
  if (repaymentType === 'down-payment') {
    if (!Number.isSafeInteger(downPaymentCents) || downPaymentCents <= 0 || downPaymentCents >= totalCents) {
      throw new Error('The down payment must be greater than zero and less than the total payable.')
    }
    return [
      { number: 1, dueDate: loanDate, amountCents: downPaymentCents, paidCents: 0 },
      { number: 2, dueDate, amountCents: totalCents - downPaymentCents, paidCents: 0 },
    ]
  }
  if (repaymentType === 'installments') {
    const count = Number(installmentCount)
    if (!Number.isInteger(count) || count < 2 || count > 120) {
      throw new Error('Choose between 2 and 120 installments.')
    }
    const amounts = splitCents(totalCents, count)
    return amounts.map((amountCents, index) => ({
      number: index + 1,
      dueDate: interval === 'weekly'
        ? addWeeks(loanDate, index + 1)
        : addMonths(loanDate, index + 1),
      amountCents,
      paidCents: 0,
    }))
  }
  return [{ number: 1, dueDate, amountCents: totalCents, paidCents: 0 }]
}
