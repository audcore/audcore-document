const query = new URLSearchParams(location.search);
const defaultApi = 'ws://127.0.0.1:45261/v1/captions';
let legacy = false;

try {
  const api = new URL(query.get('api') || defaultApi);
  if ((api.protocol === 'ws:' || api.protocol === 'wss:') && !api.username && !api.password) {
    legacy = api.pathname !== '/v1/captions';
    const actualPort = api.port || (api.protocol === 'wss:' ? '443' : '80');
    const address = `${api.protocol}//${api.host}${api.pathname}`;
    document.getElementById('api-address').textContent = address;
    document.getElementById('api-port').textContent = actualPort;
  }
} catch { /* Keep the default example if the query is invalid. */ }

document.getElementById('api-v1').hidden = legacy;
document.getElementById('api-legacy').hidden = !legacy;
const sourcePort = query.get('port') || '';
const validPort = /^\d{1,5}$/.test(sourcePort) && Number(sourcePort) >= 1 && Number(sourcePort) <= 65535;
const defaultSourcePort = legacy ? '44126' : '45262';
document.getElementById('source-port').textContent = validPort ? String(Number(sourcePort)) : defaultSourcePort;
