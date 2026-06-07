export const storageKeys = {
  accessToken: 'noteui_access_token',
  refreshToken: 'noteui_refresh_token',
  userId: 'noteui_user_id',
  registeredEmail: 'noteui_registered_email',
};

const iconPaths = {
  login: ['M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4', 'M10 17l5-5-5-5', 'M15 12H3'],
  logout: ['M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4', 'M16 17l5-5-5-5', 'M21 12H9'],
  userPlus: ['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8', 'M19 8v6', 'M22 11h-6'],
  user: ['M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2', 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8'],
  plus: ['M12 5v14', 'M5 12h14'],
  refresh: ['M21 12a9 9 0 0 1-15.5 6.2', 'M3 12A9 9 0 0 1 18.5 5.8', 'M18 2v4h-4', 'M6 22v-4h4'],
  edit: ['M12 20h9', 'M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z'],
  trash: ['M3 6h18', 'M8 6V4h8v2', 'M19 6l-1 14H6L5 6', 'M10 11v5', 'M14 11v5'],
  save: ['M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z', 'M17 21v-8H7v8', 'M7 3v5h8'],
  arrowLeft: ['M19 12H5', 'M12 19l-7-7 7-7'],
  arrowRight: ['M5 12h14', 'M12 5l7 7-7 7'],
  home: ['M3 10.5 12 3l9 7.5', 'M5 9.5V21h14V9.5', 'M9 21v-6h6v6'],
  check: ['M20 6 9 17l-5-5'],
  send: ['M22 2 11 13', 'M22 2l-7 20-4-9-9-4Z'],
  shield: ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z', 'M9 12l2 2 4-5'],
  menu: ['M4 6h16', 'M4 12h16', 'M4 18h16'],
  close: ['M18 6 6 18', 'M6 6l12 12'],
  search: ['M21 21l-4.35-4.35', 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16'],
  sort: ['M4 7h10', 'M4 12h16', 'M4 17h7', 'M16 4l3 3 3-3', 'M19 7V3', 'M22 20l-3-3-3 3', 'M19 17v4'],
};

function createIcon(name) {
  const paths = iconPaths[name];
  if (!paths) {
    return null;
  }

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'btn-icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');

  paths.forEach((d) => {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  });

  return svg;
}

function guessIconName(el) {
  const text = String(el.textContent || '').trim().toLowerCase();
  const href = String(el.getAttribute('href') || '').toLowerCase();

  if (text.includes('закрыть')) return 'close';
  if (text.includes('выйти')) return 'logout';
  if (text.includes('вход') || text.includes('войти') || text.includes('аккаунт')) return 'login';
  if (text.includes('регистра') || text.includes('создать аккаунт')) return 'userPlus';
  if (text.includes('создать')) return 'plus';
  if (text.includes('обнов')) return 'refresh';
  if (text.includes('редакт')) return 'edit';
  if (text.includes('удал')) return 'trash';
  if (text.includes('сохран')) return 'save';
  if (text.includes('назад') || text.includes('отмена') || text.includes('спис')) return 'arrowLeft';
  if (text.includes('подтверд')) return 'check';
  if (text.includes('привяз')) return 'send';
  if (text.includes('главн') || href.includes('index.html')) return 'home';
  return '';
}

let currentPage = '';
let lastMobileState = null;
let mobileLogoutHandler = null;

function readStoredSessionState() {
  return {
    accessToken: localStorage.getItem(storageKeys.accessToken) || '',
    refreshToken: localStorage.getItem(storageKeys.refreshToken) || '',
    userId: Number(localStorage.getItem(storageKeys.userId) || 0),
  };
}

function createBottomNavItem(item) {
  const el = item.action === 'logout' ? document.createElement('button') : document.createElement('a');
  el.className = 'mobile-bottom-link notranslate';
  el.dataset.nav = item.nav || '';
  el.setAttribute('translate', 'no');

  if (item.href) {
    el.href = item.href;
  }

  if (item.action === 'logout') {
    el.type = 'button';
    el.dataset.mobileLogout = 'true';
  }

  if (item.nav && item.nav === currentPage) {
    el.classList.add('is-active');
  }

  const icon = createIcon(item.icon);
  if (icon) {
    el.appendChild(icon);
  }

  const label = document.createElement('span');
  label.className = 'notranslate';
  label.setAttribute('translate', 'no');
  label.textContent = item.label;
  el.appendChild(label);

  if (item.action === 'logout' && mobileLogoutHandler) {
    el.addEventListener('click', mobileLogoutHandler);
  }

  return el;
}

function syncMobileBottomNav(state) {
  if (typeof document === 'undefined') {
    return;
  }

  if (state) {
    lastMobileState = state;
  }

  const resolvedState = state || lastMobileState || readStoredSessionState();
  let nav = document.querySelector('.mobile-bottom-nav');
  if (!nav) {
    nav = document.createElement('nav');
    nav.className = 'mobile-bottom-nav notranslate';
    nav.setAttribute('aria-label', 'Мобильная навигация');
    nav.setAttribute('translate', 'no');
    nav.setAttribute('lang', 'ru');
    document.body.appendChild(nav);
  }

  const authed = hasSession(resolvedState);
  const items = [
    { nav: 'home', href: '/', label: 'Главная', icon: 'home' },
    { nav: 'create-note', href: '/create-note', label: 'Создать', icon: 'plus' },
    { nav: 'profile', href: '/profile', label: 'Профиль', icon: 'user' },
    authed
      ? { nav: 'logout', label: 'Выйти', icon: 'logout', action: 'logout' }
      : { nav: 'login', href: '/login', label: 'Вход', icon: 'login' },
  ];

  nav.replaceChildren(...items.map(createBottomNavItem));
}

function scheduleMobileBottomNavSync() {
  window.requestAnimationFrame(() => syncMobileBottomNav(readStoredSessionState()));
}

if (typeof window !== 'undefined') {
  window.addEventListener('pageshow', scheduleMobileBottomNavSync);
  window.addEventListener('storage', scheduleMobileBottomNavSync);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      scheduleMobileBottomNavSync();
    }
  });
  window.setTimeout(scheduleMobileBottomNavSync, 0);
}

export function setButtonIcon(el, name) {
  if (!el || el.querySelector('.btn-icon')) {
    return;
  }

  const icon = createIcon(name);
  if (!icon) {
    return;
  }

  el.prepend(icon);
}

export function hydrateIcons() {
  document.querySelectorAll('.btn').forEach((el) => {
    setButtonIcon(el, el.dataset.icon || guessIconName(el));
  });
}

export function setLoading(done) {
  if (done) {
    document.body.classList.remove('loading');
    document.body.classList.add('loaded');
    return;
  }

  document.body.classList.remove('loaded');
  document.body.classList.add('loading');
}

export function setFlash(el, message, tone = 'info') {
  if (!el) {
    return;
  }

  if (!message) {
    el.hidden = true;
    el.textContent = '';
    el.className = 'flash';
    return;
  }

  el.hidden = false;
  el.textContent = message;
  el.className = 'flash is-' + tone;
}

export function resolveRuntimeApiBase() {
  const fallback = '/api';

  if (typeof window === 'undefined') {
    return fallback;
  }

  const rawValue = window.__NOTE_UI_API_BASE__;
  if (typeof rawValue !== 'string') {
    return fallback;
  }

  const value = rawValue.trim();
  if (!value || value.indexOf('%VITE_') === 0) {
    return fallback;
  }

  return value;
}

export function createState() {
  return {
    apiBase: resolveRuntimeApiBase(),
    accessToken: localStorage.getItem(storageKeys.accessToken) || '',
    refreshToken: localStorage.getItem(storageKeys.refreshToken) || '',
    userId: Number(localStorage.getItem(storageKeys.userId) || 0),
    registeredEmail: localStorage.getItem(storageKeys.registeredEmail) || '',
  };
}

export function hasSession(state) {
  return Boolean(state && state.accessToken && state.refreshToken && state.userId > 0);
}

export function persistAuth(state) {
  localStorage.setItem(storageKeys.accessToken, state.accessToken || '');
  localStorage.setItem(storageKeys.refreshToken, state.refreshToken || '');
  localStorage.setItem(storageKeys.userId, String(state.userId || 0));
}

export function clearAuth(state) {
  state.accessToken = '';
  state.refreshToken = '';
  state.userId = 0;
  persistAuth(state);
}

export function persistRegisteredEmail(state) {
  if (!state.registeredEmail) {
    localStorage.removeItem(storageKeys.registeredEmail);
    return;
  }

  localStorage.setItem(storageKeys.registeredEmail, state.registeredEmail);
}

export function getRegisteredEmail() {
  return localStorage.getItem(storageKeys.registeredEmail) || '';
}

export function markActivePage(page) {
  currentPage = page || '';
  const links = document.querySelectorAll('[data-nav]');

  links.forEach((link) => {
    const isActive = link.dataset.nav === page;
    link.classList.toggle('is-active', isActive);
  });

  hydrateIcons();
  syncMobileBottomNav();
}

export function applyHeaderAuthUI(state, options = {}) {
  const {
    showWhenAuth = [],
    showWhenGuest = [],
  } = options;

  const authed = hasSession(state);

  showWhenAuth.forEach((el) => {
    if (!el) {
      return;
    }
    el.hidden = !authed;
  });

  showWhenGuest.forEach((el) => {
    if (!el) {
      return;
    }
    el.hidden = authed;
  });

  syncMobileBottomNav(state);
}

function normalizePath(base, path) {
  const trimmedBase = String(base || '').endsWith('/') ? String(base).slice(0, -1) : String(base || '');
  const normalizedPath = String(path || '').startsWith('/') ? String(path) : '/' + String(path || '');
  return trimmedBase + normalizedPath;
}

export function getErrorText(response, fallback) {
  return response
    .json()
    .then((data) => (data && data.error ? data.error : fallback))
    .catch(() => fallback);
}

export function createApiClient(state) {
  async function doRefresh() {
    if (!state.refreshToken) {
      throw new Error('Требуется повторный вход');
    }

    const response = await fetch(normalizePath(state.apiBase, '/auth/refresh'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: state.refreshToken }),
    });

    if (!response.ok) {
      const message = await getErrorText(response, 'Сессия истекла');
      throw new Error(message);
    }

    const data = await response.json();
    state.accessToken = data.access_token || '';
    state.refreshToken = data.refresh_token || '';
    state.userId = Number(data.user_id || state.userId || 0);
    persistAuth(state);
  }

  async function apiFetch(path, options = {}) {
    const opts = Object.assign({ method: 'GET', auth: true, retry: true }, options);
    const headers = Object.assign({}, opts.headers || {});

    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    if (opts.auth && state.accessToken) {
      headers.Authorization = 'Bearer ' + state.accessToken;
    }

    const response = await fetch(normalizePath(state.apiBase, path), {
      method: opts.method,
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });

    if (response.status === 401 && opts.auth && opts.retry && state.refreshToken) {
      await doRefresh();
      return apiFetch(path, Object.assign({}, opts, { retry: false }));
    }

    return response;
  }

  return {
    apiFetch,
    doRefresh,
  };
}

export function bindHeaderLogout(state, apiClient, button, onDone) {
  const handler = () => {
    const token = state.refreshToken;

    const done = () => {
      clearAuth(state);
      syncMobileBottomNav(state);
      if (typeof onDone === 'function') {
        onDone();
      }
    };

    if (!token) {
      done();
      return;
    }

    apiClient
      .apiFetch('/auth/logout', {
        method: 'POST',
        auth: false,
        body: { refresh_token: token },
      })
      .then(done)
      .catch(done);
  };

  mobileLogoutHandler = handler;

  if (button) {
    button.addEventListener('click', handler);
  }

  syncMobileBottomNav(state);
}
