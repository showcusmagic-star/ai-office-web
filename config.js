/* AI 비서실 · 설정
 * ─────────────────────────────────────────────────────────
 * 여기에는 비밀값을 절대 넣지 않습니다. 클라이언트 ID는 공개되어도 되는 값입니다.
 * 공용 키(RELAY_SHARED_KEY)·세션 키는 오직 Render 환경변수에만 있습니다.
 *
 * 두 값을 채운 뒤 커밋하면 대시보드가 바로 동작합니다.
 * (비워 두면 화면에서 직접 입력해 이 브라우저에만 저장할 수도 있습니다.)
 */
window.AI_OFFICE_CONFIG = {
  // Google Cloud Console → OAuth 클라이언트 ID (웹 애플리케이션)
  GOOGLE_CLIENT_ID: "581043779792-oamg370o3h6d2tobng9gdmh5b12u05qk.apps.googleusercontent.com",

  // Render 에 배포한 릴레이 주소 (끝에 / 없이)
  RELAY_BASE_URL: "https://ai-office-relay-thxt.onrender.com",
};
