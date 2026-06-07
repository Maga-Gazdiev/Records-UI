import {
  setLoading,
  setFlash,
  createState,
  hasSession,
  persistAuth,
  clearAuth,
  persistRegisteredEmail,
  markActivePage,
  applyHeaderAuthUI,
  createApiClient,
  bindHeaderLogout,
  setButtonIcon,
  hydrateIcons,
} from './common.js';
import { createTagPicker, loadNoteTagsByIDs, parseTagsResponse, tagLabel } from './tag-picker.js';

window.__NOTE_UI_STARTED__ = true;
setLoading(true);

let state;
try {
  state = createState();
} catch (error) {
  console.error(error);
  state = {
    apiBase: '/api',
    accessToken: '',
    refreshToken: '',
    userId: 0,
    registeredEmail: '',
  };
}
const api = createApiClient(state);
const autosaveDelay = 700;
const notesPageSize = 6;
const authChannel = 'telegram';
const pendingAuthKeys = {
  requestID: 'noteui_pending_auth_request_id',
  channel: 'noteui_pending_auth_channel',
};

const routes = {
  home: { page: 'home', title: 'Note UI | Главная', authShell: false },
  login: { page: 'login', title: 'Note UI | Вход', authShell: true },
  register: { page: 'register', title: 'Note UI | Регистрация', authShell: true },
  profile: { page: 'profile', title: 'Note UI | Профиль', authShell: false },
  'create-note': { page: 'create-note', title: 'Note UI | Создание заметки', authShell: false },
  'edit-note': { page: 'edit-note', title: 'Note UI | Редактирование заметки', authShell: false },
};

const legacyFileRoutes = {
  '': 'home',
  'index.html': 'home',
  'login.html': 'login',
  'register.html': 'register',
  'profile.html': 'profile',
  'create-note.html': 'create-note',
  'edit-note.html': 'edit-note',
};

const appEl = {
  pageWrap: document.getElementById('page-wrap'),
  view: document.getElementById('appView'),
  flash: document.getElementById('flash'),
  headerLogoutBtn: document.getElementById('headerLogoutBtn'),
  headerLoginLink: document.getElementById('headerLoginLink'),
  headerRegisterLink: document.getElementById('headerRegisterLink'),
};


let cleanupFns = [];

function addCleanup(fn) {
  cleanupFns.push(fn);
}

function runCleanup() {
  cleanupFns.forEach((fn) => fn());
  cleanupFns = [];
}

function syncStateFromStorage() {
  const nextState = createState();
  state.apiBase = nextState.apiBase;
  state.accessToken = nextState.accessToken;
  state.refreshToken = nextState.refreshToken;
  state.userId = nextState.userId;
  state.registeredEmail = nextState.registeredEmail;
}

function readError(response, fallback) {
  return response
    .json()
    .then((data) => (data && data.error ? data.error : fallback))
    .catch(() => fallback);
}

function parsePositiveID(rawValue) {
  const id = Number(rawValue || 0);
  if (!Number.isInteger(id) || id <= 0) {
    return 0;
  }

  return id;
}

function buildRoutePath(name, params = {}) {
  const routeName = routes[name] ? name : 'home';
  const path = routeName === 'home' ? '/' : '/' + routeName;
  const search = new URLSearchParams();

  Object.entries(params || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  });

  const query = search.toString();
  return path + (query ? '?' + query : '');
}

function parseHashRoute(hashValue) {
  const rawHash = String(hashValue || '').replace(/^#/, '');
  const normalized = rawHash.startsWith('/') ? rawHash.slice(1) : rawHash;
  const [rawPath, rawQuery = ''] = normalized.split('?');
  const name = rawPath || 'home';
  return {
    name: routes[name] ? name : 'home',
    params: new URLSearchParams(rawQuery),
  };
}

function routeInfoFromPath(pathname) {
  const cleanPath = String(pathname || '/').replace(/\/+$/, '') || '/';
  const fileName = cleanPath.split('/').pop() || '';

  if (Object.prototype.hasOwnProperty.call(legacyFileRoutes, fileName)) {
    return { name: legacyFileRoutes[fileName], known: true };
  }

  const cleanName = cleanPath.replace(/^\/+/, '') || 'home';
  if (routes[cleanName]) {
    return { name: cleanName, known: true };
  }

  return { name: 'home', known: false };
}

function paramsToObject(params) {
  return Object.fromEntries(params.entries());
}

function routeFromLocation() {
  if (window.location.hash && window.location.hash.startsWith('#/')) {
    return parseHashRoute(window.location.hash);
  }

  const info = routeInfoFromPath(window.location.pathname);
  return {
    name: info.name,
    params: new URLSearchParams(window.location.search),
  };
}

function routeFromHref(href) {
  if (!href || href.startsWith('mailto:') || href.startsWith('tel:')) {
    return null;
  }

  const url = new URL(href, window.location.href);
  if (url.origin !== window.location.origin) {
    return null;
  }

  if (url.hash && url.hash.startsWith('#/')) {
    return parseHashRoute(url.hash);
  }

  const info = routeInfoFromPath(url.pathname);
  if (!info.known) {
    return null;
  }

  return {
    name: info.name,
    params: new URLSearchParams(url.search),
  };
}

function navigate(name, params = {}) {
  const nextPath = buildRoutePath(name, params);
  const currentPath = window.location.pathname + window.location.search;

  if (currentPath === nextPath && !window.location.hash) {
    renderRoute();
    return;
  }

  window.history.pushState({}, '', nextPath);
  renderRoute();
}

function normalizeBrowserUrl() {
  const route = routeFromLocation();
  const nextPath = buildRoutePath(route.name, paramsToObject(route.params));
  const currentPath = window.location.pathname + window.location.search;

  if (window.location.hash || currentPath !== nextPath) {
    window.history.replaceState({}, '', nextPath);
  }
}

function currentHeaderAuthOptions() {
  return {
    showWhenAuth: [appEl.headerLogoutBtn],
    showWhenGuest: [appEl.headerLoginLink, appEl.headerRegisterLink],
  };
}

function syncChrome(routeName) {
  const route = routes[routeName] || routes.home;
  document.title = route.title;
  document.body.dataset.page = route.page;
  appEl.pageWrap.className = route.authShell ? 'app-shell auth-shell' : 'app-shell';
  applyHeaderAuthUI(state, currentHeaderAuthOptions());
  markActivePage(route.page);
}

function setView(html) {
  appEl.view.innerHTML = html;
  hydrateIcons();
}

function homeTemplate() {
  return `
    <section id="guardSection" class="card guard">
      <h1>Страница заметок недоступна</h1>
      <p>Чтобы открыть главную страницу, сначала зарегистрируйтесь и войдите.</p>
      <div class="actions-row">
        <button id="registerCtaBtn" class="btn primary" type="button">Зарегистрироваться</button>
        <button id="loginCtaBtn" class="btn ghost" type="button">Уже есть аккаунт</button>
      </div>
    </section>

    <section id="workspaceSection" class="workspace" hidden>
      <section class="card notes-panel">
        <div class="section-head notes-panel-head">
          <div>
            <h2>Мои заметки</h2>
            <p id="notesCounter" class="section-subtitle">Загружаем заметки...</p>
          </div>
        </div>

        <form id="notesSearchForm" class="notes-search" role="search">
          <label class="notes-search-field">
            <span>Поиск по заметкам</span>
            <input id="notesSearchInput" type="search" name="q" placeholder="Например: книга, идея, задача" autocomplete="off" />
          </label>
          <div class="notes-tag-filter">
            <div class="notes-tag-filter-head">
              <span>Фильтр по тегам</span>
            </div>
            <div id="notesTagList" class="notes-tag-filter-list" aria-label="Фильтр по тегам"></div>
            <button id="notesClearTagsBtn" class="tag-filter-clear" type="button" hidden>Очистить</button>
            <p id="notesTagFilterStatus" class="form-help">Загружаем теги...</p>
          </div>
          <div class="notes-sort-field">
            <span>Сортировка</span>
            <div id="notesSortDropdown" class="notes-sort-dropdown">
              <button id="notesSortButton" class="notes-sort-trigger" type="button" aria-haspopup="listbox" aria-expanded="false" aria-controls="notesSortMenu">
                <span id="notesSortIcon" class="notes-sort-icon" aria-hidden="true"></span>
                <span id="notesSortLabel" class="notes-sort-label">Обновленные сначала</span>
                <span class="notes-sort-chevron" aria-hidden="true"></span>
              </button>
              <select id="notesSortSelect" class="notes-sort-native" name="sort" aria-label="Сортировка заметок" tabindex="-1">
                <option value="updated_at:desc">Обновленные сначала</option>
                <option value="created_at:desc">Новые сначала</option>
                <option value="created_at:asc">Старые сначала</option>
                <option value="title:asc">Название А-Я</option>
                <option value="title:desc">Название Я-А</option>
                <option value="tag_count:desc">Больше тегов</option>
                <option value="tag_count:asc">Меньше тегов</option>
                <option value="relevance:desc">По релевантности</option>
              </select>
              <div id="notesSortMenu" class="notes-sort-menu" role="listbox" aria-label="Сортировка заметок" hidden>
                <button class="notes-sort-option" type="button" role="option" data-value="updated_at:desc" aria-selected="true">
                  <span>Обновленные сначала</span>
                  <small>Сначала недавно измененные</small>
                </button>
                <button class="notes-sort-option" type="button" role="option" data-value="created_at:desc" aria-selected="false">
                  <span>Новые сначала</span>
                  <small>По дате создания</small>
                </button>
                <button class="notes-sort-option" type="button" role="option" data-value="created_at:asc" aria-selected="false">
                  <span>Старые сначала</span>
                  <small>От первых заметок к новым</small>
                </button>
                <button class="notes-sort-option" type="button" role="option" data-value="title:asc" aria-selected="false">
                  <span>Название А-Я</span>
                  <small>Алфавитный порядок</small>
                </button>
                <button class="notes-sort-option" type="button" role="option" data-value="title:desc" aria-selected="false">
                  <span>Название Я-А</span>
                  <small>Обратный алфавит</small>
                </button>
                <button class="notes-sort-option" type="button" role="option" data-value="tag_count:desc" aria-selected="false">
                  <span>Больше тегов</span>
                  <small>Сначала заметки с тегами</small>
                </button>
                <button class="notes-sort-option" type="button" role="option" data-value="tag_count:asc" aria-selected="false">
                  <span>Меньше тегов</span>
                  <small>Сначала без тегов</small>
                </button>
                <button class="notes-sort-option" type="button" role="option" data-value="relevance:desc" aria-selected="false">
                  <span>По релевантности</span>
                  <small>Лучше для поиска</small>
                </button>
              </div>
            </div>
          </div>
          <button id="notesSearchBtn" class="btn primary icon-btn notes-search-action" type="submit" data-icon="search" aria-label="Найти" title="Найти">
            <span class="sr-only">Найти</span>
          </button>
          <button id="notesSearchResetBtn" class="btn ghost icon-btn notes-search-action" type="button" data-icon="close" aria-label="Сбросить поиск" title="Сбросить поиск">
            <span class="sr-only">Сбросить поиск</span>
          </button>
        </form>

        <div id="notesList" class="note-list"></div>

        <nav id="notesPagination" class="pagination" aria-label="Пагинация заметок" hidden>
          <button id="notesPrevBtn" class="btn ghost icon-btn pagination-arrow" type="button" data-icon="arrowLeft" aria-label="Предыдущая страница" title="Предыдущая страница">
            <span class="sr-only">Предыдущая страница</span>
          </button>
          <div class="pagination-info">
            <span id="notesPageInfoDesktop"></span>
            <span id="notesPageInfoMobile"></span>
          </div>
          <button id="notesNextBtn" class="btn ghost icon-btn pagination-arrow" type="button" data-icon="arrowRight" aria-label="Следующая страница" title="Следующая страница">
            <span class="sr-only">Следующая страница</span>
          </button>
        </nav>
      </section>
    </section>
  `;
}

function createNoteTemplate() {
  return `
    <section id="guardSection" class="card guard" hidden>
      <h1>Создание заметки недоступно</h1>
      <p>Чтобы создать заметку, сначала зарегистрируйтесь и войдите.</p>
      <div class="actions-row">
        <button id="registerCtaBtn" class="btn primary" type="button">Зарегистрироваться</button>
        <button id="loginCtaBtn" class="btn ghost" type="button">Уже есть аккаунт</button>
      </div>
    </section>

    <section id="createSection" class="workspace" hidden>
      <section class="card">
        <div class="section-head">
          <h2>Новая заметка</h2>
          <a class="btn ghost" href="/">К списку заметок</a>
        </div>

        <form id="createNoteForm" class="form-grid">
          <label>
            <span>Заголовок</span>
            <input id="createTitleInput" name="title" required />
          </label>
          <label>
            <span>Описание</span>
            <textarea id="createDescriptionInput" name="description" rows="6" required></textarea>
          </label>
          <div id="createTagPicker" class="tag-picker">
            <span>Тэги</span>
            <div class="tag-picker-box">
              <div class="tag-selected-list" data-tag-selected></div>
              <input data-tag-input type="search" placeholder="Найти или создать тэг" autocomplete="off" />
            </div>
            <div class="tag-suggestions" data-tag-suggestions hidden></div>
            <p class="form-help" data-tag-help></p>
          </div>
          <div class="actions-row">
            <button id="createNoteBtn" class="btn primary" type="submit">Создать заметку</button>
            <a class="btn ghost" href="/">Отмена</a>
          </div>
        </form>
      </section>
    </section>
  `;
}

function editNoteTemplate() {
  return `
    <section id="guardSection" class="card guard" hidden>
      <h1>Редактирование недоступно</h1>
      <p>Чтобы редактировать заметку, сначала зарегистрируйтесь и войдите.</p>
      <div class="actions-row">
        <button id="registerCtaBtn" class="btn primary" type="button">Зарегистрироваться</button>
        <button id="loginCtaBtn" class="btn ghost" type="button">Уже есть аккаунт</button>
      </div>
    </section>

    <section id="editorSection" class="workspace" hidden>
      <section class="card">
        <div class="section-head">
          <h2>Редактирование заметки</h2>
          <a class="btn ghost" href="/">Назад к заметкам</a>
        </div>

        <p id="noteMeta" class="note-card-meta">ID: -</p>

        <form id="editNoteForm" class="form-grid">
          <label>
            <span>Заголовок</span>
            <input id="editTitleInput" name="title" required />
          </label>
          <label>
            <span>Описание</span>
            <textarea id="editDescriptionInput" name="description" rows="6" required></textarea>
          </label>
          <div id="editTagPicker" class="tag-picker">
            <span>Тэги</span>
            <div class="tag-picker-box">
              <div class="tag-selected-list" data-tag-selected></div>
              <input data-tag-input type="search" placeholder="Найти или создать тэг" autocomplete="off" />
            </div>
            <div class="tag-suggestions" data-tag-suggestions hidden></div>
            <p class="form-help" data-tag-help></p>
          </div>
          <div class="actions-row">
            <button id="saveNoteBtn" class="btn primary" type="submit">Сохранить изменения</button>
            <a class="btn ghost" href="/">Отмена</a>
          </div>
        </form>
      </section>
    </section>
  `;
}

function loginTemplate() {
  return `
    <section id="loginFormSection" class="card auth-card auth-panel">
      <div class="auth-title-row">
        <span class="auth-mark">01</span>
        <div>
          <h1>Вход</h1>
          <p>Введите данные аккаунта, а затем подтвердите вход кодом из Telegram.</p>
        </div>
      </div>
      <form id="loginForm" class="form-grid">
        <label>
          <span>Email</span>
          <input id="loginEmail" type="email" name="email" required />
        </label>
        <label>
          <span>Пароль</span>
          <input type="password" name="password" required />
        </label>
        <button class="btn primary" type="submit" data-icon="shield">Войти</button>
      </form>
      <p class="auth-note">Нет аккаунта? <a id="toRegisterLink" href="/register">Зарегистрироваться</a></p>
    </section>

    <section id="telegramCodeSection" class="card auth-card auth-panel" hidden>
      <div class="auth-title-row">
        <span class="auth-mark">02</span>
        <div>
          <h1>Код из Telegram</h1>
          <p>Введите шестизначный код, который пришел в Telegram.</p>
        </div>
      </div>

      <form id="telegramCodeForm" class="form-grid">
        <label>
          <span>Код подтверждения</span>
          <input id="telegramCodeInput" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required />
        </label>
        <p class="form-help">Код действует 5 минут. За 5 минут можно отправить не больше 3 кодов.</p>
        <div class="actions-row">
          <button class="btn primary" type="submit" data-icon="check">Подтвердить вход</button>
          <button id="resendCodeBtn" class="btn ghost" type="button" data-icon="refresh">Отправить код еще раз</button>
          <button id="backToLoginBtn" class="btn ghost" type="button" data-icon="arrowLeft">Назад</button>
        </div>
      </form>
    </section>

    <section id="alreadyAuthSection" class="card auth-card" hidden>
      <h1>Вы уже вошли</h1>
      <p>Можно перейти на главную страницу и работать с заметками.</p>
      <a class="btn primary" href="/" data-icon="home">Перейти на главную</a>
    </section>
  `;
}

function registerTemplate() {
  return `
    <section class="card auth-card">
      <h1>Регистрация</h1>
      <form id="registerForm" class="form-grid">
        <label>
          <span>Имя</span>
          <input name="name" required />
        </label>
        <label>
          <span>Фамилия</span>
          <input name="last_name" required />
        </label>
        <label>
          <span>Email</span>
          <input type="email" name="email" required />
        </label>
        <label>
          <span>Пароль</span>
          <input type="password" name="password" required />
        </label>
        <button class="btn primary" type="submit">Создать аккаунт</button>
      </form>
      <p class="auth-note">Уже есть аккаунт? <a id="toLoginLink" href="/login">Войти</a></p>
    </section>
  `;
}

function profileTemplate() {
  return `
    <section id="guardSection" class="card guard">
      <h1>Профиль недоступен</h1>
      <p>Для доступа к профилю сначала зарегистрируйтесь и войдите.</p>
      <div class="actions-row">
        <button id="registerCtaBtn" class="btn primary" type="button">Зарегистрироваться</button>
        <button id="loginCtaBtn" class="btn ghost" type="button">Уже есть аккаунт</button>
      </div>
    </section>

    <section id="profileSection" class="workspace" hidden>
      <section class="card">
        <div class="section-head">
          <h2>Профиль пользователя</h2>
        </div>

        <div class="profile-grid">
          <div class="profile-item"><span>Имя</span><strong id="profileName">-</strong></div>
          <div class="profile-item"><span>Фамилия</span><strong id="profileLastName">-</strong></div>
          <div class="profile-item"><span>Email</span><strong id="profileEmail">-</strong></div>
          <div class="profile-item"><span>User ID</span><strong id="profileUserID">-</strong></div>
          <div class="profile-item"><span>Telegram ID</span><strong id="profileTelegramUserID">-</strong></div>
          <div class="profile-item"><span>Telegram статус</span><strong id="profileTelegramVerified" class="status-badge is-muted">Не привязан</strong></div>
        </div>
      </section>

      <section class="card telegram-bind-card">
        <div class="section-head telegram-section-head">
          <div>
            <h2>Привязка Telegram</h2>
            <p id="telegramBindHelp" class="form-help">Введите ваш Telegram ID. Мы отправим код подтверждения в бота.</p>
          </div>
        </div>

        <div class="telegram-bind-flow">
          <div id="telegramBindPanel" class="telegram-step-card is-active">
            <div class="telegram-step-head">
              <span class="telegram-step-number">1</span>
              <div>
                <h3>Укажите Telegram ID</h3>
                <p>Бот отправит код подтверждения на этот Telegram аккаунт.</p>
              </div>
            </div>
            <form id="telegramBindForm" class="form-stack telegram-bind-form">
              <label class="form-field">
                <span>Telegram User ID</span>
                <input id="telegramUserIDInput" name="telegram_user_id" type="number" min="1" step="1" placeholder="Например: 123456789" required>
              </label>
              <div class="actions-row telegram-actions-row">
                <button id="bindTelegramBtn" class="btn primary" type="submit" data-icon="send">Отправить код</button>
                <button id="checkTelegramBindBtn" class="btn ghost" type="button" data-icon="refresh">Проверить статус</button>
              </div>
            </form>
          </div>

          <div id="telegramVerifyPanel" class="telegram-step-card" hidden>
            <div class="telegram-step-head">
              <span class="telegram-step-number">2</span>
              <div>
                <h3>Подтвердите код</h3>
                <p>Введите код из сообщения Telegram. После этого Telegram будет привязан к аккаунту.</p>
              </div>
            </div>
            <form id="telegramVerifyForm" class="form-stack telegram-code-form" hidden>
              <label class="form-field">
                <span>Код подтверждения</span>
                <input id="telegramVerificationCodeInput" name="verification_code" type="text" inputmode="numeric" autocomplete="one-time-code" placeholder="Код из Telegram" required>
              </label>
              <button id="verifyTelegramBtn" class="btn primary" type="submit" data-icon="check">Подтвердить Telegram</button>
            </form>
          </div>

          <div id="telegramSuccessPanel" class="telegram-success-panel" hidden>
            <strong>Telegram привязан</strong>
            <span>Теперь можно получать коды входа и уведомления от бота.</span>
          </div>
        </div>
      </section>
    </section>
  `;
}

function mountHome() {
  setView(homeTemplate());

  const notesState = {
    items: [],
    page: 1,
    limit: notesPageSize,
    total: 0,
    pages: 1,
    mode: 'list',
    query: '',
    sort: 'updated_at',
    order: 'desc',
    tags: [],
    selectedTagIDs: [],
  };

  const el = {
    guardSection: document.getElementById('guardSection'),
    workspaceSection: document.getElementById('workspaceSection'),
    registerCtaBtn: document.getElementById('registerCtaBtn'),
    loginCtaBtn: document.getElementById('loginCtaBtn'),
    notesList: document.getElementById('notesList'),
    notesCounter: document.getElementById('notesCounter'),
    notesSearchForm: document.getElementById('notesSearchForm'),
    notesSearchInput: document.getElementById('notesSearchInput'),
    notesSearchBtn: document.getElementById('notesSearchBtn'),
    notesSearchResetBtn: document.getElementById('notesSearchResetBtn'),
    notesSortSelect: document.getElementById('notesSortSelect'),
    notesTagList: document.getElementById('notesTagList'),
    notesTagFilterStatus: document.getElementById('notesTagFilterStatus'),
    notesClearTagsBtn: document.getElementById('notesClearTagsBtn'),
    notesSortDropdown: document.getElementById('notesSortDropdown'),
    notesSortButton: document.getElementById('notesSortButton'),
    notesSortIcon: document.getElementById('notesSortIcon'),
    notesSortLabel: document.getElementById('notesSortLabel'),
    notesSortMenu: document.getElementById('notesSortMenu'),
    notesPagination: document.getElementById('notesPagination'),
    notesPrevBtn: document.getElementById('notesPrevBtn'),
    notesNextBtn: document.getElementById('notesNextBtn'),
    notesPageInfoDesktop: document.getElementById('notesPageInfoDesktop'),
    notesPageInfoMobile: document.getElementById('notesPageInfoMobile'),
  };

  function showGuard() {
    el.guardSection.hidden = false;
    el.workspaceSection.hidden = true;
    applyHeaderAuthUI(state, currentHeaderAuthOptions());
    setFlash(appEl.flash, 'Страница недоступна. Сначала зарегистрируйтесь и войдите.', 'warning');
  }

  function showWorkspace() {
    el.guardSection.hidden = true;
    el.workspaceSection.hidden = false;
    setFlash(appEl.flash, '', 'info');
  }

  function resizeTextarea(field) {
    field.style.height = 'auto';
    field.style.height = field.scrollHeight + 'px';
  }

  function setSaveStatus(elStatus, text = '', tone = 'idle') {
    const visibleText = tone === 'error' ? text : '';
    elStatus.textContent = visibleText;
    elStatus.hidden = !visibleText;
    elStatus.className = 'note-save-status is-' + tone;
  }

  function normalizeSearchQuery(value) {
    return String(value || '').trim();
  }

  function readSortValue() {
    const value = String(el.notesSortSelect.value || 'updated_at:desc');
    const [sort, order] = value.split(':');
    return {
      sort: sort || 'updated_at',
      order: order || 'desc',
    };
  }

  function syncSortState() {
    const selected = readSortValue();
    notesState.sort = selected.sort;
    notesState.order = selected.order;
  }

  function sortValueLabel(value) {
    const option = Array.from(el.notesSortSelect.options).find((item) => item.value === value);
    return option ? option.textContent.trim() : 'Сортировка';
  }

  function sortOptions() {
    return Array.from(el.notesSortMenu.querySelectorAll('[data-value]'));
  }

  function setSortDropdownOpen(open) {
    el.notesSortButton.setAttribute('aria-expanded', String(open));
    el.notesSortMenu.hidden = !open;
    el.notesSortDropdown.classList.toggle('is-open', open);
  }

  function syncSortDropdownLabel() {
    const value = el.notesSortSelect.value || 'updated_at:desc';
    el.notesSortLabel.textContent = sortValueLabel(value);
    sortOptions().forEach((option) => {
      const selected = option.dataset.value === value;
      option.setAttribute('aria-selected', String(selected));
    });
  }

  function selectSortValue(value) {
    if (!value) {
      return;
    }

    const changed = el.notesSortSelect.value !== value;
    el.notesSortSelect.value = value;
    syncSortDropdownLabel();
    setSortDropdownOpen(false);

    if (changed) {
      reloadPage(1).catch((error) => setFlash(appEl.flash, error.message, 'danger'));
    }
  }

  function focusSortOption(step) {
    const options = sortOptions();
    if (!options.length) {
      return;
    }

    const activeIndex = options.indexOf(document.activeElement);
    const selectedIndex = Math.max(0, options.findIndex((option) => option.getAttribute('aria-selected') === 'true'));
    const currentIndex = activeIndex >= 0 ? activeIndex : selectedIndex;
    const nextIndex = (currentIndex + step + options.length) % options.length;
    options[nextIndex].focus();
  }

  function initSortDropdown() {
    syncSortDropdownLabel();

    el.notesSortButton.addEventListener('click', () => {
      const isOpen = el.notesSortButton.getAttribute('aria-expanded') === 'true';
      setSortDropdownOpen(!isOpen);
    });

    el.notesSortButton.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowDown' && event.key !== 'Enter' && event.key !== ' ') {
        return;
      }

      event.preventDefault();
      setSortDropdownOpen(true);
      focusSortOption(0);
    });

    el.notesSortMenu.addEventListener('click', (event) => {
      const option = event.target.closest('[data-value]');
      if (!option) {
        return;
      }

      selectSortValue(option.dataset.value);
    });

    el.notesSortMenu.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        setSortDropdownOpen(false);
        el.notesSortButton.focus();
        return;
      }

      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        focusSortOption(event.key === 'ArrowDown' ? 1 : -1);
        return;
      }

      if (event.key === 'Enter' || event.key === ' ') {
        const option = event.target.closest('[data-value]');
        if (option) {
          event.preventDefault();
          selectSortValue(option.dataset.value);
        }
      }
    });

    const closeSortOnOuterClick = (event) => {
      if (!el.notesSortDropdown.contains(event.target)) {
        setSortDropdownOpen(false);
      }
    };
    document.addEventListener('click', closeSortOnOuterClick);
    addCleanup(() => document.removeEventListener('click', closeSortOnOuterClick));
  }

  function selectedTagNames() {
    const selected = new Set(notesState.selectedTagIDs);
    return notesState.tags
      .filter((tag) => selected.has(Number(tag.id || 0)))
      .map((tag) => tagLabel(tag))
      .filter(Boolean)
      .map((name) => '#' + name);
  }

  function selectedTagsText() {
    const names = selectedTagNames();
    return names.length ? `. Теги: ${names.join(', ')}` : '';
  }

  function updateNotesCounter() {
    const count = notesState.total;
    const filterText = selectedTagsText();

    if (notesState.mode === 'search') {
      el.notesCounter.textContent = count
        ? `Найдено: ${count}. Запрос: «${notesState.query}»${filterText}`
        : `По запросу «${notesState.query}» ничего не найдено${filterText}`;
      return;
    }

    el.notesCounter.textContent = count ? `Всего заметок: ${count}${filterText}` : `У вас пока нет заметок${filterText}`;
  }

  function renderPagination() {
    const pageCount = Math.max(1, notesState.pages || 1);
    notesState.page = Math.min(Math.max(notesState.page, 1), pageCount);

    el.notesPagination.hidden = pageCount <= 1;
    el.notesPrevBtn.disabled = notesState.page <= 1;
    el.notesNextBtn.disabled = notesState.page >= pageCount;
    el.notesPageInfoDesktop.textContent = `Страница ${notesState.page} из ${pageCount}`;
    el.notesPageInfoMobile.textContent = `${notesState.page} из ${pageCount}`;
  }

  function createEmptyState() {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = notesState.mode === 'search' || notesState.selectedTagIDs.length
      ? 'Ничего не нашлось. Попробуйте изменить поиск или теги.'
      : 'У вас пока нет заметок';
    return empty;
  }

  function renderNotesPage() {
    el.notesList.innerHTML = '';
    updateNotesCounter();
    renderPagination();

    if (!notesState.items.length) {
      el.notesList.appendChild(createEmptyState());
      return;
    }

    notesState.items.forEach((note) => {
      el.notesList.appendChild(createNoteCard(note));
    });
  }

  function buildQueryString(params) {
    const search = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value === undefined || value === null || value === '') {
        return;
      }

      if (Array.isArray(value)) {
        value.forEach((item) => {
          if (item !== undefined && item !== null && item !== '') {
            search.append(key, String(item));
          }
        });
        return;
      }

      search.set(key, String(value));
    });

    const query = search.toString();
    return query ? '?' + query : '';
  }

  function setSearchButtonsLoading(isLoading) {
    el.notesSearchBtn.disabled = isLoading;
    el.notesSearchResetBtn.disabled = isLoading;
    el.notesSearchBtn.setAttribute('aria-busy', String(isLoading));
    el.notesSearchBtn.setAttribute('aria-label', isLoading ? 'Ищем заметки' : 'Найти');
    el.notesSearchBtn.title = isLoading ? 'Ищем заметки' : 'Найти';
  }

  function reloadCurrentNotes() {
    const nextPage = notesState.items.length <= 1 && notesState.page > 1
      ? notesState.page - 1
      : notesState.page;

    if (notesState.mode === 'search' && notesState.query) {
      return searchNotes(notesState.query, { page: nextPage });
    }

    return loadNotes({ page: nextPage, keepSearchInput: true });
  }

  function renderTagFilter() {
    el.notesTagList.replaceChildren();

    const tags = notesState.tags;
    const filterRoot = el.notesTagList.closest('.notes-tag-filter');
    const hasSelectedTags = notesState.selectedTagIDs.length > 0;
    if (filterRoot) {
      filterRoot.classList.toggle('is-filtering', hasSelectedTags);
    }
    el.notesClearTagsBtn.hidden = !hasSelectedTags;

    if (!tags.length) {
      el.notesTagFilterStatus.hidden = false;
      el.notesTagFilterStatus.textContent = 'Тегов пока нет. Создайте их в новой заметке.';
      return;
    }

    el.notesTagFilterStatus.hidden = true;
    const selected = new Set(notesState.selectedTagIDs);

    tags.forEach((tag) => {
      const id = Number(tag.id || 0);
      const name = tagLabel(tag);
      if (!id || !name) {
        return;
      }

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'tag-filter-chip';
      button.textContent = '#' + name;
      button.setAttribute('aria-pressed', String(selected.has(id)));
      button.addEventListener('click', () => toggleTagFilter(id));
      el.notesTagList.appendChild(button);
    });
  }

  function loadTags() {
    el.notesTagFilterStatus.hidden = false;
    el.notesTagFilterStatus.textContent = 'Загружаем теги...';

    return api
      .apiFetch('/tags?type=note')
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await readError(response, 'Не удалось загрузить теги'));
        }
        return response.json();
      })
      .then((data) => {
        notesState.tags = parseTagsResponse(data);
        renderTagFilter();
      });
  }

  function clearTagFilter() {
    if (!notesState.selectedTagIDs.length) {
      return;
    }

    notesState.selectedTagIDs = [];
    renderTagFilter();
    reloadPage(1).catch((error) => setFlash(appEl.flash, error.message, 'danger'));
  }

  function toggleTagFilter(id) {
    const tagID = Number(id || 0);
    if (!Number.isInteger(tagID) || tagID <= 0) {
      return;
    }

    const index = notesState.selectedTagIDs.indexOf(tagID);
    if (index >= 0) {
      notesState.selectedTagIDs.splice(index, 1);
    } else {
      notesState.selectedTagIDs.push(tagID);
    }

    renderTagFilter();
    reloadPage(1).catch((error) => setFlash(appEl.flash, error.message, 'danger'));
  }

  function normalizeTagIDList(ids) {
    if (!Array.isArray(ids)) {
      return [];
    }

    const seen = new Set();
    const result = [];
    ids.forEach((rawID) => {
      const id = Number(rawID || 0);
      if (Number.isInteger(id) && id > 0 && !seen.has(id)) {
        seen.add(id);
        result.push(id);
      }
    });

    return result;
  }

  function noteTagsByIDs(ids) {
    const idSet = new Set(normalizeTagIDList(ids));
    return notesState.tags.filter((tag) => idSet.has(Number(tag.id || 0)));
  }

  function sameTagIDs(a, b) {
    const left = normalizeTagIDList(a);
    const right = normalizeTagIDList(b);
    if (left.length !== right.length) {
      return false;
    }

    return left.every((id, index) => id === right[index]);
  }

  function rememberTag(tag) {
    const id = Number(tag && tag.id || 0);
    const name = tagLabel(tag);
    if (!Number.isInteger(id) || id <= 0 || !name) {
      return;
    }

    const exists = notesState.tags.some((item) => Number(item.id || 0) === id);
    if (!exists) {
      notesState.tags.push(tag);
      notesState.tags.sort((a, b) => tagLabel(a).localeCompare(tagLabel(b), 'ru'));
      renderTagFilter();
    }
  }

  function createInlineTagPickerRoot() {
    const root = document.createElement('div');
    root.className = 'note-inline-tags tag-picker';
    root.innerHTML = `
      <span>Теги</span>
      <div class="tag-picker-box">
        <div class="tag-selected-list" data-tag-selected></div>
        <button class="note-inline-add-btn" data-tag-add-button type="button" aria-label="Добавить тег">+</button>
        <input data-tag-input type="search" placeholder="Название тега" aria-label="Название тега" autocomplete="off" />
      </div>
      <div class="tag-suggestions" data-tag-suggestions hidden></div>
      <p class="form-help note-inline-tag-help" data-tag-help></p>
    `;
    return root;
  }

  function createNoteCard(note) {
    const card = document.createElement('article');
    card.className = 'note-card';

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'btn danger note-delete-btn';
    deleteBtn.setAttribute('aria-label', 'Удалить заметку #' + note.id);
    deleteBtn.title = 'Удалить';
    setButtonIcon(deleteBtn, 'trash');
    deleteBtn.addEventListener('click', () => {
      if (!window.confirm('Удалить заметку #' + note.id + '?')) {
        return;
      }

      api
        .apiFetch('/notes/' + note.id, { method: 'DELETE' })
        .then(async (response) => {
          if (!response.ok && response.status !== 204) {
            throw new Error(await readError(response, 'Не удалось удалить заметку'));
          }

          setFlash(appEl.flash, 'Заметка удалена', 'success');
          return reloadCurrentNotes();
        })
        .catch((error) => setFlash(appEl.flash, error.message, 'danger'));
    });

    const title = document.createElement('input');
    title.className = 'note-field note-title-field';
    title.type = 'text';
    title.maxLength = 255;
    title.value = note.title || '';
    title.placeholder = 'Название заметки';
    title.setAttribute('aria-label', 'Название заметки #' + note.id);

    const description = document.createElement('textarea');
    description.className = 'note-field note-description-field';
    description.maxLength = 5000;
    description.rows = 2;
    description.value = note.description || '';
    description.placeholder = 'Описание заметки';
    description.setAttribute('aria-label', 'Описание заметки #' + note.id);

    const status = document.createElement('p');
    setSaveStatus(status);

    const tagPickerRoot = createInlineTagPickerRoot();
    let currentTagIDs = normalizeTagIDList(note.tag_ids);
    let lastSavedTagIDs = currentTagIDs.slice();
    let tagSaveTimer = 0;
    let tagVersion = 0;

    let saveTimer = 0;
    let inputVersion = 0;
    let lastSavedTitle = title.value.trim();
    let lastSavedDescription = description.value.trim();

    const save = () => {
      const nextTitle = title.value.trim();
      const nextDescription = description.value.trim();

      if (!nextTitle) {
        setSaveStatus(status, 'Название обязательно', 'error');
        return;
      }

      if (nextTitle === lastSavedTitle && nextDescription === lastSavedDescription) {
        setSaveStatus(status);
        return;
      }

      const version = inputVersion;
      setSaveStatus(status);

      api
        .apiFetch('/notes/' + note.id, {
          method: 'PATCH',
          body: {
            title: nextTitle,
            description: nextDescription,
            tag_ids: currentTagIDs,
          },
        })
        .then(async (response) => {
          if (!response.ok) {
            throw new Error(await readError(response, 'Не удалось сохранить заметку'));
          }

          return response.json();
        })
        .then(() => {
          if (version !== inputVersion) {
            return;
          }

          note.title = nextTitle;
          note.description = nextDescription;
          note.tag_ids = currentTagIDs.slice();
          lastSavedTitle = nextTitle;
          lastSavedDescription = nextDescription;
          setSaveStatus(status);
        })
        .catch((error) => {
          if (version !== inputVersion) {
            return;
          }

          setSaveStatus(status, error.message, 'error');
        });
    };

    const scheduleSave = () => {
      inputVersion += 1;
      window.clearTimeout(saveTimer);

      const nextTitle = title.value.trim();
      const nextDescription = description.value.trim();
      if (nextTitle === lastSavedTitle && nextDescription === lastSavedDescription) {
        setSaveStatus(status);
        return;
      }

      setSaveStatus(status);
      saveTimer = window.setTimeout(save, autosaveDelay);
    };

    const saveTags = () => {
      if (sameTagIDs(currentTagIDs, lastSavedTagIDs)) {
        setSaveStatus(status);
        return;
      }

      const nextTitle = title.value.trim();
      const nextDescription = description.value.trim();
      if (!nextTitle) {
        setSaveStatus(status, 'Название обязательно', 'error');
        return;
      }

      const version = tagVersion;
      setSaveStatus(status);

      api
        .apiFetch('/notes/' + note.id, {
          method: 'PATCH',
          body: {
            title: nextTitle,
            description: nextDescription,
            tag_ids: currentTagIDs,
          },
        })
        .then(async (response) => {
          if (!response.ok) {
            throw new Error(await readError(response, 'Не удалось сохранить теги'));
          }

          return response.json();
        })
        .then((updated) => {
          if (version !== tagVersion) {
            return;
          }

          const savedTagIDs = normalizeTagIDList(updated.tag_ids || currentTagIDs);
          currentTagIDs = savedTagIDs;
          lastSavedTagIDs = savedTagIDs.slice();
          note.tag_ids = savedTagIDs.slice();
          lastSavedTitle = nextTitle;
          lastSavedDescription = nextDescription;
          setSaveStatus(status);
        })
        .catch((error) => {
          if (version !== tagVersion) {
            return;
          }

          setSaveStatus(status, error.message, 'error');
        });
    };

    const scheduleTagSave = (selectedTags) => {
      tagVersion += 1;
      window.clearTimeout(tagSaveTimer);
      currentTagIDs = normalizeTagIDList(selectedTags.map((tag) => tag.id));

      if (sameTagIDs(currentTagIDs, lastSavedTagIDs)) {
        setSaveStatus(status);
        return;
      }

      setSaveStatus(status);
      tagSaveTimer = window.setTimeout(saveTags, autosaveDelay);
    };

    createTagPicker({
      api,
      root: tagPickerRoot,
      initialTags: noteTagsByIDs(currentTagIDs),
      onError: (message) => setSaveStatus(status, message, 'error'),
      onTagCreated: rememberTag,
      onChange: scheduleTagSave,
    });

    title.addEventListener('input', scheduleSave);
    description.addEventListener('input', () => {
      resizeTextarea(description);
      scheduleSave();
    });

    card.append(deleteBtn, title, description, tagPickerRoot, status);
    window.setTimeout(() => resizeTextarea(description), 0);
    return card;
  }

  function parseNotesResponse(data) {
    return Array.isArray(data.notes) ? data.notes : [];
  }

  function parsePaginationResponse(data, fallbackPage) {
    const pagination = data && data.pagination ? data.pagination : {};
    return {
      page: Number(pagination.page || fallbackPage || 1),
      limit: Number(pagination.limit || notesState.limit || notesPageSize),
      total: Number(pagination.total || 0),
      pages: Number(pagination.pages || 1),
    };
  }

  function applyLoadedData(data, fallbackPage) {
    const pagination = parsePaginationResponse(data, fallbackPage);
    notesState.items = parseNotesResponse(data);
    notesState.page = pagination.page;
    notesState.limit = pagination.limit;
    notesState.total = pagination.total;
    notesState.pages = pagination.pages;
    renderNotesPage();
  }

  function loadNotes(options = {}) {
    syncSortState();

    if (!options.keepSearchInput) {
      el.notesSearchInput.value = '';
    }

    const page = options.page || 1;
    notesState.mode = 'list';
    notesState.query = '';

    const query = buildQueryString({
      page,
      limit: notesState.limit,
      sort: notesState.sort,
      order: notesState.order,
      tag_ids: notesState.selectedTagIDs,
    });

    setSearchButtonsLoading(true);
    return api
      .apiFetch('/notes' + query)
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await readError(response, 'Не удалось загрузить заметки'));
        }
        return response.json();
      })
      .then((data) => applyLoadedData(data, page))
      .finally(() => setSearchButtonsLoading(false));
  }

  function searchNotes(rawQuery, options = {}) {
    const queryText = normalizeSearchQuery(rawQuery);
    if (!queryText) {
      return loadNotes({ page: 1 });
    }

    syncSortState();
    const page = options.page || 1;
    notesState.mode = 'search';
    notesState.query = queryText;

    const query = buildQueryString({
      q: queryText,
      page,
      limit: notesState.limit,
      sort: notesState.sort,
      order: notesState.order,
      tag_ids: notesState.selectedTagIDs,
    });

    setSearchButtonsLoading(true);
    return api
      .apiFetch('/notes/search' + query)
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await readError(response, 'Не удалось найти заметки'));
        }
        return response.json();
      })
      .then((data) => applyLoadedData(data, page))
      .finally(() => setSearchButtonsLoading(false));
  }

  function reloadPage(page) {
    if (notesState.mode === 'search' && notesState.query) {
      return searchNotes(notesState.query, { page });
    }

    return loadNotes({ page, keepSearchInput: true });
  }

  setButtonIcon(el.notesSearchBtn, 'search');
  setButtonIcon(el.notesSearchResetBtn, 'close');
  setButtonIcon(el.notesSortIcon, 'sort');
  setButtonIcon(el.notesClearTagsBtn, 'close');
  setButtonIcon(el.notesPrevBtn, 'arrowLeft');
  setButtonIcon(el.notesNextBtn, 'arrowRight');
  initSortDropdown();

  el.registerCtaBtn.addEventListener('click', () => navigate('register'));
  el.loginCtaBtn.addEventListener('click', () => navigate('login'));
  el.notesSearchForm.addEventListener('submit', (event) => {
    event.preventDefault();
    searchNotes(el.notesSearchInput.value).catch((error) => setFlash(appEl.flash, error.message, 'danger'));
  });
  el.notesSearchResetBtn.addEventListener('click', () => {
    el.notesSearchInput.value = '';
    notesState.selectedTagIDs = [];
    renderTagFilter();
    loadNotes({ page: 1 }).catch((error) => setFlash(appEl.flash, error.message, 'danger'));
  });
  el.notesClearTagsBtn.addEventListener('click', clearTagFilter);
  el.notesPrevBtn.addEventListener('click', () => {
    const page = Math.max(1, notesState.page - 1);
    reloadPage(page).catch((error) => setFlash(appEl.flash, error.message, 'danger'));
  });
  el.notesNextBtn.addEventListener('click', () => {
    const page = Math.min(notesState.pages || 1, notesState.page + 1);
    reloadPage(page).catch((error) => setFlash(appEl.flash, error.message, 'danger'));
  });
  el.notesSortSelect.addEventListener('change', () => {
    syncSortDropdownLabel();
    reloadPage(1).catch((error) => setFlash(appEl.flash, error.message, 'danger'));
  });

  if (!hasSession(state)) {
    showGuard();
    return;
  }

  showWorkspace();
  loadTags()
    .catch((error) => {
      notesState.tags = [];
      renderTagFilter();
      setFlash(appEl.flash, error.message || 'Не удалось загрузить теги', 'warning');
    })
    .then(() => loadNotes({ page: 1 }))
    .catch((error) => setFlash(appEl.flash, error.message, 'danger'));
}

function mountCreateNote() {
  setView(createNoteTemplate());

  let tagPicker = null;
  const el = {
    guardSection: document.getElementById('guardSection'),
    createSection: document.getElementById('createSection'),
    registerCtaBtn: document.getElementById('registerCtaBtn'),
    loginCtaBtn: document.getElementById('loginCtaBtn'),
    createNoteForm: document.getElementById('createNoteForm'),
    createTitleInput: document.getElementById('createTitleInput'),
    createDescriptionInput: document.getElementById('createDescriptionInput'),
    createNoteBtn: document.getElementById('createNoteBtn'),
    createTagPicker: document.getElementById('createTagPicker'),
  };

  function showGuard() {
    el.guardSection.hidden = false;
    el.createSection.hidden = true;
    setFlash(appEl.flash, 'Создание заметки недоступно. Сначала зарегистрируйтесь и войдите.', 'warning');
  }

  function showForm() {
    el.guardSection.hidden = true;
    el.createSection.hidden = false;
    setFlash(appEl.flash, '', 'info');
  }

  function setFormDisabled(disabled) {
    el.createTitleInput.disabled = disabled;
    el.createDescriptionInput.disabled = disabled;
    el.createNoteBtn.disabled = disabled;
  }

  function onCreateNote(event) {
    event.preventDefault();

    const formData = new FormData(el.createNoteForm);
    const payload = {
      user_id: state.userId,
      title: String(formData.get('title') || '').trim(),
      description: String(formData.get('description') || '').trim(),
      tag_ids: tagPicker ? tagPicker.getSelectedTagIDs() : [],
    };

    setFormDisabled(true);

    api
      .apiFetch('/notes', { method: 'POST', body: payload })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await readError(response, 'Не удалось создать заметку'));
        }

        setFlash(appEl.flash, 'Заметка создана', 'success');
        el.createNoteForm.reset();
        window.setTimeout(() => navigate('home'), 500);
      })
      .catch((error) => {
        setFlash(appEl.flash, error.message, 'danger');
        setFormDisabled(false);
      });
  }

  el.registerCtaBtn.addEventListener('click', () => navigate('register'));
  el.loginCtaBtn.addEventListener('click', () => navigate('login'));
  el.createNoteForm.addEventListener('submit', onCreateNote);

  if (!hasSession(state)) {
    showGuard();
    return;
  }

  showForm();
  tagPicker = createTagPicker({
    api,
    root: el.createTagPicker,
    onError: (message) => setFlash(appEl.flash, message, 'danger'),
  });
}

function mountEditNote(route) {
  setView(editNoteTemplate());

  let tagPicker = null;
  let currentNoteID = 0;
  let currentNoteUserID = 0;

  const el = {
    guardSection: document.getElementById('guardSection'),
    editorSection: document.getElementById('editorSection'),
    registerCtaBtn: document.getElementById('registerCtaBtn'),
    loginCtaBtn: document.getElementById('loginCtaBtn'),
    editNoteForm: document.getElementById('editNoteForm'),
    noteMeta: document.getElementById('noteMeta'),
    editTitleInput: document.getElementById('editTitleInput'),
    editDescriptionInput: document.getElementById('editDescriptionInput'),
    saveNoteBtn: document.getElementById('saveNoteBtn'),
    editTagPicker: document.getElementById('editTagPicker'),
  };

  function showGuard(message) {
    el.guardSection.hidden = false;
    el.editorSection.hidden = true;
    setFlash(appEl.flash, message, 'warning');
  }

  function showEditor() {
    el.guardSection.hidden = true;
    el.editorSection.hidden = false;
    setFlash(appEl.flash, '', 'info');
  }

  function setFormDisabled(disabled) {
    el.editTitleInput.disabled = disabled;
    el.editDescriptionInput.disabled = disabled;
    el.saveNoteBtn.disabled = disabled;
  }

  function loadNote() {
    setFormDisabled(true);

    return api
      .apiFetch('/notes/' + currentNoteID)
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await readError(response, 'Не удалось загрузить заметку'));
        }

        return response.json();
      })
      .then((note) => {
        currentNoteUserID = parsePositiveID(note.user_id) || state.userId;
        el.noteMeta.textContent = 'ID: ' + String(note.id || currentNoteID);
        el.editTitleInput.value = String(note.title || '');
        el.editDescriptionInput.value = String(note.description || '');
        return loadNoteTagsByIDs(api, note.tag_ids || []);
      })
      .then((tags) => {
        if (tagPicker) {
          tagPicker.setSelectedTags(tags);
        }
      })
      .finally(() => {
        setFormDisabled(false);
      });
  }


  function onSubmit(event) {
    event.preventDefault();

    const payload = {
      user_id: parsePositiveID(currentNoteUserID) || state.userId,
      title: String(el.editTitleInput.value || '').trim(),
      description: String(el.editDescriptionInput.value || '').trim(),
      tag_ids: tagPicker ? tagPicker.getSelectedTagIDs() : [],
    };

    if (!parsePositiveID(payload.user_id)) {
      setFlash(appEl.flash, 'Не удалось определить пользователя', 'danger');
      return;
    }

    setFormDisabled(true);

    api
      .apiFetch('/notes/' + currentNoteID, {
        method: 'PATCH',
        body: payload,
      })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await readError(response, 'Не удалось обновить заметку'));
        }

        setFlash(appEl.flash, 'Заметка обновлена', 'success');
        window.setTimeout(() => navigate('home'), 400);
      })
      .catch((error) => {
        setFlash(appEl.flash, error.message, 'danger');
        setFormDisabled(false);
      });
  }

  el.registerCtaBtn.addEventListener('click', () => navigate('register'));
  el.loginCtaBtn.addEventListener('click', () => navigate('login'));
  el.editNoteForm.addEventListener('submit', onSubmit);

  if (!hasSession(state)) {
    showGuard('Страница редактирования недоступна. Сначала зарегистрируйтесь и войдите.');
    return;
  }

  currentNoteID = parsePositiveID(route.params.get('note_id'));
  if (!currentNoteID) {
    showGuard('Не передан корректный ID заметки для редактирования.');
    return;
  }

  showEditor();
  tagPicker = createTagPicker({
    api,
    root: el.editTagPicker,
    onError: (message) => setFlash(appEl.flash, message, 'danger'),
  });

  loadNote().catch((error) => {
    if (/сессия|401|unauthorized/i.test(String(error.message || ''))) {
      clearAuth(state);
      showGuard('Сессия завершилась. Войдите снова.');
      return;
    }

    setFlash(appEl.flash, error.message || 'Не удалось загрузить заметку', 'danger');
  });
}

function persistPendingAuth(requestID, channel) {
  sessionStorage.setItem(pendingAuthKeys.requestID, requestID || '');
  sessionStorage.setItem(pendingAuthKeys.channel, channel || authChannel);
}

function clearPendingAuth() {
  sessionStorage.removeItem(pendingAuthKeys.requestID);
  sessionStorage.removeItem(pendingAuthKeys.channel);
}

function getPendingAuth() {
  return {
    requestID: sessionStorage.getItem(pendingAuthKeys.requestID) || '',
    channel: sessionStorage.getItem(pendingAuthKeys.channel) || authChannel,
  };
}

function normalizeAuthError(message, status) {
  const text = String(message || '').trim();
  const lower = text.toLowerCase();

  if (status === 429 || lower.includes('too many authorization codes')) {
    return 'Слишком много кодов. За 5 минут можно отправить не больше 3 кодов. Попробуйте чуть позже.';
  }

  if (lower.includes('invalid authorization code')) {
    return 'Код неверный или уже истек. Проверьте код или запросите новый.';
  }

  if (lower.includes('invalid email or password')) {
    return 'Неверный email или пароль.';
  }

  if (lower.includes('authorization code is required')) {
    return 'Введите код из Telegram.';
  }

  if (lower.includes('request id is required')) {
    return 'Сначала запросите код входа.';
  }

  if (lower.includes('email is required')) {
    return 'Введите email.';
  }

  if (lower.includes('password is required')) {
    return 'Введите пароль.';
  }

  if (lower.includes('email is not valid')) {
    return 'Введите корректный email.';
  }

  return text || 'Что-то пошло не так. Попробуйте еще раз.';
}

async function readAuthError(response, fallback) {
  const message = await response
    .json()
    .then((data) => (data && data.error ? data.error : fallback))
    .catch(() => fallback);

  return normalizeAuthError(message, response.status);
}


function mountLogin() {
  setView(loginTemplate());

  const el = {
    form: document.getElementById('loginForm'),
    codeForm: document.getElementById('telegramCodeForm'),
    email: document.getElementById('loginEmail'),
    codeInput: document.getElementById('telegramCodeInput'),
    resendCodeBtn: document.getElementById('resendCodeBtn'),
    backToLoginBtn: document.getElementById('backToLoginBtn'),
    alreadyAuth: document.getElementById('alreadyAuthSection'),
    formSection: document.getElementById('loginFormSection'),
    codeSection: document.getElementById('telegramCodeSection'),
  };

  function showLoginForm() {
    el.formSection.hidden = false;
    el.codeSection.hidden = true;
  }

  function showCodeForm() {
    el.formSection.hidden = true;
    el.codeSection.hidden = false;
    window.setTimeout(() => el.codeInput && el.codeInput.focus(), 60);
  }

  function saveTokens(data, email) {
    state.accessToken = data.access_token || '';
    state.refreshToken = data.refresh_token || '';
    state.userId = Number(data.user_id || 0);
    state.registeredEmail = email || state.registeredEmail;

    persistAuth(state);
    persistRegisteredEmail(state);
    clearPendingAuth();
    applyHeaderAuthUI(state, currentHeaderAuthOptions());
  }

  function initView() {
    if (state.registeredEmail && el.email) {
      el.email.value = state.registeredEmail;
    }

    if (hasSession(state)) {
      el.formSection.hidden = true;
      el.codeSection.hidden = true;
      el.alreadyAuth.hidden = false;
      setFlash(appEl.flash, 'Вы уже вошли. Можно перейти на главную страницу.', 'success');
      return;
    }

    const pending = getPendingAuth();
    if (pending.requestID) {
      showCodeForm();
      setFlash(appEl.flash, 'Код уже отправлен. Введите его для входа.', 'info');
    } else {
      showLoginForm();
    }

    el.alreadyAuth.hidden = true;
  }

  function onSubmit(event) {
    event.preventDefault();

    const formData = new FormData(el.form);
    const payload = {
      email: String(formData.get('email') || '').trim(),
      password: String(formData.get('password') || ''),
    };
    const channel = authChannel;

    api
      .apiFetch('/auth/login', {
        method: 'POST',
        auth: false,
        body: payload,
      })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await readAuthError(response, 'Не удалось войти'));
        }

        const data = await response.json();

        if (data.access_token) {
          saveTokens(data, payload.email);
          setFlash(appEl.flash, 'Вход выполнен', 'success');
          window.setTimeout(() => navigate('home'), 400);
          return;
        }

        const requestID = String(data.request_id || '').trim();
        if (!requestID) {
          throw new Error('Сервер не вернул request_id');
        }

        state.registeredEmail = payload.email;
        persistRegisteredEmail(state);
        persistPendingAuth(requestID, channel);
        showCodeForm();
        setFlash(appEl.flash, 'Код отправлен в Telegram', 'success');
      })
      .catch((error) => {
        setFlash(appEl.flash, normalizeAuthError(error.message), 'danger');
      });
  }

  function onCodeSubmit(event) {
    event.preventDefault();

    const pending = getPendingAuth();
    const formData = new FormData(el.codeForm);
    const code = String(formData.get('code') || '').trim();

    if (!pending.requestID) {
      setFlash(appEl.flash, 'Сначала запросите код входа', 'warning');
      showLoginForm();
      return;
    }

    if (!code) {
      setFlash(appEl.flash, 'Введите код из Telegram', 'warning');
      return;
    }

    api
      .apiFetch('/auth/check-code', {
        method: 'POST',
        auth: false,
        body: {
          request_id: pending.requestID,
          code,
          channel: pending.channel,
        },
      })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await readAuthError(response, 'Не удалось подтвердить код'));
        }

        const data = await response.json();
        saveTokens(data, state.registeredEmail || el.email.value);
        setFlash(appEl.flash, 'Вход подтвержден', 'success');
        window.setTimeout(() => navigate('home'), 400);
      })
      .catch((error) => {
        setFlash(appEl.flash, normalizeAuthError(error.message), 'danger');
      });
  }

  function onResendCode() {
    const pending = getPendingAuth();

    if (!pending.requestID) {
      setFlash(appEl.flash, 'Сначала запросите код входа', 'warning');
      showLoginForm();
      return;
    }

    el.resendCodeBtn.disabled = true;

    api
      .apiFetch('/auth/resend-code', {
        method: 'POST',
        auth: false,
        body: {
          request_id: pending.requestID,
          channel: pending.channel,
        },
      })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await readAuthError(response, 'Не удалось отправить код повторно'));
        }

        const data = await response.json();
        const requestID = String(data.request_id || '').trim();
        if (!requestID) {
          throw new Error('Сервер не вернул request_id');
        }

        persistPendingAuth(requestID, pending.channel);
        if (el.codeInput) {
          el.codeInput.value = '';
          el.codeInput.focus();
        }
        setFlash(appEl.flash, 'Новый код отправлен в Telegram', 'success');
      })
      .catch((error) => {
        setFlash(appEl.flash, normalizeAuthError(error.message), 'danger');
      })
      .finally(() => {
        el.resendCodeBtn.disabled = false;
      });
  }

  el.form.addEventListener('submit', onSubmit);
  el.codeForm.addEventListener('submit', onCodeSubmit);
  el.resendCodeBtn.addEventListener('click', onResendCode);
  el.backToLoginBtn.addEventListener('click', () => {
    clearPendingAuth();
    showLoginForm();
    setFlash(appEl.flash, '', 'info');
  });

  initView();
}

function mountRegister() {
  setView(registerTemplate());

  const el = {
    form: document.getElementById('registerForm'),
    loginLink: document.getElementById('toLoginLink'),
  };

  function initView() {
    if (hasSession(state)) {
      setFlash(appEl.flash, 'Вы уже вошли в систему. Можно перейти на главную.', 'success');
      el.loginLink.href = '/';
      el.loginLink.textContent = 'Перейти на главную';
    }
  }

  function onSubmit(event) {
    event.preventDefault();

    const formData = new FormData(el.form);
    const payload = {
      name: String(formData.get('name') || '').trim(),
      last_name: String(formData.get('last_name') || '').trim(),
      email: String(formData.get('email') || '').trim(),
      password: String(formData.get('password') || ''),
    };

    api
      .apiFetch('/users', {
        method: 'POST',
        auth: false,
        body: payload,
      })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await readError(response, 'Не удалось зарегистрироваться'));
        }

        state.registeredEmail = payload.email;
        persistRegisteredEmail(state);

        setFlash(appEl.flash, 'Регистрация успешна. Выполните вход.', 'success');
        el.form.reset();
        window.setTimeout(() => navigate('login'), 500);
      })
      .catch((error) => {
        setFlash(appEl.flash, error.message, 'danger');
      });
  }

  el.form.addEventListener('submit', onSubmit);
  initView();
}

function mountProfile() {
  setView(profileTemplate());

  const el = {
    guardSection: document.getElementById('guardSection'),
    profileSection: document.getElementById('profileSection'),
    registerCtaBtn: document.getElementById('registerCtaBtn'),
    loginCtaBtn: document.getElementById('loginCtaBtn'),
    telegramBindForm: document.getElementById('telegramBindForm'),
    telegramBindPanel: document.getElementById('telegramBindPanel'),
    telegramVerifyPanel: document.getElementById('telegramVerifyPanel'),
    telegramSuccessPanel: document.getElementById('telegramSuccessPanel'),
    telegramUserIDInput: document.getElementById('telegramUserIDInput'),
    telegramVerifyForm: document.getElementById('telegramVerifyForm'),
    telegramVerificationCodeInput: document.getElementById('telegramVerificationCodeInput'),
    bindTelegramBtn: document.getElementById('bindTelegramBtn'),
    verifyTelegramBtn: document.getElementById('verifyTelegramBtn'),
    checkTelegramBindBtn: document.getElementById('checkTelegramBindBtn'),
    telegramBindHelp: document.getElementById('telegramBindHelp'),
    profileName: document.getElementById('profileName'),
    profileLastName: document.getElementById('profileLastName'),
    profileEmail: document.getElementById('profileEmail'),
    profileUserID: document.getElementById('profileUserID'),
    profileTelegramUserID: document.getElementById('profileTelegramUserID'),
    profileTelegramVerified: document.getElementById('profileTelegramVerified'),
  };

  function showGuard() {
    el.guardSection.hidden = false;
    el.profileSection.hidden = true;
    setFlash(appEl.flash, 'Профиль недоступен. Сначала зарегистрируйтесь и войдите.', 'warning');
  }

  function showProfile() {
    el.guardSection.hidden = true;
    el.profileSection.hidden = false;
    setFlash(appEl.flash, '', 'info');
  }

  function setTelegramStatusBadge(text, className) {
    if (!el.profileTelegramVerified) {
      return;
    }

    el.profileTelegramVerified.textContent = text;
    el.profileTelegramVerified.className = 'status-badge ' + className;
  }

  function setTelegramBindHelp(text) {
    if (!el.telegramBindHelp) {
      return;
    }

    el.telegramBindHelp.textContent = text;
  }

  function setTelegramVerifyVisible(visible) {
    if (el.telegramVerifyForm) {
      el.telegramVerifyForm.hidden = !visible;
    }

    if (el.telegramVerifyPanel) {
      el.telegramVerifyPanel.hidden = !visible;
      el.telegramVerifyPanel.classList.toggle('is-active', Boolean(visible));
    }

    if (el.telegramBindPanel) {
      el.telegramBindPanel.classList.toggle('is-complete', Boolean(visible));
    }
  }

  function setTelegramSuccessVisible(visible) {
    if (el.telegramSuccessPanel) {
      el.telegramSuccessPanel.hidden = !visible;
    }

    if (el.telegramBindPanel) {
      el.telegramBindPanel.hidden = Boolean(visible);
    }

    if (el.telegramVerifyPanel) {
      el.telegramVerifyPanel.hidden = Boolean(visible) || el.telegramVerifyPanel.hidden;
    }
  }

  function resetProfile() {
    el.profileName.textContent = '-';
    el.profileLastName.textContent = '-';
    el.profileEmail.textContent = '-';
    el.profileUserID.textContent = '-';
    el.profileTelegramUserID.textContent = '-';
    setTelegramStatusBadge('Не привязан', 'is-muted');
    if (el.telegramUserIDInput) {
      el.telegramUserIDInput.value = '';
    }
    if (el.telegramVerificationCodeInput) {
      el.telegramVerificationCodeInput.value = '';
    }
    setTelegramVerifyVisible(false);
    setTelegramSuccessVisible(false);
    setTelegramBindHelp('Введите ваш Telegram ID. Мы отправим код подтверждения в бота.');
  }

  function renderProfile(user) {
    el.profileName.textContent = user.name || '-';
    el.profileLastName.textContent = user.last_name || '-';
    el.profileEmail.textContent = user.email || '-';
    el.profileUserID.textContent = String(user.id || state.userId || '-');
  }

  function setTelegramBinding(telegramUserID, telegramVerified) {
    const normalizedTelegramUserID = Number(telegramUserID || 0);
    const hasBinding = Number.isInteger(normalizedTelegramUserID) && normalizedTelegramUserID > 0;

    if (!hasBinding) {
      el.profileTelegramUserID.textContent = '-';
      setTelegramStatusBadge('Не привязан', 'is-muted');
      setTelegramVerifyVisible(false);
      setTelegramSuccessVisible(false);
      setTelegramBindHelp('Введите ваш Telegram ID. Мы отправим код подтверждения в бота.');
      return;
    }

    const verified = Boolean(telegramVerified);
    el.profileTelegramUserID.textContent = String(normalizedTelegramUserID);

    if (verified) {
      setTelegramStatusBadge('Подтвержден', 'is-success');
      setTelegramVerifyVisible(false);
      setTelegramSuccessVisible(true);
      setTelegramBindHelp('Telegram привязан. Теперь можно получать коды входа и уведомления от бота.');
      return;
    }

    setTelegramStatusBadge('Ожидает подтверждения', 'is-warning');
    setTelegramSuccessVisible(false);
    setTelegramVerifyVisible(true);
    setTelegramBindHelp('Код отправлен в Telegram. Введите его ниже для подтверждения.');
  }

  function loadProfile() {
    return api
      .apiFetch('/users/' + state.userId)
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await readError(response, 'Не удалось загрузить профиль'));
        }
        return response.json();
      })
      .then((data) => {
        renderProfile(data);
      });
  }

  function loadTelegramBinding() {
    return api
      .apiFetch('/users/me/telegram')
      .then(async (response) => {
        if (response.status === 404 || response.status === 405) {
          setTelegramBinding(0, false);
          return;
        }

        if (!response.ok) {
          throw new Error(await readError(response, 'Не удалось загрузить привязку Telegram'));
        }

        const data = await response.json();
        setTelegramBinding(data.telegram_user_id, data.telegram_verified);
      });
  }


  function bindTelegram(event) {
    event.preventDefault();

    const telegramUserID = Number(el.telegramUserIDInput?.value || 0);
    if (!Number.isInteger(telegramUserID) || telegramUserID <= 0) {
      setFlash(appEl.flash, 'Введите корректный Telegram ID', 'warning');
      return;
    }

    el.bindTelegramBtn.disabled = true;
    setTelegramBindHelp('Отправляем код подтверждения в Telegram...');

    api
      .apiFetch('/users/me/telegram', {
        method: 'POST',
        body: { telegram_user_id: telegramUserID },
      })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await readError(response, 'Не удалось привязать Telegram'));
        }

        return response.json();
      })
      .then((data) => {
        setTelegramBinding(data.telegram_user_id, data.telegram_verified);
        setTelegramVerifyVisible(true);
        setTelegramBindHelp('Код отправлен в Telegram. Введите его ниже для подтверждения.');
        setFlash(appEl.flash, 'Код подтверждения отправлен в Telegram', 'success');
      })
      .catch((error) => {
        setTelegramBindHelp('Не удалось отправить код. Проверьте Telegram ID и что бот уже запущен.');
        setFlash(appEl.flash, error.message, 'danger');
      })
      .finally(() => {
        el.bindTelegramBtn.disabled = false;
      });
  }

  function verifyTelegram(event) {
    event.preventDefault();

    const verificationCode = String(el.telegramVerificationCodeInput?.value || '').trim();
    if (!verificationCode) {
      setFlash(appEl.flash, 'Введите код подтверждения', 'warning');
      return;
    }

    el.verifyTelegramBtn.disabled = true;
    setTelegramBindHelp('Проверяем код подтверждения...');

    api
      .apiFetch('/users/me/telegram/verify', {
        method: 'POST',
        body: { verification_code: verificationCode },
      })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await readError(response, 'Не удалось подтвердить Telegram'));
        }

        return response.json();
      })
      .then((data) => {
        setTelegramBinding(data.telegram_user_id, data.telegram_verified);
        if (el.telegramVerificationCodeInput) {
          el.telegramVerificationCodeInput.value = '';
        }
        setFlash(appEl.flash, 'Telegram подтвержден', 'success');
      })
      .catch((error) => {
        setTelegramBindHelp('Код не подошел. Проверьте сообщение от бота и попробуйте еще раз.');
        setFlash(appEl.flash, error.message, 'danger');
      })
      .finally(() => {
        el.verifyTelegramBtn.disabled = false;
      });
  }

  function checkTelegramBinding() {
    loadTelegramBinding()
      .then(() => setFlash(appEl.flash, 'Статус Telegram обновлен', 'success'))
      .catch((error) => setFlash(appEl.flash, error.message || 'Не удалось проверить привязку Telegram', 'warning'));
  }

  function loadAllProfileData() {
    return loadProfile().then(() => {
      return loadTelegramBinding().catch((error) => {
        setTelegramBinding(0, false);
        setFlash(appEl.flash, error.message || 'Не удалось загрузить привязку Telegram', 'warning');
      });
    });
  }

  el.registerCtaBtn.addEventListener('click', () => navigate('register'));
  el.loginCtaBtn.addEventListener('click', () => navigate('login'));
  el.telegramBindForm.addEventListener('submit', bindTelegram);
  el.telegramVerifyForm.addEventListener('submit', verifyTelegram);
  el.checkTelegramBindBtn.addEventListener('click', checkTelegramBinding);

  if (!hasSession(state)) {
    resetProfile();
    showGuard();
    return;
  }

  showProfile();
  loadAllProfileData().catch((error) => {
    clearAuth(state);
    applyHeaderAuthUI(state, currentHeaderAuthOptions());
    resetProfile();
    showGuard();
    setFlash(appEl.flash, error.message || 'Сессия завершилась. Войдите снова.', 'warning');
  });
}

function mountRoute(route) {
  if (route.name === 'login') {
    mountLogin();
    return;
  }

  if (route.name === 'register') {
    mountRegister();
    return;
  }

  if (route.name === 'profile') {
    mountProfile();
    return;
  }

  if (route.name === 'create-note') {
    mountCreateNote();
    return;
  }

  if (route.name === 'edit-note') {
    mountEditNote(route);
    return;
  }

  mountHome();
}

function renderRoute() {
  try {
    runCleanup();
    syncStateFromStorage();
    const route = routeFromLocation();
    syncChrome(route.name);
    setFlash(appEl.flash, '', 'info');
    mountRoute(route);
  } catch (error) {
    console.error(error);
    setFlash(appEl.flash, error && error.message ? error.message : 'Не удалось открыть страницу', 'danger');
  } finally {
    setLoading(true);
  }
}

bindHeaderLogout(state, api, appEl.headerLogoutBtn, () => {
  navigate('login');
});

window.addEventListener('popstate', renderRoute);
window.addEventListener('storage', () => {
  syncStateFromStorage();
  applyHeaderAuthUI(state, currentHeaderAuthOptions());
});

document.addEventListener('click', (event) => {
  const link = event.target.closest('a[href]');
  if (!link || link.target || link.download || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return;
  }

  const route = routeFromHref(link.getAttribute('href'));
  if (!route) {
    return;
  }

  event.preventDefault();
  navigate(route.name, paramsToObject(route.params));
});

normalizeBrowserUrl();
renderRoute();
