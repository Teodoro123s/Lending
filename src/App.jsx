import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Archive,
  ArrowDownToLine,
  ArrowLeftRight,
  CalendarDays,
  Check,
  ChevronRight,
  CircleAlert,
  CircleDollarSign,
  Clock3,
  FileText,
  HandCoins,
  LayoutDashboard,
  Menu,
  Plus,
  Printer,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  WalletCards,
  X,
} from 'lucide-react'
import Modal from './components/Modal.jsx'
import { BorrowerForm, LoanForm, PaymentForm } from './components/Forms.jsx'
import { db, recordPayment } from './lib/db.js'
import {
  formatMoney,
  getLoanStatus,
  getRemainingCents,
  localDate,
} from './lib/finance.js'
import { downloadCsv, exportLoanReport } from './lib/reports.js'
import './App.css'

const navigation = [
  { label: 'Dashboard', icon: LayoutDashboard },
  { label: 'Borrowers', icon: Users },
  { label: 'Loans', icon: CircleDollarSign },
  { label: 'Reports', icon: FileText },
]
const todayLabel = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
}).format(new Date())

function makeId() {
  return crypto.randomUUID()
}

function initials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
}

function displayDate(date) {
  if (!date) return '—'
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function isValidDateString(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) return false
  const parsed = new Date(`${value}T12:00:00`)
  return !Number.isNaN(parsed.getTime()) && localDate(parsed) === value
}

function statusClass(status) {
  return status.toLowerCase().replaceAll(' ', '-')
}

function App() {
  const [page, setPage] = useState('Dashboard')
  const [borrowers, setBorrowers] = useState([])
  const [loans, setLoans] = useState([])
  const [payments, setPayments] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [modal, setModal] = useState(null)
  const [selectedLoanId, setSelectedLoanId] = useState(null)
  const [receipt, setReceipt] = useState(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [online, setOnline] = useState(navigator.onLine)
  const [installPrompt, setInstallPrompt] = useState(null)
  const restoreInput = useRef(null)

  const refresh = useCallback(async () => {
    const [borrowerRows, loanRows, paymentRows] = await Promise.all([
      db.borrowers.toArray(),
      db.loans.toArray(),
      db.payments.toArray(),
    ])
    setBorrowers(borrowerRows.sort((a, b) => a.name.localeCompare(b.name)))
    setLoans(loanRows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)))
    setPayments(paymentRows.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)))
  }, [])

  useEffect(() => {
    let active = true
    async function loadDatabase() {
      try {
        await refresh()
      } catch (loadError) {
        if (active) setError(`Could not open your local database: ${loadError.message}`)
      } finally {
        if (active) setLoading(false)
      }
    }
    void loadDatabase()
    return () => { active = false }
  }, [refresh])

  useEffect(() => {
    const onlineHandler = () => setOnline(true)
    const offlineHandler = () => setOnline(false)
    const installHandler = (event) => {
      event.preventDefault()
      setInstallPrompt(event)
    }
    window.addEventListener('online', onlineHandler)
    window.addEventListener('offline', offlineHandler)
    window.addEventListener('beforeinstallprompt', installHandler)
    return () => {
      window.removeEventListener('online', onlineHandler)
      window.removeEventListener('offline', offlineHandler)
      window.removeEventListener('beforeinstallprompt', installHandler)
    }
  }, [])

  useEffect(() => {
    if (!receipt) return undefined
    const timer = window.setTimeout(() => window.print(), 100)
    const afterPrint = () => setReceipt(null)
    window.addEventListener('afterprint', afterPrint)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('afterprint', afterPrint)
    }
  }, [receipt])

  const borrowerById = useMemo(() => new Map(borrowers.map((borrower) => [borrower.id, borrower])), [borrowers])
  const loanById = useMemo(() => new Map(loans.map((loan) => [loan.id, loan])), [loans])
  const activeLoans = useMemo(() => loans.filter((loan) => getRemainingCents(loan) > 0), [loans])
  const activeBorrowerIds = useMemo(
    () => new Set(activeLoans.filter((loan) => !borrowerById.get(loan.borrowerId)?.archived).map((loan) => loan.borrowerId)),
    [activeLoans, borrowerById],
  )
  const totalPrincipalCents = useMemo(() => loans.reduce((total, loan) => total + loan.principalCents, 0), [loans])
  const totalCollectedCents = useMemo(() => payments.reduce((total, payment) => total + payment.amountCents, 0), [payments])
  const totalOutstandingCents = useMemo(() => loans.reduce((total, loan) => total + getRemainingCents(loan), 0), [loans])
  const overdueLoans = useMemo(() => activeLoans.filter((loan) => getLoanStatus(loan) === 'Overdue'), [activeLoans])
  const selectedLoan = selectedLoanId ? loanById.get(selectedLoanId) : null
  const selectedBorrower = selectedLoan ? borrowerById.get(selectedLoan.borrowerId) : null

  const filteredBorrowers = useMemo(() => borrowers
    .filter((borrower) => showArchived ? borrower.archived : !borrower.archived)
    .filter((borrower) => `${borrower.name} ${borrower.phone ?? ''}`.toLowerCase().includes(search.toLowerCase())),
  [borrowers, search, showArchived])
  const filteredLoans = useMemo(() => loans.filter((loan) => {
    const borrower = borrowerById.get(loan.borrowerId)
    return `${borrower?.name ?? ''} ${loan.notes ?? ''}`.toLowerCase().includes(search.toLowerCase())
  }), [loans, borrowerById, search])

  const borrowerSummaries = useMemo(() => borrowers.map((borrower) => {
    const ownedLoans = loans.filter((loan) => loan.borrowerId === borrower.id)
    const activeCount = ownedLoans.filter((loan) => getRemainingCents(loan) > 0).length
    return {
      ...borrower,
      loans: ownedLoans,
      activeCount,
      completedCount: ownedLoans.length - activeCount,
      totalBorrowedCents: ownedLoans.reduce((sum, loan) => sum + loan.principalCents, 0),
      remainingCents: ownedLoans.reduce((sum, loan) => sum + getRemainingCents(loan), 0),
    }
  }), [borrowers, loans])

  async function saveBorrower(fields) {
    try {
      const now = new Date().toISOString()
      if (modal.type === 'edit-borrower') {
        await db.borrowers.update(modal.borrower.id, { ...fields, updatedAt: now })
        setNotice('Borrower details saved.')
      } else {
        await db.borrowers.add({
          id: makeId(),
          ...fields,
          archived: false,
          createdAt: now,
          updatedAt: now,
        })
        setNotice('Borrower added.')
      }
      setModal(null)
      await refresh()
    } catch (saveError) {
      setError(`Could not save borrower: ${saveError.message}`)
    }
  }

  async function archiveBorrower(borrower) {
    try {
      await db.borrowers.update(borrower.id, { archived: !borrower.archived, updatedAt: new Date().toISOString() })
      setNotice(borrower.archived ? 'Borrower restored.' : 'Borrower archived. Loan and payment history was preserved.')
      await refresh()
    } catch (saveError) {
      setError(`Could not update borrower: ${saveError.message}`)
    }
  }

  async function saveLoan({ borrowerId, newBorrower, loan }) {
    try {
      await db.transaction('rw', db.borrowers, db.loans, async () => {
        let resolvedBorrowerId = borrowerId
        if (newBorrower) {
          resolvedBorrowerId = makeId()
          await db.borrowers.add({
            id: resolvedBorrowerId,
            ...newBorrower,
            archived: false,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          })
        }
        const borrower = await db.borrowers.get(resolvedBorrowerId)
        if (!borrower || borrower.archived) throw new Error('Choose an active borrower.')
        await db.loans.add({
          id: makeId(),
          borrowerId: resolvedBorrowerId,
          ...loan,
        })
      })
      setModal(null)
      setPage('Loans')
      setNotice('Loan created and saved on this device.')
      await refresh()
    } catch (saveError) {
      setError(`Could not create loan: ${saveError.message}`)
    }
  }

  async function savePayment(fields) {
    try {
      await recordPayment({ loanId: selectedLoan.id, ...fields })
      setModal(null)
      setNotice('Payment recorded. The transaction history has been preserved.')
      await refresh()
    } catch (saveError) {
      setError(`Could not record payment: ${saveError.message}`)
    }
  }

  function openLoan(loanId) {
    setSelectedLoanId(loanId)
    setModal({ type: 'loan-details' })
  }

  async function exportBackup() {
    try {
      const data = {
        app: 'Ledgerly Personal Lending Tracker',
        version: 1,
        exportedAt: new Date().toISOString(),
        borrowers: await db.borrowers.toArray(),
        loans: await db.loans.toArray(),
        payments: await db.payments.toArray(),
      }
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `ledgerly-backup-${localDate()}.json`
      link.click()
      URL.revokeObjectURL(url)
      setNotice('JSON backup downloaded.')
    } catch (backupError) {
      setError(`Could not create backup: ${backupError.message}`)
    }
  }

  async function restoreBackup(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      const backup = JSON.parse(await file.text())
      if (backup?.app !== 'Ledgerly Personal Lending Tracker' || backup.version !== 1
        || !Array.isArray(backup.borrowers) || !Array.isArray(backup.loans) || !Array.isArray(backup.payments)) {
        throw new Error('This file is not a supported Ledgerly backup.')
      }
      const borrowerIds = new Set(backup.borrowers.map((borrower) => borrower.id))
      const loanIds = new Set(backup.loans.map((loan) => loan.id))
      if (borrowerIds.size !== backup.borrowers.length
        || loanIds.size !== backup.loans.length
        || new Set(backup.payments.map((payment) => payment.id)).size !== backup.payments.length
        || backup.borrowers.some((borrower) => typeof borrower.id !== 'string'
          || typeof borrower.name !== 'string' || !borrower.name.trim() || typeof borrower.archived !== 'boolean')
        || backup.loans.some((loan) => !borrowerIds.has(loan.borrowerId)
          || !Number.isSafeInteger(loan.principalCents) || loan.principalCents <= 0
          || !Number.isSafeInteger(loan.interestCents) || loan.interestCents < 0
          || loan.totalCents !== loan.principalCents + loan.interestCents
          || !Number.isSafeInteger(loan.totalCents) || loan.totalCents <= 0
          || !Number.isSafeInteger(loan.paidCents) || loan.paidCents < 0 || loan.paidCents > loan.totalCents
          || !isValidDateString(loan.loanDate) || !isValidDateString(loan.dueDate)
          || !Array.isArray(loan.installments)
          || (loan.repaymentType !== 'flexible' && loan.installments.reduce((sum, item) => sum + item.amountCents, 0) !== loan.totalCents)
          || loan.installments.some((item) => !Number.isSafeInteger(item.amountCents) || item.amountCents <= 0
            || !Number.isSafeInteger(item.paidCents) || item.paidCents < 0 || item.paidCents > item.amountCents
            || !isValidDateString(item.dueDate))
          || (loan.repaymentType !== 'flexible' && loan.installments.reduce((sum, item) => sum + item.paidCents, 0) !== loan.paidCents))
        || backup.payments.some((payment) => !loanIds.has(payment.loanId) || !borrowerIds.has(payment.borrowerId)
          || backup.loans.find((loan) => loan.id === payment.loanId)?.borrowerId !== payment.borrowerId
          || !Number.isSafeInteger(payment.amountCents) || payment.amountCents <= 0
          || !isValidDateString(payment.date) || typeof payment.method !== 'string')) {
        throw new Error('Backup validation failed. Your current data was not changed.')
      }
      const paymentTotals = new Map()
      backup.payments.forEach((payment) => paymentTotals.set(payment.loanId, (paymentTotals.get(payment.loanId) ?? 0) + payment.amountCents))
      if (backup.loans.some((loan) => (paymentTotals.get(loan.id) ?? 0) !== loan.paidCents)) {
        throw new Error('Payment history does not match loan balances. Your current data was not changed.')
      }
      if (!window.confirm(`Restore ${backup.borrowers.length} borrowers, ${backup.loans.length} loans and ${backup.payments.length} payments? This replaces the data currently stored on this device.`)) return

      await db.transaction('rw', db.borrowers, db.loans, db.payments, async () => {
        await Promise.all([db.payments.clear(), db.loans.clear(), db.borrowers.clear()])
        await Promise.all([
          db.borrowers.bulkAdd(backup.borrowers),
          db.loans.bulkAdd(backup.loans),
          db.payments.bulkAdd(backup.payments),
        ])
      })
      setNotice('Backup restored successfully.')
      await refresh()
    } catch (restoreError) {
      setError(`Could not restore backup: ${restoreError.message}`)
    }
  }

  async function installApp() {
    if (!installPrompt) return
    await installPrompt.prompt()
    setInstallPrompt(null)
  }

  function printStatement() {
    window.print()
  }

  function openPage(nextPage) {
    setPage(nextPage)
    setSearch('')
    setMenuOpen(false)
    setModal(null)
  }

  if (loading) {
    return <div className="loading-screen"><div className="brand-mark"><WalletCards size={21} /></div><p>Opening your local lending tracker…</p></div>
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? 'open' : ''}`}>
        <button className="brand brand-button flex items-center gap-2" onClick={() => openPage('Dashboard')}>
          <span className="brand-mark"><WalletCards size={21} /></span>
          <span>Ledgerly</span>
        </button>
        <p className="nav-caption">WORKSPACE</p>
        <nav className="nav-list" aria-label="Main navigation">
          {navigation.map(({ label, icon: Icon }) => (
            <button key={label} className={`nav-item ${page === label ? 'active' : ''}`} onClick={() => openPage(label)}>
              <Icon size={18} /><span>{label}</span>
              {label === 'Loans' && activeLoans.length > 0 && <span className="nav-count">{activeLoans.length}</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className={`connection ${online ? 'is-online' : 'is-offline'}`}>
            <span className="connection-dot" />
            {online ? 'Saved on this device' : 'Offline · changes save locally'}
          </div>
          <button className={`nav-item ${page === 'Settings' ? 'active' : ''}`} onClick={() => openPage('Settings')}>
            <Settings size={18} /><span>Data & settings</span>
          </button>
          <div className="sidebar-note"><ShieldCheck size={16} /><span>Your financial data stays on this device.</span></div>
        </div>
      </aside>
      {menuOpen && <button className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setMenuOpen(false)} />}

      <main className="main">
        <header className="topbar">
          <button className="menu-button" aria-label="Open menu" onClick={() => setMenuOpen(true)}><Menu size={20} /></button>
          <div className="page-title">
            <p>{todayLabel}</p>
            <h1>{page === 'Dashboard' ? 'Your lending at a glance' : page}</h1>
          </div>
          <div className="top-actions">
            {installPrompt && <button className="button button-secondary install-button" onClick={installApp}><ArrowDownToLine size={16} /> Install app</button>}
            <span className={`offline-pill ${online ? '' : 'offline'}`}><span className="connection-dot" />{online ? 'Local' : 'Offline'}</span>
            {page !== 'Settings' && (
              <button className="button button-primary top-create" onClick={() => setModal({ type: page === 'Borrowers' ? 'new-borrower' : 'new-loan' })}>
                <Plus size={17} />{page === 'Borrowers' ? 'Add borrower' : 'New loan'}
              </button>
            )}
          </div>
        </header>

        {(error || notice) && (
          <div className={`app-alert ${error ? 'alert-error' : 'alert-success'}`} role={error ? 'alert' : 'status'}>
            {error ? <CircleAlert size={17} /> : <Check size={17} />}
            <span>{error || notice}</span>
            <button aria-label="Dismiss message" onClick={() => { setError(''); setNotice('') }}><X size={15} /></button>
          </div>
        )}

        <div className="content">
          {page === 'Dashboard' && (
            <Dashboard
              loans={loans}
              borrowers={borrowers}
              payments={payments}
              borrowerById={borrowerById}
              loanById={loanById}
              totalPrincipalCents={totalPrincipalCents}
              totalCollectedCents={totalCollectedCents}
              totalOutstandingCents={totalOutstandingCents}
              activeBorrowers={activeBorrowerIds.size}
              activeLoans={activeLoans.length}
              overdueLoans={overdueLoans}
              openPage={openPage}
              openLoan={openLoan}
            />
          )}
          {page === 'Borrowers' && (
            <BorrowersPage
              borrowers={filteredBorrowers}
              summaries={borrowerSummaries}
              showArchived={showArchived}
              setShowArchived={setShowArchived}
              search={search}
              setSearch={setSearch}
              openBorrower={(borrower) => setModal({ type: 'view-borrower', borrower })}
              editBorrower={(borrower) => setModal({ type: 'edit-borrower', borrower })}
              archiveBorrower={archiveBorrower}
              openLoan={openLoan}
            />
          )}
          {page === 'Loans' && (
            <LoansPage
              loans={filteredLoans}
              borrowers={borrowerById}
              search={search}
              setSearch={setSearch}
              openLoan={openLoan}
            />
          )}
          {page === 'Reports' && (
            <ReportsPage
              loans={loans}
              borrowers={borrowers}
              payments={payments}
              totalPrincipalCents={totalPrincipalCents}
              totalCollectedCents={totalCollectedCents}
              totalOutstandingCents={totalOutstandingCents}
              onExport={() => exportLoanReport(loans, borrowers)}
              onPrint={printStatement}
            />
          )}
          {page === 'Settings' && (
            <SettingsPage
              onBackup={exportBackup}
              onRestore={() => restoreInput.current?.click()}
              restoreInput={restoreInput}
              onRestoreFile={restoreBackup}
              borrowerCount={borrowers.length}
              loanCount={loans.length}
              paymentCount={payments.length}
            />
          )}
        </div>
      </main>

      {modal?.type === 'new-borrower' && (
        <Modal title="Add a borrower" eyebrow="BORROWER RECORD" onClose={() => setModal(null)}>
          <BorrowerForm onSave={saveBorrower} onCancel={() => setModal(null)} />
        </Modal>
      )}
      {modal?.type === 'edit-borrower' && (
        <Modal title="Edit borrower" eyebrow="BORROWER RECORD" onClose={() => setModal(null)}>
          <BorrowerForm initial={modal.borrower} onSave={saveBorrower} onCancel={() => setModal(null)} />
        </Modal>
      )}
      {modal?.type === 'view-borrower' && (
        <BorrowerDetails
          borrower={modal.borrower}
          summary={borrowerSummaries.find((item) => item.id === modal.borrower.id)}
          onClose={() => setModal(null)}
          onEdit={() => setModal({ type: 'edit-borrower', borrower: modal.borrower })}
          onLoan={(borrower) => setModal({ type: 'new-loan', borrowerId: borrower.id })}
          openLoan={openLoan}
        />
      )}
      {modal?.type === 'new-loan' && (
        <Modal title="Create a loan" eyebrow="LOAN DETAILS" wide onClose={() => setModal(null)}>
          <LoanForm
            borrowers={borrowers.filter((borrower) => !borrower.archived)}
            initialBorrowerId={modal.borrowerId}
            onSave={saveLoan}
            onCancel={() => setModal(null)}
          />
        </Modal>
      )}
      {modal?.type === 'loan-details' && selectedLoan && (
        <LoanDetails
          loan={selectedLoan}
          borrower={selectedBorrower}
          payments={payments.filter((payment) => payment.loanId === selectedLoan.id)}
          onClose={() => setModal(null)}
          onPayment={() => setModal({ type: 'new-payment' })}
          onReceipt={(payment) => {
            const paidThroughReceipt = payments
              .filter((item) => item.loanId === selectedLoan.id && item.createdAt <= payment.createdAt)
              .reduce((sum, item) => sum + item.amountCents, 0)
            setReceipt({
              payment,
              loan: selectedLoan,
              borrower: selectedBorrower,
              balanceAfterCents: Math.max(0, selectedLoan.totalCents - paidThroughReceipt),
            })
          }}
        />
      )}
      {modal?.type === 'new-payment' && selectedLoan && (
        <Modal title="Record a payment" eyebrow={selectedBorrower?.name ?? 'BORROWER'} onClose={() => setModal({ type: 'loan-details' })}>
          <PaymentForm
            remainingCents={getRemainingCents(selectedLoan)}
            onSave={savePayment}
            onCancel={() => setModal({ type: 'loan-details' })}
          />
        </Modal>
      )}

      {receipt && <ReceiptPrint receipt={receipt} />}
      {page === 'Reports' && <StatementPrint loans={loans} borrowers={borrowers} payments={payments} />}
    </div>
  )
}

function Dashboard({
  loans, borrowers, payments, borrowerById, loanById, totalPrincipalCents,
  totalCollectedCents, totalOutstandingCents, activeBorrowers, activeLoans,
  overdueLoans, openPage, openLoan,
}) {
  const recentPayments = payments.slice(0, 5)
  const upcoming = loans.filter((loan) => getRemainingCents(loan) > 0)
    .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? '')).slice(0, 4)
  const metrics = [
    { label: 'Total lent', value: totalPrincipalCents, icon: HandCoins, tone: 'forest' },
    { label: 'Total collected', value: totalCollectedCents, icon: ArrowLeftRight, tone: 'mint' },
    { label: 'Outstanding balance', value: totalOutstandingCents, icon: WalletCards, tone: 'cream' },
  ]

  return (
    <>
      <section className="metric-grid" aria-label="Financial summary">
        {metrics.map(({ label, value, icon: Icon, tone }) => (
          <article className="metric-card" key={label}>
            <div className={`metric-icon ${tone}`}><Icon size={19} /></div>
            <p>{label}</p>
            <strong>{formatMoney(value)}</strong>
            <span className="metric-foot">{label === 'Total lent' ? `${loans.length} total loans` : label === 'Total collected' ? `${payments.length} recorded payments` : 'Across all unpaid loans'}</span>
          </article>
        ))}
      </section>

      <section className="quick-stats">
        <button onClick={() => openPage('Borrowers')}><span className="quick-icon"><Users size={17} /></span><span><strong>{activeBorrowers}</strong><small>Active borrowers</small></span><ChevronRight size={16} /></button>
        <button onClick={() => openPage('Loans')}><span className="quick-icon"><CircleDollarSign size={17} /></span><span><strong>{activeLoans}</strong><small>Active loans</small></span><ChevronRight size={16} /></button>
        <button className={overdueLoans.length ? 'overdue-quick' : ''} onClick={() => openPage('Loans')}><span className="quick-icon"><Clock3 size={17} /></span><span><strong>{overdueLoans.length}</strong><small>Overdue loans</small></span><ChevronRight size={16} /></button>
      </section>

      <div className="dashboard-panels">
        <section className="panel recent-panel">
          <div className="panel-heading">
            <div><h2>Recent transactions</h2><p>Your latest payment activity</p></div>
            <button className="text-button" onClick={() => openPage('Reports')}>View reports <ChevronRight size={15} /></button>
          </div>
          {recentPayments.length ? (
            <div className="transaction-list">
              {recentPayments.map((payment) => {
                const loan = loanById.get(payment.loanId)
                const borrower = borrowerById.get(payment.borrowerId)
                return (
                  <button className="transaction-row" key={payment.id} onClick={() => loan && openLoan(loan.id)}>
                    <span className="transaction-icon"><ArrowDownToLine size={16} /></span>
                    <span className="transaction-person"><strong>{borrower?.name ?? 'Archived borrower'}</strong><small>{payment.method} · {displayDate(payment.date)}</small></span>
                    <strong className="transaction-amount">+{formatMoney(payment.amountCents)}</strong>
                  </button>
                )
              })}
            </div>
          ) : (
            <EmptyState icon={ArrowLeftRight} title="No payments yet" text="Recorded payments will appear here." />
          )}
        </section>

        <section className="panel upcoming-panel">
          <div className="panel-heading"><div><h2>Upcoming due dates</h2><p>Loans to keep an eye on</p></div><CalendarDays size={18} /></div>
          {upcoming.length ? (
            <div className="due-list">
              {upcoming.map((loan) => {
                const borrower = borrowerById.get(loan.borrowerId)
                const status = getLoanStatus(loan)
                return (
                  <button className="due-row" key={loan.id} onClick={() => openLoan(loan.id)}>
                    <span className="due-date"><strong>{new Date(`${loan.dueDate}T12:00:00`).toLocaleDateString(undefined, { day: '2-digit' })}</strong><small>{new Date(`${loan.dueDate}T12:00:00`).toLocaleDateString(undefined, { month: 'short' })}</small></span>
                    <span className="due-person"><strong>{borrower?.name ?? 'Archived borrower'}</strong><small>{displayDate(loan.dueDate)} · {status}</small></span>
                    <strong>{formatMoney(getRemainingCents(loan))}</strong>
                  </button>
                )
              })}
            </div>
          ) : <EmptyState icon={Check} title="All caught up" text="There are no unpaid loans yet." />}
        </section>
      </div>
      <div className="privacy-callout"><ShieldCheck size={17} /><span>Private by design. Borrower records and payment history are stored only in this browser on this device.</span></div>
      {borrowers.length === 0 && loans.length === 0 && <div className="welcome-strip"><strong>Start with a borrower</strong><span>Add a borrower or create a loan and register them at the same time.</span><button className="button button-secondary" onClick={() => openPage('Borrowers')}>Manage borrowers <ChevronRight size={15} /></button></div>}
    </>
  )
}

function BorrowersPage({ borrowers, summaries, showArchived, setShowArchived, search, setSearch, openBorrower, editBorrower, archiveBorrower }) {
  const summaryById = new Map(summaries.map((summary) => [summary.id, summary]))
  return (
    <section className="panel table-panel">
      <div className="panel-heading table-heading">
        <div><h2>{showArchived ? 'Archived borrowers' : 'Borrower directory'}</h2><p>{borrowers.length} {showArchived ? 'archived' : 'active'} records</p></div>
        <div className="table-tools">
          <label className="search-box"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search borrowers" />{search && <button aria-label="Clear search" onClick={() => setSearch('')}><X size={14} /></button>}</label>
          <button className="button button-secondary" onClick={() => setShowArchived(!showArchived)}><Archive size={16} />{showArchived ? 'Active list' : 'Archived'}</button>
        </div>
      </div>
      <div className="responsive-table">
        <table>
          <thead><tr><th>Borrower</th><th>Contact</th><th>Active loans</th><th>Completed</th><th>Total borrowed</th><th>Remaining</th><th>Actions</th></tr></thead>
          <tbody>
            {borrowers.map((borrower) => {
              const summary = summaryById.get(borrower.id)
              return (
                <tr key={borrower.id}>
                  <td><button className="table-person" onClick={() => openBorrower(borrower)}><span className="person-avatar">{initials(borrower.name)}</span><strong>{borrower.name}</strong></button></td>
                  <td>{borrower.phone || '—'}</td>
                  <td>{summary?.activeCount ?? 0}</td>
                  <td>{summary?.completedCount ?? 0}</td>
                  <td><strong>{formatMoney(summary?.totalBorrowedCents ?? 0)}</strong></td>
                  <td><strong>{formatMoney(summary?.remainingCents ?? 0)}</strong></td>
                  <td><div className="row-actions">
                    <button className="small-icon-button" aria-label={`Edit ${borrower.name}`} onClick={() => editBorrower(borrower)}><FileText size={15} /></button>
                    <button className="small-icon-button" aria-label={borrower.archived ? `Restore ${borrower.name}` : `Archive ${borrower.name}`} onClick={() => archiveBorrower(borrower)}>{borrower.archived ? <Upload size={15} /> : <Archive size={15} />}</button>
                  </div></td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {borrowers.length === 0 && <EmptyState icon={Users} title={showArchived ? 'No archived borrowers' : 'No borrowers yet'} text={showArchived ? 'Archived records will show here.' : 'Add a borrower to keep their contact details and loans together.'} />}
      </div>
    </section>
  )
}

function LoansPage({ loans, borrowers, search, setSearch, openLoan }) {
  return (
    <section className="panel table-panel">
      <div className="panel-heading table-heading">
        <div><h2>All loans</h2><p>{loans.length} loan records · payment history is retained</p></div>
        <label className="search-box"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search borrower or notes" />{search && <button aria-label="Clear search" onClick={() => setSearch('')}><X size={14} /></button>}</label>
      </div>
      <div className="responsive-table">
        <table>
          <thead><tr><th>Borrower</th><th>Principal</th><th>Total payable</th><th>Paid</th><th>Next due</th><th>Status</th><th>Remaining</th></tr></thead>
          <tbody>
            {loans.map((loan) => {
              const status = getLoanStatus(loan)
              return (
                <tr className="clickable-row" key={loan.id} onClick={() => openLoan(loan.id)} tabIndex="0" onKeyDown={(event) => { if (event.key === 'Enter') openLoan(loan.id) }}>
                  <td><div className="table-person"><span className="person-avatar">{initials(borrowers.get(loan.borrowerId)?.name ?? '?')}</span><strong>{borrowers.get(loan.borrowerId)?.name ?? 'Archived borrower'}</strong></div></td>
                  <td>{formatMoney(loan.principalCents)}</td>
                  <td>{formatMoney(loan.totalCents)}</td>
                  <td>{formatMoney(loan.paidCents)}</td>
                  <td>{displayDate(loan.dueDate)}</td>
                  <td><StatusBadge status={status} /></td>
                  <td><strong>{formatMoney(getRemainingCents(loan))}</strong></td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {loans.length === 0 && <EmptyState icon={CircleDollarSign} title="No loans yet" text="Create a loan to start tracking repayment and payment history." />}
      </div>
    </section>
  )
}

function LoanDetails({ loan, borrower, payments, onClose, onPayment, onReceipt }) {
  const remaining = getRemainingCents(loan)
  const status = getLoanStatus(loan)
  const progress = loan.totalCents ? Math.min(100, (loan.paidCents / loan.totalCents) * 100) : 0
  return (
    <Modal title={borrower?.name ?? 'Loan details'} eyebrow="LOAN ACCOUNT" wide onClose={onClose}>
      <div className="loan-detail">
        <div className="loan-detail-summary">
          <div><span>Remaining balance</span><strong>{formatMoney(remaining)}</strong><StatusBadge status={status} /></div>
          <div className="detail-total"><span>Total payable</span><strong>{formatMoney(loan.totalCents)}</strong><small>{progress.toFixed(1)}% paid</small></div>
        </div>
        <div className="progress large-progress"><span style={{ width: `${progress}%` }} /></div>
        <div className="detail-grid">
          <DetailItem label="Principal" value={formatMoney(loan.principalCents)} />
          <DetailItem label="Interest" value={`${formatMoney(loan.interestCents)}${loan.interestType === 'percentage' ? ` · ${loan.interestRate}%` : ''}`} />
          <DetailItem label="Loan date" value={displayDate(loan.loanDate)} />
          <DetailItem label="Due date" value={displayDate(loan.dueDate)} />
          <DetailItem label="Repayment" value={loan.repaymentType.replaceAll('-', ' ')} />
          <DetailItem label="Payments received" value={formatMoney(loan.paidCents)} />
        </div>
        {loan.notes && <p className="notes-box">{loan.notes}</p>}
        {loan.installments?.length > 0 && (
          <section className="detail-section">
            <h3>Payment schedule</h3>
            <div className="schedule-list">
              {loan.installments.map((installment) => (
                <div className="schedule-row" key={installment.number}>
                  <span className={`schedule-check ${installment.paidCents >= installment.amountCents ? 'complete' : ''}`}>{installment.paidCents >= installment.amountCents ? <Check size={13} /> : installment.number}</span>
                  <span><strong>Payment {installment.number}</strong><small>Due {displayDate(installment.dueDate)}</small></span>
                  <span className="schedule-amount"><strong>{formatMoney(installment.amountCents)}</strong><small>{formatMoney(installment.paidCents ?? 0)} paid</small></span>
                </div>
              ))}
            </div>
          </section>
        )}
        <section className="detail-section">
          <div className="detail-section-heading"><h3>Payment history</h3><span>{payments.length} records</span></div>
          {payments.length ? (
            <div className="payment-history">
              {payments.map((payment) => (
                <div className="payment-history-row" key={payment.id}>
                  <span className="transaction-icon"><ArrowDownToLine size={15} /></span>
                  <span><strong>{formatMoney(payment.amountCents)}</strong><small>{displayDate(payment.date)} · {payment.method}{payment.notes ? ` · ${payment.notes}` : ''}</small></span>
                  <button className="small-icon-button" aria-label={`Print receipt for ${formatMoney(payment.amountCents)}`} onClick={() => onReceipt(payment)}><Printer size={15} /></button>
                </div>
              ))}
            </div>
          ) : <p className="muted-copy">No payments have been recorded for this loan.</p>}
        </section>
        <div className="modal-footer">
          <button className="button button-secondary" onClick={onClose}>Close</button>
          {remaining > 0 && <button className="button button-primary" onClick={onPayment}><Plus size={16} />Record payment</button>}
        </div>
      </div>
    </Modal>
  )
}

function BorrowerDetails({ borrower, summary, onClose, onEdit, onLoan, openLoan }) {
  return (
    <Modal title={borrower.name} eyebrow="BORROWER PROFILE" wide onClose={onClose}>
      <div className="borrower-detail">
        <div className="borrower-contact">
          <span className="person-avatar large-avatar">{initials(borrower.name)}</span>
          <div><strong>{borrower.phone || 'No contact number'}</strong><span>{borrower.address || 'No address saved'}</span></div>
          <button className="button button-secondary" onClick={onEdit}><FileText size={15} />Edit</button>
        </div>
        {borrower.notes && <p className="notes-box">{borrower.notes}</p>}
        <div className="borrower-metrics">
          <DetailItem label="Active loans" value={summary?.activeCount ?? 0} />
          <DetailItem label="Completed loans" value={summary?.completedCount ?? 0} />
          <DetailItem label="Total borrowed" value={formatMoney(summary?.totalBorrowedCents ?? 0)} />
          <DetailItem label="Remaining balance" value={formatMoney(summary?.remainingCents ?? 0)} />
        </div>
        <div className="detail-section-heading"><h3>Loan history</h3><button className="text-button" onClick={() => onLoan(borrower)}><Plus size={15} />New loan</button></div>
        {summary?.loans.length ? (
          <div className="schedule-list">
            {summary.loans.map((loan) => (
              <button className="schedule-row schedule-button" key={loan.id} onClick={() => openLoan(loan.id)}>
                <span className="schedule-check"><CircleDollarSign size={14} /></span>
                <span><strong>{formatMoney(loan.totalCents)} total</strong><small>{displayDate(loan.loanDate)} – due {displayDate(loan.dueDate)}</small></span>
                <span className="schedule-amount"><StatusBadge status={getLoanStatus(loan)} /><small>{formatMoney(getRemainingCents(loan))} left</small></span>
              </button>
            ))}
          </div>
        ) : <p className="muted-copy">No loans associated with this borrower yet.</p>}
      </div>
    </Modal>
  )
}

function ReportsPage({ loans, borrowers, payments, totalPrincipalCents, totalCollectedCents, totalOutstandingCents, onExport, onPrint }) {
  const borrowerMap = new Map(borrowers.map((borrower) => [borrower.id, borrower]))
  const monthly = new Map()
  loans.forEach((loan) => {
    const key = loan.loanDate.slice(0, 7)
    const totals = monthly.get(key) ?? { lent: 0, collected: 0 }
    totals.lent += loan.principalCents
    monthly.set(key, totals)
  })
  payments.forEach((payment) => {
    const key = payment.date.slice(0, 7)
    const totals = monthly.get(key) ?? { lent: 0, collected: 0 }
    totals.collected += payment.amountCents
    monthly.set(key, totals)
  })
  const months = [...monthly.entries()].sort((a, b) => b[0].localeCompare(a[0]))
  const maxMonthlyAmount = Math.max(1, ...months.flatMap(([, totals]) => [totals.lent, totals.collected]))
  return (
    <>
      <section className="report-summary">
        <ReportMetric title="Total lending" value={formatMoney(totalPrincipalCents)} note={`${loans.length} loans`} />
        <ReportMetric title="Collections" value={formatMoney(totalCollectedCents)} note={`${payments.length} payments recorded`} />
        <ReportMetric title="Outstanding" value={formatMoney(totalOutstandingCents)} note="Current unpaid balance" />
      </section>
      <section className="panel report-panel">
        <div className="panel-heading"><div><h2>Monthly financial summary</h2><p>Loans issued and payments received by month</p></div><button className="button button-secondary" onClick={onPrint}><Printer size={16} />Print statement</button></div>
        {months.length ? <div className="monthly-list">
          <div className="monthly-legend"><span><i className="lent-key" /> Lent</span><span><i className="collected-key" /> Collected</span></div>
          {months.map(([month, totals]) => (
            <div className="monthly-row" key={month}>
              <span>{new Date(`${month}-15T12:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>
              <div className="monthly-bars">
                <span className="lent-bar" style={{ width: `${Math.max(totals.lent ? 3 : 0, (totals.lent / maxMonthlyAmount) * 100)}%` }} />
                <span className="collected-bar" style={{ width: `${Math.max(totals.collected ? 3 : 0, (totals.collected / maxMonthlyAmount) * 100)}%` }} />
              </div>
              <div className="monthly-amounts"><strong>{formatMoney(totals.lent)}</strong><strong>{formatMoney(totals.collected)}</strong></div>
            </div>
          ))}
        </div> : <EmptyState icon={CalendarDays} title="No monthly activity" text="Lending and collection summaries will appear when you create loans or record payments." />}
      </section>
      <section className="panel report-panel">
        <div className="panel-heading"><div><h2>Borrower summaries</h2><p>Outstanding balances by borrower</p></div><button className="button button-primary" onClick={onExport}><ArrowDownToLine size={16} />Export CSV</button></div>
        <div className="responsive-table">
          <table><thead><tr><th>Borrower</th><th>Loans</th><th>Total borrowed</th><th>Collected</th><th>Outstanding</th></tr></thead>
            <tbody>{borrowers.map((borrower) => {
              const owned = loans.filter((loan) => loan.borrowerId === borrower.id)
              const lent = owned.reduce((sum, loan) => sum + loan.principalCents, 0)
              const paid = owned.reduce((sum, loan) => sum + loan.paidCents, 0)
              const remaining = owned.reduce((sum, loan) => sum + getRemainingCents(loan), 0)
              return <tr key={borrower.id}><td><strong>{borrower.name}</strong></td><td>{owned.length}</td><td>{formatMoney(lent)}</td><td>{formatMoney(paid)}</td><td><strong>{formatMoney(remaining)}</strong></td></tr>
            })}</tbody>
          </table>
          {borrowers.length === 0 && <EmptyState icon={Users} title="No borrower data" text="Borrower summaries will appear after you add records." />}
        </div>
      </section>
      <section className="panel report-panel">
        <div className="panel-heading"><div><h2>Payment ledger</h2><p>Complete transaction history · {payments.length} records</p></div><button className="button button-secondary" onClick={() => downloadCsv('ledgerly-payment-ledger.csv', [
          ['Date', 'Borrower', 'Loan ID', 'Amount', 'Method', 'Notes'],
          ...payments.map((payment) => [payment.date, borrowerMap.get(payment.borrowerId)?.name ?? '', payment.loanId, formatMoney(payment.amountCents), payment.method, payment.notes]),
        ])}><ArrowDownToLine size={16} />Export payments</button></div>
        <div className="responsive-table">
          <table><thead><tr><th>Date</th><th>Borrower</th><th>Amount</th><th>Method</th><th>Notes</th></tr></thead>
            <tbody>{payments.slice(0, 50).map((payment) => <tr key={payment.id}><td>{displayDate(payment.date)}</td><td>{borrowerMap.get(payment.borrowerId)?.name ?? 'Archived borrower'}</td><td><strong>{formatMoney(payment.amountCents)}</strong></td><td>{payment.method}</td><td>{payment.notes || '—'}</td></tr>)}</tbody>
          </table>
          {payments.length === 0 && <EmptyState icon={ArrowLeftRight} title="No payments recorded" text="Payments are added from a loan’s details." />}
        </div>
      </section>
    </>
  )
}

function SettingsPage({ onBackup, onRestore, restoreInput, onRestoreFile, borrowerCount, loanCount, paymentCount }) {
  return (
    <div className="settings-grid">
      <section className="panel settings-panel">
        <div className="settings-icon"><ShieldCheck size={20} /></div>
        <h2>Your data stays yours</h2>
        <p>Borrowers, loans, and payment history are stored in IndexedDB in this browser. The app works offline after its first load. No account or remote server is used.</p>
        <div className="data-counts"><span>{borrowerCount} borrowers</span><span>{loanCount} loans</span><span>{paymentCount} payments</span></div>
      </section>
      <section className="panel settings-panel">
        <div className="settings-icon"><ArrowDownToLine size={20} /></div>
        <h2>Backup & restore</h2>
        <p>Download a JSON backup to keep a copy of your records. Restoring replaces the current device’s data after validation; create a backup first if you need to keep it.</p>
        <div className="settings-actions">
          <button className="button button-primary" onClick={onBackup}><ArrowDownToLine size={16} />Download backup</button>
          <button className="button button-secondary" onClick={onRestore}><Upload size={16} />Restore backup</button>
          <input ref={restoreInput} type="file" accept="application/json,.json" hidden onChange={onRestoreFile} />
        </div>
      </section>
      <section className="panel settings-panel">
        <div className="settings-icon"><Trash2 size={20} /></div>
        <h2>Record integrity</h2>
        <p>Payments are append-only transaction records. Archiving a borrower does not delete associated loans or payment history, and payments cannot exceed the remaining balance.</p>
        <div className="integrity-note"><Check size={16} />Loan and payment updates use atomic local database transactions.</div>
      </section>
    </div>
  )
}

function ReceiptPrint({ receipt }) {
  const { payment, loan, borrower } = receipt
  return (
    <div className="print-only print-receipt">
      <h1>Payment receipt</h1>
      <p className="receipt-brand">Ledgerly · Personal Lending Tracker</p>
      <div className="receipt-rule" />
      <div className="receipt-line"><span>Receipt ID</span><strong>{payment.id}</strong></div>
      <div className="receipt-line"><span>Payment date</span><strong>{displayDate(payment.date)}</strong></div>
      <div className="receipt-line"><span>Received from</span><strong>{borrower?.name ?? 'Archived borrower'}</strong></div>
      <div className="receipt-line"><span>Payment method</span><strong>{payment.method}</strong></div>
      <div className="receipt-line receipt-amount"><span>Amount received</span><strong>{formatMoney(payment.amountCents)}</strong></div>
      <div className="receipt-line"><span>Loan total</span><strong>{formatMoney(loan.totalCents)}</strong></div>
      <div className="receipt-line"><span>Balance after payment</span><strong>{formatMoney(receipt.balanceAfterCents)}</strong></div>
      {payment.notes && <p>Note: {payment.notes}</p>}
      <p className="receipt-thanks">Thank you. Keep this receipt for your records.</p>
    </div>
  )
}

function StatementPrint({ loans, borrowers, payments }) {
  const borrowerMap = new Map(borrowers.map((borrower) => [borrower.id, borrower]))
  const totalLent = loans.reduce((sum, loan) => sum + loan.principalCents, 0)
  const totalPaid = payments.reduce((sum, payment) => sum + payment.amountCents, 0)
  const totalDue = loans.reduce((sum, loan) => sum + getRemainingCents(loan), 0)
  return (
    <div className="print-only print-statement">
      <h1>Ledgerly · Financial statement</h1>
      <p>Generated {displayDate(localDate())}</p>
      <p>{loans.length} loans · {payments.length} payment transactions</p>
      <p>Total lent: {formatMoney(totalLent)} · Collected: {formatMoney(totalPaid)} · Outstanding: {formatMoney(totalDue)}</p>
      <h2>Loan history</h2>
      {loans.map((loan) => <p key={loan.id}>{borrowerMap.get(loan.borrowerId)?.name ?? 'Archived borrower'} | Principal {formatMoney(loan.principalCents)} | Total {formatMoney(loan.totalCents)} | Paid {formatMoney(loan.paidCents)} | Outstanding {formatMoney(getRemainingCents(loan))}</p>)}
      <h2>Payments</h2>
      {payments.map((payment) => <p key={payment.id}>{displayDate(payment.date)} | {borrowerMap.get(payment.borrowerId)?.name ?? 'Archived borrower'} | {formatMoney(payment.amountCents)} | {payment.method}</p>)}
    </div>
  )
}

function DetailItem({ label, value }) {
  return <div className="detail-item"><span>{label}</span><strong>{value}</strong></div>
}

function ReportMetric({ title, value, note }) {
  return <article className="metric-card"><p>{title}</p><strong>{value}</strong><span className="metric-foot">{note}</span></article>
}

function StatusBadge({ status }) {
  return <span className={`status-badge ${statusClass(status)}`}>{status}</span>
}

function EmptyState({ icon: Icon, title, text }) {
  return <div className="empty-state"><span className="empty-icon"><Icon size={19} /></span><strong>{title}</strong><p>{text}</p></div>
}

export default App
