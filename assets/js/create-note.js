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
import { createTagPicker } from './tag-picker.js';

const state = createState();
const api = createApiClient(state);
let tagPicker = null;

const el = {
  flash: document.getElementById('flash'),
  guardSection: document.getElementById('guardSection'),
  createSection: document.getElementById('createSection'),
  registerCtaBtn: document.getElementById('registerCtaBtn'),
  loginCtaBtn: document.getElementById('loginCtaBtn'),
  createNoteForm: document.getElementById('createNoteForm'),
  createTitleInput: document.getElementById('createTitleInput'),
  createDescriptionInput: document.getElementById('createDescriptionInput'),
  createNoteBtn: document.getElementById('createNoteBtn'),
  createTagPicker: document.getElementById('createTagPicker'),
  headerLogoutBtn: document.getElementById('headerLogoutBtn'),
  headerLoginLink: document.getElementById('headerLoginLink'),
  headerRegisterLink: document.getElementById('headerRegisterLink'),
};

function showGuard() {
  el.guardSection.hidden = false;
  el.createSection.hidden = true;
  applyHeaderAuthUI(state, {
    showWhenAuth: [el.headerLogoutBtn],
    showWhenGuest: [el.headerLoginLink, el.headerRegisterLink],
  });
  setFlash(el.flash, 'Создание заметки недоступно. Сначала зарегистрируйтесь и войдите.', 'warning');
}

function showForm() {
  el.guardSection.hidden = true;
  el.createSection.hidden = false;
  setFlash(el.flash, '', 'info');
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
        const message = await response
          .json()
          .then((data) => (data && data.error ? data.error : 'Не удалось создать заметку'))
          .catch(() => 'Не удалось создать заметку');
        throw new Error(message);
      }

      setFlash(el.flash, 'Заметка создана', 'success');
      el.createNoteForm.reset();
      setTimeout(() => {
        window.location.href = './index.html';
      }, 500);
    })
    .catch((error) => {
      setFlash(el.flash, error.message, 'danger');
      setFormDisabled(false);
    });
}

function initView() {
  markActivePage('create-note');
  applyHeaderAuthUI(state, {
    showWhenAuth: [el.headerLogoutBtn],
    showWhenGuest: [el.headerLoginLink, el.headerRegisterLink],
  });

  if (!hasSession(state)) {
    showGuard();
    return;
  }

  showForm();
  tagPicker = createTagPicker({
    api,
    root: el.createTagPicker,
    onError: (message) => setFlash(el.flash, message, 'danger'),
  });
}

el.registerCtaBtn.addEventListener('click', () => {
  window.location.href = './register.html';
});
el.loginCtaBtn.addEventListener('click', () => {
  window.location.href = './login.html';
});
el.createNoteForm.addEventListener('submit', onCreateNote);

bindHeaderLogout(state, api, el.headerLogoutBtn, () => {
  window.location.href = './login.html';
});

initView();
setLoading(true);
