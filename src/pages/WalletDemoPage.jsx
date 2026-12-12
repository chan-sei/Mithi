import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Navbar from '../components/shared/Navbar';
import Footer from '../components/shared/Footer';
import { walletDemoApi } from '../api/auth';

const money = (n) => '₱' + Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2 });
const button = { border: 0, borderRadius: 999, padding: '12px 18px', background: '#28764a', color: 'white', fontWeight: 700, cursor: 'pointer' };

export default function WalletDemoPage() {
  const { orderId } = useParams();
  const [payment, setPayment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let active = true;
    walletDemoApi.get(orderId).then((res) => {
      if (!res.success || !res.data?.attempt) throw new Error(res.message || 'Demo payment not found.');
      if (active) setPayment(res.data);
    }).catch((err) => { if (active) setError(err.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [orderId]);
  async function act(action) {
    setLoading(true);
    setError('');
    try {
      const res = await walletDemoApi.act(orderId, action, payment.attempt.id);
      if (!res.success) throw new Error(res.message || 'Unable to update payment.');
      setPayment(res.data);
      setReceipt(false);
    } catch (err) { setError(err.message || 'Unable to update payment.'); }
    finally { setLoading(false); }
  }
  const status = payment?.attempt?.status;
  const provider = payment?.method === 'maya' ? 'Maya' : 'GCash';
  return <><Navbar /><main style={{ maxWidth: 540, margin: '40px auto', padding: '0 16px 48px' }}>
    <section style={{ background: '#fff', border: '1px solid #dcecdf', borderRadius: 22, padding: 'clamp(20px, 5vw, 36px)' }}>
      <h1 style={{ color: '#204f32', fontSize: 26 }}>{receipt ? 'Payment Successful' : `${provider} Payment`}</h1>
      {loading && <p role="status">Loading payment…</p>}
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {payment && <>
        {status === 'pending' && <p style={{ color: '#86600b', fontWeight: 700 }}>● Pending · Simulated payment</p>}
        {status === 'paid' && <div style={{ color: '#237a47' }}><h2>✓ Payment Verified!</h2><p>Your {provider} payment of {money(payment.amount)} has been confirmed.</p></div>}
        {status === 'failed' && <div style={{ color: '#b42318' }}><h2>✕ Payment Failed</h2><p>Your payment was not verified. No money has been deducted.</p></div>}
        <dl style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '10px 18px', overflowWrap: 'anywhere' }}>
          <dt>Order number</dt><dd>{payment.order_no}</dd><dt>Payment method</dt><dd>{provider}</dd>
          <dt>{receipt ? 'Amount paid' : 'Total amount'}</dt><dd>{money(payment.amount)}</dd>
          <dt>Payment reference</dt><dd>{payment.attempt.reference_no}</dd>
          <dt>Payment status</dt><dd>{status === 'paid' ? 'Verified' : status}</dd>
          {status === 'paid' && <><dt>Transaction date and time</dt><dd>{payment.attempt.resolved_at}</dd></>}
        </dl>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 24 }}>
          {status === 'pending' && <><button type="button" disabled={loading} style={button} onClick={() => act('success')}>Successful Verification</button><button type="button" disabled={loading} style={{ ...button, background: '#b42318' }} onClick={() => act('fail')}>Failed Payment</button></>}
          {status === 'failed' && <button type="button" disabled={loading} style={button} onClick={() => act('retry')}>Try Again</button>}
          {status === 'paid' && !receipt && <button type="button" style={button} onClick={() => setReceipt(true)}>View Payment Receipt</button>}
          {status === 'paid' && receipt && <button type="button" style={button} onClick={async () => { try { await navigator.clipboard.writeText(payment.attempt.reference_no); setCopied(true); } catch { setError('Could not copy the reference.'); } }}>{copied ? 'Copied' : 'Copy Payment Reference'}</button>}
          <Link to="/purchase-history" style={{ ...button, textDecoration: 'none', background: '#e7f4ea', color: '#205d39' }}>Back to Order</Link>
        </div>
      </>}
    </section></main><Footer /></>;
}
