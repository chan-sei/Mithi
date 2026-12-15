'use strict';
const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const marketplace = location.pathname === '/resolution/';
const order = marketplace ? params.get('order') : null;
const marketplaceLogin = () => (state.user?.role === 'seller' || params.get('area') === 'seller') ? '/seller/login' : '/login';
const state = {token: '', user: null, cases: [], items: [], reasons: [], standard_reason: '', view: 'all', page: 0};
const views = {all: 'Case register', disputes: 'Disputes', refunds: 'Refund tracking', approvals: 'Refund approval'};
const labels = {respond:'Post seller response',approve:'Approve request',reject:'Reject request',dispute:'Open dispute',
  uphold:'Uphold rejection',overturn:'Approve disputed request',record:'Record completed refund',
  'support-note':'Add support response',escalate:'Escalate to administrator',override:'Overturn automatic approval',
  'start-payout':'Start payout','fail-payout':'Record confirmed payout failure'};
const money = value => value == null ? 'Pending' : new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'}).format(value);
const esc = value => String(value ?? '').replace(/[&<>"']/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const title = value => value.charAt(0).toUpperCase()+value.slice(1);
const statusOf = c => c.workflow_status || c.status;
const statusLabel = status => ({auto_approved:'Automatically approved',processing:'Payout processing',failed:'Payout failed',
  pending_admin_approval:'Pending Administrator approval'}[status] || title(status.replaceAll('_',' ')));
const badge = c => '<span class="badge '+esc(statusOf(c))+'">'+esc(statusLabel(statusOf(c)))+'</span>';
const number = id => 'M10-'+String(id).padStart(4,'0');

async function api(route, data, params={}) {
  const options = data ? {method:'POST',body:data,headers:{'X-CSRF-Token':state.token}} : {};
  const response = await fetch('api.php?'+new URLSearchParams({route,...params}),options);
  let result;
  try { result = await response.json(); } catch { throw new Error('The server could not return a response. Check the PHP service.'); }
  if (!response.ok) {
    if (response.status===401 && state.user) location.reload();
    throw new Error(result.error || 'Please try again.');
  }
  return result;
}

async function start() {
  try {
    const session = await api('session');
    Object.assign(state, session);
    if (state.user) {
      if (session.landing !== 'index.html' && !['admin','support','finance'].includes(state.user.role)) location.replace(session.landing);
      else await enter(session.landing);
    } else location.replace(marketplace ? marketplaceLogin() : 'login.html');
  } catch(error) { $('startup').textContent=error.message+' Reload this page to retry.'; }
}
async function enter(landing) {
  $('startup').hidden=true; $('workspace').hidden=false;
  $('identity').textContent=state.user.name+' · '+title(state.user.role);
  $('manageStaff').hidden=state.user.role!=='admin';
  if (marketplace) {
    $('portalHome').href = state.user.role === 'seller' ? '/seller/orders' : '/purchase-history';
    $('portalHome').textContent = state.user.role === 'seller' ? 'Back to orders' : 'Back to purchase history';
    $('portalHome').hidden = false;
    if (order) {
      $('allOrders').hidden = false;
      $('orderContext').textContent = 'Order ' + order;
    }
  } else if (landing !== 'index.html') {
    $('portalHome').href = landing;
    $('portalHome').hidden = false;
  }
  $('newCase').hidden=state.user.role!=='customer';
  const roleViews = {
    customer: ['all','disputes','refunds'], seller: ['all','disputes'],
    support: ['all','disputes'], finance: ['refunds','all'], admin: ['all','disputes','refunds','approvals']
  };
  document.querySelectorAll('[data-view]').forEach(b => b.hidden = !(roleViews[state.user.role]||[]).includes(b.dataset.view));
  const requested = params.get('view');
  state.view = roleViews[state.user.role]?.includes(requested) ? requested : state.user.role==='finance' ? 'refunds' : 'all';
  await reload();
  if (state.user.role==='admin' && params.get('manage')==='staff') await manageStaff();
}
async function reload() {
  $('refresh').disabled=true;
  $('message').textContent='Loading cases…';
  try {
    Object.assign(state,await api('overview'));
    $('message').textContent='';
    render();
  } catch(error) {
    state.cases=[]; state.items=[]; render(); $('message').textContent=error.message+' Use reload to try again.';
  } finally { $('refresh').disabled=false; }
}
function currentRows() {
  const term=$('search').value.trim().toLowerCase(), filter=$('status').value.toLowerCase();
  return state.cases.filter(c=>(!order||c.order_no===order) && (state.view!=='disputes'||c.complaint||state.user.role==='support'&&c.status==='requested') &&
    (state.view!=='refunds'||c.kind==='refund'||['approved','refunded'].includes(c.status)) &&
    (state.view!=='approvals'||Number(c.escalated)) &&
    (!filter||filter===statusOf(c)) && [number(c.id),c.order_no,c.product_name,c.customer,c.store,c.reason].join(' ').toLowerCase().includes(term));
}
function exportReport() {
  const rows=currentRows();
  const cols=['Case','Order','Product','Customer','Store','Type','Reason','Refund amount','Status','Requested at'];
  const values=rows.map(c=>[number(c.id),c.order_no,c.product_name,c.customer,c.store,c.kind,c.reason,c.refund_amount,statusOf(c),c.requested_at]);
  const csv=[cols,...values].map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\\r\\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a'); a.href=url; a.download='mithi-module10-'+state.view+'-report.csv'; a.click(); URL.revokeObjectURL(url);
}
function render() {
  document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===state.view));
  $('heading').textContent=views[state.view];
  const all=state.cases;
  const summary={'Total cases':all.length,'Awaiting review':all.filter(c=>['requested','under_review','pending_admin_approval'].includes(statusOf(c))).length,
    'Open disputes':all.filter(c=>statusOf(c)==='disputed').length,'Awaiting payout':all.filter(c=>c.status==='approved').length};
  $('metrics').innerHTML=Object.entries(summary).map(([k,v])=>'<div class="metric"><span>'+k+'</span><strong>'+v+'</strong></div>').join('');
  $('listTitle').textContent={all:'All cases',disputes:'Dispute records',refunds:'Refund queue & history',approvals:'Requests awaiting a decision'}[state.view];
  const rows=currentRows();
  state.page=Math.min(state.page,Math.max(0,Math.ceil(rows.length/10)-1));
  const offset=state.page*10;
  $('rows').innerHTML=rows.slice(offset,offset+10).map(c=>'<tr><td><strong>'+number(c.id)+'</strong><small>'+esc(c.order_no)+'</small></td><td>'+esc(c.product_name||'Order-level case')+'<small>'+esc(c.store||c.customer)+'</small></td><td>'+esc(title(c.kind))+'</td><td>'+money(c.refund_amount)+'</td><td>'+badge(c)+'</td><td><button data-case="'+Number(c.id)+'" aria-label="View '+number(c.id)+'">View</button></td></tr>').join('') || '<tr><td class="empty" colspan="6">No matching cases.</td></tr>';
  $('count').textContent=rows.length ? (offset+1)+'–'+Math.min(offset+10,rows.length)+' of '+rows.length+' cases' : '0 cases';
  $('prev').disabled=state.page===0;
  $('next').disabled=offset+10>=rows.length;
}

function openDialog(html) {
  $('dialogError').textContent=''; $('body').innerHTML=html;
  if (!$('modal').open) $('modal').showModal();
}
function newCase() {
  const items = order ? state.items.filter(item => item.order_no === order) : state.items;
  if (!items.length) {
    openDialog('<h2>File a request</h2><p>No delivered purchases have a refundable balance available for a new request.</p>'); return;
  }
  const opts=items.map(i=>'<option value="'+Number(i.id)+'">'+esc(i.order_no+' · '+i.product_name)+'</option>').join('');
  const reasons = state.reasons.map(reason => {
    const label = reason === state.standard_reason ? 'Other order issue' : reason;
    return '<option value="'+esc(reason)+'">'+esc(label)+'</option>';
  }).join('');
  openDialog('<h2>File a request</h2><form id="requestForm">'+
    '<label>Purchased item<select name="item" required>'+opts+'</select></label>'+
    '<input type="hidden" name="submission_key" value="'+crypto.randomUUID()+'">'+
    '<label>Request type<select name="kind"><option value="return">Return and refund</option><option value="refund">Refund only</option></select></label>'+
    '<label>Reason<select name="reason" required><option value="" disabled selected>Select a reason</option>'+reasons+'</select></label>'+
    '<small id="standardRequestBlocker" hidden></small>'+
    '<div id="standardConditions" hidden><label>'+
    '<input type="checkbox" name="standard_conditions" value="1" disabled>'+
    'I confirm the item is unused, unwashed and undamaged, with its original packaging, tags, manuals, accessories and freebies where applicable. '+
    'The item and reason meet the <a href="/terms#return">standard return conditions</a>.</label></div>'+
    '<label>Requested refund (PHP)<input type="number" name="requested_amount" min="0.01" step="0.01" required></label>'+
    '<label>Item condition<select name="condition" required><option value="">Select a condition</option>'+
    '<option value="as_received">In the condition it arrived in</option><option value="changed">Used or changed after delivery</option></select></label>'+
    '<label>What happened?<textarea name="note" required maxlength="1000"></textarea></label>'+
    '<label>Product evidence (required)<input type="file" name="evidence" accept="image/jpeg,image/png" required>'+
    '<small>Photo or screenshot of the item, delivery, or issue. JPEG or PNG, up to 2 MB.</small></label>'+
    '<label>Packaging evidence<input type="file" name="packaging_evidence" accept="image/jpeg,image/png">'+
    '<small>Include a separate packaging photo for fragile items. JPEG or PNG, up to 2 MB.</small></label>'+
    '<button class="primary">Submit request</button></form>');
  const form = $('requestForm');
  const item = form.elements.namedItem('item');
  const reason = form.elements.namedItem('reason');
  const confirmation = form.elements.namedItem('standard_conditions');
  const standardOption = Array.from(reason.options).find(option => option.value === state.standard_reason);
  function updateConditions() {
    const selected = items[item.selectedIndex];
    const blocker = selected?.standard_request_blocker;
    standardOption.disabled = Boolean(blocker);
    if (blocker && reason.value === state.standard_reason) reason.value = '';
    const standard = reason.value === state.standard_reason;
    $('standardRequestBlocker').hidden = !blocker;
    $('standardRequestBlocker').textContent = blocker ? blocker+' You can still report a product issue.' : '';
    $('standardConditions').hidden = !standard;
    confirmation.disabled = !standard;
    confirmation.required = standard;
    confirmation.checked = false;
  }
  function updateItem() {
    const amount = form.elements.namedItem('requested_amount');
    amount.value = amount.max = items[item.selectedIndex].refundable_amount;
    updateConditions();
  }
  item.onchange = updateItem;
  reason.onchange = updateConditions;
  updateItem();
  form.onsubmit=event=>save(event,async form=>{
    const result=await api('submit',new FormData(form)); await reload(); await detail(result.id);
  });
}

async function detail(id) {
  try {
    const c=await api('detail',null,{id});
    const fields={'Order':c.order_no,'Purchased item':c.product_name||'Order-level request','Customer':c.customer||'Unavailable',
      'Store':c.store||'Unavailable','Reason':c.reason,'Refund amount':money(c.refund_amount),'Submitted':c.requested_at};
    if(c.approval_source) fields['Approval source']=title(c.approval_source);
    if(c.automation_reason) fields['Evaluation']=c.automation_reason;
    if(c.external_reference) fields['Completed payout reference']=c.external_reference;
    const info=Object.entries(fields).map(([k,v])=>'<dt>'+k+'</dt><dd>'+esc(v)+'</dd>').join('');
    const notes=c.history.map(e=>'<li><strong>'+esc(e.event)+'</strong><small>'+esc(e.name)+' · '+esc(e.created_at)+'</small><p>'+esc(e.note)+'</p></li>').join('');
    const paymentInfo = c.payment_method ? '<dt>Original payment</dt><dd>'+esc(c.payment_method)+' · '+money(c.payment_amount)+' · '+esc(c.payment_status)+'</dd>' : '';
    const photos=c.evidence.map((p,i)=>'<a target="_blank" rel="noopener" href="api.php?route=photo&amp;id='+Number(id)+'&amp;photo='+Number(p)+'">View evidence '+(i+1)+'</a>').join(' ');
    const actions=c.actions.map(a=>'<option value="'+esc(a)+'">'+esc(labels[a])+'</option>').join('');
    const actionForm=actions?'<form id="actionForm"><h3>Update case</h3><label>Action<select name="action">'+actions+'</select></label>'+
      (c.actions.includes('record')?'<label id="refundReferenceLabel">Confirmed transfer reference<input name="external_reference" maxlength="100"></label>':'')+
      '<label>Decision or response<textarea name="note" required maxlength="1000"></textarea></label><button class="primary">Save update</button></form>':'';
    openDialog('<h2>'+number(id)+'</h2><p>'+esc(title(c.kind))+' request · '+badge(c)+'</p><dl>'+info+'</dl><p>'+esc(c.description)+'</p>'+photos+
      (c.complaint?'<h3>Dispute record</h3><p>'+esc(c.complaint)+'</p><small>'+esc(c.resolution||'Awaiting support review')+'</small>':'')+
      '<h3>Case history</h3>'+(notes?'<ol class="history">'+notes+'</ol>':'<p>Imported case. Current status: '+esc(c.status)+'.</p>')+actionForm);
    if(actions) {
      const form = $('actionForm');
      const action = form.elements.namedItem('action');
      const reference = form.elements.namedItem('external_reference');
      if (reference) {
        const updateReference = () => {
          $('refundReferenceLabel').hidden = reference.disabled = action.value !== 'record';
          reference.required = !reference.disabled;
        };
        action.onchange = updateReference;
        updateReference();
      }
      form.onsubmit=event=>save(event,async form=>{
        const data = new FormData(form);
        data.append('payout_attempt', c.payout_attempt);
        await api('action',data,{id}); await reload(); await detail(id);
      });
    }
  } catch(error) { openDialog('<h2>Case unavailable</h2>'); $('dialogError').textContent=error.message; }
}
async function save(event, work) {
  event.preventDefault(); const form=event.currentTarget;
  const button=form.querySelector('button[type=submit],button.primary');
  button.disabled=true; $('dialogError').textContent='';
  try { await work(form); } catch(error){ $('dialogError').textContent=error.message; } finally { button.disabled=false; }
}
async function manageStaff() {
  try {
    const result=await api('staff');
    const roleOptions=Object.entries(result.roles).map(([key,name])=>'<option value="'+esc(key)+'">'+esc(name)+'</option>').join('');
    const rows=result.staff.map(u=>{
      const parts=String(u.name||'').trim().split(/\s+/); const first=parts.shift()||''; const last=parts.join(' ');
      const status=String(u.status||'active');
      const actions=status==='active' ? '<button type="button" data-reset="'+Number(u.id)+'">Set password</button> <button type="button" class="delete-staff" data-delete="'+Number(u.id)+'" aria-label="Deactivate '+esc(u.name)+'" title="Deactivate staff account"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14M10 10v6m4-6v6"></path></svg></button>' : '<span class="staff-inactive-note">No actions</span>';
      return '<tr><td>'+esc(first)+'</td><td>'+esc(last)+'</td><td>'+esc(u.email)+'</td><td>'+esc(result.roles[u.role] || title(u.role))+'</td><td><span class="staff-status '+(status==='active'?'is-active':'is-inactive')+'">'+esc(title(status))+'</span></td><td>'+actions+'</td></tr>';
    }).join('');
    openDialog('<h2>Staff account management</h2><p>Create Customer Support and Finance accounts. Staff passwords must contain at least 12 characters.</p><h3>Existing staff</h3><div class="scroll"><table><thead><tr><th>First name</th><th>Last name</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead><tbody>'+(rows||'<tr><td colspan="6">No staff accounts yet.</td></tr>')+'</tbody></table></div><h3>Create staff account</h3><form id="staffForm"><label>First name<input name="first_name" maxlength="60" autocomplete="given-name" required></label><label>Last name<input name="last_name" maxlength="60" autocomplete="family-name" required></label><label>Email<input name="email" type="email" maxlength="190" autocomplete="email" required></label><label>Role<select name="role">'+roleOptions+'</select></label><label>Temporary password<div class="staff-password-wrap"><input id="newStaffPassword" name="password" type="password" minlength="12" autocomplete="new-password" required><button type="button" class="staff-password-toggle" data-toggle-password="newStaffPassword" aria-label="Show password" title="Show password"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"></path><circle cx="12" cy="12" r="3"></circle></svg></button></div></label><button class="primary" type="submit">Create staff account</button></form>');
    $('staffForm').onsubmit=event=>save(event,async form=>{await api('staff-create',new FormData(form));await manageStaff();});
    $('body').querySelectorAll('[data-toggle-password]').forEach(button=>button.onclick=()=>{
      const input=$(button.dataset.togglePassword); const reveal=input.type==='password'; input.type=reveal?'text':'password';
      button.setAttribute('aria-label',reveal?'Hide password':'Show password'); button.title=reveal?'Hide password':'Show password';
    });
    $('body').querySelectorAll('[data-reset]').forEach(button=>button.onclick=()=>{
      const id=button.dataset.reset;
      openDialog('<h2>Set staff password</h2><form id="passwordForm"><label>New password<div class="staff-password-wrap"><input id="resetStaffPassword" name="password" type="password" minlength="12" autocomplete="new-password" required><button type="button" class="staff-password-toggle" data-toggle-password="resetStaffPassword" aria-label="Show password" title="Show password"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"></path><circle cx="12" cy="12" r="3"></circle></svg></button></div></label><button class="primary">Update password</button></form>');
      $('body').querySelectorAll('[data-toggle-password]').forEach(toggle=>toggle.onclick=()=>{const input=$(toggle.dataset.togglePassword);const reveal=input.type==='password';input.type=reveal?'text':'password';toggle.setAttribute('aria-label',reveal?'Hide password':'Show password');toggle.title=reveal?'Hide password':'Show password';});
      $('passwordForm').onsubmit=event=>save(event,async form=>{const data=new FormData(form);data.append('id',id);await api('staff-password',data);await manageStaff();});
    });
    $('body').querySelectorAll('[data-delete]').forEach(button=>button.onclick=async()=>{
      const id=button.dataset.delete;
      if(!confirm('Deactivate this staff account? The account will no longer be able to sign in, but its records will be preserved.')) return;
      try {const data=new FormData();data.append('id',id);await api('staff-delete',data);await manageStaff();}
      catch(error){$('dialogError').textContent=error.message;}
    });
  } catch(error) { openDialog('<h2>Staff management unavailable</h2>'); $('dialogError').textContent=error.message; }
}
$('manageStaff').onclick=manageStaff;
$('signout').onclick=async()=>{try{await api('logout',new FormData());location.replace(marketplace ? marketplaceLogin() : state.user.role==='admin' ? 'administrator-login.php' : 'employee-login.php');}catch(e){$('message').textContent=e.message;}};
document.querySelector('nav').onclick=e=>{
  const b=e.target.closest('[data-view]'); if(!b)return;
  state.view=b.dataset.view; state.page=0; $('search').value=''; $('status').value=''; render();
};
$('rows').onclick=e=>{const b=e.target.closest('[data-case]'); if(b)detail(b.dataset.case);};
$('close').onclick=()=>$('modal').close();
$('newCase').onclick=newCase; $('refresh').onclick=reload; $('exportReport').onclick=exportReport;
$('search').oninput=$('status').onchange=()=>{state.page=0;render();};
$('prev').onclick=()=>{state.page--;render();}; $('next').onclick=()=>{state.page++;render();};
start();
