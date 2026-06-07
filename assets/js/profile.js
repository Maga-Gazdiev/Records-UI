import {
  setLoading,
  setFlash,
  createState,
  hasSession,
  clearAuth,
  markActivePage,
  applyHeaderAuthUI,
  createApiClient,
  bindHeaderLogout,
} from './common.js';

const state = createState();
const api = createApiClient(state);

const el = {
  flash: document.getElementById('flash'),
  guardSection: document.getElementById('guardSection'),
  profileSection: document.getElementById('profileSection'),
  registerCtaBtn: document.getElementById('registerCtaBtn'),
  loginCtaBtn: document.getElementById('loginCtaBtn'),
  bindTelegramForm: document.getElementById('bindTelegramForm'),
  verifyTelegramForm: document.getElementById('verifyTelegramForm'),
  verifyTelegramSection: document.getElementById('verifyTelegramSection'),
  headerLogoutBtn: document.getElementById('headerLogoutBtn'),
  headerLoginLink: document.getElementById('headerLoginLink'),
  headerRegisterLink: document.getElementById('headerRegisterLink'),
  profileName: document.getElementById('profileName'),
  profileLastName: document.getElementById('profileLastName'),
  profileEmail: document.getElementById('profileEmail'),
  profileUserID: document.getElementById('profileUserID'),
  profileTelegramUserID: document.getElementById('profileTelegramUserID'),
  profileTelegramVerified: document.getElementById('profileTelegramVerified'),
};

function showGuard() {
  el.guardSection.hidden = true;
  el.profileSection.hidden = true;
  applyHeaderAuthUI(state, {
    showWhenAuth: [el.headerLogoutBtn],
    showWhenGuest: [el.headerLoginLink, el.headerRegisterLink],
  });
  setFlash(el.flash, 'Профиль недоступен. Сначала зарегистрируйтесь и войдите.', 'warning');
}

function showProfile() {
  el.guardSection.hidden = true;
  el.profileSection.hidden = false;
  setFlash(el.flash, '', 'info');
}

function setTelegramStatusBadge(text, className) {
  if (!el.profileTelegramVerified) {
    return;
  }

  el.profileTelegramVerified.textContent = text;
  el.profileTelegramVerified.className = 'status-badge ' + className;
}

function setVerifySectionVisible(visible) {
  if (!el.verifyTelegramSection) {
    return;
  }

  el.verifyTelegramSection.hidden = !visible;
}

function resetProfile() {
  el.profileName.textContent = '-';
  el.profileLastName.textContent = '-';
  el.profileEmail.textContent = '-';
  el.profileUserID.textContent = '-';
  el.profileTelegramUserID.textContent = '-';
  setTelegramStatusBadge('Не привязан', 'is-muted');
  setVerifySectionVisible(false);

  if (el.bindTelegramForm) {
    el.bindTelegramForm.reset();
  }

  if (el.verifyTelegramForm) {
    el.verifyTelegramForm.reset();
  }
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
    setVerifySectionVisible(false);
    return;
  }

  const verified = Boolean(telegramVerified);

  el.profileTelegramUserID.textContent = String(normalizedTelegramUserID);

  if (verified) {
    setTelegramStatusBadge('Подтвержден', 'is-success');
    setVerifySectionVisible(false);
    return;
  }

  setTelegramStatusBadge('Ожидает подтверждения', 'is-warning');
  setVerifySectionVisible(true);
}

function loadProfile() {
  return api
    .apiFetch('/users/' + state.userId)
    .then(async (response) => {
      if (!response.ok) {
        const message = await response
          .json()
          .then((data) => (data && data.error ? data.error : 'Не удалось загрузить профиль'))
          .catch(() => 'Не удалось загрузить профиль');
        throw new Error(message);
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
        const message = await response
          .json()
          .then((data) => (data && data.error ? data.error : 'Не удалось загрузить привязку Telegram'))
          .catch(() => 'Не удалось загрузить привязку Telegram');
        throw new Error(message);
      }

      const data = await response.json();
      setTelegramBinding(data.telegram_user_id, data.telegram_verified);
    });
}

function onBindTelegram(event) {
  event.preventDefault();

  const formData = new FormData(el.bindTelegramForm);
  const telegramUserID = Number(formData.get('telegram_user_id') || 0);

  if (!Number.isInteger(telegramUserID) || telegramUserID <= 0) {
    setFlash(el.flash, 'Telegram ID должен быть положительным числом', 'warning');
    return;
  }

  api
    .apiFetch('/users/me/telegram', {
      method: 'POST',
      body: { telegram_user_id: telegramUserID },
    })
    .then(async (response) => {
      if (!response.ok) {
        const message = await response
          .json()
          .then((data) => (data && data.error ? data.error : 'Не удалось привязать Telegram'))
          .catch(() => 'Не удалось привязать Telegram');
        throw new Error(message);
      }

      const data = await response.json();
      setTelegramBinding(data.telegram_user_id, data.telegram_verified);
      setFlash(el.flash, 'Telegram привязан. Теперь подтвердите его кодом.', 'success');
      el.bindTelegramForm.reset();
    })
    .catch((error) => setFlash(el.flash, error.message, 'danger'));
}

function onVerifyTelegram(event) {
  event.preventDefault();

  const formData = new FormData(el.verifyTelegramForm);
  const verificationCode = String(formData.get('verification_code') || '').trim().toUpperCase();

  if (!verificationCode) {
    setFlash(el.flash, 'Введите код подтверждения', 'warning');
    return;
  }

  api
    .apiFetch('/users/me/telegram/verify', {
      method: 'POST',
      body: { verification_code: verificationCode },
    })
    .then(async (response) => {
      if (!response.ok) {
        const message = await response
          .json()
          .then((data) => (data && data.error ? data.error : 'Не удалось подтвердить Telegram'))
          .catch(() => 'Не удалось подтвердить Telegram');
        throw new Error(message);
      }

      const data = await response.json();
      setTelegramBinding(data.telegram_user_id, data.telegram_verified);
      setFlash(el.flash, 'Telegram успешно подтвержден', 'success');
      el.verifyTelegramForm.reset();
    })
    .catch((error) => setFlash(el.flash, error.message, 'danger'));
}

function loadAllProfileData() {
  return loadProfile().then(() => {
    return loadTelegramBinding().catch((error) => {
      setTelegramBinding(0, false);
      setFlash(el.flash, error.message || 'Не удалось загрузить привязку Telegram', 'warning');
    });
  });
}

function initView() {
  markActivePage('profile');
  applyHeaderAuthUI(state, {
    showWhenAuth: [el.headerLogoutBtn],
    showWhenGuest: [el.headerLoginLink, el.headerRegisterLink],
  });

  if (!hasSession(state)) {
    resetProfile();
    showGuard();
    return;
  }

  showProfile();

  loadAllProfileData().catch((error) => {
    clearAuth(state);
    resetProfile();
    showGuard();
    setFlash(el.flash, error.message || 'Сессия завершилась. Войдите снова.', 'warning');
  });
}

el.registerCtaBtn.addEventListener('click', () => {
  window.location.href = './register.html';
});
el.loginCtaBtn.addEventListener('click', () => {
  window.location.href = './login.html';
});
el.bindTelegramForm.addEventListener('submit', onBindTelegram);

if (el.verifyTelegramForm) {
  el.verifyTelegramForm.addEventListener('submit', onVerifyTelegram);
}

bindHeaderLogout(state, api, el.headerLogoutBtn, () => {
  window.location.href = './login.html';
});

initView();
setLoading(true);
