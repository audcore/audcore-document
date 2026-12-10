import {requestService} from './config.mjs';
import {formatMoney as money} from './money.mjs';
const api = requestService.origin;
const form = document.querySelector('#sponsor-form');
const feedback = document.querySelector('#sponsor-feedback');
const list = document.querySelector('#sponsor-list');
const listStatus = document.querySelector('#sponsor-list-status');
const fullRecords = document.body.hasAttribute('data-sponsor-records');
const setupAmount = '88.8';
const setupAmountFen = 8880;
const pendingKey = 'audcore-sponsor-pending';
const paidKey = 'audcore-sponsor-paid';
const setupPaidKey = 'audcore-sponsor-setup-paid';
const orderKey = id => `audcore-sponsor-${id}`;
let events, pending, page = 1, total = 0;
const storage = {
  get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch { return false; }
  },
};
const params = new URLSearchParams(location.search);
const returnId = params.has('sponsor_return') && params.get('sponsor_order');
const returned = returnId ? storage.get(orderKey(returnId)) : null;
pending = returned?.request ? returned : storage.get(pendingKey);
function render(items, count) {
  total = count;
  list.replaceChildren(...items.map(item => {
    const time = document.createElement('time'); time.dateTime = item.paid_at;
    time.textContent = new Intl.DateTimeFormat('zh-CN', {timeZone:'Asia/Shanghai', year:'numeric', month:'2-digit', day:'2-digit'}).format(new Date(item.paid_at));
    const note = item.message;
    if (fullRecords) {
      const row = document.createElement('tr');
      const name = document.createElement('th'); name.scope = 'row'; name.textContent = item.name;
      const amount = document.createElement('td'); amount.textContent = money(item.amount_fen);
      const date = document.createElement('td'); date.append(time);
      const message = document.createElement('td'); message.textContent = note || '—';
      row.append(name, amount, date, message);
      return row;
    }
    const li = document.createElement('li');
    const head = document.createElement('div'); head.className = 'sponsor-record-head';
    const name = document.createElement('strong'); name.textContent = item.name;
    const amount = document.createElement('span'); amount.textContent = money(item.amount_fen);
    head.append(name, amount); li.append(head, time);
    if (note) { const p = document.createElement('p'); p.textContent = note; li.append(p); }
    return li;
  }));
  listStatus.textContent = count ? `已收到 ${count} 次支持，谢谢你们。` : '还没有赞助记录，感谢每一份支持。';
  if (fullRecords) {
    document.querySelector('#sponsor-page').textContent = `第 ${page} / ${Math.max(1, Math.ceil(total/30))} 页`;
    document.querySelector('#sponsor-prev').disabled = page <= 1;
    document.querySelector('#sponsor-next').disabled = page * 30 >= total;
  }
}
async function request(path, options) {
  const response = await fetch(new URL(path, api), {...options, signal:AbortSignal.timeout(20000)});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '暂时无法连接，请稍后重试');
  return result;
}
function prepareOrder(input) {
  const previous = storage.get(pendingKey) ?? pending;
  if (previous?.request && !storage.get(orderKey(previous.id))?.status &&
      ['amount','name','message'].every(key => previous.request[key] === input[key])) {
    return previous;
  }
  return {token:[...crypto.getRandomValues(new Uint8Array(32))].map(v => v.toString(16).padStart(2,'0')).join(''),
    request:{...input, request_id:crypto.randomUUID()}};
}
async function createPayment(order, target) {
  const saved = storage.set(pendingKey, order);
  if (!saved && target === '_self') {
    location.assign('/sponsor/?setup=1');
    return;
  }
  const result = await request('/v1/sponsors/orders', {method:'POST', headers:{'Content-Type':'application/json', Authorization:`Bearer ${order.token}`}, body:JSON.stringify(order.request)});
  const gateway = new URL(result.payment.gateway_url);
  if (gateway.href !== 'https://openapi.alipay.com/gateway.do' || result.token !== order.token) throw new Error('支付信息无效，请重试');
  order.id = result.id;
  if (storage.get(pendingKey)?.request?.request_id === order.request.request_id) storage.set(pendingKey, order);
  storage.set(orderKey(order.id), order);
  gateway.searchParams.set('charset', 'utf-8');
  const payForm = document.createElement('form');
  payForm.method = 'POST'; payForm.acceptCharset = 'UTF-8'; payForm.action = gateway.href; payForm.target = target; payForm.hidden = true;
  for (const [name, value] of Object.entries(result.payment.fields)) {
    if (name === 'charset') continue;
    const input = document.createElement('input'); input.type = 'hidden'; input.name = name; input.value = value; payForm.append(input);
  }
  document.body.append(payForm); payForm.submit(); payForm.remove();
}
function showReceipt(receipt) {
  if (receipt?.status === 'paid') feedback.textContent = '赞助已到账，谢谢你的支持！';
  document.querySelector('#sponsor-appointment').hidden = receipt?.amount_fen !== setupAmountFen &&
    storage.get(setupPaidKey)?.status !== 'paid';
}
function stopWatching() {
  events?.close();
  events = undefined;
}
function finishOrder(receipt) {
  if (receipt.status === 'paid') showReceipt(receipt);
  else feedback.textContent = '这笔支付已关闭，可以重新发起赞助。';
  pending = undefined;
  stopWatching();
  document.querySelector('#sponsor-check').hidden = true;
}
function paymentStatus(result) {
  if (!pending?.id || result.id !== pending.id || !['paid','closed'].includes(result.status)) return;
  const receipt = {id:result.id, status:result.status};
  if (result.status === 'paid') {
    receipt.amount_fen = Math.round(Number(pending.request.amount) * 100);
    storage.set(paidKey, receipt);
    if (receipt.amount_fen === setupAmountFen) storage.set(setupPaidKey, receipt);
  }
  storage.set(orderKey(receipt.id), receipt);
  if (storage.get(pendingKey)?.id === receipt.id) storage.set(pendingKey, null);
  finishOrder(receipt);
}
function subscribe() {
  if (!pending?.id || document.hidden || events) return;
  const url = new URL('/v1/sponsors/events', api);
  url.searchParams.set('order', pending.id); url.searchParams.set('token', pending.token);
  events = new EventSource(url);
  events.onmessage = event => {
    try {
      const result = JSON.parse(event.data);
      if (result.order) paymentStatus(result.order);
    } catch { listStatus.textContent = '记录暂时无法显示，请刷新重试。'; }
  };
  events.onerror = () => { feedback.textContent = '到账通知连接暂时中断，正在重连…'; };
}
let records;
async function loadPage(preview = false) {
  try {
    records ??= fetch('/data/sponsors.json').then(async response => {
      if (!response.ok) throw new Error('记录暂时无法显示，请稍后重试');
      const result = await response.json();
      if (!Array.isArray(result.items) || result.total !== result.items.length) throw new Error('记录格式不正确');
      return result;
    }).catch(error => { records = undefined; throw error; });
    const result = await records;
    const limit = preview ? 6 : 30;
    render(result.items.slice((page-1)*limit, page*limit), result.total);
  } catch (error) { listStatus.textContent = error.message; }
}
if (fullRecords) {
  document.querySelector('#sponsor-prev').addEventListener('click', () => { if (page > 1) { page--; loadPage(); } });
  document.querySelector('#sponsor-next').addEventListener('click', () => { if (page*30 < total) { page++; loadPage(); } });
  document.querySelector('#sponsor-refresh').addEventListener('click', () => { records = undefined; loadPage(); });
  loadPage();
} else if (form) {
  const submit = form.querySelector('button[type="submit"]');
  const custom = form.elements.custom_amount;
  const count = document.querySelector('#sponsor-message-count');
  function update() {
    const isCustom = form.elements.amount.value === 'custom';
    document.querySelector('#sponsor-custom').hidden = !isCustom;
    custom.required = isCustom; custom.disabled = !isCustom;
    for (const [field, max] of [[form.elements.name,20], [form.elements.message,60]]) {
      field.setCustomValidity([...field.value.trim()].length > max ? `最多 ${max} 字` : '');
    }
    count.textContent = `${[...form.elements.message.value].length} / 60 字`;
  }
  if (params.get('setup') === '1') form.elements.amount.value = setupAmount;
  form.addEventListener('input', update); update();
  submit.disabled = !requestService.enabled;
  feedback.textContent = '付款后，名字和留言会公开展示；留空名字则匿名。';
  showReceipt(returned?.status === 'paid' ? returned : storage.get(paidKey));
  let watch = false;
  form.addEventListener('submit', async event => {
    event.preventDefault(); update();
    if (!requestService.enabled || submit.disabled || !form.reportValidity()) return;
    const amount = form.elements.amount.value === 'custom' ? custom.value : form.elements.amount.value;
    const input = {amount, name:form.elements.name.value.trim(), message:form.elements.message.value.trim()};
    const target = 'audcore_sponsor_' + crypto.randomUUID().replaceAll('-', '');
    const popup = window.open('about:blank', target);
    if (!popup) { feedback.textContent = '请允许本站打开支付窗口，再点击支付宝赞助。'; return; }
    popup.opener = null;
    submit.disabled = true; feedback.textContent = '正在准备支付宝支付…';
    const order = prepareOrder(input);
    try {
      await createPayment(order, target);
      pending = order;
      watch = true;
      feedback.textContent = '请在支付宝窗口完成付款，到账后这里会自动更新。';
      document.querySelector('#sponsor-check').hidden = false;
      stopWatching();
      subscribe();
    } catch (error) { popup.close(); feedback.textContent = error.message; }
    finally { submit.disabled = !requestService.enabled; }
  });
  async function check() {
    const order = pending;
    const button = document.querySelector('#sponsor-check');
    if (!order?.id || button.disabled) return;
    button.disabled = true;
    try {
      const result = await request(`/v1/sponsors/orders/${order.id}/reconcile`, {method:'POST', headers:{'Content-Type':'application/json', Authorization:`Bearer ${order.token}`}, body:'{}'});
      if (pending?.id !== order.id) return;
      paymentStatus(result);
      if (result.status === 'pending') {
        feedback.textContent = '尚未确认到账。付款后会自动更新，也可以稍后再确认。';
        watch = true;
        subscribe();
      }
    } catch (error) { if (pending?.id === order.id) feedback.textContent = error.message; }
    finally { button.disabled = false; }
  }
  document.querySelector('#sponsor-check').addEventListener('click', check);
  function restorePendingReceipt() {
    if (!pending?.id) return;
    const receipt = storage.get(orderKey(pending.id));
    if (receipt?.status === 'paid' || receipt?.status === 'closed') finishOrder(receipt);
  }
  const start = () => {
    if (document.hidden) stopWatching();
    else {
      restorePendingReceipt();
      if (watch) subscribe();
    }
  };
  loadPage(true);
  restorePendingReceipt();
  document.addEventListener('visibilitychange', start);
  addEventListener('storage', event => {
    if (pending?.id && event.key === orderKey(pending.id)) restorePendingReceipt();
    if (event.key === setupPaidKey) document.querySelector('#sponsor-appointment').hidden = storage.get(setupPaidKey)?.status !== 'paid';
  });
  addEventListener('pageshow', event => { if (event.persisted) start(); });
  if (pending?.id) document.querySelector('#sponsor-check').hidden = false;
  if (params.has('sponsor_return')) {
    history.replaceState(null, '', '/sponsor/');
    if (pending?.id === returnId) check();
  }
} else if (list) loadPage(true);
const downloadPay = document.querySelector('#download-sponsor-pay');
if (downloadPay && requestService.enabled) {
  const status = document.querySelector('#download-sponsor-feedback');
  const description = status.textContent;
  downloadPay.addEventListener('click', async event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (downloadPay.getAttribute('aria-disabled') === 'true') return;
    downloadPay.setAttribute('aria-disabled', 'true');
    status.textContent = '正在准备支付宝支付…';
    try {
      await createPayment(prepareOrder({amount:setupAmount, name:'', message:''}), '_self');
    } catch (error) {
      status.textContent = error.message;
      downloadPay.removeAttribute('aria-disabled');
    }
  });
  addEventListener('pageshow', event => {
    if (event.persisted) {
      downloadPay.removeAttribute('aria-disabled');
      status.textContent = description;
    }
  });
}
addEventListener('pagehide', stopWatching);
