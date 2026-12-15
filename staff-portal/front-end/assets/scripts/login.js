'use strict';

const form = document.getElementById('login-form');
const alertBox = document.getElementById('login-alert');
const submit = form.querySelector('button[type="submit"]');
const portal = form.dataset.portal;

async function request(route, options = {}) {
  const response = await fetch('api.php?route='+route, options);
  let data;
  try { data = await response.json(); }
  catch { throw new Error('Could not connect to the PHP service.'); }
  if (!response.ok) throw new Error(data.error || 'Please try again.');
  return data;
}

function showError(message) {
  alertBox.querySelector('.login-alert-text').textContent = message;
  alertBox.hidden = false;
}

form.addEventListener('input', () => { alertBox.hidden = true; });
form.addEventListener('submit', async event => {
  event.preventDefault();
  submit.disabled = true;
  alertBox.hidden = true;
  try {
    const session = await request('session');
    const credentials = new FormData(form);
    credentials.set('portal', portal);
    const result = await request('login', {
      method: 'POST',
      headers: {'X-CSRF-Token': session.token},
      body: credentials
    });
    location.replace(result.landing);
  } catch (error) {
    showError(error.message);
    submit.disabled = false;
  }
});

request('session').then(session => {
  if (session.landing === portal+'.php') location.replace(session.landing);
}).catch(error => showError(error.message));

const passwordInput = document.getElementById('password');
const togglePassword = document.getElementById('togglePassword');
togglePassword.addEventListener('click', () => {
  const reveal = passwordInput.type === 'password';
  passwordInput.type = reveal ? 'text' : 'password';
  togglePassword.setAttribute('aria-label', reveal ? 'Hide password' : 'Show password');
  togglePassword.setAttribute('title', reveal ? 'Hide password' : 'Show password');
  togglePassword.setAttribute('aria-pressed', String(reveal));
  togglePassword.innerHTML = reveal
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a15 15 0 0 1-3.1 3.8M6.2 6.2C3.5 8 2 12 2 12s3.5 7 10 7a10 10 0 0 0 4-.8"></path></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"></path><circle cx="12" cy="12" r="3"></circle></svg>';
  passwordInput.focus();
});
