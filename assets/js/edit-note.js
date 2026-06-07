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
import { createTagPicker, loadNoteTagsByIDs } from './tag-picker.js';

const state = createState();
const api = createApiClient(state);
let tagPicker = null;

const el = {
  flash: document.getElementById('flash'),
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
  headerLogoutBtn: document.getElementById('headerLogoutBtn'),
  headerLoginLink: document.getElementById('headerLoginLink'),
  headerRegisterLink: document.getElementById('headerRegisterLink'),
};

let currentNoteID = 0;
let currentNoteUserID = 0;

function parsePositiveID(rawValue) {
  const id = Number(rawValue || 0);
  if (!Number.isInteger(id) || id <= 0) {
    return 0;
  }

  return id;
}

function getNoteIDFromURL() {
  const params = new URLSearchParams(window.location.search);
  return parsePositiveID(params.get('note_id'));
}

function showGuard(message) {
  el.guardSection.hidden = false;
  el.editorSection.hidden = true;
  applyHeaderAuthUI(state, {
    showWhenAuth: [el.headerLogoutBtn],
    showWhenGuest: [el.headerLoginLink, el.headerRegisterLink],
  });
  setFlash(el.flash, message, 'warning');
}

function showEditor() {
  el.guardSection.hidden = true;
  el.editorSection.hidden = false;
  setFlash(el.flash, '', 'info');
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
        const message = await response
          .json()
          .then((data) => (data && data.error ? data.error : 'Не удалось загрузить заметку'))
          .catch(() => 'Не удалось загрузить заметку');
        throw new Error(message);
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
    setFlash(el.flash, 'Не удалось определить пользователя', 'danger');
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
        const message = await response
          .json()
          .then((data) => (data && data.error ? data.error : 'Не удалось обновить заметку'))
          .catch(() => 'Не удалось обновить заметку');
        throw new Error(message);
      }

      setFlash(el.flash, 'Заметка обновлена', 'success');
      setTimeout(() => {
        window.location.href = './index.html';
      }, 400);
    })
    .catch((error) => {
      setFlash(el.flash, error.message, 'danger');
      setFormDisabled(false);
    });
}

function initView() {
  markActivePage('home');
  applyHeaderAuthUI(state, {
    showWhenAuth: [el.headerLogoutBtn],
    showWhenGuest: [el.headerLoginLink, el.headerRegisterLink],
  });

  if (!hasSession(state)) {
    showGuard('Страница редактирования недоступна. Сначала зарегистрируйтесь и войдите.');
    return;
  }

  currentNoteID = getNoteIDFromURL();
  if (!currentNoteID) {
    showGuard('Не передан корректный ID заметки для редактирования.');
    return;
  }

  showEditor();
  tagPicker = createTagPicker({
    api,
    root: el.editTagPicker,
    onError: (message) => setFlash(el.flash, message, 'danger'),
  });

  loadNote().catch((error) => {
    if (/сессия|401|unauthorized/i.test(String(error.message || ''))) {
      clearAuth(state);
      showGuard('Сессия завершилась. Войдите снова.');
      return;
    }

    setFlash(el.flash, error.message || 'Не удалось загрузить заметку', 'danger');
  });
}

el.registerCtaBtn.addEventListener('click', () => {
  window.location.href = './register.html';
});
el.loginCtaBtn.addEventListener('click', () => {
  window.location.href = './login.html';
});
el.editNoteForm.addEventListener('submit', onSubmit);

bindHeaderLogout(state, api, el.headerLogoutBtn, () => {
  window.location.href = './login.html';
});

initView();
setLoading(true);
