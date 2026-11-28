const query = new URLSearchParams(location.search);

try {
  const api = new URL(query.get('api') || 'ws://127.0.0.1:23456/');
  if ((api.protocol === 'ws:' || api.protocol === 'wss:') && !api.username && !api.password) {
    const actualPort = api.port || (api.protocol === 'wss:' ? '443' : '80');
    const address = `${api.protocol}//${api.host}${api.pathname}`;
    document.getElementById('api-address').textContent = address;
    document.getElementById('api-port').textContent = query.get('apiPort') === actualPort ? query.get('apiPort') : actualPort;
  }
} catch { /* Keep the default example if the query is invalid. */ }

const sourcePort = query.get('port') || '';
if (/^\d{1,5}$/.test(sourcePort) && Number(sourcePort) >= 1 && Number(sourcePort) <= 65535) {
  document.getElementById('source-port').textContent = String(Number(sourcePort));
}
