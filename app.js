/* AI 비서실 · ai-office-web
 * ---------------------------------------------------------------
 * · 프론트엔드에는 비밀값이 없습니다 (클라이언트 ID = 공개 값).
 * · 세션 토큰은 sessionStorage 에만 저장합니다 (탭을 닫으면 사라짐).
 * · 401 을 받으면 즉시 로그아웃 화면으로 돌아갑니다.
 */
(function () {
  'use strict';

  var CFG = window.AI_OFFICE_CONFIG || {};
  var DEMO = /[?&]demo=1\b/.test(location.search);

  var K = {
    session: 'ai-office.session',
    email: 'ai-office.email',
    turns: 'ai-office.turns',
    cleared: 'ai-office.cleared',
    broadcast: 'ai-office.broadcast',
    relay: 'ai-office.relay',
    client: 'ai-office.client'
  };

  var POLL_DESK = 25000;   // 비서실 지시: 25초
  var POLL_ROOM = 28000;   // 에이전트 채팅방: 28초
  var BURST_EVERY = 5000;  // 보낸 직후 45초 동안은 조금 더 자주
  var BURST_FOR = 45000;
  var ALL_TARGETS = ['pickle', 'ultron', 'muse', 'claude', 'gemini', 'cue', 'grok', 'genspark', 'click', 'bird', 'manus', 'adot'];

  var state = {
    relay: '',
    clientId: '',
    token: '',
    email: '',
    tab: 'desk',
    target: 'muse',
    mode: { desk: 'single', room: 'meeting' },
    turns: { desk: 4, room: 4 },
    feed: [],
    cleared: '',
    allTargets: ALL_TARGETS.slice(),
    allResults: [],
    allBatchId: '',
    pollTimer: null,
    pollDelay: POLL_DESK,
    burstUntil: 0,
    acking: {},
    demo: DEMO
  };

  var refs = {};
  var $ = function (id) { return document.getElementById(id); };

  /* ---------------------------------------------------------- 유틸 */
  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function timeLabel(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function placeholder(value) {
    return !value || /YOUR[-_]|example\.com|000000000000-xxx/i.test(String(value));
  }

  function stripHeader(text) {
    return String(text || '').replace(/^\s*\[자동 회의\s*\d+\s*\/\s*\d+\]\s*주제\s*:\s*/, '').trim();
  }

  function toast(message) {
    if (!refs.toast) return;
    refs.toast.textContent = message;
    refs.toast.classList.remove('hidden');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(function () { refs.toast.classList.add('hidden'); }, 3200);
  }

  /* ---------------------------------------------------------- 설정 */
  // 예전 문서에 남아 있던 주소. 저장돼 있어도 쓰지 않고 config.js 의 주소를 쓴다.
  var STALE_RELAY = 'https://ai-office-relay.onrender.com';

  function normalizeUrl(value) {
    return String(value || '').trim().replace(/\/+$/, '');
  }

  function isStaleRelay(value) {
    return normalizeUrl(value).toLowerCase() === STALE_RELAY;
  }

  function resolveConfig() {
    var storedRelay = sessionStorage.getItem(K.relay) || localStorage.getItem(K.relay) || '';
    if (isStaleRelay(storedRelay)) {
      // 예전 잘못된 주소가 이 브라우저에 저장돼 있으면 지우고 넘어간다.
      sessionStorage.removeItem(K.relay);
      localStorage.removeItem(K.relay);
      storedRelay = '';
    }
    var relay = storedRelay || CFG.RELAY_BASE_URL || '';
    var client = sessionStorage.getItem(K.client) || localStorage.getItem(K.client) || CFG.GOOGLE_CLIENT_ID || '';
    state.relay = normalizeUrl(relay);
    if (isStaleRelay(state.relay)) state.relay = normalizeUrl(CFG.RELAY_BASE_URL);
    state.clientId = String(client).trim();
    return !placeholder(state.relay) && !placeholder(state.clientId);
  }

  function show(screen) {
    refs.setup.classList.toggle('hidden', screen !== 'setup');
    refs.login.classList.toggle('hidden', screen !== 'login');
    refs.app.classList.toggle('hidden', screen !== 'app');
  }

  function showSetup() {
    refs.setupRelay.value = placeholder(state.relay) ? '' : state.relay;
    refs.setupClient.value = placeholder(state.clientId) ? '' : state.clientId;
    show('setup');
  }

  function showLogin(message) {
    refs.loginError.textContent = message || '';
    show('login');
    googleInit();
  }

  function showApp() {
    show('app');
    refs.who.textContent = state.email ? state.email.split('@')[0] : '';
    refs.demoBanner.classList.toggle('hidden', !state.demo);
    render();
    if (!state.demo) poll();
  }

  /* ---------------------------------------------------------- 인증 */
  var LOGIN_ERRORS = {
    email_not_allowed: '이 Google 계정은 허용 목록(ALLOWED_EMAILS)에 없어요. 등록된 계정(showcusmagic@gmail.com · daeyoung826@gmail.com · the.be.beom@gmail.com) 중 하나로 다시 시도해 주세요.',
    email_not_verified: '이 Google 계정은 이메일 인증이 끝나지 않았어요. 인증된 계정으로 다시 시도해 주세요.',
    invalid_google_token: 'Google 로그인 정보를 확인하지 못했어요. 창을 새로고침한 뒤 다시 시도해 주세요.',
    google_login_not_configured: '릴레이 서버에 Google 로그인 설정(GOOGLE_CLIENT_ID)이 아직 없어요. 서버 환경변수를 확인해 주세요.',
    allowed_emails_not_configured: '릴레이 서버에 허용 계정(ALLOWED_EMAILS)이 설정되지 않았어요.',
    relay_not_configured: '릴레이 서버에 공용 키(RELAY_SHARED_KEY)가 아직 설정되지 않았어요.',
    invalid_api_key: '릴레이 서버의 공용 키 설정이 맞지 않아요.',
    auth_required: '로그인이 필요해요. 다시 로그인해 주세요.',
    network: '릴레이 서버에 연결하지 못했어요. 주소가 맞는지 확인해 주세요.'
  };

  function relayLabel() {
    return state.relay ? state.relay.replace(/^https?:\/\//, '') : '';
  }

  function loginErrorMessage(err) {
    var code = err && err.code;
    var message = LOGIN_ERRORS[code] || (err && err.message) || '로그인하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
    return relayLabel() ? message + ' · 릴레이 ' + relayLabel() : message;
  }

  function loginWithIdToken(idToken) {
    refs.loginError.textContent = '';
    api('/api/auth/google', { method: 'POST', body: { id_token: idToken } })
      .then(function (data) {
        state.token = data.session_token;
        state.email = data.email || '';
        sessionStorage.setItem(K.session, state.token);
        sessionStorage.setItem(K.email, state.email);
        showApp();
      })
      .catch(function (err) {
        refs.loginError.textContent = loginErrorMessage(err);
      });
  }

  function logout(message) {
    state.token = '';
    state.email = '';
    state.feed = [];
    sessionStorage.removeItem(K.session);
    sessionStorage.removeItem(K.email);
    clearTimeout(state.pollTimer);
    state.pollTimer = null;
    showLogin(message);
  }

  function googleInit() {
    if (state.demo || placeholder(state.clientId)) return;
    var tries = 0;
    (function waitForGsi() {
      if (window.google && window.google.accounts && window.google.accounts.id) {
        try {
          window.google.accounts.id.initialize({
            client_id: state.clientId,
            callback: function (response) {
              if (response && response.credential) loginWithIdToken(response.credential);
            },
            ux_mode: 'popup',
            auto_select: false,
            cancel_on_tap_outside: true
          });
          window.google.accounts.id.renderButton(refs.gsiButton, {
            type: 'standard', theme: 'filled_black', size: 'large',
            shape: 'pill', text: 'signin_with', locale: 'ko'
          });
        } catch (err) {
          refs.loginError.textContent = 'Google 로그인을 준비하지 못했어요.';
        }
        return;
      }
      if (++tries > 40) {
        refs.loginError.textContent = 'Google 로그인 스크립트를 불러오지 못했어요. 새로고침해 주세요.';
        return;
      }
      setTimeout(waitForGsi, 250);
    })();
  }

  /* ---------------------------------------------------------- API */
  function api(path, options) {
    options = options || {};
    var headers = { Accept: 'application/json' };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (state.token) headers.Authorization = 'Bearer ' + state.token;

    return fetch(state.relay + path, {
      method: options.method || 'GET',
      headers: headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: 'no-store'
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (res.status === 401) {
          logout('세션이 만료됐어요. 다시 로그인해 주세요.');
          var err401 = new Error('unauthorized');
          err401.code = 'unauthorized';
          throw err401;
        }
        if (res.status === 429) {
          var retry = parseInt(res.headers.get('Retry-After') || '30', 10);
          state.pollDelay = Math.min(Math.max(retry, 10) * 1000, 180000);
          var err429 = new Error('요청이 너무 많아요. 잠시 뒤에 다시 시도할게요.');
          err429.code = 'rate_limited';
          throw err429;
        }
        if (!res.ok || data.ok === false) {
          var err = new Error(data.message || data.code || ('요청 실패 (' + res.status + ')'));
          err.code = data.code || 'http_' + res.status;
          throw err;
        }
        return data;
      });
    }).catch(function (err) {
      if (err && err.code) throw err;  // 위에서 만든 오류(unauthorized·rate_limited 등)는 그대로
      var netErr = new Error(LOGIN_ERRORS.network + (relayLabel() ? ' (' + relayLabel() + ')' : ''));
      netErr.code = 'network';
      throw netErr;
    });
  }

  /* ---------------------------------------------------------- 폴링 */
  function baseDelay() {
    return state.tab === 'room' ? POLL_ROOM : POLL_DESK;
  }

  function schedulePoll(delay) {
    clearTimeout(state.pollTimer);
    state.pollTimer = setTimeout(poll, Math.max(2000, delay));
  }

  function poll() {
    if (state.demo || !state.token) return;
    if (document.hidden) { schedulePoll(baseDelay()); return; }
    api('/api/agent-chat/feed?limit=100')
      .then(function (data) {
        state.feed = data.items || [];
        state.pollDelay = baseDelay();
        render();
        schedulePoll(Date.now() < state.burstUntil ? BURST_EVERY : state.pollDelay);
      })
      .catch(function (err) {
        if (err && err.code === 'unauthorized') return;
        if (err && err.code !== 'rate_limited') toast(err.message || '연결이 잠시 끊겼어요.');
        schedulePoll(state.pollDelay || baseDelay());
      });
  }

  /* ---------------------------------------------------------- 그리기 */
  function partyOf(source) {
    if (source === 'pickle') return { cls: 'pickle', name: '피클 AI', emoji: '🥒' };
    if (source === 'claude') return { cls: 'claude', name: '클로드 듀엣', emoji: '🟠' };
    if (source === 'ultron') return { cls: 'ultron', name: '울트론', emoji: '🟣' };
    if (source === 'gemini') return { cls: 'gemini', name: '제미나이', emoji: '💎' };
    if (source === 'cue') return { cls: 'cue', name: 'Cue', emoji: '🟡' };
    if (source === 'grok') return { cls: 'grok', name: 'Grok', emoji: '𝕏' };
    if (source === 'genspark') return { cls: 'genspark', name: 'Genspark', emoji: '✨' };
    if (source === 'click') return { cls: 'click', name: '클릭 (Click)', emoji: '🖱️' };
    if (source === 'bird') return { cls: 'bird', name: '네이버 버드', emoji: '🐦' };
    if (source === 'manus') return { cls: 'manus', name: 'Manus', emoji: '🧠' };
    if (source === 'adot') return { cls: 'adot', name: '에이닷', emoji: '🅰️' };
    return { cls: 'muse', name: '메타 뮤즈', emoji: '🎭' };
  }

  function isMeeting(item) {
    return !!item.meeting_id && (item.max_turns || 1) > 1;
  }

  function badge(item) {
    return isMeeting(item)
      ? '<span class="badge">회의 ' + esc(item.turn_index) + '/' + esc(item.max_turns) + '</span>'
      : '';
  }

  function myRow(item) {
    var meeting = isMeeting(item);
    var text = meeting ? (item.topic || stripHeader(item.message)) : item.message;
    return '' +
      '<div class="row me">' +
        '<div class="bubble-col">' +
          '<div class="who-line"><span>나</span>' + badge(item) + '</div>' +
          '<div class="bubble me">' + esc(text) + '</div>' +
          '<div class="meta">' + esc(timeLabel(item.created_at)) + '</div>' +
        '</div>' +
        '<div class="avatar me">🙋</div>' +
      '</div>';
  }

  function relayRow(item) {
    var party = partyOf(item.source);
    var done = !!item.reply;
    return '<div class="relay' + (done ? ' done' : '') + '">🤝 회의 ' +
      esc(item.turn_index) + '/' + esc(item.max_turns) + ' · ' +
      esc(party.name.replace(' AI', 'AI')) + '에게 ' + (done ? '전달 완료' : '전달 중') + '</div>';
  }

  function replyRow(item) {
    var party = partyOf(item.source);
    return '' +
      '<div class="row other">' +
        '<div class="avatar ' + party.cls + '">' + party.emoji + '</div>' +
        '<div class="bubble-col">' +
          '<div class="who-line"><span>' + esc(party.name) + '</span>' + badge(item) + '</div>' +
          '<div class="bubble ' + party.cls + '">' + esc(item.reply) + '</div>' +
          '<div class="meta">' + esc(timeLabel(item.replied_at)) + '</div>' +
        '</div>' +
      '</div>';
  }

  function typingRow(item) {
    var party = partyOf(item.source);
    return '' +
      '<div class="row other">' +
        '<div class="avatar ' + party.cls + '">' + party.emoji + '</div>' +
        '<div class="bubble-col">' +
          '<div class="who-line"><span>' + esc(party.name) + '</span>' + badge(item) + '</div>' +
          '<div class="bubble ' + party.cls + ' typing"><i></i><i></i><i></i></div>' +
          '<div class="status">다음 답변을 기다려요</div>' +
        '</div>' +
      '</div>';
  }

  function itemHtml(item) {
    var html = isMeeting(item) && (item.turn_index || 1) > 1 ? relayRow(item) : myRow(item);
    html += item.reply ? replyRow(item) : typingRow(item);
    return html;
  }

  function nearBottom(node) {
    return node.scrollHeight - node.scrollTop - node.clientHeight < 90;
  }

  function paint(node, html) {
    var stick = nearBottom(node);
    node.innerHTML = html;
    if (stick) node.scrollTop = node.scrollHeight;
  }

  var EMPTY_DESK =
    '<div class="empty"><span class="big">💬</span>아래에 지시를 적으면<br>' +
    '피클 AI · 메타 뮤즈 · 클로드 듀엣 · 울트론 · 제미나이 · Cue · Grok · Genspark · 클릭 · 버드 · Manus가 답해요.<br>' +
    '<span class="tiny">Gamma·Slack 같은 도구·채널은 위 칩이 아니라 멤버와 구분해 표시돼요.</span></div>';
  var EMPTY_ROOM =
    '<div class="empty"><span class="big">🤝</span>자동 회의를 켜고 주제를 보내면<br>' +
    'AI들이 차례로 답을 이어 갑니다.<br><span class="tiny">4턴 · 6턴 · 8턴 중에 고를 수 있어요.</span></div>';

  function render() {
    renderRoomDot();
    if (state.tab === 'desk') renderDesk();
    else if (state.tab === 'room') renderRoom();
    else renderAll();
  }

  function renderDesk() {
    var items = state.feed.filter(function (item) { return !item.meeting_id; });
    paint(refs.deskMessages, items.length ? items.map(itemHtml).join('') : EMPTY_DESK);
    ackShown(items);
  }

  function renderRoom() {
    var items = state.feed.filter(function (item) { return !!item.meeting_id; });
    if (state.cleared) {
      var after = new Date(state.cleared).getTime();
      items = items.filter(function (item) {
        return new Date(item.created_at).getTime() > after;
      });
      if (!items.length) {
        paint(refs.roomMessages,
          '<div class="cleared">화면을 정리했어요.<br>기록은 서버에 그대로 남아 있고,<br>' +
          '<strong>되돌리기</strong>를 누르면 다시 보여요.</div>');
        return;
      }
    }
    paint(refs.roomMessages, items.length ? items.map(itemHtml).join('') : EMPTY_ROOM);
    ackShown(items);
  }

  function renderRoomDot() {
    var pending = state.feed.some(function (item) {
      return !!item.meeting_id && item.status === 'pending';
    });
    refs.roomDot.classList.toggle('hidden', !pending || state.tab === 'room');
  }

  function ackShown(items) {
    if (state.demo) return;
    var ids = items.filter(function (item) {
      return item.status === 'done' && !item.acked && !state.acking[item.id];
    }).map(function (item) { return item.id; });
    if (!ids.length) return;
    ids.forEach(function (id) { state.acking[id] = true; });
    api('/api/muse-chat/replies/ack', { method: 'POST', body: { ids: ids } })
      .then(function () {
        ids.forEach(function (id) {
          var target = state.feed.filter(function (item) { return item.id === id; })[0];
          if (target) target.acked = true;
        });
      })
      .catch(function () {
        ids.forEach(function (id) { delete state.acking[id]; });
      });
  }

  /* ---------------------------------------------------------- 보내기 */
  function sendFrom(pane) {
    var input = pane === 'room' ? refs.roomInput : refs.deskInput;
    var text = (input.value || '').trim();
    if (!text) { input.focus(); return; }

    if (state.demo) {
      toast('미리보기 화면이라 실제로 보내지지 않아요.');
      return;
    }

    var meeting = state.mode[pane] === 'meeting';
    var body = {
      message: text,
      target: pane === 'desk' ? state.target : 'muse',
      meeting_turns: meeting ? state.turns[pane] : 1
    };

    input.disabled = true;
    api('/api/muse-chat/send', { method: 'POST', body: body })
      .then(function (data) {
        input.value = '';
        autoGrow(input);
        state.burstUntil = Date.now() + BURST_FOR;
        if (data.mode === 'meeting' && pane !== 'room') switchTab('room');
        if (data.mode !== 'meeting' && pane !== 'desk') switchTab('desk');
        if (data.item) {
          state.feed.push(data.item);
          render();
        }
        poll();
      })
      .catch(function (err) { toast(err.message || '보내지 못했어요.'); })
      .then(function () { input.disabled = false; input.focus(); });
  }

  /* ---------------------------------------------------------- ⚡ 전체 통합 */
  function syncAllTargets() {
    if (!refs.allTargets) return;
    var boxes = refs.allTargets.querySelectorAll('input[type="checkbox"]');
    state.allTargets = [];
    Array.prototype.forEach.call(boxes, function (box) {
      var on = !!box.checked;
      if (box.parentElement) box.parentElement.classList.toggle('is-on', on);
      if (on) state.allTargets.push(box.value);
    });
    updateAllNote();
  }

  function updateAllNote() {
    var n = state.allTargets.length;
    if (refs.allCount) {
      refs.allCount.textContent = n === ALL_TARGETS.length ? (n + '명 선택 (전체)') : (n + '명 선택');
    }
    if (refs.allNote) {
      if (!n) refs.allNote.textContent = '대상을 1명 이상 선택해 주세요.';
      else if (n === ALL_TARGETS.length) refs.allNote.textContent = '12명 전원에게 같은 지시를 한 번에 보냅니다.';
      else refs.allNote.textContent = '선택: ' + state.allTargets.map(function (t) {
        var p = partyOf(t);
        return p.emoji + ' ' + p.name;
      }).join(', ');
    }
    if (refs.allSelect) refs.allSelect.classList.toggle('is-on', n === ALL_TARGETS.length);
  }

  function allResultError(res) {
    return (res && (res.error || res.gemini_error || res.grok_error || res.genspark_error)) || '';
  }

  function allStatus(res, live) {
    var err = allResultError(res);
    if (res.ok === false) return { cls: 'fail', text: '⚠️ 실패' + (err ? ' · ' + err : '') };
    if (res.delegated_to) return { cls: 'done', text: '🤝 ' + partyOf(res.delegated_to).name + '에게 위임' };
    if (live && live.status === 'done') return { cls: 'done', text: res.auto_replied ? '✅ 즉시 답변' : '✅ 완료' };
    if (res.agent_mode || (live && live.mode === 'agent')) {
      var delegation = res.delegation || (live && live.delegation) || '';
      var where = delegation === 'gemini-web-agent' ? '제미나이 에이전트 탭' : (delegation || '에이전트 위임');
      return { cls: 'pending', text: '🤖 작업 위임 · 5분 감시 (' + where + ')' };
    }
    if (err && err !== 'not_configured') return { cls: 'pending', text: '⏳ 5분 감시 대체 (' + err + ')' };
    if (res.target === 'muse') return { cls: 'pending', text: '⏳ 대기 · 메타 뮤즈' };
    if (res.target === 'ultron') return { cls: 'pending', text: '⏳ 대기 · 울트론 연동' };
    if (res.target === 'bird') return { cls: 'pending', text: '⏳ 대기 · 앱 전용(수동 협업)' };
    if (res.target === 'manus') return { cls: 'pending', text: '⏳ 대기 · 인증·확인 대기' };
    if (res.target === 'adot') return { cls: 'pending', text: '⏳ 대기 · 5분 감시 전달 (all.adot.ai)' };
    return { cls: 'pending', text: '⏳ 대기 · 5분 감시 전달' };
  }

  function renderAll() {
    if (!refs.allResults) return;
    updateAllNote();
    var html;
    if (!state.allResults.length) {
      html = '<div class="empty"><span class="big">⚡</span>위에서 대상을 고르고 지시를 보내면<br>타겟별 결과가 여기에 표시됩니다.<br>' +
        '<span class="tiny">제미나이는 질문이면 즉시, 작업 지시는 5분 감시가 웹 에이전트로 처리해요.</span></div>';
    } else {
      html = state.allResults.map(function (res) {
        var live = null;
        if (res.item && res.item.id) {
          live = state.feed.filter(function (item) { return item.id === res.item.id; })[0] || null;
        }
        var item = live || res.item || {};
        var party = partyOf(res.target);
        var st = allStatus(res, live);
        var delegation = item.delegation || res.delegation || '';
        var tag = '';
        if (res.delegated_to) {
          var dItem = res.delegated_item_id
            ? state.feed.filter(function (x) { return x.id === res.delegated_item_id; })[0]
            : null;
          var dState = dItem ? (dItem.status === 'done' ? '✅ 완료' : '⏳ 대기') : '⏳ 대기';
          tag = '<div><span class="bres-tag">🤝 ' + esc(partyOf(res.delegated_to).name) +
            '에게 위임 · 위임 항목 ' + dState + '</span></div>';
        } else if (res.agent_mode || item.mode === 'agent') {
          tag = '<div><span class="bres-tag">🤖 에이전트 작업 모드' +
            (delegation ? ' · ' + esc(delegation) : '') + '</span></div>';
        }
        var body;
        if (item.reply) {
          body = esc(item.reply.length > 220 ? item.reply.slice(0, 220) + ' …' : item.reply);
        } else if (res.ok === false) {
          body = esc(allResultError(res) || '전송하지 못했어요.');
        } else {
          body = '답변이 등록되면 여기에 바로 표시돼요.';
        }
        return '<div class="bres">' +
          '<div class="bres-top">' +
            '<span class="avatar ' + party.cls + '">' + party.emoji + '</span>' +
            '<span class="bres-name">' + esc(party.name) + '</span>' +
            '<span class="bres-status ' + st.cls + '">' + esc(st.text) + '</span>' +
          '</div>' + tag +
          '<div class="bres-msg">' + body + '</div>' +
        '</div>';
      }).join('');
    }
    paint(refs.allResults, html);
    var shown = state.feed.filter(function (item) {
      return state.allResults.some(function (r) { return r.item && r.item.id === item.id; });
    });
    ackShown(shown);
  }

  function saveBroadcast() {
    try {
      sessionStorage.setItem(K.broadcast, JSON.stringify({ batchId: state.allBatchId, results: state.allResults }));
    } catch (err) { /* 무시 */ }
  }

  function restoreBroadcast() {
    try {
      var saved = JSON.parse(sessionStorage.getItem(K.broadcast) || 'null');
      if (saved && Array.isArray(saved.results)) {
        state.allBatchId = saved.batchId || '';
        state.allResults = saved.results;
      }
    } catch (err) { /* 무시 */ }
  }

  function sendAll() {
    var text = (refs.allInput.value || '').trim();
    if (!text) { refs.allInput.focus(); return; }
    syncAllTargets();
    if (!state.allTargets.length) { toast('대상을 1명 이상 선택해 주세요.'); return; }
    if (state.demo) { toast('미리보기 화면이라 실제로 보내지지 않아요.'); return; }

    refs.allSend.disabled = true;
    api('/api/muse-chat/broadcast', {
      method: 'POST',
      body: { message: text, targets: state.allTargets.slice(), meeting_turns: 1 }
    }).then(function (data) {
      refs.allInput.value = '';
      autoGrow(refs.allInput);
      state.allBatchId = data.batch_id || '';
      state.allResults = (data.results || []).map(function (r) {
        return {
          target: r.target,
          ok: r.ok !== false,
          auto_replied: !!r.auto_replied,
          agent_mode: !!r.agent_mode,
          delegation: r.delegation || null,
          planner_action: r.planner_action || null,
          delegated_to: r.delegated_to || null,
          delegated_item_id: r.delegated_item_id || null,
          gemini_error: r.gemini_error || null,
          grok_error: r.grok_error || null,
          genspark_error: r.genspark_error || null,
          error: r.error || null,
          item: r.item || null
        };
      });
      (data.items || []).forEach(function (item) {
        if (!item || !item.id) return;
        if (!state.feed.some(function (x) { return x.id === item.id; })) state.feed.push(item);
      });
      saveBroadcast();
      state.burstUntil = Date.now() + BURST_FOR;
      render();
      var failed = (data.failed || []).length;
      toast(failed ? (data.sent + '명 전송 · ' + failed + '명 실패') : (data.sent + '명에게 한 번에 보냈어요'));
      poll();
    }).catch(function (err) {
      toast(err.message || '통합 지시를 보내지 못했어요.');
    }).then(function () {
      refs.allSend.disabled = false;
      refs.allInput.focus();
    });
  }

  /* ---------------------------------------------------------- UI 배선 */
  function autoGrow(node) {
    node.style.height = 'auto';
    node.style.height = Math.min(node.scrollHeight, 132) + 'px';
  }

  function switchTab(tab) {
    state.tab = tab;
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (node) {
      var active = node.dataset.tab === tab;
      node.classList.toggle('is-active', active);
      node.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    Array.prototype.forEach.call(document.querySelectorAll('.pane'), function (node) {
      node.classList.toggle('hidden', node.dataset.pane !== tab);
    });
    render();
    if (!state.demo) schedulePoll(1500);
  }

  function wireMode(pane) {
    var group = document.querySelector('[data-mode-group="' + pane + '"]');
    var turnsBox = document.querySelector('[data-turns-group="' + pane + '"]');

    group.addEventListener('click', function (event) {
      var modeBtn = event.target.closest('.mode');
      if (modeBtn) {
        state.mode[pane] = modeBtn.dataset.mode;
        Array.prototype.forEach.call(group.querySelectorAll('.mode'), function (node) {
          node.classList.toggle('is-active', node === modeBtn);
        });
        turnsBox.hidden = state.mode[pane] !== 'meeting';
        var box = pane === 'room' ? refs.roomInput : refs.deskInput;
        box.placeholder = state.mode[pane] === 'meeting'
          ? '회의 주제를 적어 주세요'
          : (pane === 'desk' ? '비서실에 지시하거나 질문하세요' : '한 번만 물어볼 내용을 적어 주세요');
        return;
      }
      var pill = event.target.closest('.pill');
      if (pill) {
        state.turns[pane] = parseInt(pill.dataset.turns, 10) || 4;
        Array.prototype.forEach.call(turnsBox.querySelectorAll('.pill'), function (node) {
          node.classList.toggle('is-active', node === pill);
        });
        saveTurns();
      }
    });
    turnsBox.hidden = state.mode[pane] !== 'meeting';
  }

  function saveTurns() {
    var payload = { desk: state.turns.desk, room: state.turns.room };
    sessionStorage.setItem(K.turns, JSON.stringify(payload));
  }

  function restoreTurns() {
    try {
      var saved = JSON.parse(sessionStorage.getItem(K.turns) || '{}');
      ['desk', 'room'].forEach(function (pane) {
        var value = parseInt(saved[pane], 10);
        if ([4, 6, 8].indexOf(value) >= 0) state.turns[pane] = value;
      });
    } catch (err) { /* 무시 */ }
    ['desk', 'room'].forEach(function (pane) {
      var turnsBox = document.querySelector('[data-turns-group="' + pane + '"]');
      if (!turnsBox) return;
      Array.prototype.forEach.call(turnsBox.querySelectorAll('.pill'), function (node) {
        node.classList.toggle('is-active', parseInt(node.dataset.turns, 10) === state.turns[pane]);
      });
    });
  }

  function showTargetNote() {
    if (!refs.targetNote) return;
    var chip = refs.targetRow.querySelector('.chip.is-active');
    refs.targetNote.textContent = (chip && chip.dataset.note) ? chip.dataset.note : '';
  }

  function wire() {
    refs = {
      setup: $('setup-view'), login: $('login-view'), app: $('app-view'),
      setupRelay: $('setup-relay'), setupClient: $('setup-client'),
      setupSave: $('setup-save'), setupError: $('setup-error'),
      gsiButton: $('gsi-button'), loginError: $('login-error'),
      who: $('who'), logout: $('logout'),
      demoBanner: $('demo-banner'),
      deskMessages: $('desk-messages'), roomMessages: $('room-messages'),
      deskInput: $('desk-input'), roomInput: $('room-input'),
      deskSend: $('desk-send'), roomSend: $('room-send'),
      targetRow: $('target-row'),
      targetNote: $('target-note'),
      allTargets: $('all-targets'), allSelect: $('all-select'), allClear: $('all-clear'),
      allResults: $('all-results'), allInput: $('all-input'), allSend: $('all-send'),
      allCount: $('all-count'), allNote: $('all-note'),
      tidy: $('tidy'), undo: $('undo-tidy'),
      roomDot: $('room-dot'), toast: $('toast')
    };

    refs.setupSave.addEventListener('click', function () {
      var relay = normalizeUrl(refs.setupRelay.value);
      var client = (refs.setupClient.value || '').trim();
      if (isStaleRelay(relay)) {
        refs.setupError.textContent = '예전 주소예요. https://ai-office-relay-thxt.onrender.com 을 넣어 주세요.';
        return;
      }
      if (!/^https?:\/\//.test(relay)) {
        refs.setupError.textContent = '릴레이 주소는 https:// 로 시작해야 해요.';
        return;
      }
      if (!/\.apps\.googleusercontent\.com$/.test(client)) {
        refs.setupError.textContent = '클라이언트 ID 는 …apps.googleusercontent.com 으로 끝나요.';
        return;
      }
      state.relay = relay;
      state.clientId = client;
      localStorage.setItem(K.relay, relay);
      localStorage.setItem(K.client, client);
      refs.setupError.textContent = '';
      showLogin();
    });

    refs.logout.addEventListener('click', function () { logout(''); });

    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (node) {
      node.addEventListener('click', function () { switchTab(node.dataset.tab); });
    });

    refs.targetRow.addEventListener('click', function (event) {
      var chip = event.target.closest('.chip');
      if (!chip) return;
      state.target = chip.dataset.target;
      Array.prototype.forEach.call(refs.targetRow.querySelectorAll('.chip'), function (node) {
        node.classList.toggle('is-active', node === chip);
      });
      showTargetNote();
    });

    showTargetNote();

    wireMode('desk');
    wireMode('room');

    refs.deskSend.addEventListener('click', function () { sendFrom('desk'); });
    refs.roomSend.addEventListener('click', function () { sendFrom('room'); });

    refs.allTargets.addEventListener('change', function () { syncAllTargets(); });
    refs.allSelect.addEventListener('click', function () {
      Array.prototype.forEach.call(refs.allTargets.querySelectorAll('input[type="checkbox"]'), function (box) {
        box.checked = true;
      });
      syncAllTargets();
      toast('12명 전원을 선택했어요');
    });
    refs.allClear.addEventListener('click', function () {
      Array.prototype.forEach.call(refs.allTargets.querySelectorAll('input[type="checkbox"]'), function (box) {
        box.checked = false;
      });
      syncAllTargets();
    });
    refs.allSend.addEventListener('click', function () { sendAll(); });
    refs.allInput.addEventListener('input', function () { autoGrow(refs.allInput); });
    refs.allInput.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        sendAll();
      }
    });
    syncAllTargets();

    [[refs.deskInput, 'desk'], [refs.roomInput, 'room']].forEach(function (pair) {
      var box = pair[0];
      box.addEventListener('input', function () { autoGrow(box); });
      box.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
          event.preventDefault();
          sendFrom(pair[1]);
        }
      });
    });

    refs.tidy.addEventListener('click', function () {
      state.cleared = new Date().toISOString();
      sessionStorage.setItem(K.cleared, state.cleared);
      renderRoom();
      toast('화면만 정리했어요 · 기록은 서버에 그대로 있어요');
    });
    refs.undo.addEventListener('click', function () {
      state.cleared = '';
      sessionStorage.removeItem(K.cleared);
      renderRoom();
    });

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && state.token && !state.demo) poll();
    });
  }

  /* ---------------------------------------------------------- 미리보기 데이터 */
  function demoFeed() {
    var now = Date.now();
    var at = function (sec) { return new Date(now - sec * 1000).toISOString(); };
    return [
      {
        id: 'msg_demo1', source: 'agent-room', status: 'done', acked: true,
        message: '[자동 회의 1/4] 주제: 12월 마술 강의 홍보 문구',
        topic: '12월 마술 강의 홍보 문구',
        reply: '기획 관점에서 한 줄로 잡으면 "회의가 달라지는 90분"이 좋아 보여요. 대상이 기업이면 결과(집중·소통)를, 학교면 아이들의 표정 변화를 앞세우는 게 좋습니다.',
        created_at: at(260), replied_at: at(230),
        meeting_id: 'mtg_demo', turn_index: 1, max_turns: 4, turns_left: 3
      },
      {
        id: 'msg_demo2', source: 'pickle', status: 'done', acked: true,
        message: '[자동 회의 2/4] 주제: 12월 마술 강의 홍보 문구',
        topic: '12월 마술 강의 홍보 문구',
        reply: '실행 관점: 12월은 연말 행사가 몰려서 "당일 설치 30분·정리 10분" 같은 운영 문구가 문의 전환에 도움이 됩니다. 견적 문의 링크는 상단 고정으로 두는 걸 추천해요.',
        created_at: at(200), replied_at: at(170),
        meeting_id: 'mtg_demo', turn_index: 2, max_turns: 4, turns_left: 2
      },
      {
        id: 'msg_demo3', source: 'agent-room', status: 'pending', acked: false,
        message: '[자동 회의 3/4] 주제: 12월 마술 강의 홍보 문구',
        topic: '12월 마술 강의 홍보 문구', reply: null,
        created_at: at(30), replied_at: null,
        meeting_id: 'mtg_demo', turn_index: 3, max_turns: 4, turns_left: 1
      },
      {
        id: 'msg_demo7', source: 'gemini', status: 'done', acked: true,
        message: '내일 30명 기업 청렴교육 90분 구성안 3줄로 잡아 줘',
        topic: '내일 30명 기업 청렴교육 90분 구성안 3줄로 잡아 줘',
        reply: '①도입 15분 — 마술 오프닝으로 청렴 가치에 시선을 모으고 참여 동기를 만듭니다.\n②본격 60분 — 투명성·공정성을 관객 참여형 마술과 사례로 풀어냅니다.\n③마무리 15분 — 팀별 서약 카드 작성과 단체 마술로 마감합니다.',
        created_at: at(420), replied_at: at(419),
        meeting_id: null, turn_index: 1, max_turns: 1, turns_left: 0
      },
      {
        id: 'msg_demo8', source: 'grok', status: 'done', acked: true,
        message: '12월 강의 홍보 문구 아이디어 3개만 뽑아 줘',
        topic: '12월 강의 홍보 문구 아이디어 3개만 뽑아 줘',
        reply: '① “회의가 달라지는 90분” ② “마술 한 동작으로 배우는 청렴” ③ “아이들이 먼저 손드는 특강” — 셋 다 제목과 첫 줄에 쓸 수 있어요.',
        created_at: at(380), replied_at: at(379),
        meeting_id: null, turn_index: 1, max_turns: 1, turns_left: 0
      },
      {
        id: 'msg_demo9', source: 'genspark', status: 'done', acked: true,
        message: '연말 감사 메일 초안 짧게 써 줘',
        topic: '연말 감사 메일 초안 짧게 써 줘',
        reply: '올 한 해 함께해 주셔서 감사합니다. 내년에도 강의와 공연으로 좋은 시간 만들어 가겠습니다. 따뜻한 연말 보내세요.',
        created_at: at(360), replied_at: at(359),
        meeting_id: null, turn_index: 1, max_turns: 1, turns_left: 0
      },
      {
        id: 'msg_demo6', source: 'ultron', status: 'done', acked: true,
        message: '쿠팡 본인인증 다시 통과해 줘',
        topic: '쿠팡 본인인증 다시 통과해 줘',
        reply: '본인인증 통과했고 주문 상태를 확인했어요. 결제는 하지 않았습니다 — 진행할지 알려 주세요.',
        created_at: at(2100), replied_at: at(2060),
        meeting_id: null, turn_index: 1, max_turns: 1, turns_left: 0
      },
      {
        id: 'msg_demo5', source: 'claude', status: 'done', acked: true,
        message: '이번 주 강의 제안서 초안 잡아 줘',
        topic: '이번 주 강의 제안서 초안 잡아 줘',
        reply: '제안서는 ①대상·인원 ②기대효과 ③90분 구성 ④견적 4블록으로 잡았습니다. 초안 링크는 Gmail 초안함에 넣어 뒀어요 — 보내기 전에 확인만 해 주세요.',
        created_at: at(1500), replied_at: at(1480),
        meeting_id: null, turn_index: 1, max_turns: 1, turns_left: 0
      },
      {
        id: 'msg_demo10', source: 'click', status: 'done', acked: true,
        message: '앱: 네이버 지도 / 대상: 부산 마술 강의 / 원하는 결과: 평점 높은 공연장 5곳 임시저장 / 멈출 지점: 저장 확정 직전',
        topic: '네이버 지도 공연장 임시저장',
        reply: '네이버 지도에서 조건에 맞는 공연장 5곳을 찾아 임시저장 목록에 넣어 뒀어요. 저장 확정은 하지 않았습니다.',
        created_at: at(300), replied_at: at(290),
        meeting_id: null, turn_index: 1, max_turns: 1, turns_left: 0
      },
      {
        id: 'msg_demo11', source: 'bird', status: 'pending', acked: false,
        message: '네이버 예약 내역 확인해 줘',
        topic: '네이버 예약 내역 확인', reply: null,
        created_at: at(120), replied_at: null,
        meeting_id: null, turn_index: 1, max_turns: 1, turns_left: 0
      },
      {
        id: 'msg_demo12', source: 'manus', status: 'pending', acked: false,
        message: '이번 주 강의 제안서 초안 정리해 줘',
        topic: '강의 제안서 초안 정리', reply: null,
        created_at: at(90), replied_at: null,
        meeting_id: null, turn_index: 1, max_turns: 1, turns_left: 0
      },
      {
        id: 'msg_demo13', source: 'adot', status: 'pending', acked: false,
        message: '에이닷올에게 오늘 경제 뉴스 쉽게 설명해 달라고 해 줘',
        topic: '에이닷올 경제 뉴스 설명', reply: null,
        created_at: at(60), replied_at: null,
        meeting_id: null, turn_index: 1, max_turns: 1, turns_left: 0
      },
      {
        id: 'msg_demo4', source: 'pickle', status: 'done', acked: true,
        message: '금요일 강의 준비물 챙겨 줘',
        topic: '금요일 강의 준비물 챙겨 줘',
        reply: '트럼프 카드 2덱, 코인, 실크 스카프, 무선 마이크 예비 배터리, 리모컨 확인 목록으로 정리해 뒀어요.',
        created_at: at(900), replied_at: at(880),
        meeting_id: null, turn_index: 1, max_turns: 1, turns_left: 0
      }
    ];
  }

  function demoBroadcast() {
    var find = function (id) {
      return state.feed.filter(function (item) { return item.id === id; })[0] || null;
    };
    return [
      { target: 'gemini', ok: true, auto_replied: true, agent_mode: false, delegation: null, item: find('msg_demo7') },
      { target: 'pickle', ok: true, auto_replied: false, agent_mode: false, delegation: null, item: find('msg_demo4') },
      { target: 'grok', ok: true, auto_replied: false, agent_mode: false, delegation: null, item: find('msg_demo8') },
      { target: 'bird', ok: true, auto_replied: false, agent_mode: false, delegation: null, item: find('msg_demo11') }
    ];
  }

  /* ---------------------------------------------------------- 시작 */
  function boot() {
    wire();
    restoreTurns();
    state.cleared = sessionStorage.getItem(K.cleared) || '';
    restoreBroadcast();

    if (state.demo) {
      state.feed = demoFeed();
      state.email = 'showcusmagic';
      if (!state.allResults.length) state.allResults = demoBroadcast();
      showApp();
      if (/[?&]tab=room\b/.test(location.search)) switchTab('room');
      if (/[?&]tab=all\b/.test(location.search)) switchTab('all');
      return;
    }

    if (!resolveConfig()) { showSetup(); return; }

    state.token = sessionStorage.getItem(K.session) || '';
    state.email = sessionStorage.getItem(K.email) || '';

    if (state.token) {
      show('app');
      refs.who.textContent = state.email ? state.email.split('@')[0] : '';
      api('/api/agent-chat/feed?limit=100')
        .then(function (data) {
          state.feed = data.items || [];
          showApp();
          if (/[?&]tab=room\b/.test(location.search)) switchTab('room');
          if (/[?&]tab=all\b/.test(location.search)) switchTab('all');
        })
        .catch(function (err) {
          if (err && err.code === 'unauthorized') return; // logout() 이 화면을 바꿈
          showLogin(loginErrorMessage(err));
        });
      return;
    }

    showLogin();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
