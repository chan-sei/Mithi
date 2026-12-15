import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { financeApi } from '../api/auth';
import Navbar from '../components/shared/Navbar';
import Footer from '../components/shared/Footer';
import Toast from '../components/shared/Toast';
import mithiLogo from '../assets/shared/mithi-circlelogo.png';

const peso = n => '₱' + Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2 });

export default function StaffDashboardPage() {
  const navigate = useNavigate();
  const [stats, setStats] = useState({
    totalSales: 0,
    totalOrders: 0,
    pendingPayments: 0,
    totalRefunds: 0,
    recentOrders: [],
    recentPayments: [],
    recentRefunds: []
  });
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState({ message: '', type: 'info' });
  const [activeTab, setActiveTab] = useState('overview');

  // Verify staff access
  useEffect(() => {
    const staff = localStorage.getItem('mithi_staff_user');
    if (!staff) {
      navigate('/staff/login', { replace: true });
      return;
    }
    try {
      const user = JSON.parse(staff);
      if (!['employee', 'marketing', 'admin'].includes((user.role || '').toLowerCase())) {
        navigate('/staff/login', { replace: true });
      }
    } catch {
      navigate('/staff/login', { replace: true });
    }
  }, [navigate]);

  useEffect(() => {
    if (activeTab === 'overview') loadOverview();
    else if (activeTab === 'payments') loadPayments();
    else if (activeTab === 'refunds') loadRefunds();
  }, [activeTab]);

  async function loadOverview() {
    setLoading(true);
    try {
      const [salesRes, paymentsRes, refundsRes] = await Promise.all([
        financeApi.salesTrend(),
        financeApi.adminPayments('pending'),
        financeApi.adminRefunds()
      ]);

      const salesData = salesRes.data || {};
      const paymentsData = paymentsRes.data || [];
      const refundsData = refundsRes.data || [];

      setStats({
        totalSales: salesData.total_revenue || 0,
        totalOrders: salesData.total_orders || 0,
        pendingPayments: paymentsData.length,
        totalRefunds: refundsData.reduce((sum, r) => sum + Number(r.amount || 0), 0),
        recentOrders: salesData.recent_orders || [],
        recentPayments: paymentsData.slice(0, 5),
        recentRefunds: refundsData.slice(0, 5)
      });
    } catch (err) {
      setToast({ message: err.message || 'Failed to load dashboard', type: 'error' });
    } finally {
      setLoading(false);
    }
  }

  async function loadPayments() {
    setLoading(true);
    try {
      const res = await financeApi.adminPayments('');
      const payments = res.data || [];
      setStats(s => ({ ...s, recentPayments: payments }));
    } catch (err) {
      setToast({ message: err.message || 'Failed to load payments', type: 'error' });
    } finally {
      setLoading(false);
    }
  }

  async function loadRefunds() {
    setLoading(true);
    try {
      const res = await financeApi.adminRefunds();
      const refunds = res.data || [];
      setStats(s => ({ ...s, recentRefunds: refunds }));
    } catch (err) {
      setToast({ message: err.message || 'Failed to load refunds', type: 'error' });
    } finally {
      setLoading(false);
    }
  }

  async function verifyPayment(paymentId, status) {
    try {
      await financeApi.verifyPayment(paymentId, status);
      setToast({ message: `Payment ${status === 'paid' ? 'verified' : 'rejected'}`, type: 'success' });
      if (activeTab === 'payments') loadPayments();
      else loadOverview();
    } catch (err) {
      setToast({ message: err.message, type: 'error' });
    }
  }

  async function reviewRefund(refundId, action) {
    try {
      await financeApi.reviewRefund(refundId, action);
      setToast({ message: `Refund ${action === 'approve' ? 'approved' : 'rejected'}`, type: 'success' });
      if (activeTab === 'refunds') loadRefunds();
      else loadOverview();
    } catch (err) {
      setToast({ message: err.message, type: 'error' });
    }
  }

  function PaymentRow({ payment }) {
    return (
      <tr className="border-b border-gray-100 hover:bg-gray-50">
        <td className="px-4 py-3">{payment.order_no || `Order #${payment.order_id}`}</td>
        <td className="px-4 py-3">{peso(payment.amount)}</td>
        <td className="px-4 py-3 capitalize">{payment.method}</td>
        <td className="px-4 py-3">
          <span className={`px-2 py-1 text-xs rounded-full ${
            payment.status === 'paid' ? 'bg-green-100 text-green-700' :
            payment.status === 'pending' ? 'bg-yellow-100 text-yellow-700' :
            payment.status === 'failed' ? 'bg-red-100 text-red-700' :
            'bg-gray-100 text-gray-700'
          }`}>
            {payment.status}
          </span>
        </td>
        <td className="px-4 py-3">{payment.reference_no || '-'}</td>
        <td className="px-4 py-3 text-sm text-gray-500">{payment.created_at}</td>
        <td className="px-4 py-3">
          {payment.status === 'pending' && (
            <div className="flex gap-2">
              <button
                onClick={() => verifyPayment(payment.id, 'paid')}
                className="text-xs bg-green-600 text-white px-2 py-1 rounded hover:bg-green-700"
              >
                Verify
              </button>
              <button
                onClick={() => verifyPayment(payment.id, 'failed')}
                className="text-xs bg-red-600 text-white px-2 py-1 rounded hover:bg-red-700"
              >
                Reject
              </button>
            </div>
          )}
        </td>
      </tr>
    );
  }

  function RefundRow({ refund }) {
    return (
      <tr className="border-b border-gray-100 hover:bg-gray-50">
        <td className="px-4 py-3">{refund.order_no || `Order #${refund.order_id}`}</td>
        <td className="px-4 py-3">{peso(refund.amount)}</td>
        <td className="px-4 py-3">{refund.reason}</td>
        <td className="px-4 py-3">
          <span className={`px-2 py-1 text-xs rounded-full ${
            refund.status === 'approved' ? 'bg-green-100 text-green-700' :
            refund.status === 'completed' ? 'bg-blue-100 text-blue-700' :
            refund.status === 'rejected' ? 'bg-red-100 text-red-700' :
            'bg-yellow-100 text-yellow-700'
          }`}>
            {refund.status}
          </span>
        </td>
        <td className="px-4 py-3 text-sm text-gray-500">{refund.requested_at}</td>
        <td className="px-4 py-3">
          {refund.status === 'pending' && (
            <div className="flex gap-2">
              <button
                onClick={() => reviewRefund(refund.id, 'approve')}
                className="text-xs bg-green-600 text-white px-2 py-1 rounded hover:bg-green-700"
              >
                Approve
              </button>
              <button
                onClick={() => reviewRefund(refund.id, 'reject')}
                className="text-xs bg-red-600 text-white px-2 py-1 rounded hover:bg-red-700"
              >
                Reject
              </button>
            </div>
          )}
        </td>
      </tr>
    );
  }

  if (loading) {
    return (
      <>
        <Navbar />
        <main className="min-h-screen flex items-center justify-center">
          <div className="animate-spin rounded-full h-12 w-12 border-4 border-orange-500 border-t-transparent" />
        </main>
        <Footer />
      </>
    );
  }

  return (
    <>
      <Navbar />
      <Toast message={toast.message} type={toast.type} onClose={() => setToast({ message: '', type: 'info' })} />
      <main className="min-h-screen bg-gray-50">
        <header className="bg-white shadow-sm border-b border-gray-100">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex items-center justify-between h-16">
              <div className="flex items-center gap-3">
                <img src={mithiLogo} alt="Mithi" className="w-8 h-8" />
                <h1 className="text-xl font-bold text-gray-900">Staff Portal</h1>
                <span className="text-xs bg-orange-100 text-orange-700 px-2 py-1 rounded-full">Finance & Operations</span>
              </div>
              <button
                onClick={() => { localStorage.removeItem('mithi_staff_user'); navigate('/staff/login'); }}
                className="text-sm text-gray-500 hover:text-gray-700"
              >
                Sign Out
              </button>
            </div>
          </div>
        </header>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {/* Tab Navigation */}
          <div className="mb-6 border-b border-gray-200">
            <nav className="flex gap-8" aria-label="Staff portal sections">
              {[
                { id: 'overview', label: 'Overview', icon: '📊' },
                { id: 'payments', label: 'Payments', icon: '💳' },
                { id: 'refunds', label: 'Refunds', icon: '🔄' }
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 py-4 px-1 border-b-2 font-medium text-sm transition-colors ${
                    activeTab === tab.id
                      ? 'border-orange-500 text-orange-600'
                      : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                  }`}
                >
                  <span>{tab.icon}</span>
                  {tab.label}
                </button>
              ))}
            </nav>
          </div>

          {/* Overview Tab */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Stats Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {[
                  { label: 'Total Sales', value: peso(stats.totalSales), icon: '💰', color: 'bg-green-100 text-green-600' },
                  { label: 'Total Orders', value: stats.totalOrders.toLocaleString(), icon: '📦', color: 'bg-blue-100 text-blue-600' },
                  { label: 'Pending Payments', value: stats.pendingPayments, icon: '⏳', color: 'bg-yellow-100 text-yellow-600' },
                  { label: 'Total Refunds', value: peso(stats.totalRefunds), icon: '🔄', color: 'bg-red-100 text-red-600' }
                ].map((stat, i) => (
                  <div key={i} className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-gray-500">{stat.label}</p>
                        <p className="text-2xl font-bold text-gray-900 mt-1">{stat.value}</p>
                      </div>
                      <div className={`${stat.color} p-3 rounded-lg`}>{stat.icon}</div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Recent Payments */}
              <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
                <div className="p-4 border-b border-gray-100 flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-gray-900">Recent Pending Payments</h2>
                  <button onClick={() => setActiveTab('payments')} className="text-sm text-orange-600 hover:underline">View All</button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-gray-50">
                      <tr>
                        {['Order', 'Amount', 'Method', 'Status', 'Reference', 'Date', 'Action'].map(h => (
                          <th key={h} className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {stats.recentPayments.length === 0 ? (
                        <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-500">No pending payments</td></tr>
                      ) : (
                        stats.recentPayments.map(p => <PaymentRow key={p.id} payment={p} />)
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Recent Refunds */}
              <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
                <div className="p-4 border-b border-gray-100 flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-gray-900">Recent Refund Requests</h2>
                  <button onClick={() => setActiveTab('refunds')} className="text-sm text-orange-600 hover:underline">View All</button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-gray-50">
                      <tr>
                        {['Order', 'Amount', 'Reason', 'Status', 'Date', 'Action'].map(h => (
                          <th key={h} className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {stats.recentRefunds.length === 0 ? (
                        <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-500">No refund requests</td></tr>
                      ) : (
                        stats.recentRefunds.map(r => <RefundRow key={r.id} refund={r} />)
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Payments Tab */}
          {activeTab === 'payments' && (
            <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
              <div className="p-4 border-b border-gray-100">
                <h2 className="text-lg font-semibold text-gray-900">All Payments</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-gray-50">
                    <tr>
                      {['Order', 'Amount', 'Method', 'Status', 'Reference', 'Date', 'Action'].map(h => (
                        <th key={h} className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {stats.recentPayments.length === 0 ? (
                      <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-500">No payments found</td></tr>
                    ) : (
                      stats.recentPayments.map(p => <PaymentRow key={p.id} payment={p} />)
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Refunds Tab */}
          {activeTab === 'refunds' && (
            <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
              <div className="p-4 border-b border-gray-100">
                <h2 className="text-lg font-semibold text-gray-900">All Refund Requests</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-gray-50">
                    <tr>
                      {['Order', 'Amount', 'Reason', 'Status', 'Date', 'Action'].map(h => (
                        <th key={h} className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {stats.recentRefunds.length === 0 ? (
                      <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-500">No refund requests</td></tr>
                    ) : (
                      stats.recentRefunds.map(r => <RefundRow key={r.id} refund={r} />)
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}