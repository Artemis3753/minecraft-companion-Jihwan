import express from 'express';
import { requireToken, clearToken } from './auth.js';

const router = express.Router();

/**
 * 현재 토큰을 서버에서 버린다.
 *
 * 브라우저에서 토큰을 지우는 것만으로는 부족하다. 새어나간 토큰은 만료 시각까지
 * 그대로 통하기 때문에, 서버가 버려야 로그아웃이 된다.
 *
 * requireToken을 거는 이유: 없으면 아무나 이 요청을 보내 주인을 내쫓을 수 있다.
 * 본문을 {} 로 주는 이유: 클라이언트가 성공 응답을 항상 JSON으로 읽는다.
 */
router.post('/', requireToken, (req, res) => {
  clearToken();
  res.json({});
});

export default router;
