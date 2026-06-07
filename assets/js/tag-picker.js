const noteTagType = 'note';
const maxSelectedTags = 5;
const searchDelay = 250;

function normalizeTagName(value) {
  return String(value || '').trim();
}

export function parseTagsResponse(data) {
  return Array.isArray(data && data.tags) ? data.tags : [];
}

export function tagLabel(tag) {
  return String(tag && (tag.name || tag.tags_name || tag.title) || '').trim();
}

export function createTagPicker({ api, root, initialTags = [], onError = () => {}, onChange = () => {}, onTagCreated = () => {} }) {
  if (!root) {
    return {
      getSelectedTagIDs: () => [],
      setSelectedTags: () => {},
    };
  }

  const input = root.querySelector('[data-tag-input]');
  const selectedBox = root.querySelector('[data-tag-selected]');
  const suggestions = root.querySelector('[data-tag-suggestions]');
  const help = root.querySelector('[data-tag-help]');
  const addButton = root.querySelector('[data-tag-add-button]');
  const selected = [];
  let addInputOpen = !addButton;
  if (!input || !selectedBox || !suggestions) {
    return {
      getSelectedTagIDs: () => [],
      setSelectedTags: () => {},
    };
  }

  input.setAttribute('spellcheck', 'false');
  input.setAttribute('autocapitalize', 'off');
  input.setAttribute('autocomplete', 'off');

  let searchTimer = 0;
  let lastQuery = '';

  function syncHelp() {
    const isMaxed = selected.length >= maxSelectedTags;
    root.classList.toggle('is-maxed', isMaxed);
    root.classList.toggle('is-adding-tag', addInputOpen && !isMaxed);

    if (addButton) {
      input.hidden = isMaxed || !addInputOpen;
      addButton.hidden = isMaxed || addInputOpen;
    } else {
      input.hidden = isMaxed;
    }

    if (isMaxed) {
      hideSuggestions();
    }

    if (!help) return;
    help.textContent = isMaxed
      ? `Выбрано ${maxSelectedTags}/${maxSelectedTags} тегов.`
      : `Можно выбрать до ${maxSelectedTags} тегов. Выбрано: ${selected.length}/${maxSelectedTags}.`;
  }

  function hideSuggestions() {
    suggestions.hidden = true;
    suggestions.replaceChildren();
  }

  function setAddInputOpen(open) {
    if (!addButton) {
      return;
    }

    addInputOpen = open;
    if (!open) {
      input.value = '';
      hideSuggestions();
    }

    syncHelp();
    if (open && !input.hidden) {
      window.requestAnimationFrame(() => input.focus());
    }
  }

  function renderSelected() {
    selectedBox.replaceChildren();
    selected.forEach((tag) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'tag-chip';
      chip.title = 'Убрать тег';
      chip.setAttribute('aria-label', 'Убрать тег ' + tag.name);

      const label = document.createElement('span');
      label.className = 'tag-chip-label';
      label.textContent = '#' + tag.name;

      const removeMark = document.createElement('span');
      removeMark.className = 'tag-chip-remove';
      removeMark.setAttribute('aria-hidden', 'true');
      removeMark.textContent = '×';

      chip.append(label, removeMark);
      chip.addEventListener('click', () => removeTag(tag.id));
      selectedBox.appendChild(chip);
    });
    syncHelp();
  }

  function hasTag(id) {
    return selected.some((tag) => tag.id === id);
  }

  function selectedSnapshot() {
    return selected.map((tag) => ({ id: tag.id, name: tag.name }));
  }

  function notifyChange() {
    onChange(selectedSnapshot());
  }

  function addTag(tag) {
    const id = Number(tag && tag.id || 0);
    const name = tagLabel(tag);
    if (!Number.isInteger(id) || id <= 0 || !name) return;
    if (hasTag(id)) return;
    if (selected.length >= maxSelectedTags) {
      syncHelp();
      return;
    }

    selected.push({ id, name });
    input.value = '';
    hideSuggestions();
    renderSelected();
    setAddInputOpen(false);
    notifyChange();
  }

  function removeTag(id) {
    const index = selected.findIndex((tag) => tag.id === id);
    if (index >= 0) {
      selected.splice(index, 1);
      renderSelected();
      notifyChange();
    }
  }

  function renderSuggestions(tags, query) {
    const normalizedQuery = normalizeTagName(query);
    suggestions.replaceChildren();

    tags
      .filter((tag) => !hasTag(Number(tag.id || 0)))
      .forEach((tag) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'tag-suggestion';
        button.textContent = '#' + tagLabel(tag);
        button.addEventListener('click', () => addTag(tag));
        suggestions.appendChild(button);
      });

    const exact = tags.some((tag) => tagLabel(tag).toLowerCase() === normalizedQuery.toLowerCase());
    if (normalizedQuery && !exact) {
      const createButton = document.createElement('button');
      createButton.type = 'button';
      createButton.className = 'tag-suggestion is-create';
      createButton.textContent = `Создать #${normalizedQuery}`;
      createButton.addEventListener('click', () => createTag(normalizedQuery));
      suggestions.appendChild(createButton);
    }

    suggestions.hidden = suggestions.childElementCount === 0;
  }

  function searchTags(query) {
    const normalizedQuery = normalizeTagName(query);
    lastQuery = normalizedQuery;
    if (!normalizedQuery) {
      hideSuggestions();
      return;
    }

    const params = new URLSearchParams({ q: normalizedQuery, type: noteTagType, limit: '8' });
    api.apiFetch('/tags/search?' + params.toString())
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await response.json().then((data) => data.error || 'Не удалось найти теги').catch(() => 'Не удалось найти теги'));
        }
        return response.json();
      })
      .then((data) => {
        if (lastQuery !== normalizedQuery) return;
        renderSuggestions(parseTagsResponse(data), normalizedQuery);
      })
      .catch((error) => onError(error.message));
  }

  function createTag(name) {
    const normalizedName = normalizeTagName(name);
    if (!normalizedName) return;

    api.apiFetch('/tags', {
      method: 'POST',
      body: { name: normalizedName, type: noteTagType },
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await response.json().then((data) => data.error || 'Не удалось создать тег').catch(() => 'Не удалось создать тег'));
        }
        return response.json();
      })
      .then((tag) => {
        onTagCreated(tag);
        addTag(tag);
      })
      .catch((error) => onError(error.message));
  }

  function setSelectedTags(tags) {
    selected.splice(0, selected.length);
    tags.slice(0, maxSelectedTags).forEach((tag) => {
      const id = Number(tag && tag.id || 0);
      const name = tagLabel(tag);
      if (id > 0 && name && !hasTag(id)) {
        selected.push({ id, name });
      }
    });
    renderSelected();
  }

  function getSelectedTagIDs() {
    return selected.map((tag) => tag.id);
  }

  input.addEventListener('input', () => {
    if (selected.length >= maxSelectedTags) {
      input.value = '';
      syncHelp();
      return;
    }

    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => searchTags(input.value), searchDelay);
  });

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      hideSuggestions();
      setAddInputOpen(false);
    }
  });

  if (addButton) {
    addButton.addEventListener('click', () => setAddInputOpen(true));
  }

  document.addEventListener('click', (event) => {
    if (!root.contains(event.target)) {
      hideSuggestions();
      setAddInputOpen(false);
    }
  });

  setSelectedTags(initialTags);

  return {
    getSelectedTagIDs,
    setSelectedTags,
  };
}

export function loadNoteTagsByIDs(api, ids) {
  const normalizedIDs = Array.isArray(ids) ? ids.map(Number).filter((id) => Number.isInteger(id) && id > 0) : [];
  if (!normalizedIDs.length) {
    return Promise.resolve([]);
  }

  return api.apiFetch('/tags?type=' + encodeURIComponent(noteTagType))
    .then(async (response) => {
      if (!response.ok) {
        throw new Error(await response.json().then((data) => data.error || 'Не удалось загрузить теги').catch(() => 'Не удалось загрузить теги'));
      }
      return response.json();
    })
    .then((data) => {
      const allTags = parseTagsResponse(data);
      const idSet = new Set(normalizedIDs);
      return allTags.filter((tag) => idSet.has(Number(tag.id || 0)));
    });
}
