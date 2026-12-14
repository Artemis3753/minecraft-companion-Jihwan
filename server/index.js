import app from './app.js';

// 비밀번호가 없으면 아예 시작하지 않는다. 설정이 잘못된 채로 문을 여는 것보다
// 켜지지 않는 편이 낫고, 여기서 멈춰야 원인이 바로 보인다.
// app.js가 아니라 여기서 검사하는 이유: 시작 조건이지 요청 처리 규칙이 아니다.
if (!process.env.DASHBOARD_PASSWORD) {
  console.error('DASHBOARD_PASSWORD is empty. Set it in server/.env and start again.');
  process.exit(1);
}

const port = process.env.PORT || 3001;

app.listen(port, () => {
  console.log(`server listening on port ${port}`);
});
