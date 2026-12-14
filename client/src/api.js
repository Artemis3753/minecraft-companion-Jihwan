// 백엔드 주소. Vite proxy 대신 CORS로 가기로 해서 클라이언트가 주소를 직접 안다.
// 배포 환경마다 달라지므로 .env로 뺐다. Vite는 VITE_ 접두사가 붙은 것만 노출한다.
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

// 백엔드 응답 키(accessToken)와 같은 이름을 써서 둘의 대응을 눈에 보이게 뒀다.
const TOKEN_STORAGE_KEY = 'accessToken';

/**
 * 모든 요청이 거쳐가는 공통 처리.
 *
 * export하지 않는 이유: 화면이 URL과 payload 키를 직접 알게 되면 백엔드 계약이
 * 화면 코드로 새어나간다. 밖으로는 이름 붙은 함수만 내보낸다.
 */
async function request(path, options = {}) {
  const headers = { ...options.headers };

  // 본문이 있을 때만 붙인다. GET에는 알릴 본문이 없다.
  if (options.body) {
    headers['Content-Type'] = 'application/json';
  }

  // 토큰은 화면이 넘겨주지 않는다. sessionStorage를 아는 코드를 이 파일에만
  // 가둬야 저장 위치를 바꿀 때 여기 한 곳만 고치면 된다.
  const token = sessionStorage.getItem(TOKEN_STORAGE_KEY);
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  } catch (error) {
    // status를 붙이지 않는다. Dashboard는 status의 유무로 "백엔드가 503을 줬다"와
    // "백엔드에 닿지 못했다"를 가르므로, 붙이면 회색이어야 할 상황이 빨강이 된다.
    throw new Error('Cannot reach the back end. It may not be running.', { cause: error });
  }

  // fetch는 401·503에도 예외를 던지지 않는다. 응답이 왔다는 것과 성공했다는 것은
  // 다른 사건이라, 성공 여부는 여기서 직접 판단해야 한다.
  if (!response.ok) {
    // 실패 응답은 어느 엔드포인트든 error 키 하나에 문구를 싣는다 (README의 API 계약).
    const body = await response.json().catch(() => ({}));

    // 토큰이 죽었다는 뜻이므로 어느 화면에서 났든 처리는 같다. 화면마다 넣지 않고
    // 모든 요청이 지나는 이 자리에 한 번만 둔다.
    //
    // 로그인 요청은 빼야 한다. 비밀번호가 틀렸을 때도 401인데, 그걸 여기서 가로채면
    // 로그인 화면이 자기 자신으로 새로고침되면서 실패 문구까지 지워진다.
    if (response.status === 401 && path !== '/api/login') {
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);

      // react-router의 navigate 대신 통째로 새로고침한다. 이 파일은 컴포넌트가
      // 아니라서 훅을 쓸 수 없고, 페이지가 처음부터 다시 뜨면 Logs에서 돌고 있던
      // 폴링 타이머처럼 남아 있는 것들까지 확실히 정리된다.
      window.location.href = '/login';
    }

    const error = new Error(body.error ?? `Request failed (${response.status})`);

    // Dashboard가 상태를 초록/빨강/회색 세 가지로 나누려면 "백엔드가 503을 줬다"와
    // "백엔드가 아예 답을 못 했다"를 구분해야 한다. 후자는 fetch 자체가 던지므로
    // status가 없고, 전자만 이 값을 갖는다.
    error.status = response.status;
    throw error;
  }

  return response.json();
}

export async function requestToken(password) {
  return request('/api/login', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

export function saveToken(token) {
  sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
}
export function hasToken() {
  return !!sessionStorage.getItem(TOKEN_STORAGE_KEY);
}

// 서버의 토큰까지 버려야 로그아웃이다. 요청이 실패해도(백엔드가 꺼져 있거나 토큰이
// 이미 만료) 이 탭의 토큰은 지운다 — 버튼을 눌렀는데 로그인 상태가 남으면 안 된다.
export async function logout() {
  try {
    await request('/api/logout', { method: 'POST' });
  } catch (error) {
    console.error(error);
  } finally {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}
export async function getPlayers() {
  return request('/api/players');
}

export async function stopServer() {
  return request('/api/stop', { method: 'POST' });
}

export async function getWhitelist() {
  return request('/api/whitelist');
}

export async function addToWhitelist(targetMojangName) {
  return request('/api/whitelist', {
    method: 'POST',
    body: JSON.stringify({ targetMojangName }),
  });
}

export async function removeFromWhitelist(playerName) {
  // 이름이 경로에 들어가므로 인코딩한다. Minecraft 이름은 영숫자와 _ 뿐이라
  // 실제로 바뀔 일은 없지만, 사용자 입력을 URL에 그대로 붙이지 않는다는 원칙을 지킨다.
  return request(`/api/whitelist/${encodeURIComponent(playerName)}`, {
    method: 'DELETE',
  });
}

export async function sendCommand(command) {
  return request('/api/console', {
    method: 'POST',
    body: JSON.stringify({ command }),
  });
}

export async function getLogs() {
  return request('/api/logs');
}
