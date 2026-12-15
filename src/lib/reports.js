import { formatMoney, getRemainingCents } from './finance.js'

function csvCell(value) {
  return `"${String(value ?? '').replaceAll('"', '""')}"`
}

export function downloadCsv(filename, rows) {
  const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export function exportLoanReport(loans, borrowers) {
  const names = new Map(borrowers.map((borrower) => [borrower.id, borrower.name]))
  downloadCsv('ledgerly-loan-report.csv', [
    ['Borrower', 'Loan date', 'Due date', 'Principal', 'Interest', 'Total payable', 'Paid', 'Outstanding', 'Repayment type'],
    ...loans.map((loan) => [
      names.get(loan.borrowerId) ?? 'Archived borrower',
      loan.loanDate,
      loan.dueDate,
      formatMoney(loan.principalCents),
      formatMoney(loan.interestCents),
      formatMoney(loan.totalCents),
      formatMoney(loan.paidCents),
      formatMoney(getRemainingCents(loan)),
      loan.repaymentType,
    ]),
  ])
}
