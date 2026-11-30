import net from 'node:net';

const host = '127.0.0.1';
const previous = 10888;
const next = 10808;
const clients = new Set();
const server = net.createServer(client => {
  const upstream = net.createConnection({ host, port: previous });
  clients.add(client);
  client.on('close', () => { clients.delete(client); upstream.destroy(); });
  client.on('error', () => upstream.destroy());
  upstream.on('close', () => client.destroy());
  upstream.on('error', () => client.destroy());
  client.pipe(upstream);
  upstream.pipe(client);
});
server.on('error', error => {
  console.error(error.message);
  process.exit(1);
});
server.listen(next, host);
let misses = 0;
let checking = false;
const timer = setInterval(() => {
  if (checking) return;
  checking = true;
  const probe = net.connect({ host, port: previous });
  let available = false;
  probe.once('connect', () => { available = true; probe.end(); });
  probe.once('error', () => {});
  probe.setTimeout(750, () => probe.destroy());
  probe.once('close', () => {
    checking = false;
    misses = available ? 0 : misses + 1;
    if (misses < 2) return;
    clearInterval(timer);
    for (const client of clients) client.destroy();
    server.close();
  });
}, 500);
