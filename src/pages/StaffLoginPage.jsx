import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authApi } from '../api/auth';
import Toast from '../components/shared/Toast';
import Navbar from '../components/shared/Navbar';
import Footer from '../components/shared/Footer';
import mithiLogo from '../assets/shared/mithi-circlelogo.png';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function StaffLoginPage() {
  const navigate = useNavigate();
  const formRef = useRef(null);
  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const [submitted, setSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [toast, setToast] = useState({ message: '', type: 'info' });

  useEffect(() => {
    const form = formRef.current;
    const email = emailRef.current;
    const password = passwordRef.current;

    const validate = () => {
      const errors = {};
      if (email && !EMAIL_RE.test(email.value.trim())) errors.email = 'Enter a valid email address.';
      if (password && !password.value) errors.password = 'Enter your password.';
      return errors;
    };

    const applyErrors = (form, errors) => {
      Object.entries(errors).forEach(([key, message]) => {
        const input = form.querySelector(`[name="${key}"]`);
        const errorEl = form.querySelector(`#${key}-error`);
        if (input) {
          input.classList.toggle('auth-input-error', !!message);
          input.setAttribute('aria-invalid', message ? 'true' : 'false');
        }
        if (errorEl) {
          errorEl.textContent = message;
          errorEl.hidden = !message;
        }
      });
    };

    const render = (force = false) => {
      const errors = submitted || force ? validate() : {};
      applyErrors(form, errors);
      return errors;
    };

    const handleSubmit = async (e) => {
      e.preventDefault();
      setSubmitted(true);
      if (isSubmitting || Object.keys(render(true)).length > 0) return;

      setIsSubmitting(true);
      try {
        const response = await authApi.login(email.value.trim(), password.value);
        const role = String(response.user?.role || '').toLowerCase();

        // Allow staff (employee), marketing, or admin roles
        if (!['employee', 'marketing', 'admin'].includes(role)) {
          await authApi.logout();
          throw new Error('This account does not have staff access. Contact your administrator.');
        }

        // Store user info for staff portal
        try {
          localStorage.setItem('mithi_staff_user', JSON.stringify(response.user || {}));
        } catch { /* storage full */ }

        setToast({ message: `Welcome back, ${response.user?.first_name || 'Staff'}!`, type: 'success' });
        setTimeout(() => navigate('/staff/dashboard'), 500);
      } catch (error) {
        applyErrors(form, { email: error.message || 'We could not sign you in. Please try again.' });
      } finally {
        setIsSubmitting(false);
      }
    };

    const handleInput = () => {
      if (submitted) render();
    };

    form.addEventListener('submit', handleSubmit);
    form.addEventListener('input', handleInput);

    return () => {
      form.removeEventListener('submit', handleSubmit);
      form.removeEventListener('input', handleInput);
    };
  }, [submitted, navigate]);

  return (
    <>
      <Navbar />
      <Toast message={toast.message} type={toast.type} onClose={() => setToast({ message: '', type: 'info' })} />
      <main className="staff-login-page min-h-screen flex items-center justify-center p-4 bg-gray-50">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-lg p-8">
          <div className="text-center mb-8">
            <img src={mithiLogo} alt="Mithi" className="w-16 h-16 mx-auto mb-4" />
            <h1 className="text-2xl font-bold text-gray-900">Mithi Staff Portal</h1>
            <p className="text-gray-500 mt-1">Finance & Operations Access</p>
          </div>

          <form className="space-y-5" ref={formRef} noValidate>
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1">
                Email Address
              </label>
              <input
                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500 transition-colors"
                id="email"
                name="email"
                type="email"
                placeholder="staff@mithi.com"
                autoComplete="email"
                ref={emailRef}
              />
              <p className="auth-error text-red-500 text-sm mt-1" id="email-error" hidden></p>
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-1">
                Password
              </label>
              <div className="relative">
                <input
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500 transition-colors pr-12"
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter Password"
                  autoComplete="current-password"
                  ref={passwordRef}
                />
                <button
                  type="button"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  onClick={() => setShowPassword(v => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                >
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    {showPassword ? (
                      <>
                        <path d="M3 3l18 18M17.94 17.94A10.07 10.07 0 0 1 12 20c-4.83 0-8.9-3.14-9.94-7.94" />
                      </>
                    ) : (
                      <>
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                        <circle cx="12" cy="12" r="3" />
                      </>
                    )}
                  </svg>
                </button>
              </div>
              <p className="auth-error text-red-500 text-sm mt-1" id="password-error" hidden></p>
            </div>

            <button
              type="submit"
              className="w-full bg-orange-600 text-white py-2.5 px-4 rounded-lg font-medium hover:bg-orange-700 focus:ring-2 focus:ring-orange-500 focus:ring-offset-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Signing in…' : 'Sign In'}
            </button>

            <p className="text-center text-sm text-gray-500">
              Authorized personnel only. <a href="/seller/login" className="text-orange-600 hover:underline">Seller login</a> | <a href="/login" className="text-orange-600 hover:underline">Customer login</a>
            </p>
          </form>
        </div>
      </main>
      <Footer />
    </>
  );
}