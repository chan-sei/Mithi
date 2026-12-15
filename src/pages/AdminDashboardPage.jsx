import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { financeApi } from '../api/auth';
import Navbar from '../components/shared/Navbar';
import Footer from '../components/shared/Footer';
import Toast from '../components/shared/Toast';
import mithiLogo from '../assets/shared/mithi-circlelogo.png';

const peso = n => '₱' + Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2 });

export default function AdminDashboardPage() {
  const navigate = useNavigate();
  const [stats, setStats] = useState({
    totalRevenue: 0,
    totalOrders: 0,
    totalUsers: 0,
    totalSellers: 0,
    pendingSellers: 0,
    totalProducts: 0,
    recentOrders: [],
    recentUsers: []
  });
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState({ message: '', type: 'info' });
  const [activeTab, setActiveTab] = useState('overview');

  // Verify admin access
  useEffect(() => {
    const admin = localStorage.getItem('mithi_admin_user');
    if (!admin) {
      navigate('/admin/login', { replace: true });
      return;
    }
    try {
      const user = JSON.parse(admin);
      if ((user.role || '').toLowerCase() !== 'admin') {
        navigate('/admin/login', { replace: true });
      }
    } catch {
      navigate('/admin/login', { replace: true });
    }
  }, [navigate]);

  useEffect(() => {
    loadOverview();
  }, []);

  async function loadOverview() {
    setLoading(true);
    try {
      const [financeRes, usersRes, sellersRes, productsRes] = await Promise.all([
        financeApi.adminSummary(),
        fetch('/api/mithi.php?action=admin_user_count', { credentials: 'include' }).then(r => r.json()),
        fetch('/api/mithi.php?action=admin_seller_count', { credentials: 'include' }).then(r => r.json()),
        fetch('/api/mithi.php?action=admin_product_count', { credentials: 'include' }).then(r => r.json())
      ]);

      const finance = financeRes.data || {};
      setStats({
        totalRevenue: finance.total_revenue || 0,
        totalOrders: finance.total_orders || 0,
        totalUsers: usersRes.data?.count || 0,
        totalSellers: sellersRes.data?.total || 0,
        pendingSellers: sellersRes.data?.pending || 0,
        totalProducts: productsRes.data?.count || 0,
        recentOrders: finance.recent_orders || [],
        recentUsers: usersRes.data?.recent || []
      });
    } catch (err) {
      setToast({ message: err.message || 'Failed to load dashboard', type: 'error' });
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <>
        <Navbar />
        <main className="min-h-screen flex items-center justify-center">
          <div className="animate-spin rounded-full h-12 w-12 border-4 border-red-500 border-t-transparent" />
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
                <h1 className="text-xl font-bold text-gray-900">Admin Portal</h1>
                <span className="text-xs bg-red-100 text-red-700 px-2 py-1 rounded-full">Administrator</span>
              </div>
              <button
                onClick={() => { localStorage.removeItem('mithi_admin_user'); navigate('/admin/login'); }}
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
            <nav className="flex gap-8" aria-label="Admin portal sections">
              {[
                { id: 'overview', label: 'Overview', icon: '📊' },
                { id: 'finance', label: 'Finance', icon: '💰' },
                { id: 'users', label: 'Users', icon: '👥' },
                { id: 'sellers', label: 'Sellers', icon: '🏪' },
                { id: 'products', label: 'Products', icon: '📦' },
                { id: 'settings', label: 'Settings', icon: '⚙️' }
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 py-4 px-1 border-b-2 font-medium text-sm transition-colors ${
                    activeTab === tab.id
                      ? 'border-red-500 text-red-600'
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
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {[
                  { label: 'Total Revenue', value: peso(stats.totalRevenue), icon: '💰', color: 'bg-green-100 text-green-600' },
                  { label: 'Total Orders', value: stats.totalOrders.toLocaleString(), icon: '📦', color: 'bg-blue-100 text-blue-600' },
                  { label: 'Total Users', value: stats.totalUsers.toLocaleString(), icon: '👥', color: 'bg-purple-100 text-purple-600' },
                  { label: 'Active Sellers', value: stats.totalSellers.toLocaleString(), icon: '🏪', color: 'bg-orange-100 text-orange-600' },
                  { label: 'Pending Sellers', value: stats.pendingSellers, icon: '⏳', color: 'bg-yellow-100 text-yellow-600' },
                  { label: 'Total Products', value: stats.totalProducts.toLocaleString(), icon: '📦', color: 'bg-pink-100 text-pink-600' }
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

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Recent Orders */}
                <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
                  <div className="p-4 border-b border-gray-100">
                    <h2 className="text-lg font-semibold text-gray-900">Recent Orders</h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead className="bg-gray-50">
                        <tr>
                          {['Order #', 'Customer', 'Total', 'Status', 'Payment', 'Date'].map(h => (
                            <th key={h} className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {stats.recentOrders.length === 0 ? (
                          <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-500">No recent orders</td></tr>
                        ) : (
                          stats.recentOrders.slice(0, 10).map(o => (
                            <tr key={o.id} className="hover:bg-gray-50">
                              <td className="px-4 py-3 font-mono text-sm">{o.order_no}</td>
                              <td className="px-4 py-3">{o.customer_name || 'Guest'}</td>
                              <td className="px-4 py-3 font-medium">{peso(o.total)}</td>
                              <td className="px-4 py-3">
                                <span className={`px-2 py-1 text-xs rounded-full ${
                                  o.status === 'delivered' ? 'bg-green-100 text-green-700' :
                                  o.status === 'shipped' ? 'bg-blue-100 text-blue-700' :
                                  o.status === 'processing' ? 'bg-yellow-100 text-yellow-700' :
                                  'bg-gray-100 text-gray-700'
                                }`}>{o.status}</span>
                              </td>
                              <td className="px-4 py-3 capitalize">{o.payment_status}</td>
                              <td className="px-4 py-3 text-sm text-gray-500">{o.created_at}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Recent Users */}
                <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
                  <div className="p-4 border-b border-gray-100">
                    <h2 className="text-lg font-semibold text-gray-900">Recent Users</h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead className="bg-gray-50">
                        <tr>
                          {['Name', 'Email', 'Role', 'Status', 'Joined'].map(h => (
                            <th key={h} className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {stats.recentUsers.length === 0 ? (
                          <tr><td colSpan={5} className="px-4 py-8 text-center text-gray-500">No recent users</td></tr>
                        ) : (
                          stats.recentUsers.slice(0, 10).map(u => (
                            <tr key={u.id} className="hover:bg-gray-50">
                              <td className="px-4 py-3">{u.first_name} {u.last_name}</td>
                              <td className="px-4 py-3">{u.email}</td>
                              <td className="px-4 py-3 capitalize">{u.role}</td>
                              <td className="px-4 py-3">
                                <span className={`px-2 py-1 text-xs rounded-full ${
                                  u.status === 'active' ? 'bg-green-100 text-green-700' :
                                  'bg-red-100 text-red-700'
                                }`}>{u.status}</span>
                              </td>
                              <td className="px-4 py-3 text-sm text-gray-500">{u.created_at}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Other tabs - placeholder */}
          {activeTab !== 'overview' && (
            <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-8 text-center">
              <div className="text-6xl mb-4">🚧</div>
              <h2 className="text-xl font-semibold text-gray-900 mb-2">
                {activeTab === 'finance' && 'Finance Management'}
                {activeTab === 'users' && 'User Management'}
                {activeTab === 'sellers' && 'Seller Management'}
                {activeTab === 'products' && 'Product Management'}
                {activeTab === 'settings' && 'System Settings'}
              </h2>
              <p className="text-gray-500">This section is under development. Full admin features coming soon.</p>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}