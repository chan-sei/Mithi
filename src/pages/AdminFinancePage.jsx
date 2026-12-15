import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { authApi, financeApi, setAuthToken } from "../api/auth";
import Footer from "../components/shared/Footer";

const peso = (value) =>
  "₱" + Number(value || 0).toLocaleString("en-PH", { minimumFractionDigits: 2 });

const cardStyle = {
  background: "#fff",
  border: "1px solid #f0eade",
  borderRadius: 14,
  padding: 18,
};

function csvCell(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

export function SalesTrend({ rows, latestFirst = false, scope = 'All payment statuses', description = 'Grouped by order date (UTC) and current payment status. Amounts include shipping and simulated payments; unpaid, failed and refunded amounts are not revenue.' }) {
  const [range, setRange] = useState('30');
  const statuses = ['paid', 'pending', 'failed', 'refunded', 'cancelled', 'other'];
  const colors = { paid: '#45e4ad', pending: '#f5be59', failed: '#ff7186', refunded: '#a78bfa', cancelled: '#8ba2b4', other: '#6ca8ff' };
  const groups = new Map();
  for (const row of rows) {
    if (!row.date) continue;
    const status = statuses.includes(row.status) ? row.status : 'other';
    const entry = groups.get(row.date) || { date: row.date, amounts: {}, counts: {} };
    entry.amounts[status] = (entry.amounts[status] || 0) + (Number(row.total) || 0);
    entry.counts[status] = (entry.counts[status] || 0) + (Number(row.payment_count) || 0);
    groups.set(row.date, entry);
  }
  const now = new Date();
  const length = Number(range);
  const days = range === 'all' ? [...groups.values()].sort((a, b) => a.date.localeCompare(b.date)) : Array.from({ length }, (_, index) => {
    const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - length + 1 + index));
    const date = day.toISOString().slice(0, 10);
    return groups.get(date) || { date, amounts: {}, counts: {} };
  });
  const sum = (values) => Object.values(values).reduce((total, value) => total + value, 0);
  const dayTotal = (day) => sum(day.amounts);
  const max = days.reduce((highest, day) => Math.max(highest, dayTotal(day)), 1);
  const count = days.reduce((total, day) => total + sum(day.counts), 0);
  const totals = Object.fromEntries(statuses.map((status) => [status, days.reduce((total, day) => total + (day.amounts[status] || 0), 0)]));
  return (
    <section aria-labelledby="sales-trend-title" style={{ marginBottom: 24, padding: 'clamp(18px,3vw,28px)', borderRadius: 20, color: '#eaf6f5', border: '1px solid #28464b', background: 'radial-gradient(circle at top right, #164c4a 0%, #10282f 36%, #101b2a 100%)', boxShadow: '0 12px 30px rgba(15,40,40,.16)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap', alignItems: 'start' }}>
        <div><p style={{ color: '#72e7c4', letterSpacing: '.12em', fontSize: 10, fontWeight: 800 }}>TRANSACTION ANALYTICS</p><h2 id="sales-trend-title" style={{ fontSize: 21, fontWeight: 800, marginTop: 4 }}>Sales tracker</h2><p style={{ color: '#aac5c7', fontSize: 12, marginTop: 6 }}>{scope} · {count.toLocaleString()} transactions</p></div>
        <label style={{ color: '#aac5c7', fontSize: 12 }}>Period <select aria-label="Sales tracker period" value={range} onChange={(e) => setRange(e.target.value)} style={{ marginLeft: 8, color: '#eaf6f5', background: '#142e35', border: '1px solid #41636a', borderRadius: 9, padding: '8px 10px' }}><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="all">All time</option></select></label>
      </div>
      <p style={{ color: '#aac5c7', fontSize: 12, marginTop: 12 }}>{description}</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(125px,1fr))', gap: 8, marginTop: 16 }}>
        {statuses.filter((status) => status !== 'other' || totals.other !== 0 || days.some((day) => day.counts.other)).map((status) => <div key={status} style={{ background: '#ffffff0b', border: '1px solid #ffffff18', borderRadius: 12, padding: 11 }}><span style={{ color: colors[status], textTransform: 'capitalize', fontSize: 12 }}>{status}</span><strong style={{ display: 'block', marginTop: 6, fontSize: 15, overflowWrap: 'anywhere' }}>{peso(totals[status])}</strong></div>)}
      </div>
      {days.length === 0 ? <p style={{ color: '#aac5c7', marginTop: 20 }}>No transactions yet.</p> : <>
        <div style={{ overflowX: 'auto', marginTop: 22 }}>
          <div role="img" aria-label={`Transaction amounts by order date and current payment status for ${count} transactions. Open daily figures for details.`} style={{ display: 'flex', alignItems: 'end', gap: 4, height: 180, minWidth: Math.max(600, days.length * 18), borderBottom: '1px solid #54716e', background: 'repeating-linear-gradient(to top, transparent 0, transparent 44px, #ffffff0b 45px)' }}>
            {days.map((day) => <div key={day.date} title={`${day.date}: ${statuses.map((status) => `${status} ${peso(day.amounts[status] || 0)}`).join(' · ')}`} style={{ flex: 1, minWidth: 10, height: dayTotal(day) > 0 ? `${Math.max(2, dayTotal(day) / max * 100)}%` : 2, display: 'flex', flexDirection: 'column-reverse', overflow: 'hidden', borderRadius: '4px 4px 0 0', background: '#ffffff20' }}>{statuses.map((status) => (day.amounts[status] || 0) > 0 && <span key={status} style={{ height: `${day.amounts[status] / dayTotal(day) * 100}%`, background: colors[status] }} />)}</div>)}
          </div>
          <div aria-hidden="true" style={{ minWidth: Math.max(600, days.length * 18), display: 'flex', justifyContent: 'space-between', color: '#aac5c7', fontSize: 11, marginTop: 7 }}><span>{days[0].date}</span><span>{days[Math.floor((days.length - 1) / 2)].date}</span><span>{days[days.length - 1].date}</span></div>
        </div>
        <details style={{ marginTop: 15, fontSize: 12 }}><summary style={{ cursor: 'pointer', fontWeight: 700 }}>Daily figures by status</summary><div style={{ display: 'grid', gap: 8, marginTop: 10 }}>{(latestFirst ? [...days].reverse() : days).map((day) => <div key={day.date}><strong>{day.date}</strong>: {statuses.filter((status) => day.counts[status]).map((status) => `${status} ${peso(day.amounts[status] || 0)} (${day.counts[status]})`).join(' · ') || 'No transactions'}</div>)}</div></details>
      </>}
    </section>
  );
}

export default function AdminFinancePage() {
  const navigate = useNavigate();
  const [authorized, setAuthorized] = useState(false);
  const [payments, setPayments] = useState([]);
  const [hiddenPayments, setHiddenPayments] = useState([]);
  const [refunds, setRefunds] = useState([]);
  const [summary, setSummary] = useState(null);
  const [salesTrend, setSalesTrend] = useState(null);
  const [salesTrendError, setSalesTrendError] = useState('');
  const [statusFilter, setStatusFilter] = useState("");
  const [activeTab, setActiveTab] = useState("payments");
  const [references, setReferences] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);

  async function logout() {
    setLoggingOut(true);
    setError("");
    try {
      const result = await authApi.logout();
      if (!result.success) throw new Error(result.message || "Could not log out.");
      navigate("/login", { replace: true });
    } catch (logoutError) {
      setAuthToken(null);
      setError(logoutError.message || "Could not reach the server to log out. Please try again.");
      setLoggingOut(false);
    }
  }

  const loadData = useCallback(async () => {
    try {
      const [paymentsResult, refundsResult, summaryResult] = await Promise.all([
        financeApi.adminPayments(statusFilter),
        financeApi.adminRefunds(),
        financeApi.adminSummary(),
      ]);
      setPayments(Array.isArray(paymentsResult.data) ? paymentsResult.data : []);
      setRefunds(Array.isArray(refundsResult.data) ? refundsResult.data : []);
      setSummary(summaryResult.data || null);
    } catch (loadError) {
      setError(loadError.message || "Could not load financial records.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    let cancelled = false;
    authApi.profile()
      .then((response) => {
        if (cancelled) return;
        if (String(response.user?.role || "").toLowerCase() !== "admin") {
          navigate("/login", { replace: true });
          return;
        }
        setAuthorized(true);
      })
      .catch(() => {
        if (!cancelled) navigate("/login", { replace: true });
      });
    return () => { cancelled = true; };
  }, [navigate]);

  useEffect(() => {
    if (authorized) void Promise.resolve().then(loadData);
  }, [authorized, loadData]);

  useEffect(() => {
    if (!authorized) return;
    let active = true;
    financeApi.salesTrend().then((res) => { if (active) { setSalesTrend(Array.isArray(res.data) ? res.data : []); setSalesTrendError(''); } })
      .catch((err) => { if (active) setSalesTrendError(err.message || 'Could not load sales tracker.'); });
    return () => { active = false; };
  }, [authorized, summary]);

  async function verifyPayment(payment, status) {
    setBusyId(payment.payment_id);
    setNotice("");
    setError("");
    try {
      await financeApi.verifyPayment(payment.payment_id, status);
      setNotice(`Payment for ${payment.order_no} marked ${status}.`);
      await loadData();
    } catch (actionError) {
      setError(actionError.message || "Could not verify the payment.");
    } finally {
      setBusyId(null);
    }
  }

  async function reviewRefund(refund, action) {
    const reference = references[refund.id] || "";
    if (action === "complete" && !reference.trim()) {
      setError("Enter the refund reference before completing the refund.");
      return;
    }
    setBusyId(refund.id);
    setNotice("");
    setError("");
    try {
      await financeApi.reviewRefund(refund.id, action, {
        provider_reference: reference.trim(),
        notes: action === "reject" ? "Rejected after administrative review." : "",
      });
      const status = { approve: "approved", reject: "rejected", complete: "completed" }[action];
      setNotice(`Refund #${refund.id} ${status}.`);
      await loadData();
    } catch (actionError) {
      setError(actionError.message || "Could not update the refund.");
    } finally {
      setBusyId(null);
    }
  }

  function exportReport() {
    const rows = [
      ["Payment ID", "Order", "Customer", "Method", "Reference", "Amount", "Status", "Created"],
      ...payments.map((payment) => [
        payment.payment_id,
        payment.order_no,
        payment.customer_email,
        payment.method,
        payment.reference_no,
        payment.amount,
        payment.status,
        payment.created_at,
      ]),
    ];
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    const link = document.createElement("a");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    link.href = url;
    link.download = "mithi-payment-report.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (!authorized) {
    return <main style={{ padding: 40, color: "var(--muted)" }}>Checking admin access…</main>;
  }

  return (
    <>
      <main style={{ maxWidth: 1200, margin: "36px auto", padding: "0 clamp(14px,3vw,40px) 60px", color: "var(--slate)" }}>
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap", marginBottom: 24 }}>
          <div>
            <p style={{ color: "var(--orange-d)", fontWeight: 700, fontSize: 12, marginBottom: 4 }}>ADMINISTRATION</p>
            <h1 style={{ fontFamily: "'Montserrat Alternates', sans-serif", fontSize: "clamp(26px,4vw,34px)", fontWeight: 900 }}>
              Payments &amp; Finance
            </h1>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button type="button" onClick={exportReport} disabled={payments.length === 0} className="buy">
              Export payment report
            </button>
            <button type="button" onClick={logout} disabled={loggingOut} style={{ padding: "9px 16px", border: "1px solid #d0d5dd", borderRadius: 999, background: "#fff", color: "var(--slate)", fontWeight: 700, cursor: "pointer" }}>
              {loggingOut ? "Logging out…" : "Log out"}
            </button>
          </div>
        </header>

        {error && <p role="alert" style={{ color: "#b42318", marginBottom: 16 }}>{error}</p>}
        {notice && <p role="status" style={{ color: "#2f8a68", marginBottom: 16 }}>{notice}</p>}

        <section aria-label="Financial summary" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12, marginBottom: 24 }}>
          {[
            ["Transactions", summary?.payment_count ?? "—"],
            ["Pending verification", summary?.pending_count ?? "—"],
            ["Failed payments", summary?.failed_count ?? "—"],
            ["Refunded payments", summary?.refunded_count ?? "—"],
            ["Paid volume", summary ? peso(summary.paid_amount) : "—"],
            ["Refunded", summary ? peso(summary.refunded_amount) : "—"],
            ["Platform commission", summary ? peso(summary.commission_amount) : "—"],
          ].map(([label, value]) => (
            <article key={label} style={cardStyle}>
              <p style={{ color: "var(--muted)", fontSize: 12 }}>{label}</p>
              <strong style={{ display: "block", marginTop: 8, fontSize: 20 }}>{value}</strong>
            </article>
          ))}
        </section>

        {salesTrendError ? <p role="alert" style={{ color: '#b42318', marginBottom: 20 }}>{salesTrendError}</p> : salesTrend === null ? <p role="status">Loading sales tracker…</p> : <SalesTrend rows={salesTrend} />}

        <div role="tablist" aria-label="Financial records" style={{ display: "flex", gap: 8, marginBottom: 14 }}>
          {["payments", "refunds"].map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              onClick={() => setActiveTab(tab)}
              style={{ border: 0, borderRadius: 999, padding: "9px 16px", background: activeTab === tab ? "var(--slate)" : "#f0eade", color: activeTab === tab ? "#fff" : "var(--slate)", fontWeight: 700, cursor: "pointer", textTransform: "capitalize" }}
            >
              {tab}
            </button>
          ))}
          {activeTab === "payments" && (
            <select aria-label="Filter payments by status" value={statusFilter} onChange={(event) => { setError(""); setLoading(true); setStatusFilter(event.target.value); }} style={{ marginLeft: "auto", padding: "8px 12px", border: "1px solid #d0d5dd", borderRadius: 10, background: "#fff" }}>
              <option value="">All statuses</option>
              {["pending", "paid", "failed", "refunded", "cancelled"].map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
          )}
          {activeTab === "payments" && hiddenPayments.length > 0 && (
            <button type="button" onClick={() => setHiddenPayments([])}>Restore hidden ({hiddenPayments.length})</button>
          )}
        </div>

        {loading ? (
          <p role="status" style={{ padding: 24, color: "var(--muted)" }}>Loading financial records…</p>
        ) : activeTab === "payments" ? (
          <section aria-label="Payment transactions" style={{ display: "grid", gap: 10 }}>
            {payments.filter((payment) => !hiddenPayments.includes(payment.payment_id)).length === 0 ? <p style={cardStyle}>No visible payments match this filter.</p> : payments.filter((payment) => !hiddenPayments.includes(payment.payment_id)).map((payment) => (
              <article key={payment.payment_id} style={cardStyle}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                  <div>
                    <strong>{payment.order_no}</strong>
                    <p style={{ color: "var(--muted)", fontSize: 12, marginTop: 4 }}>
                      {payment.customer_name || payment.customer_email} · {String(payment.method).toUpperCase()} · Reference: {payment.reference_no || "—"}
                    </p>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <strong>{peso(payment.amount)}</strong>
                    <p style={{ color: "var(--muted)", fontSize: 12, textTransform: "capitalize", marginTop: 4 }}>{payment.status}</p>
                    {["gcash", "maya"].includes(String(payment.method || "").toLowerCase()) && payment.status === "paid" && Number(payment.admin_verified) === 1 && (
                      <p style={{ color: "#28764a", fontSize: 12, fontWeight: 700, marginTop: 4 }}>✓ Verified</p>
                    )}
                    <button type="button" aria-label={`Remove ${payment.order_no} from the list`} onClick={() => setHiddenPayments((current) => [...current, payment.payment_id])} style={{ marginTop: 8, border: 0, background: "transparent", color: "#b42318", cursor: "pointer", fontSize: 12 }}>Remove</button>
                  </div>
                </div>
                {payment.status === "pending" && ["gcash", "maya"].includes(payment.method) && (
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 12 }}>
                    <button type="button" disabled={busyId === payment.payment_id} onClick={() => verifyPayment(payment, "failed")} style={{ padding: "7px 12px", border: "1px solid #f0eade", borderRadius: 999, background: "#fff", cursor: "pointer" }}>
                      Mark failed
                    </button>
                    <button type="button" disabled={busyId === payment.payment_id} onClick={() => verifyPayment(payment, "paid")} className="buy">
                      Verify payment
                    </button>
                  </div>
                )}
              </article>
            ))}
          </section>
        ) : (
          <section aria-label="Refund requests" style={{ display: "grid", gap: 10 }}>
            {refunds.length === 0 ? <p style={cardStyle}>No refund requests.</p> : refunds.map((refund) => (
              <article key={refund.id} style={cardStyle}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
                  <div>
                    <strong>Refund #{refund.id} · {refund.order_no}</strong>
                    <p style={{ color: "var(--muted)", fontSize: 12, marginTop: 4 }}>{refund.customer_name} · {refund.reason}</p>
                    {refund.provider_reference && <p style={{ color: "var(--muted)", fontSize: 12 }}>Reference: {refund.provider_reference}</p>}
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <strong>{peso(refund.amount)}</strong>
                    <p style={{ color: "var(--muted)", fontSize: 12, textTransform: "capitalize", marginTop: 4 }}>{refund.status}</p>
                  </div>
                </div>
                {refund.status === "pending" && (
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 12 }}>
                    <button type="button" disabled={busyId === refund.id} onClick={() => reviewRefund(refund, "reject")} style={{ padding: "7px 12px", border: "1px solid #f0eade", borderRadius: 999, background: "#fff", cursor: "pointer" }}>Reject</button>
                    <button type="button" disabled={busyId === refund.id} onClick={() => reviewRefund(refund, "approve")} className="buy">Approve</button>
                  </div>
                )}
                {refund.status === "approved" && (
                  <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
                    <input
                      aria-label={`Refund reference for request ${refund.id}`}
                      placeholder="Refund reference"
                      maxLength={100}
                      value={references[refund.id] || ""}
                      onChange={(event) => setReferences((current) => ({ ...current, [refund.id]: event.target.value }))}
                      style={{ padding: "8px 10px", border: "1px solid #d0d5dd", borderRadius: 8 }}
                    />
                    <button type="button" disabled={busyId === refund.id} onClick={() => reviewRefund(refund, "complete")} className="buy">Mark refunded</button>
                  </div>
                )}
              </article>
            ))}
          </section>
        )}

        <p style={{ color: "var(--muted)", fontSize: 12, marginTop: 16 }}>
          Platform commission is 10% of discounted item sales, excluding shipping. Seller earnings are released in reports after delivery and payment.
        </p>
      </main>
      <Footer />
    </>
  );
}
