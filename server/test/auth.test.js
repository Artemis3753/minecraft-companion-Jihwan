import { after, before, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.env.DASHBOARD_PASSWORD = 'correct-password';

const { default: app } = await import('../app.js');

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

let server;
let port;
let clock = Date.parse('2026-01-01T00:00:00Z');

before(async () => {
  // '::'로 열면 127.0.0.1과 ::1 양쪽에서 접속할 수 있어서, IP가 다른 두 손님을 만들 수 있다.
  server = app.listen(0, '::');
  await new Promise((resolve) => server.once('listening', resolve));
  port = server.address().port;
});

after(() => {
  server.close();
});

beforeEach(() => {
  // 토큰과 실패 기록은 모듈 안에 남는다. 테스트마다 시계를 하루 뒤로 보내면
  // 앞 테스트의 것이 전부 만료되어, 초기화용 코드를 따로 열어둘 필요가 없다.
  // Date만 가짜로 바꾼다. 타이머까지 바꾸면 실제 HTTP 요청이 멈춘다.
  clock += 24 * HOUR;
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date'], now: clock });
});

function call(method, path, { token, body, host = '127.0.0.1' } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  return fetch(`http://${host}:${port}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function login(password, options) {
  return call('POST', '/api/login', { ...options, body: { password } });
}

async function getToken() {
  const response = await login('correct-password');
  return (await response.json()).accessToken;
}

// 토큰이 살아 있는지는 로그아웃 창구로 확인한다. RCON을 타지 않는 유일한 보호 창구다.
async function tokenWorks(token) {
  const response = await call('POST', '/api/logout', { token });
  return response.status === 200;
}

async function failTimes(count) {
  for (let i = 0; i < count; i += 1) {
    assert.equal((await login('wrong')).status, 401);
  }
}

test('the right password returns a token', async () => {
  const response = await login('correct-password');

  assert.equal(response.status, 200);
  assert.ok((await response.json()).accessToken);
});

test('a wrong password is 401', async () => {
  assert.equal((await login('wrong')).status, 401);
});

test('a missing or non-string password is 401, not 500', async () => {
  assert.equal((await call('POST', '/api/login')).status, 401);
  assert.equal((await login(12345)).status, 401);
  assert.equal((await login(['correct-password'])).status, 401);
});

test('after 5 failures even the right password gets 429', async () => {
  await failTimes(5);

  assert.equal((await login('correct-password')).status, 429);
});

test('the lock ends 15 minutes after the first failure', async () => {
  await failTimes(5);

  mock.timers.setTime(clock + 15 * MINUTE - 1);
  assert.equal((await login('correct-password')).status, 429);

  mock.timers.setTime(clock + 15 * MINUTE);
  assert.equal((await login('correct-password')).status, 200);
});

test('a successful login resets the failure count', async () => {
  await failTimes(4);
  assert.equal((await login('correct-password')).status, 200);
  await failTimes(4);

  assert.equal((await login('correct-password')).status, 200);
});

test('one locked address does not lock another', async () => {
  await failTimes(5);

  assert.equal((await login('correct-password', { host: '[::1]' })).status, 200);
});

test('every protected route rejects a request without a token', async () => {
  const routes = [
    ['POST', '/api/stop'],
    ['POST', '/api/console'],
    ['GET', '/api/whitelist'],
    ['POST', '/api/whitelist'],
    ['DELETE', '/api/whitelist/Steve'],
    ['GET', '/api/logs'],
    ['POST', '/api/logout'],
  ];

  for (const [method, path] of routes) {
    assert.equal((await call(method, path)).status, 401, `${method} ${path}`);
  }
});

test('a token works just before 12 hours', async () => {
  const token = await getToken();
  mock.timers.setTime(clock + 12 * HOUR - 1);

  assert.equal(await tokenWorks(token), true);
});

test('a token stops working at 12 hours', async () => {
  const token = await getToken();
  mock.timers.setTime(clock + 12 * HOUR);

  assert.equal(await tokenWorks(token), false);
});

test('logout makes the token useless', async () => {
  const token = await getToken();

  assert.equal(await tokenWorks(token), true);
  assert.equal(await tokenWorks(token), false);
});

test('a new login replaces the old token', async () => {
  const first = await getToken();
  const second = await getToken();

  assert.equal(await tokenWorks(first), false);
  assert.equal(await tokenWorks(second), true);
});

test('the server refuses to start with an empty password', () => {
  const result = spawnSync(process.execPath, ['index.js'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, DASHBOARD_PASSWORD: '', PORT: '0' },
    encoding: 'utf8',
    // 검사가 사라지면 서버가 켜진 채 끝나지 않으므로, 시간 제한으로 실패하게 한다.
    timeout: 5000,
  });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /DASHBOARD_PASSWORD is empty/);
});
