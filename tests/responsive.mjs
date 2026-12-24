// Run after ng build. This loopback-only test server serves compiled files and synthetic GET responses.
import { createServer } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = new URL('../dist/frontend/browser/', import.meta.url);
const assets = new Set(readdirSync(root).filter((f) => /^[\w.-]+\.(js|css|svg|ico)$/.test(f)));
const page = readFileSync(new URL('index.html', root), 'utf8');
const port = Number(process.argv[2] || 4387);
const origin = 'http://127.0.0.1:' + port;
const owner = {
  id: 1,
  role: 'member',
  name: 'Testing Long Display Name',
  email: 'owner@example.test',
};
const member = { ...owner, id: 2, name: 'Member', email: 'member@example.test' };
const project = {
  id: 1,
  name: 'Customer workspace',
  tasks_count: 6,
  done_tasks_count: 1,
  owner,
  description: 'Internal release planning',
};
const task = {
  id: 1,
  project,
  assignee: member,
  title: 'Review next release',
  status: 'doing',
  due_date: '2099-12-31',
  description: 'Review the latest changes.',
};
const list = (data) => ({
  data,
  meta: { current_page: 1, last_page: 1, per_page: 20, total: data.length },
});
function localDate(offset) {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + offset))
    .toISOString().slice(0, 10);
}
const responses = {
  '/me': { data: owner },
  '/users': { data: [owner, member] },
  '/tasks': list([
    task,
    { ...task, id: 2, status: 'done', due_date: localDate(-1), title: 'A'.repeat(120) },
    { ...task, id: 3, status: 'todo', due_date: localDate(-1) },
    { ...task, id: 4, due_date: localDate(0) },
    { ...task, id: 5, due_date: localDate(3) },
    { ...task, id: 6, due_date: null },
  ]),
  '/tasks/1': { data: task },
  '/projects': list([project, { ...project, id: 2, name: 'B'.repeat(110) }, { ...project, id: 3 }]),
  '/projects/1': { data: project },
};
const server = createServer((req, res) => {
  if (req.headers.host !== '127.0.0.1:' + port || req.method !== 'GET') {
    res.writeHead(403).end();
    return;
  }
  const path = new URL(req.url, origin).pathname;
  const scenario = new URL(
    req.headers.accept?.includes('text/html') ? req.url : req.headers.referer || '/',
    origin,
  ).searchParams.get('case');
  const user =
    scenario === 'member'
      ? member
      : scenario === 'admin'
        ? { ...owner, id: 5, role: 'admin' }
        : owner;
  const send = (type, body) => {
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    res.end(body);
  };
  if (path === '/report')
    return send(
      'text/html; charset=utf-8',
      readFileSync(new URL('responsive.html', import.meta.url)),
    );
  if (assets.has(path.slice(1))) {
    const type = {
      js: 'text/javascript',
      svg: 'image/svg+xml',
      css: 'text/css',
      ico: 'image/x-icon',
    }[path.split('.').pop()];
    return send(type, readFileSync(fileURLToPath(new URL(path.slice(1), root))));
  }
  if (req.headers.accept?.includes('text/html')) {
    const seed =
      path === '/login' || scenario === 'guest'
        ? "localStorage.removeItem('auth_token');localStorage.removeItem('auth_user')"
        : "localStorage.setItem('auth_token','fixture');localStorage.setItem('auth_user'," +
          JSON.stringify(JSON.stringify(user)) +
          ')';
    return send(
      'text/html; charset=utf-8',
      page.replace('<head>', '<head><script>' + seed + '</script>'),
    );
  }
  const resource = path.replace(/^\/api\//, '/');
  if (resource === '/tasks/done-count')
    return send('application/json', JSON.stringify({ done_count: scenario === 'empty' ? 0 : 31 }));
  if (resource === '/me' && scenario === 'profile-error') {
    res.writeHead(503, { 'Content-Type': 'application/json' }).end('{}');
    return;
  }
  if (resource === '/me') return send('application/json', JSON.stringify({ data: user }));
  if (scenario === 'empty' && ['/tasks', '/projects'].includes(resource))
    return send('application/json', JSON.stringify(list([])));
  if (scenario === 'users-error' && resource === '/users') {
    res.writeHead(503, { 'Content-Type': 'application/json' }).end('{}');
    return;
  }
  if (['403', '404', '500'].includes(scenario)) {
    res
      .writeHead(Number(scenario), { 'Content-Type': 'application/json' })
      .end(JSON.stringify({ message: 'Fixture ' + scenario }));
    return;
  }
  const data = responses[resource];
  if (!data) {
    res.writeHead(404).end();
    return;
  }
  send('application/json', JSON.stringify(data));
});
server.listen(port, '127.0.0.1', () => console.log(origin + '/report'));
setTimeout(() => server.close(), 15 * 60 * 1000).unref();
