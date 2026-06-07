import {
  setLoading,
  setFlash,
  createState,
  hasSession,
  persistRegisteredEmail,
  markActivePage,
  applyHeaderAuthUI,
  createApiClient,
  bindHeaderLogout,
} from './common.js';

const state = createState();
const api = createApiClient(state);

const el = {
  flash: document.getElementById('flash'),
  form: document.getElementById('registerForm'),
  loginLink: document.getElementById('toLoginLink'),
  headerLogoutBtn: document.getElementById('headerLogoutBtn'),
  headerLoginLink: document.getElementById('headerLoginLink'),
  headerRegisterLink: document.getElementById('headerRegisterLink'),
};

function initView() {
  markActivePage('register');
  applyHeaderAuthUI(state, {
    showWhenAuth: [el.headerLogoutBtn],
    showWhenGuest: [el.headerLoginLink, el.headerRegisterLink],
  });

  if (hasSession(state)) {
    setFlash(el.flash, 'Вы уже вошли в систему. Можно перейти на главную.', 'success');
    el.loginLink.href = './index.html';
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
        const message = await response
          .json()
          .then((data) => (data && data.error ? data.error : 'Не удалось зарегистрироваться'))
          .catch(() => 'Не удалось зарегистрироваться');
        throw new Error(message);
      }

      state.registeredEmail = payload.email;
      persistRegisteredEmail(state);

      setFlash(el.flash, 'Регистрация успешна. Выполните вход.', 'success');
      el.form.reset();
      setTimeout(() => {
        window.location.href = './login.html';
      }, 500);
    })
    .catch((error) => {
      setFlash(el.flash, error.message, 'danger');
    });
}

bindHeaderLogout(state, api, el.headerLogoutBtn, () => {
  window.location.href = './login.html';
});
el.form.addEventListener('submit', onSubmit);

initView();
setLoading(true);
