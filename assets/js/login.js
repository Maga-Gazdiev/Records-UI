import {
  setLoading,
  setFlash,
  createState,
  hasSession,
  persistAuth,
  persistRegisteredEmail,
  markActivePage,
  applyHeaderAuthUI,
  createApiClient,
  bindHeaderLogout,
} from './common.js';

const state = createState();
const api = createApiClient(state);
const authChannel = 'telegram';
const pendingAuthKeys = {
  requestID: 'noteui_pending_auth_request_id',
  channel: 'noteui_pending_auth_channel',
};

const el = {
  flash: document.getElementById('flash'),
  form: document.getElementById('loginForm'),
  codeForm: document.getElementById('telegramCodeForm'),
  email: document.getElementById('loginEmail'),
  codeInput: document.getElementById('telegramCodeInput'),
  resendCodeBtn: document.getElementById('resendCodeBtn'),
  backToLoginBtn: document.getElementById('backToLoginBtn'),
  registerLink: document.getElementById('toRegisterLink'),
  headerLogoutBtn: document.getElementById('headerLogoutBtn'),
  headerLoginLink: document.getElementById('headerLoginLink'),
  headerRegisterLink: document.getElementById('headerRegisterLink'),
  alreadyAuth: document.getElementById('alreadyAuthSection'),
  formSection: document.getElementById('loginFormSection'),
  codeSection: document.getElementById('telegramCodeSection'),
};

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

function showLoginForm() {
  el.formSection.hidden = false;
  el.codeSection.hidden = true;
}

function showCodeForm(requestID, channel) {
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

function initView() {
  markActivePage('login');
  applyHeaderAuthUI(state, {
    showWhenAuth: [el.headerLogoutBtn],
    showWhenGuest: [el.headerLoginLink, el.headerRegisterLink],
  });

  if (state.registeredEmail && el.email) {
    el.email.value = state.registeredEmail;
  }

  if (hasSession(state)) {
    el.formSection.hidden = true;
    el.codeSection.hidden = true;
    el.alreadyAuth.hidden = false;
    setFlash(el.flash, 'Вы уже вошли. Можно перейти на главную страницу.', 'success');
    return;
  }

  const pending = getPendingAuth();
  if (pending.requestID) {
    showCodeForm(pending.requestID, pending.channel);
    setFlash(el.flash, 'Код уже отправлен. Введите его для входа.', 'info');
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
        setFlash(el.flash, 'Вход выполнен', 'success');
        setTimeout(() => {
          window.location.href = './index.html';
        }, 400);
        return;
      }

      const requestID = String(data.request_id || '').trim();
      if (!requestID) {
        throw new Error('Сервер не вернул request_id');
      }

      state.registeredEmail = payload.email;
      persistRegisteredEmail(state);
      persistPendingAuth(requestID, channel);
      showCodeForm(requestID, channel);
      setFlash(el.flash, 'Код отправлен в Telegram', 'success');
    })
    .catch((error) => {
      setFlash(el.flash, normalizeAuthError(error.message), 'danger');
    });
}

function onCodeSubmit(event) {
  event.preventDefault();

  const pending = getPendingAuth();
  const formData = new FormData(el.codeForm);
  const code = String(formData.get('code') || '').trim();

  if (!pending.requestID) {
    setFlash(el.flash, 'Сначала запросите код входа', 'warning');
    showLoginForm();
    return;
  }

  if (!code) {
    setFlash(el.flash, 'Введите код из Telegram', 'warning');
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
      setFlash(el.flash, 'Вход подтвержден', 'success');
      setTimeout(() => {
        window.location.href = './index.html';
      }, 400);
    })
    .catch((error) => {
      setFlash(el.flash, normalizeAuthError(error.message), 'danger');
    });
}

function onResendCode() {
  const pending = getPendingAuth();

  if (!pending.requestID) {
    setFlash(el.flash, 'Сначала запросите код входа', 'warning');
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
      setFlash(el.flash, 'Новый код отправлен в Telegram', 'success');
    })
    .catch((error) => {
      setFlash(el.flash, normalizeAuthError(error.message), 'danger');
    })
    .finally(() => {
      el.resendCodeBtn.disabled = false;
    });
}

bindHeaderLogout(state, api, el.headerLogoutBtn, () => {
  window.location.reload();
});
el.form.addEventListener('submit', onSubmit);
el.codeForm.addEventListener('submit', onCodeSubmit);
el.resendCodeBtn.addEventListener('click', onResendCode);
el.backToLoginBtn.addEventListener('click', () => {
  clearPendingAuth();
  showLoginForm();
  setFlash(el.flash, '', 'info');
});
el.registerLink.addEventListener('click', () => {
  window.location.href = './register.html';
});

initView();
setLoading(true);
