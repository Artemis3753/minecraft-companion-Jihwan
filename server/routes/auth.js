import express from 'express';
import crypto from 'node:crypto';

const router = express.Router();

const MAX_FAILURES = 5;
const LOCK_WINDOW_MS = 15 * 60 * 1000;
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

// 발급된 토큰 하나를 모듈 스코프에 들고 있는다.
// 이 파일 밖에서는 보이지 않아서, 토큰을 바꾸려면 여기의 함수를 거쳐야 한다.
// 서버를 재시작하면 사라지는 것도 의도다 — 관리 대상 서버 하나에 비밀번호 하나뿐이라
// 세션을 디스크에 남겨서 얻을 게 없다.
let currentToken = null;

// 발급 시각이 아니라 만료 시각을 저장한다. 검사하는 쪽이 "지금이 이걸 지났나"만
// 보면 되기 때문이다.
let tokenExpiresAt = 0;

// IP -> { count, firstFailedAt }. 전체를 합산하지 않는 이유는, 합산하면 남이 다섯 번
// 틀리는 것만으로 주인이 못 들어오게 되기 때문이다.
const failuresByIp = new Map();

/**
 * 이 IP가 지금 잠겨 있는지 판단한다.
 * 첫 실패부터 15분이 지난 기록은 여기서 지운다. 따로 타이머를 돌리지 않아도 된다.
 *
 * @param {string} ip
 * @returns {boolean}
 */
function isLocked(ip) {
  const record = failuresByIp.get(ip);
  if (!record) {
    return false;
  }

  if (Date.now() - record.firstFailedAt >= LOCK_WINDOW_MS) {
    failuresByIp.delete(ip);
    return false;
  }

  return record.count >= MAX_FAILURES;
}

/**
 * 실패 한 번을 기록한다. 시작 시각은 첫 실패 때만 정해지고 이후에는 늘어나지 않는다.
 *
 * @param {string} ip
 */
function recordFailure(ip) {
  const record = failuresByIp.get(ip);
  if (record) {
    record.count += 1;
  } else {
    failuresByIp.set(ip, { count: 1, firstFailedAt: Date.now() });
  }
}

/**
 * 입력한 비밀번호가 설정값과 같은지 확인한다.
 *
 * !==는 처음 다른 글자에서 멈춰서 응답 시간이 힌트가 될 수 있다. timingSafeEqual은
 * 끝까지 비교하지만 길이가 같아야 해서, 양쪽을 먼저 SHA-256으로 해시해 길이를 맞춘다.
 *
 * @param {unknown} input 요청 본문에서 온 값이라 문자열이 아닐 수 있다
 * @returns {boolean}
 */
function passwordMatches(input) {
  // 본문이 없거나 숫자 같은 것이 오면 해시 함수가 던진다. 막지 않으면 401이 500이 된다.
  if (typeof input !== 'string') {
    return false;
  }

  const sha256 = (value) => crypto.createHash('sha256').update(value).digest();
  return crypto.timingSafeEqual(sha256(input), sha256(process.env.DASHBOARD_PASSWORD));
}

/**
 * 현재 토큰을 버린다. 로그아웃 라우터가 쓴다.
 */
export function clearToken() {
  currentToken = null;
  tokenExpiresAt = 0;
}

/**
 * 대시보드 비밀번호를 토큰으로 교환한다. 토큰을 발급하는 유일한 창구.
 */
router.post('/', (req, res) => {
  // 잠금 검사가 비밀번호 검사보다 앞이어야 한다. 뒤에 두면 잠긴 동안에도 정답을
  // 맞히면 통과되어, 계속 대입해 보는 것을 막지 못한다.
  if (isLocked(req.ip)) {
    return res.status(429).json({ error: 'Too many failed attempts. Try again later.' });
  }

  // Express 5는 본문이 없으면 req.body를 undefined로 둔다. 그대로 구조 분해하면
  // TypeError가 나서 잘못된 요청이 500으로 보고된다.
  const { password } = req.body ?? {};

  // 토큰이 아직 없는 단계라 requireToken의 문구를 쓰면 안 된다. 틀린 것은 비밀번호다.
  if (!passwordMatches(password)) {
    recordFailure(req.ip);
    return res.status(401).json({ error: 'Password does not match.' });
  }

  failuresByIp.delete(req.ip);

  // randomUUID는 암호학적으로 안전한 난수를 쓴다. Math.random()은 예측 가능해서
  // 토큰처럼 맞히면 안 되는 값에는 쓰면 안 된다.
  currentToken = crypto.randomUUID();
  tokenExpiresAt = Date.now() + TOKEN_TTL_MS;

  res.json({ accessToken: currentToken });
});

/**
 * 토큰이 유효한 요청만 통과시키는 미들웨어.
 * 검사를 이 함수 하나로 모은 이유는, 라우트마다 복사해두면 규칙을 바꿀 때
 * 다섯 군데를 빠짐없이 고쳐야 하고 하나만 빠뜨려도 그 창구만 뚫리기 때문이다.
 *
 * @param {express.Request} req
 * @param {express.Response} res
 * @param {express.NextFunction} next
 */
export function requireToken(req, res, next) {
  // "Bearer <토큰>" 형식이라 공백으로 잘라 뒤쪽만 쓴다.
  // 헤더가 아예 없으면 undefined라서 ?. 로 막는다.
  const token = req.headers.authorization?.split(' ')[1];

  // currentToken이 null인 경우(아직 아무도 로그인 안 함)를 따로 막지 않으면,
  // 토큰 없이 온 요청의 undefined와 null이 느슨하게 비교돼 통과할 여지가 생긴다.
  if (!currentToken || Date.now() >= tokenExpiresAt || token !== currentToken) {
    return res.status(401).json({ error: 'Token is invalid' });
  }

  next();
}

export default router;
