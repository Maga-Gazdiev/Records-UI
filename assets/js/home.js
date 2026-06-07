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
  setButtonIcon,
} from './common.js';
import { createTagPicker, parseTagsResponse, tagLabel } from './tag-picker.js';

const state = createState();
const api = createApiClient(state);
const autosaveDelay = 700;
const notesPageSize = 6;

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
  flash: document.getElementById('flash'),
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
  headerLogoutBtn: document.getElementById('headerLogoutBtn'),
  headerLoginLink: document.getElementById('headerLoginLink'),
  headerRegisterLink: document.getElementById('headerRegisterLink'),
};

function showGuard() {
  el.guardSection.hidden = false;
  el.workspaceSection.hidden = true;
  applyHeaderAuthUI(state, {
    showWhenAuth: [el.headerLogoutBtn],
    showWhenGuest: [el.headerLoginLink, el.headerRegisterLink],
  });
  setFlash(el.flash, 'Страница недоступна. Сначала зарегистрируйтесь и войдите.', 'warning');
}

function showWorkspace() {
  el.guardSection.hidden = true;
  el.workspaceSection.hidden = false;
  setFlash(el.flash, '', 'info');
}

function readError(response, fallback) {
  return response
    .json()
    .then((data) => (data && data.error ? data.error : fallback))
    .catch(() => fallback);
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
    reloadPage(1).catch((error) => setFlash(el.flash, error.message, 'danger'));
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

  document.addEventListener('click', (event) => {
    if (!el.notesSortDropdown.contains(event.target)) {
      setSortDropdownOpen(false);
    }
  });
}

function selectedTagNames() {
  const selected = new Set(notesState.selectedTagIDs);
  return notesState.tags
    .filter((tag) => selected.has(Number(tag.id || 0)))
    .map((tag) => '#' + tagLabel(tag))
    .filter(Boolean);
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
  reloadPage(1).catch((error) => setFlash(el.flash, error.message, 'danger'));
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
  reloadPage(1).catch((error) => setFlash(el.flash, error.message, 'danger'));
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

        setFlash(el.flash, 'Заметка удалена', 'success');
        return reloadCurrentNotes();
      })
      .catch((error) => setFlash(el.flash, error.message, 'danger'));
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
      .then((updated) => {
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

  return api
    .apiFetch('/notes' + query)
    .then(async (response) => {
      if (!response.ok) {
        throw new Error(await readError(response, 'Не удалось загрузить заметки'));
      }
      return response.json();
    })
    .then((data) => applyLoadedData(data, page));
}

function searchNotes(rawQuery, options = {}) {
  syncSortState();

  const queryText = normalizeSearchQuery(rawQuery);
  if (!queryText) {
    return loadNotes();
  }

  const page = options.page || 1;
  notesState.mode = 'search';
  notesState.query = queryText;
  setSearchButtonsLoading(true);

  const query = buildQueryString({
    q: queryText,
    page,
    limit: notesState.limit,
    sort: notesState.sort,
    order: notesState.order,
    tag_ids: notesState.selectedTagIDs,
  });

  return api
    .apiFetch('/notes/search' + query)
    .then(async (response) => {
      if (!response.ok) {
        throw new Error(await readError(response, 'Не удалось выполнить поиск'));
      }
      return response.json();
    })
    .then((data) => applyLoadedData(data, page))
    .finally(() => setSearchButtonsLoading(false));
}

function initView() {
  markActivePage('home');
  setButtonIcon(el.notesSearchBtn, 'search');
  setButtonIcon(el.notesSearchResetBtn, 'close');
  setButtonIcon(el.notesSortIcon, 'sort');
  setButtonIcon(el.notesClearTagsBtn, 'close');
  initSortDropdown();
  setButtonIcon(el.notesPrevBtn, 'arrowLeft');
  setButtonIcon(el.notesNextBtn, 'arrowRight');
  applyHeaderAuthUI(state, {
    showWhenAuth: [el.headerLogoutBtn],
    showWhenGuest: [el.headerLoginLink, el.headerRegisterLink],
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
      setFlash(el.flash, error.message || 'Не удалось загрузить теги', 'warning');
    })
    .finally(() => {
      loadNotes().catch((error) => {
        clearAuth(state);
        showGuard();
        setFlash(el.flash, error.message || 'Сессия завершилась. Войдите снова.', 'warning');
      });
    });
}


function reloadPage(page) {
  if (notesState.mode === 'search' && notesState.query) {
    return searchNotes(notesState.query, { page });
  }

  return loadNotes({ page, keepSearchInput: true });
}

el.notesSearchForm.addEventListener('submit', (event) => {
  event.preventDefault();
  searchNotes(el.notesSearchInput.value).catch((error) => setFlash(el.flash, error.message, 'danger'));
});

el.notesSearchResetBtn.addEventListener('click', () => {
  el.notesSearchInput.value = '';
  notesState.selectedTagIDs = [];
  renderTagFilter();
  loadNotes().catch((error) => setFlash(el.flash, error.message, 'danger'));
});

el.notesClearTagsBtn.addEventListener('click', clearTagFilter);

el.notesPrevBtn.addEventListener('click', () => {
  const page = Math.max(1, notesState.page - 1);
  reloadPage(page).catch((error) => setFlash(el.flash, error.message, 'danger'));
});

el.notesNextBtn.addEventListener('click', () => {
  const page = Math.min(notesState.pages || 1, notesState.page + 1);
  reloadPage(page).catch((error) => setFlash(el.flash, error.message, 'danger'));
});

el.notesSortSelect.addEventListener('change', () => {
  syncSortDropdownLabel();
  reloadPage(1).catch((error) => setFlash(el.flash, error.message, 'danger'));
});

el.registerCtaBtn.addEventListener('click', () => {
  window.location.href = './register.html';
});
el.loginCtaBtn.addEventListener('click', () => {
  window.location.href = './login.html';
});
bindHeaderLogout(state, api, el.headerLogoutBtn, () => {
  window.location.href = './login.html';
});

initView();
setLoading(true);
