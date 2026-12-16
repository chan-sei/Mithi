import { useEffect, useState } from 'react';
import SellerShell from '../components/SellerShell';
import { peso } from '../hooks/sellerData';
import { financeApi, sellerApi } from '../../api/auth';
import { SalesTrend } from '../../pages/AdminFinancePage';

export default function ReportsPage() {
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [earnings, setEarnings] = useState(null);
  const [earningsError, setEarningsError] = useState('');
  const [financeTab, setFinanceTab] = useState('payments');
  const [financeStatus, setFinanceStatus] = useState('all');
  const [financeSearch, setFinanceSearch] = useState('');
  const [financeFrom, setFinanceFrom] = useState('');
  const [financeTo, setFinanceTo] = useState('');

  useEffect(() => {
    let cancelled = false;
    sellerApi.reports().then(({ data }) => {
      if (!cancelled) setReport(data);
    }).catch((error) => {
      if (!cancelled) setError(error.message || 'Could not load reports.');
    });
    financeApi.sellerFinance().then(({ data }) => {
      if (!cancelled) setEarnings(data);
    }).catch((error) => {
      if (!cancelled) setEarningsError(error.message || 'Could not load seller earnings.');
    });
    return () => { cancelled = true; };
  }, []);

  const reviews = Array.isArray(report?.reviews) ? report.reviews : [];

  return (
    <SellerShell>
      <section className="page-banner">
        <div>
          <h1>Reports</h1>
          <p>Manage your shop in Mithi Seller Center.</p>
        </div>
        <span data-banner-mark></span>
      </section>
      <section className="panel">
        <h2>Reports</h2>
        <p className="panel-desc" role="status">
          {error || (report
            ? [
              `Sales from delivered orders: ${peso(Number(report.sales_total))}`,
              `Orders: ${Number(report.order_count) || 0}`,
              `Products: ${Number(report.product_count) || 0}`,
              `Items in stock: ${Number(report.stock_count) || 0}`,
            ].join(' · ')
            : 'Loading your sales and inventory report…')}
        </p>
      </section>

      {earnings && <SalesTrend rows={(earnings.orders || []).map((order) => ({
        date: String(order.created_at).slice(0, 10),
        status: order.payment_status === 'unpaid' ? 'pending' : order.payment_status,
        total: order.sales,
        payment_count: 1,
      }))} latestFirst scope="Your shop’s orders" description="Grouped by order date (UTC) and current payment status. Amounts are your shop’s merchandise sales after discounts, before commission, and exclude shipping and tax. Pending, failed and refunded amounts are not income." />}

      <section className="panel">
        <h2>Payment Management</h2>
        {earningsError && <p role="alert">{earningsError}</p>}
        {!earnings && !earningsError && <p role="status">Loading your shop finances…</p>}
        {earnings && <>
          <p className="panel-desc">Your shop’s transactions</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginTop: 16 }}>
            {[
              ['Paid orders', (earnings.orders || []).filter((order) => order.payment_status === 'paid').length],
              ['Pending orders', (earnings.orders || []).filter((order) => ['pending', 'unpaid'].includes(order.payment_status)).length],
              ['Refunded orders', (earnings.orders || []).filter((order) => order.payment_status === 'refunded').length],
              ['Estimated seller income', peso(earnings.income)],
            ].map(([label, value]) => <div key={label} style={{ padding: 16, background: '#f8f5ef', borderRadius: 12 }}><div style={{ color: 'var(--muted)', fontSize: 13 }}>{label}</div><strong style={{ display: 'block', marginTop: 6, fontSize: 20 }}>{value}</strong></div>)}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12, marginTop: 16 }}>
            {[
              ['Income this month', earnings.monthly_income],
              ['Paid sales', earnings.paid_sales],
              ['Pending payment', earnings.pending_sales],
              ['Completed refunds', earnings.refunds],
              ['Platform commission (10%)', earnings.commission],
            ].map(([label, amount]) => <div key={label} style={{ padding: 16, border: '1px solid #f0eade', borderRadius: 12 }}><div style={{ color: 'var(--muted)', fontSize: 13 }}>{label}</div><strong style={{ display: 'block', marginTop: 6, fontSize: 20 }}>{peso(amount)}</strong></div>)}
          </div>
        </>}
      </section>

      {earnings && <section className="panel" aria-label="Shop financial records">
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
          <div role="tablist" aria-label="Financial records" style={{ display: 'flex', gap: 8 }}>
            {['payments', 'refunds'].map((tab) => <button key={tab} type="button" role="tab" aria-selected={financeTab === tab} onClick={() => { setFinanceTab(tab); setFinanceStatus('all'); }} style={{ border: 0, borderRadius: 24, padding: '10px 18px', background: financeTab === tab ? '#364f69' : '#f4eee2', color: financeTab === tab ? '#fff' : '#364f69', fontWeight: 700, textTransform: 'capitalize', cursor: 'pointer' }}>{tab}</button>)}
          </div>
          <select aria-label="Filter financial records by status" value={financeStatus} onChange={(event) => setFinanceStatus(event.target.value)} style={{ border: '1px solid #d0d8e0', borderRadius: 9, padding: '10px 12px', background: '#fff', color: '#364f69' }}>
            <option value="all">All statuses</option>
            {(financeTab === 'payments' ? ['paid', 'pending', 'unpaid', 'failed', 'refunded'] : ['pending', 'approved', 'rejected', 'completed']).map((status) => <option key={status} value={status}>{status}</option>)}
          </select>
        </div>
        <p className="panel-desc">{financeTab === 'payments' ? 'Amounts show this shop’s merchandise share, excluding shipping and tax.' : 'Refund amounts are estimated shares of the order refund for this shop.'}</p>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end', marginTop: 14 }}>
          <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>Search order<input type="search" value={financeSearch} onChange={(event) => setFinanceSearch(event.target.value)} placeholder="Order number" style={{ padding: 9, border: '1px solid #d0d8e0', borderRadius: 8 }} /></label>
          <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>From date<input type="date" value={financeFrom} onChange={(event) => setFinanceFrom(event.target.value)} style={{ padding: 9, border: '1px solid #d0d8e0', borderRadius: 8 }} /></label>
          <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>To date<input type="date" value={financeTo} onChange={(event) => setFinanceTo(event.target.value)} style={{ padding: 9, border: '1px solid #d0d8e0', borderRadius: 8 }} /></label>
        </div>
        {financeFrom && financeTo && financeFrom > financeTo && <p role="alert">The start date must be before the end date.</p>}
        {(() => {
          const records = financeTab === 'payments' ? (earnings.orders || []) : (earnings.refund_records || []);
          const visible = records.filter((record) => {
            const status = financeTab === 'payments' ? record.payment_status : record.status;
            const date = String(financeTab === 'payments' ? record.created_at : record.requested_at).slice(0, 10);
            return (financeStatus === 'all' || status === financeStatus) && String(record.order_no).toLowerCase().includes(financeSearch.trim().toLowerCase()) && (!financeFrom || date >= financeFrom) && (!financeTo || date <= financeTo);
          });
          if (!visible.length) return <p className="panel-desc" role="status" style={{ padding: '24px 0' }}>No {financeTab} match this filter.</p>;
          return <div style={{ overflowX: 'auto', marginTop: 16 }}><table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 700, textAlign: 'left' }}><thead><tr>{['Order', 'Customer name', 'Date', financeTab === 'payments' ? 'Method' : 'Reason', ...(financeTab === 'payments' ? ['Payment reference'] : []), 'Status', 'Seller amount'].map((heading) => <th key={heading} scope="col" style={{ padding: '10px 12px', borderBottom: '1px solid #e8e2d8', fontSize: 12 }}>{heading}</th>)}</tr></thead><tbody>{visible.map((record) => <tr key={financeTab === 'payments' ? record.order_no : record.id}>
            <td style={{ padding: 12, borderBottom: '1px solid #f0eade' }}><strong>{record.order_no}</strong></td>
            <td style={{ padding: 12, borderBottom: '1px solid #f0eade' }}>{record.customer_name || '—'}</td>
            <td style={{ padding: 12, borderBottom: '1px solid #f0eade' }}>{String(financeTab === 'payments' ? record.created_at : record.requested_at).slice(0, 10)}</td>
            <td style={{ padding: 12, borderBottom: '1px solid #f0eade' }}>{financeTab === 'payments' ? (record.method || '—').toUpperCase() : (record.reason || '—')}</td>
            {financeTab === 'payments' && <td style={{ padding: 12, borderBottom: '1px solid #f0eade', overflowWrap: 'anywhere' }}>{['gcash', 'maya'].includes(String(record.method || '').toLowerCase()) ? (record.reference || '—') : '—'}</td>}
            <td style={{ padding: 12, borderBottom: '1px solid #f0eade', textTransform: 'capitalize' }}>{financeTab === 'payments' ? record.payment_status : record.status}</td>
            <td style={{ padding: 12, borderBottom: '1px solid #f0eade' }}>{peso(financeTab === 'payments' ? record.sales : record.amount)}</td>
          </tr>)}</tbody></table></div>;
        })()}
      </section>}

      <section className="panel">
        <h2>Customer reviews</h2>
        {!report ? (
          <p className="panel-desc" role="status">{error || 'Loading reviews…'}</p>
        ) : reviews.length === 0 ? (
          <p className="panel-desc">No reviews have been posted for your products yet.</p>
        ) : (
          <div style={{ display: 'grid', gap: 14, marginTop: 16 }}>
            {reviews.map((review) => (
              <article
                key={review.id}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '64px minmax(0, 1fr)',
                  gap: 14,
                  padding: 14,
                  border: '1px solid #f0eade',
                  borderRadius: 12,
                  background: '#fff',
                }}
              >
                {review.product_image ? (
                  <img
                    src={review.product_image}
                    alt=""
                    style={{ width: 64, height: 64, borderRadius: 10, objectFit: 'cover', background: '#faf7ee' }}
                  />
                ) : (
                  <div aria-hidden="true" style={{ width: 64, height: 64, borderRadius: 10, background: '#faf7ee' }} />
                )}
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', gap: 12, flexWrap: 'wrap' }}>
                    <strong style={{ color: 'var(--slate-d)', fontSize: 14 }}>{review.product_name}</strong>
                    <span style={{ color: 'var(--orange)', whiteSpace: 'nowrap' }} aria-label={`${review.rating} out of 5 stars`}>
                      {'★'.repeat(Math.max(0, Math.min(5, Number(review.rating) || 0)))}
                    </span>
                  </div>
                  <p style={{ margin: '7px 0 12px', color: 'var(--slate)', fontSize: 13, lineHeight: 1.55, overflowWrap: 'anywhere' }}>
                    {review.comment}
                  </p>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', color: 'var(--muted)', fontSize: 12 }}>
                    {review.reviewer_photo ? (
                      <img src={review.reviewer_photo} alt="" style={{ width: 24, height: 24, borderRadius: '50%', objectFit: 'cover' }} />
                    ) : (
                      <span aria-hidden="true" style={{ width: 24, height: 24, borderRadius: '50%', background: 'var(--orange-l)', color: 'var(--orange-d)', display: 'grid', placeItems: 'center', fontWeight: 700 }}>
                        {String(review.reviewer || '?').charAt(0).toUpperCase()}
                      </span>
                    )}
                    <span>Reviewed by {review.reviewer}</span>
                    <span aria-hidden="true">·</span>
                    {review.seller_profile ? (
                      <img src={review.seller_profile} alt="" style={{ width: 24, height: 24, borderRadius: '50%', objectFit: 'cover' }} />
                    ) : null}
                    <span>Seller: {review.seller_name}</span>
                    <span aria-hidden="true">·</span>
                    <time dateTime={review.created_at}>{new Date(String(review.created_at).replace(' ', 'T') + 'Z').toLocaleDateString('en-PH')}</time>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </SellerShell>
  );
}
