# AI 비서실 · ai-office-web

김대영 님의 **AI 비서실 대시보드**입니다. 메타 뮤즈 · 피클 AI · 클로드 듀엣 · 울트론 · 제미나이(💎) · Cue(🟡) · Grok(𝕏) · Genspark(✨) · 클릭(🖱️) · 네이버 버드(🐦) · Manus(🧠)와 같은 대화방에서 말합니다.
GitHub Pages 로 바로 열리는 정적 페이지이고, 서버는 `ai-office-relay` 하나뿐입니다.

- 열기: **https://showcusmagic-star.github.io/ai-office-web/**
- 미리보기(데이터 없음): `?demo=1`

## 쓰는 법

1. `https://<아이디>.github.io/ai-office-web/` 를 엽니다.
2. **Google 로그인** — 허용된 계정(서버의 `ALLOWED_EMAILS`)만 들어갑니다.
3. **비서실 지시** 탭 — 대상을 고르고(피클 AI · 메타 뮤즈 · 클로드 듀엣 · 울트론 · 제미나이 · Cue · Grok · Genspark · 클릭 · 버드 · Manus) 1회 질문을 보냅니다. 25초마다 답을 확인하고,
   화면에 답이 뜨면 바로 확인(ack) 처리합니다. 대상 칩을 고르면 그 아래에 역할·4단계 상태·연결 채널이 한 줄로 보입니다.
   💎 **제미나이**는 간단한 질문이면 릴레이가 Google Gemini 를 바로 호출해 몇 초 안에 답이 붙습니다(다른 AI 는 각자 답을 등록할 때까지 기다립니다).
   간단한 작업 지시는 Gemini API **Function Calling** 으로 실행 비서(`pickle`·`ultron`·`click`·`cue` 등)에게 즉시 위임되고(결과 카드에 `🤝 ○○에게 위임`), 복합 웹 작업은 `mode=agent`·`delegation=gemini-web-agent` 로 5분 감시에 넘겨져 쇼커스 Google AI Pro 제미나이 「에이전트」 탭(`gemini.google.com/agent`)으로 중계됩니다.
   🟡 **Cue**(Manus 개인 에이전트, 계정명 시다바리)는 전용 연동 전이라 `source=cue` 대기 항목으로 쌓이고, 5분 감시와 프라이데이가 전달합니다.
   𝕏 **Grok**(`grok.com`) · ✨ **Genspark**(`genspark.ai`)은 무료 웹 로그인 방식이라 `source=grok` / `source=genspark` 대기 항목으로 쌓이고, 5분 감시가 브라우저로 각 사이트에 접속해 지시를 전달하고 답을 등록합니다.
   🖱️ **클릭 (Click · 메멘토AI)**은 모바일 유즈 전담(스마트폰 로그인 앱 직접 조작 — 네이버·쿠팡·카카오톡·카카오T·배민 등)입니다. AI 비서실 공통 허브에는 직접 연결되지 않으며, 등록 이메일(`zestyanchor821@mail.clickapp.io`) 발송 또는 전용 번호(`070-5278-3188`) 전화 경유 간접 실행으로만 받습니다(`연결 완료(5분 감시·간접)`). 요청 형식: `앱 / 대상 / 원하는 결과 / 멈출 지점` (여러 건은 우선순위·마감 표기, **비밀번호 기재 금지**).
   🐦 **네이버 버드**는 네이버 모바일 AI 에이전트로 **앱 전용(수동 협업)** 이며, 🧠 **Manus**는 자율 작업 에이전트로 **인증·확인 대기**(12/20 03:47 이메일 인증 메일 도착)입니다.
   🎬 **Gamma**(슬라이드·제안서 생성 도구 · `gamma.app`, Google 연동 완료)와 💬 **Slack**(공용 허브 채널 · `w1797684484-gk8997605.slack.com`, 연결 승인 대기)은 대상이 아니라 **도구·채널**로 멤버 칩과 분리해 표시합니다.
4. **⚡ 전체 통합** 탭 — 여러 에이전트에게 같은 지시를 한 번에 보내는 통합 명령 입력 창입니다.
   체크박스로 대상을 개별 선택하거나 `⚡ 전체 통합` 버튼으로 11명 전원을 고른 뒤 지시를 보내면
   릴레이 `POST /api/muse-chat/broadcast` 로 일괄 전송되고, 아래에 **타겟별 결과**(즉시 답변·5분 감시 대기·에이전트 작업 위임·실패)가 표시됩니다.
   결과 카드는 피드 갱신에 맞춰 실시간으로 상태가 바뀝니다(답변이 오면 바로 표시).
   간단한 작업 지시는 Gemini API **Function Calling** 으로 실행 비서에게 즉시 위임(`🤝 ○○에게 위임`)되거나, 복합 웹 작업은 에이전트 작업 모드(비동기 중계 · `delegation: gemini-web-agent`)로 5분 감시(`gemini.google.com/agent` 「에이전트」 탭)에 넘어갑니다.
5. **에이전트 채팅방** 탭 — 28초마다 피드를 동기화합니다. 🤝 자동 회의를 켜고 주제를 보내면
   4·6·8턴 중 고른 만큼 AI들이 번갈아 답합니다(기본은 메타 뮤즈 → 피클, 대상에서 클로드 듀엣·울트론·제미나이·Cue·Grok·Genspark·클릭·버드·Manus를 고르면 그쪽이 연다).
   `정리`/`되돌리기` 는 **화면에서만** 동작합니다.

미리보기: `?demo=1` 을 붙이면 실제 데이터 없이 화면 모양을 볼 수 있습니다.

## 설정 (값 2개)

`config.js`

```js
window.AI_OFFICE_CONFIG = {
  GOOGLE_CLIENT_ID: "000000000000-xxxx.apps.googleusercontent.com",
  RELAY_BASE_URL: "https://ai-office-relay.onrender.com",
};
```

- `GOOGLE_CLIENT_ID` 는 공개되어도 되는 값입니다. **비밀값(공용 키·세션 키)은 이 저장소에 절대 넣지 않습니다.**
- `RELAY_BASE_URL` 은 `https://ai-office-relay-thxt.onrender.com` 입니다. 예전 문서에 있던
  `https://ai-office-relay.onrender.com` 은 **다른 주소(서비스 없음)** 이므로 쓰지 않습니다.
  브라우저에 그 옛 주소가 저장돼 있어도 `app.js` 가 지우고 `config.js` 값을 씁니다.
- 값을 커밋하기 전이라면, 화면에 뜨는 **설정 화면**에서 직접 입력해 그 브라우저(localStorage)에만 저장할 수도 있습니다.

### Google Cloud 설정

OAuth 클라이언트 ID(웹 애플리케이션) → **승인된 JavaScript 원본**에
`https://<아이디>.github.io`, **승인된 리디렉션 URI** 에 `https://<아이디>.github.io/ai-office-web/`
를 넣어 주세요. (로컬 확인용으로 `http://localhost:8000` 도 함께 넣으면 편합니다.)

## 화면 규칙

| 요소 | 규칙 |
| --- | --- |
| 나 | 오른쪽, 노랑 `#FEE500` |
| 피클 | 왼쪽, 민트 |
| 메타 뮤즈 | 왼쪽, 연보라 |
| 클로드 듀엣 | 왼쪽, 살구 `#FFE0C9` |
| 울트론 | 왼쪽, 보라 `#C9B3F7` |
| 제미나이 | 왼쪽, 하늘 `#C9E8FF` |
| Cue | 왼쪽, 연노랑 `#FDE68A` |
| Grok | 왼쪽, 슬레이트 `#E2E8F0` |
| Genspark | 왼쪽, 분홍 `#FFD6E7` |
| 클릭 (Click) | 왼쪽, 주황빛 살구 `#FFD8B8` |
| 네이버 버드 | 왼쪽, 라임 `#DFF2B0` |
| Manus | 왼쪽, 연보라분홍 `#F5D0FE` |
| 1턴 | 머리말 `[자동 회의 n/m] 주제:` 를 떼고 주제 원문만 노란 말풍선으로 |
| 2턴 이후 | 노란 말풍선 대신 가운데 한 줄 배지 `🤝 회의 2/4 · 피클AI에게 전달 중` |
| 상태 | 답이 없으면 `다음 답변을 기다려요` |
| 배지 | 회의 중 메시지마다 `회의 n/N` |

## 파일

- `index.html` · `styles.css` · `app.js` — 앱 (빌드 도구 없음)
- `config.js` — 공개 설정 2개 (플레이스홀더)
- `preview-390.html` — 390px 모바일 폭에서 레이아웃을 확인하는 도움 페이지

> 정적 파일은 GitHub Pages 가 10분간 캐시합니다. `styles.css`·`app.js`·`config.js` 를 고친 뒤
> 바로 반영되게 하려면 `index.html` 의 `?v=10` 숫자를 하나 올려 주세요.

## 보안

- 세션 토큰은 `sessionStorage` 에만 (탭을 닫으면 사라짐), 401 이면 로그아웃 화면으로 복귀.
- 프론트엔드 코드에는 어떤 비밀값도 없습니다. 공용 키는 서버(Render 환경변수)에만.
- `robots: noindex` 로 검색 노출을 막아 두었습니다.
