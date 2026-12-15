'use strict';

const portalPage = location.pathname.split('/').pop();
const portalLogin = portalPage.replace('.php', '-login.php');

const $ = id => document.getElementById(id);
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[char]);
const human = value => String(value ?? '').replaceAll('_', ' ').replace(/^./, first => first.toUpperCase());
const currency = new Intl.NumberFormat('en-PH', {style: 'currency', currency: 'PHP'});
const pageSize = 10;
const state = {session: null, portal: null, module: null, rows: [], options: {}, page: 0, request: 0};
const caseColumns = ['case_no', 'order_no', 'product_name', 'request_type', 'payment_method', 'refund_amount', 'status'];
const caseViews = {
  disputes: { includes: row => row.complaint !== null || row.status === 'requested' },
  'refund-approval': { includes: row => Boolean(Number(row.escalated)) },
  'refund-processing': { includes: row => ['approved', 'refunded'].includes(row.status) },
  'refund-automation-logs': { includes: row => row.automation_result !== null }
};
const isCaseModule = key => Object.hasOwn(caseViews, key);
const caseNumber = id => 'M10-'+String(id).padStart(4, '0');
const caseStatus = row => row.workflow_status || row.status;
const modules = {
  disputes: caseColumns,
  'refund-approval': caseColumns,
  'refund-processing': ['case_no', 'order_no', 'customer', 'product_name', 'payment_method', 'refund_amount', 'approval_source', 'status'],
  'marketplace-refunds': ['order_no', 'customer_name', 'amount', 'reason', 'status', 'requested_at'],
  'refund-automation': ['name', 'parent', 'effective_profile'],
  'refund-automation-logs': ['case_no', 'product_name', 'category_name', 'refund_amount', 'automation_result', 'status'],
  'staff-accounts': ['first_name', 'last_name', 'email', 'role', 'status'],
  announcements: ['title', 'author', 'audience', 'status', 'created_at'],
  notifications: ['title', 'kind', 'status', 'created_at'],
  tickets: ['subject', 'contact', 'status', 'created_at'],
  payments: ['order_no', 'method', 'amount', 'reference', 'status', 'order_status', 'created_at'],
  commissions: ['order_no', 'store', 'total', 'amount', 'recorded_at'],
  earnings: ['order_no', 'store', 'total', 'refunds', 'commission', 'balance'],
  vouchers: ['code', 'type', 'value', 'used_count', 'status', 'ends_at'],
  promotions: ['name', 'starts_at', 'ends_at', 'status'],
  reviews: ['product', 'source_reference', 'reason', 'status', 'created_at'],
  transactions: ['order_no', 'customer', 'total', 'status', 'payment_method', 'payment_status', 'created_at'],
  'financial-reports': ['period', 'captured', 'refunds', 'commission', 'net_captures'],
  'seller-approvals': ['name', 'owner', 'region', 'status', 'created_at'],
  'seller-accounts': ['name', 'email', 'status', 'created_at'],
  storefronts: ['name', 'owner', 'region', 'status', 'owner_status'],
  categories: ['name', 'slug', 'status'],
  subcategories: ['name', 'parent', 'slug', 'status'],
  brands: ['name', 'description', 'status']
};
for (const [source, aliases] of Object.entries({
  tickets: ['complaints', 'inquiries'], promotions: ['campaigns', 'flash-sales'],
  reviews: ['reported-reviews', 'inappropriate-content'], transactions: ['checkout'], brands: ['attributes', 'tags']
})) {
  for (const alias of aliases) modules[alias] = modules[source];
}

const labels = {
  order_no: 'Order', method: 'Paid by', payment_method: 'Paid by', created_at: 'Created', recorded_at: 'Recorded', starts_at: 'Starts', ends_at: 'Ends',
  source_reference: 'Review reference', used_count: 'Uses', balance: 'Order balance', captured: 'Captured',
  net_captures: 'Captures after refunds', min_subtotal: 'Minimum subtotal', owner_status: 'Seller status',
  commission: 'Commission', period: 'Month', code: 'Voucher code', excerpt: 'Review excerpt', is_active: 'Availability',
  case_no: 'Case', product_name: 'Product', request_type: 'Type', requested_at: 'Requested at', external_reference: 'Completed payout reference',
  order_total: 'Order total', order_payment_status: 'Order payment status', captured_amount: 'Recorded paid amount',
  previous_refund_amount: 'Previously refunded', reserved_refund_amount: 'Reserved for other payouts', approved_refund_amount: 'Approved refund',
  effective_profile: 'Applied profile', profile: 'Category profile', automation_result: 'Original decision',
  automation_reason: 'Decision reason', category_name: 'Product category', approval_source: 'Approval source',
  automatic_limit: 'Automatic approval limit (PHP)', support_limit: 'Customer Support limit (PHP)',
  recent_request_limit: 'Prior requests allowed in 30 days', refundable_item_value: 'Paid item value',
  payout_attempt_reference: 'Payout attempt reference'
};
const amounts = new Set(['amount', 'total', 'refunds', 'commission', 'balance', 'captured', 'net_captures', 'min_subtotal',
  'refund_amount', 'payment_amount', 'order_total', 'captured_amount', 'previous_refund_amount', 'approved_refund_amount',
  'reserved_refund_amount', 'automatic_limit', 'support_limit', 'refundable_item_value']);
const dates = new Set(['created_at', 'recorded_at', 'starts_at', 'ends_at', 'requested_at']);
const statuses = new Set(['status', 'payment_status', 'owner_status', 'order_payment_status']);
const paymentMethodLabels = new Map([
  ['cod', 'Cash on Delivery(COD)'],
  ['gcash', 'GCash'],
  ['maya', 'Maya'],
  ['card', 'Credit/Debit'],
]);
const creation = {
  announcements: 'Publish announcement', tickets: 'New ticket', complaints: 'Log complaint', inquiries: 'Log inquiry',
  'refund-automation': 'Edit automation policy',
  vouchers: 'Create voucher', promotions: 'New promotion', campaigns: 'New campaign',
  'flash-sales': 'New flash sale', reviews: 'Log review report', categories: 'Add category', subcategories: 'Add subcategory',
  brands: 'Add brand', attributes: 'Add attribute', tags: 'Add product tag', 'staff-accounts': 'Create staff account'
};
const iconPaths = {
  home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/>',
  inbox: '<path d="M4 4h16l2 10v5H2v-5zM2 14h6l2 2h4l2-2h6"/>',
  file: '<path d="M6 3h8l4 4v14H6zM14 3v5h4m-9 4h6m-6 4h6"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="m4 6 14-3v3m3 5h-6v4h6m-4-2h.01"/>',
  chart: '<path d="M4 3v17h17m-13-4v-4m5 4V8m5 8V5"/>',
  ticket: '<path d="M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4zm11 0v2m0 3v2m0 3v2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  flag: '<path d="M5 21V4c5-4 9 4 14 0v10c-5 4-9-4-14 0"/>',
  store: '<path d="M3 9h18l-2-5H5zm1 0v11h16V9m-11 11v-6h6v6m-8-8c2 0 2-3 2-3m6 0s0 3 2 3"/>',
  people: '<circle cx="10" cy="8" r="3"/><path d="M3 20v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2m0-15a3 3 0 0 1 0 6m2 2a4 4 0 0 1 3 4v3"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  next: '<path d="m9 18 6-6-6-6"/>',
  prev: '<path d="m15 18-6-6 6-6"/>',
  copy: '<rect x="4" y="8" width="12" height="12" rx="3"/><path d="M8 8V7a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-1"/>',
  expand: '<path d="M14 5h5v5m0-5-5 5m-4 9H5v-5m0 5 5-5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  refresh: '<path d="M20 7v5h-5m5 0a8 8 0 1 0-2 6"/>'
};
function icon(name, css = '') {
  return '<svg class="icon '+css+'" viewBox="0 0 24 24" aria-hidden="true">'+iconPaths[name]+'</svg>';
}

async function api(route, params = {}, data) {
  const query = new URLSearchParams({route, ...params});
  const options = data ? {method: 'POST', body: data, headers: {'X-CSRF-Token': state.session.token}} : {};
  const response = await fetch('api.php?'+query, options);
  if (response.status === 401) location.replace(portalLogin);
  let body;
  try { body = await response.json(); }
  catch { throw new Error('The server could not return portal data.'); }
  if (!response.ok) throw new Error(body.error || 'Please try again.');
  return body;
}

function setOverview() {
  const {user} = state.session;
  const {title, roles, modules: access, landing} = state.portal;
  const administrator = landing === 'administrator.php';
  $('profileName').textContent = user.name;
  $('profileRole').textContent = title;
  $('workspaceRole').textContent = title;
  $('avatar').textContent = user.name.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join('').toUpperCase();
  $('welcome').textContent = 'Welcome, '+user.name.trim().split(/\s+/)[0];
  $('overviewDescription').textContent = administrator
    ? 'Review transactions, decide refund requests, and manage staff accounts.'
    : 'Stay up to date and open the tools available to your role.';
  const navLink = (name, key, symbol) =>
    '<a class="nav-link" href="#'+key+'">'+icon(symbol)+escapeHtml(name)+'</a>';
  $('portalNav').innerHTML = navLink('Overview', 'overview', 'home') + access.map(item =>
    navLink(item.name, item.key, item.icon)).join('');
  $('moduleCards').innerHTML = access.map(item =>
    '<a class="module-card" href="#'+item.key+'"><span class="card-icon">'+icon(item.icon)+'</span><span><strong>'+
    escapeHtml(item.name)+'</strong><small>'+escapeHtml(item.description)+'</small></span>'+icon('arrow')+'</a>'
  ).join('');
  $('roleRows').innerHTML = roles.map(role =>
    '<tr><td>'+escapeHtml(role.name)+'</td><td>'+escapeHtml(role.features)+'</td></tr>').join('');
}

function showMenu(open) {
  $('menuToggle').setAttribute('aria-expanded', String(open));
  $('portalNav').classList.toggle('is-open', open);
}

function navigate() {
  const key = location.hash.slice(1);
  state.module = state.portal.modules.find(item => item.key === key) || null;
  showMenu(false);
  if ($('dialog').open) $('dialog').close();
  $('overview').hidden = Boolean(state.module);
  $('moduleView').hidden = !state.module;
  $('breadcrumbCurrent').textContent = state.module?.name || 'Overview';
  $('portalNav').querySelectorAll('a').forEach(link => {
    if (link.getAttribute('href') === '#'+(state.module?.key || 'overview')) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  if (!state.module) {
    state.request++;
    return;
  }

  const {name, description} = state.module;
  $('moduleTitle').textContent = name;
  $('moduleDescription').textContent = description;
  $('search').value = '';
  $('filter').value = '';
  $('filter').hidden = true;
  $('staffRoleFilter').value = '';
  $('staffRoleFilter').hidden = true;
  state.page = 0;
  state.rows = [];
  state.options = {};
  $('createRecord').hidden = true;
  $('export').hidden = key !== 'financial-reports' && !isCaseModule(key);
  $('export').disabled = true;
  loadRecords();
}

async function moduleRecords(key) {
  if (isCaseModule(key)) {
    const {cases} = await api('overview');
    const queue = cases.filter(caseViews[key].includes);
    if (key === 'disputes' && state.session.user.role === 'support') {
      const priority = row => ['requested', 'under_review', 'disputed'].includes(row.workflow_status)
        ? (Number(row.refund_priority) ? 2 : 1) : 0;
      queue.sort((first, second) => priority(second) - priority(first));
    }
    const rows = queue.map(row => ({
      ...row, case_no: caseNumber(row.id), request_type: row.kind, status: caseStatus(row)
    }));
    return {rows, options: {}};
  }
  if (key === 'staff-accounts') {
    const {staff, roles, staffRoles} = await api('staff');
    const rows = staff.map(({name, ...row}) => {
      const [first, ...last] = name.trim().split(/\s+/);
      return {...row, first_name: first, last_name: last.join(' ')};
    });
    return {rows, options: {roles, staffRoles}};
  }
  return api('portal-list', {module: key});
}

async function loadRecords() {
  const request = ++state.request;
  const key = state.module.key;
  $('refresh').disabled = true;
  $('createRecord').disabled = true;
  $('recordStatus').textContent = 'Loading records…';
  renderRecords();
  try {
    const result = await moduleRecords(key);
    if (request !== state.request) return;
    state.rows = result.rows;
    state.options = result.options;
    $('recordStatus').textContent = key === 'refund-automation'
      ? 'Automatic approval '+(Number(state.options.settings.is_enabled) ? 'enabled' : 'disabled')+
        ' · '+currency.format(state.options.settings.automatic_limit)+' automatic approval limit'
      : '';
    const filterValue = $('filter').value;
    const values = [...new Set(state.rows.map(row => row.status).filter(Boolean))].sort();
    $('filter').innerHTML = '<option value="">All statuses</option>'+values.map(value =>
      '<option value="'+escapeHtml(value)+'">'+escapeHtml(human(value))+'</option>').join('');
    $('filter').hidden = values.length === 0;
    $('filter').value = values.includes(filterValue) ? filterValue : '';
    if (key === 'staff-accounts') {
      const roleFilter = $('staffRoleFilter');
      const selectedRole = roleFilter.value;
      roleFilter.innerHTML = '<option value="">All staff</option><option value="all-employees">All employees</option>'+
        Object.entries(state.options.staffRoles).map(([role, name]) =>
          '<option value="'+escapeHtml(role)+'">'+escapeHtml(name)+'</option>').join('');
      roleFilter.value = selectedRole;
      roleFilter.hidden = false;
    }
    $('export').disabled = state.rows.length === 0;
    const canCreate = creation[key] && (key !== 'announcements' || state.session.user.role === 'admin');
    $('createRecord').textContent = creation[key] || '';
    $('createRecord').hidden = !canCreate;
    $('createRecord').disabled = Boolean((key === 'commissions' && !state.options.orders?.length) ||
      (key === 'subcategories' && !state.options.parents.length) || (key === 'reviews' && !state.options.products.length));
    if (canCreate && $('createRecord').disabled) {
      $('recordStatus').textContent = {
        commissions: 'Record commissions when delivered, paid orders are available.',
        subcategories: 'Create a top-level category before adding a subcategory.',
        reviews: 'Review reports require a product in the catalog.'
      }[key];
    }
    renderRecords();
  } catch (error) {
    if (request === state.request) $('recordStatus').textContent = error.message;
  } finally {
    if (request === state.request) $('refresh').disabled = false;
  }
}

function audience(value) {
  return value === 'all' ? 'All staff' : state.options.audiences?.[value] || state.portal.roles.find(role => role.key === value)?.name || human(value);
}
function display(key, row) {
  const value = row[key];
  if (key === 'payment_method' || key === 'method') {
    const methodKey = typeof value === 'string' ? value.trim().toLowerCase() : null;
    return paymentMethodLabels.get(methodKey) ?? paymentMethodLabels.get('cod');
  }
  if (value === null || value === undefined || value === '') return '—';
  if (key === 'status' || key === 'automation_result') {
    const statusLabels = {auto_approved:'Automatically approved',processing:'Payout processing',failed:'Failed',
      pending_admin_approval:'Pending Administrator approval',admin_review:'Administrator review required',
      support_review:'Customer Support review'};
    return statusLabels[value] || human(value);
  }
  if (amounts.has(key)) return currency.format(value);
  if (key === 'value') return row.type === 'percent' ? Number(value)+'%' : currency.format(value);
  if (key === 'audience') return audience(value);
  if (['profile', 'effective_profile'].includes(key)) return state.options.profiles?.[value] || human(value);
  if (key === 'approval_source') return human(value);
  if (key === 'role') return state.options.staffRoles?.[value] || human(value);
  if (dates.has(key)) return String(value).slice(0, 16).replace('T', ' ');
  if (statuses.has(key) || ['type','reason','kind','request_type'].includes(key)) {
    const known = {percent: 'Percentage', fixed: 'Fixed amount'};
    return known[value] || human(value).replaceAll('-', ' ');
  }
  return String(value);
}
function filteredRows() {
  const term = $('search').value.trim().toLowerCase();
  const status = $('filter').value;
  const role = $('staffRoleFilter').value;
  return state.rows.filter(row => (!status || row.status === status) &&
    (!role || (role === 'all-employees' ? Object.hasOwn(state.options.roles, row.role) : row.role === role)) &&
    (!term || Object.keys(row).some(key => display(key,row).toLowerCase().includes(term))));
}
function recordLabel(field) {
  if (state.module.key === 'refund-automation' && field === 'parent') return 'Category';
  return labels[field] || human(field);
}

function renderRecords() {
  const columns = modules[state.module.key];
  const rows = filteredRows();
  state.page = Math.min(state.page, Math.max(0, Math.ceil(rows.length / pageSize) - 1));
  const offset = state.page * pageSize;
  $('recordColumns').innerHTML = columns.map(key => '<th scope="col">'+recordLabel(key)+'</th>').join('')+
    '<th scope="col"><span class="sr-only">Record details</span></th>';
  $('recordRows').innerHTML = rows.slice(offset, offset+pageSize).map((row, index) =>
    '<tr>'+columns.map((key, i) => {
      const value = escapeHtml(display(key,row));
      return '<td class="'+(i === 0 ? 'record-title' : '')+'">'+(statuses.has(key)
        ? '<span class="badge" data-state="'+escapeHtml(row[key])+'">'+value+'</span>' : value)+'</td>';
    }).join('')+'<td class="record-actions"><button class="button" type="button" data-record="'+(offset+index)+'">View</button></td></tr>'
  ).join('') || '<tr><td class="empty" colspan="'+(columns.length+1)+'">'+
    (state.rows.length ? 'No matching records.' : 'No records to display.')+'</td></tr>';
  $('recordCount').textContent = rows.length ? (offset+1)+'–'+Math.min(offset+pageSize, rows.length)+' of '+rows.length : '0 records';
  $('prev').disabled = state.page === 0;
  $('next').disabled = offset+pageSize >= rows.length;
}

function openDialog(title, content, wide = false) {
  $('dialogTitle').textContent = title;
  $('dialogBody').innerHTML = content;
  $('dialogError').textContent = '';
  $('dialog').classList.toggle('wide', wide);
  if (!$('dialog').open) $('dialog').showModal();
}

const text = (name, max, optional = false, type = 'text') => ({name, max, optional, type});
const area = (name, max = 4000, optional = false) => text(name, max, optional, 'textarea');
const select = (name, choices) => ({name, choices});
const enabled = {...select('enabled', {'1': 'Enabled', '0': 'Disabled'}), initial: '1'};
const number = (name, initial, integer = false, optional = false) => ({
  name, type: 'number', min: integer ? 1 : 0, step: integer ? 1 : .01, initial, optional
});
const localTime = name => ({name, type: 'datetime-local'});
const optionList = records => Object.fromEntries(records.map(record => [record.id, record.name]));
const eventFields = [text('name',150),area('description'),localTime('starts_at'),localTime('ends_at'),enabled];
const categoryFields = [text('name',100),text('slug',120),area('description',500,true),enabled];
const termFields = [text('name',100),area('description',500,true),enabled];
const ticketFields = [text('subject',180),text('contact',190),area('message')];
const staffPassword = text('password', 200, false, 'password');
const caseActionLabels = {
  approve: 'Approve request', reject: 'Reject request', record: 'Record completed refund',
  override: 'Overturn automatic approval', 'start-payout': 'Start payout', 'fail-payout': 'Record confirmed payout failure',
  'support-note': 'Add support response', escalate: 'Escalate to administrator'
};
const ticketUpdate = [select('status', {open:'Open',in_progress:'In progress',resolved:'Resolved'}),area('resolution',4000,true)];
const reportUpdate = [select('status', {reported:'Reported',removal_requested:'Request removal',dismissed:'Dismissed',removed:'Confirm removal at source'}),area('decision',4000,true)];
const fieldTitles = {enabled:'Availability', contact:'Customer name or email', usage_limit:'Usage limit (optional)',
  product_id:'Product', order_id:'Order', parent_id:'Parent category',
  source_reference:'Review ID or URL', note:'Reconciliation note', slug:'URL slug', decision:'Decision notes',
  is_enabled:'Automatic approval', external_reference:'Confirmed transfer reference',
  starts_at:'Starts (marketplace local time)', ends_at:'Ends (marketplace local time)'};

function createFields(key) {
  switch (key) {
    case 'refund-automation': return [
      select('is_enabled', {'0': 'Disabled', '1': 'Enabled'}),
      number('automatic_limit'), number('support_limit'), number('recent_request_limit', 2, true),
      {name: 'eligible_reasons', checkboxes: state.options.reasons}
    ];
    case 'staff-accounts': return [text('first_name', 60), text('last_name', 60), text('email', 190, false, 'email'),
      select('role', state.options.roles), staffPassword];
    case 'announcements': return [text('title',180),select('audience',{all:'All staff', ...state.options.audiences}),area('message')];
    case 'tickets': case 'complaints': case 'inquiries': return ticketFields;
    case 'commissions': return [select('order_id',optionList(state.options.orders)),number('amount'),area('note',500)];
    case 'vouchers': return [text('code',40),select('type',{fixed:'Fixed amount',percent:'Percentage'}),number('value'),
      number('min_subtotal','0'),localTime('starts_at'),localTime('ends_at'),number('usage_limit','',true,true)];
    case 'promotions': case 'campaigns': case 'flash-sales': return eventFields;
    case 'reviews': return [select('product_id',optionList(state.options.products)),text('source_reference',190),area('excerpt'),
      select('reason',{inappropriate:'Inappropriate content',spam:'Spam',other:'Other'})];
    case 'categories': return categoryFields;
    case 'subcategories': return [...categoryFields,select('parent_id',optionList(state.options.parents))];
    case 'brands': case 'attributes': case 'tags': return termFields;
    default: return [];
  }
}

function fieldMarkup(field, data) {
  const name = field.name;
  const value = data[name] ?? field.initial ?? '';
  const required = field.optional ? '' : ' required';
  const safeValue = escapeHtml(value);
  let input;
  if (field.checkboxes) {
    return '<fieldset><legend>Reasons eligible for automatic approval</legend>'+field.checkboxes.map(choice =>
      '<label><span><input type="checkbox" name="'+name+'[]" value="'+escapeHtml(choice)+'"'+
      ((value || []).includes(choice) ? ' checked' : '')+'> '+escapeHtml(choice)+'</span></label>').join('')+'</fieldset>';
  }
  if (field.type === 'password') {
    return '<div class="dialog-field"><label for="recordPassword">'+escapeHtml(field.label || 'Password')+'</label>'+
      '<div class="password-field"><input id="recordPassword" name="password" type="password" minlength="12" maxlength="'+field.max+
      '" autocomplete="new-password" required><button type="button" class="button icon-button" data-toggle-password aria-label="Show password" title="Show password">'+
      icon('eye')+'</button></div><small>Use at least 12 characters.</small></div>';
  }
  if (field.choices) {
    const choices = name === 'enabled' ? [['1', 'Enabled'], ['0', 'Disabled']] : Object.entries(field.choices);
    const placeholder = ['product_id','order_id','parent_id','role'].includes(name) ? '<option value="">Select an option</option>' : '';
    input = '<select name="'+name+'"'+required+'>'+placeholder+choices.map(([id,label]) =>
      '<option value="'+escapeHtml(id)+'"'+(String(value) === id ? ' selected' : '')+'>'+escapeHtml(label)+'</option>').join('')+'</select>';
  } else if (field.type === 'textarea') {
    input = '<textarea name="'+name+'" maxlength="'+field.max+'"'+required+'>'+safeValue+'</textarea>';
  } else if (field.type === 'datetime-local') {
    input = '<input name="'+name+'" type="datetime-local" value="'+escapeHtml(String(value).slice(0,16).replace(' ','T'))+'"'+required+'>';
  } else {
    const length = field.max ? ' maxlength="'+field.max+'"' : '';
    const numeric = field.type === 'number' ? ' min="'+field.min+'" step="'+field.step+'"' : '';
    input = '<input name="'+name+'" type="'+field.type+'" value="'+safeValue+'"'+length+numeric+required+'>';
  }
  return '<label>'+escapeHtml(field.label || fieldTitles[name] || labels[name] || human(name))+input+'</label>';
}

function recordRefundInstructions(row, action) {
  const review = row.payout_review;
  const summary = review ? recordDetails({...review, order_no: row.order_no}, [
    'order_no', 'order_total', 'order_payment_status', 'captured_amount', 'previous_refund_amount',
    'reserved_refund_amount', 'approved_refund_amount'
  ]) : '';
  const blocker = review?.blocker ? '<p class="error" role="status">'+escapeHtml(review.blocker)+'</p>' : '';
  const instructions = {
    'start-payout': 'Reserve this amount before transferring it through the original payment channel. For a retry, confirm the earlier attempt failed before sending funds.',
    record: 'Confirm that the transfer completed. Enter the reference from the provider or the verified cash refund receipt.',
    'fail-payout': 'Record a failure after confirming that no funds were sent. Include the result of the reconciliation in your note.'
  };
  return '<p>'+instructions[action]+'</p>'+summary+blocker;
}

function promptAction(title, action, fields, row = {}) {
  const module = state.module.key;
  let details = fields.length ? '' : '<p>Confirm this change to the selected record.</p>';
  if (action === 'staff-delete') {
    const name = [row.first_name, row.last_name].filter(Boolean).join(' ');
    details = '<p>Deactivate '+escapeHtml(name)+'? The account will lose access and its records will be preserved.</p>';
  } else if (['start-payout', 'fail-payout', 'record'].includes(action)) {
    details = recordRefundInstructions(row, action);
  } else if (action === 'update-policy') {
    details = '<p>The automatic approval limit applies to the requested refund. The Customer Support limit applies to the paid item value.</p>';
  } else if (action === 'verify') {
    details = '<p>Confirm that the payment or cash collection is complete. Mithi adds a reference when you verify the payment.</p>'+
      recordDetails(row, ['order_no', 'method', 'amount']);
  }
  const caption = ['create', 'publish', 'verify', 'record', 'staff-create', 'staff-password', 'staff-delete'].includes(action) ? title : 'Save change';
  const values = {...row, enabled: row.status === 'disabled' ? '0' : '1'};
  openDialog(title, '<form id="recordForm" class="dialog-fields">'+details+
    fields.map(field => fieldMarkup(field,values)).join('')+
    '<button type="submit" class="button primary">'+escapeHtml(caption)+'</button></form>');
  const togglePassword = $('recordForm').querySelector('[data-toggle-password]');
  if (togglePassword) {
    togglePassword.onclick = () => {
      const input = $('recordPassword');
      const revealed = input.type === 'password';
      input.type = revealed ? 'text' : 'password';
      const label = revealed ? 'Hide password' : 'Show password';
      togglePassword.setAttribute('aria-label', label);
      togglePassword.title = label;
    };
  }
  $('recordForm').onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    data.append('action', action);
    if (row.id !== undefined && action !== 'update-policy') data.append('id', row.id);
    if (['start-payout', 'fail-payout', 'record'].includes(action)) data.append('payout_attempt', row.payout_attempt);
    const submit = form.querySelector('button');
    submit.disabled = true;
    $('dialogError').textContent = '';
    try {
      let result;
      if (isCaseModule(module)) await api('action', {id: row.id}, data);
      else if (module === 'staff-accounts') await api(action, {}, data);
      else result = await api('portal-update', {module}, data);
      if (state.module?.key === module) {
        if (form.isConnected && $('dialog').open) {
          if (['start-payout', 'fail-payout', 'record', 'override'].includes(action)) await openCase(row);
          else if (action === 'verify') {
            openDialog('Payment verified', recordDetails({...row, reference: result.reference}, ['order_no', 'method', 'amount', 'reference']));
          } else $('dialog').close();
        }
        await loadRecords();
      }
    } catch (error) {
      if (form.isConnected) $('dialogError').textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  };
}

function recordActions(key, row) {
  switch (key) {
    case 'marketplace-refunds':
      if (state.session.user.role === 'admin' && row.status === 'pending') return [
        ['Approve refund', 'approve', []], ['Reject refund', 'reject', [area('notes', 1000)]]
      ];
      if (state.session.user.role === 'finance' && row.status === 'approved') return [
        ['Record completed refund', 'complete', [text('provider_reference', 100)]]
      ];
      return [];
    case 'announcements': case 'notifications': return row.status === 'unread' ? [['Mark as read','read',[]]] : [];
    case 'tickets': case 'complaints': case 'inquiries': return [['Update status','update',ticketUpdate]];
    case 'refund-automation': return [['Edit category profile', 'update-category', [select('profile', state.options.profiles)]]];
    case 'payments': {
      if (state.session.user.role !== 'finance' || row.status !== 'pending') return [];
      const method = String(row.method).toLowerCase();
      if (method === 'cod' && row.order_status === 'delivered') return [['Record COD collection', 'record-cod', []]];
      if (['gcash', 'maya'].includes(method) && row.reference) return [
        ['Verify payment', 'verify', []],
        ['Mark payment failed', 'fail', [area('notes', 500)]]
      ];
      return [];
    }
    case 'vouchers': return row.status === 'disabled' ? [['Enable voucher','enable',[]]] : [['Disable voucher','disable',[]]];
    case 'reviews': case 'reported-reviews': case 'inappropriate-content': return [['Record decision','update',reportUpdate]];
    case 'staff-accounts': return row.status === 'active' ? [
      ['Set password', 'staff-password', [{...staffPassword, label: 'New password'}]], ['Deactivate account', 'staff-delete', []]
    ] : [];
    case 'seller-approvals': return [['Approve seller','approve',[]]];
    case 'seller-accounts': return row.status === 'active' ? [['Suspend account','suspend',[]]] : [['Restore account','restore',[]]];
    case 'storefronts': return [['Edit storefront','update',[text('name',120),area('description',4000,true),
      select('status', row.status === 'pending' ? {pending:'Pending'} : {active:'Active',suspended:'Suspended'})]]];
    case 'promotions': case 'campaigns': case 'flash-sales':
    case 'categories': case 'subcategories': case 'brands': case 'attributes': case 'tags': return [['Edit record','update',createFields(key)]];
    default: return [];
  }
}

function openRecord(row) {
  const key = state.module.key;
  const columns = Object.keys(row).filter(field => !['id','parent_id'].includes(field));
  const title = key === 'staff-accounts' ? [row.first_name, row.last_name].filter(Boolean).join(' ') : display(modules[key][0], row);
  const actions = recordActions(key, row);
  openRecordDialog(title, recordDetails(row, columns), actions, row);
}

function recordDetails(row, columns) {
  const details = columns.map(field => '<dt>'+escapeHtml(recordLabel(field))+'</dt><dd>'+
    escapeHtml(display(field, row))+'</dd>').join('');
  return '<dl class="dialog-details">'+details+'</dl>';
}

function openRecordDialog(title, content, actions, row) {
  const buttons = actions.map(([label], i) => '<button type="button" class="button primary" data-action="'+i+'">'+escapeHtml(label)+'</button>').join('');
  openDialog(title, content+(buttons ? '<div class="dialog-actions">'+buttons+'</div>' : ''));
  $('dialogBody').querySelectorAll('[data-action]').forEach(button => button.onclick = () => {
    const [title, action, fields] = actions[Number(button.dataset.action)];
    promptAction(title, action, fields, row);
  });
}

async function openCase(row) {
  const title = row.case_no;
  openDialog(title, '<p role="status">Loading case details…</p>');
  const loading = $('dialogBody').firstElementChild;
  try {
    const detail = await api('detail', {id: row.id});
    if (!loading.isConnected || !$('dialog').open) return;

    const fields = ['order_no', 'product_name', 'customer', 'store', 'request_type', 'reason'];
    if (detail.payment_method) fields.push('payment_method');
    if (detail.payment_method) fields.push('payment_amount', 'payment_status');
    fields.push('refund_amount', 'status', 'requested_at');
    const caseRecord = {
      ...detail, status: caseStatus(detail), request_type: detail.kind, product_name: detail.product_name || 'Order-level request'
    };
    if (detail.approval_source) fields.push('approval_source');
    if (detail.automation_result) fields.push('automation_result', 'automation_reason', 'category_name',
      'refundable_item_value', 'automatic_limit', 'support_limit');
    if (detail.external_reference) fields.push('external_reference');
    if (detail.payout_status === 'processing') {
      fields.push('payout_attempt_reference');
      caseRecord.payout_attempt_reference = title+'-'+detail.payout_attempt;
    }

    const evidence = detail.evidence.map((photo, i) =>
      '<a class="evidence-link" target="_blank" rel="noopener" href="api.php?route=photo&amp;id='+Number(row.id)+'&amp;photo='+Number(photo)+
      '">View evidence '+(i+1)+'</a>').join(' ');
    const history = detail.history.map(event => '<li><strong>'+escapeHtml(event.event)+'</strong><small>'+
      escapeHtml(event.name)+' · '+escapeHtml(display('created_at', event))+'</small><p>'+escapeHtml(event.note)+'</p></li>').join('');
    const content = '<div class="case-detail">'+recordDetails(caseRecord, fields)+
      (detail.description ? '<p>'+escapeHtml(detail.description)+'</p>' : '')+
      (evidence ? '<div>'+evidence+'</div>' : '')+
      (detail.complaint ? '<section><h3>Dispute record</h3><p>'+escapeHtml(detail.complaint)+'</p><p>'+
        escapeHtml(detail.resolution || 'Awaiting review')+'</p></section>' : '')+
      '<section><h3>Case history</h3>'+(history ? '<ol>'+history+'</ol>' : '<p>No history has been recorded for this case.</p>')+'</section></div>';
    const actions = detail.actions.map(action => {
      const fields = [{...area('note', 1000), label: action === 'record' ? 'Confirmation note' : 'Decision or response'}];
      if (action === 'record') fields.unshift(text('external_reference', 100));
      return [caseActionLabels[action], action, fields];
    });
    openRecordDialog(title, content, actions, {...caseRecord, case_no: title});
  } catch (error) {
    if (loading.isConnected && $('dialog').open) {
      openDialog(title, '');
      $('dialogError').textContent = error.message;
    }
  }
}

function exportReport() {
  const key = state.module.key;
  const isCase = isCaseModule(key);
  const columns = key === 'refund-automation-logs'
    ? [...modules[key], 'automation_reason', 'automatic_limit', 'support_limit', 'requested_at']
    : isCase
      ? ['case_no', 'order_no', 'product_name', 'customer', 'store', 'request_type', 'reason', 'payment_method',
        'refund_amount', 'approval_source', 'status', 'requested_at']
      : modules['financial-reports'];
  const rows = filteredRows().map(row => columns.map(key => key === 'payment_method' ? display(key, row) : row[key]));
  const values = [columns.map(key => labels[key] || human(key)), ...rows];
  const csv = values.map(line => line.map(value => '"'+String(value ?? '').replaceAll('"','""')+'"').join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], {type:'text/csv;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = isCase ? 'mithi-module10-'+caseViews[key].report+'-report.csv' : 'mithi-financial-report.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function start() {
  try {
    state.session = await api('session');
    if (state.session.landing !== portalPage) {
      location.replace(portalLogin);
      return;
    }
    state.portal = await api('portal');
    setOverview();
    ['loading','portalNav','profile','signout'].forEach(id => { $(id).hidden = id === 'loading'; });
    window.addEventListener('hashchange', navigate);
    navigate();
  } catch (error) {
    $('loading').textContent = error.message;
  }
}

for (const [id, name] of Object.entries({
  refresh:'refresh', prev:'prev', next:'next', closeDialog:'close', copyRoles:'copy', expandRoles:'expand'
})) $(id).innerHTML = icon(name);
$('menuToggle').onclick = () => showMenu(!$('portalNav').classList.contains('is-open'));
$('portalNav').onclick = event => { if (event.target.closest('a')) showMenu(false); };
$('signout').onclick = async () => {
  $('signout').disabled = true;
  try {
    await api('logout', {}, new FormData());
    location.replace(portalLogin);
  } catch (error) {
    openDialog('Sign out unavailable', '<p>'+escapeHtml(error.message)+'</p>');
  } finally {
    $('signout').disabled = false;
  }
};
$('refresh').onclick = loadRecords;
$('search').oninput = $('filter').onchange = $('staffRoleFilter').onchange = () => {
  state.page = 0;
  renderRecords();
};
$('prev').onclick = () => { state.page--; renderRecords(); };
$('next').onclick = () => { state.page++; renderRecords(); };
$('export').onclick = exportReport;
$('createRecord').onclick = () => {
  const key = state.module.key;
  const actions = {announcements: 'publish', 'staff-accounts': 'staff-create', 'refund-automation': 'update-policy'};
  promptAction(creation[key], actions[key] || 'create', createFields(key), state.options.settings);
};
$('recordRows').onclick = event => {
  const button = event.target.closest('[data-record]');
  if (!button) return;
  const row = filteredRows()[Number(button.dataset.record)];
  if (isCaseModule(state.module.key)) openCase(row);
  else openRecord(row);
};
$('expandRoles').onclick = () => openDialog('Role access', $('roleSection').querySelector('.table-scroll').outerHTML.replace(/ id="roleRows"/, ''), true);
$('copyRoles').onclick = async () => {
  const text = ['Role\tAccessible Features', ...state.portal.roles.map(role => role.name+'\t'+role.features)].join('\n');
  try {
    await navigator.clipboard.writeText(text);
    $('copyStatus').textContent = 'Role access copied.';
    $('copyRoles').title = 'Copied';
    setTimeout(() => { $('copyRoles').title = 'Copy role access'; }, 1600);
  } catch {
    openDialog('Copy role access', '<textarea aria-label="Role access" readonly>'+escapeHtml(text)+'</textarea>', true);
    $('dialogBody').querySelector('textarea').select();
  }
};
start();
