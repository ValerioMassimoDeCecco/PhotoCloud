import type { DecryptedItemV2, ZkVaultClient } from '../zk-sdk/index.ts';
import {
  MAX_ITEM_TAGS,
  MAX_NOTE_LENGTH,
  normalizeItemNotes,
  normalizeTag,
  normalizeTagsList,
  validateAndNormalizeRename,
  type VaultTagSummary,
} from '../../lib/vaultMemoriesAndTags.ts';

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function toDatetimeLocalValue(epochMs: number): string {
  const d = new Date(epochMs);
  if (!Number.isFinite(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export interface ItemDetailsModalCallbacks {
  onClose: () => void;
  onSaved: (updated: DecryptedItemV2) => void;
}

export function openItemDetailsModal(
  container: HTMLElement,
  client: ZkVaultClient,
  item: DecryptedItemV2,
  vaultTags: VaultTagSummary[],
  callbacks: ItemDetailsModalCallbacks
): () => void {
  const backdrop = el('div', 'modal-backdrop');
  backdrop.id = 'item-details-modal';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'item-details-title');

  const panel = el('div', 'modal-panel item-details-panel');

  // Header
  const header = el('div', 'modal-header');
  const titleEl = el('h2', 'brand-title', 'Dettagli, Rinomina & Tag');
  titleEl.id = 'item-details-title';
  header.appendChild(titleEl);

  const closeBtn = el('button', 'btn btn-ghost', 'Chiudi');
  closeBtn.id = 'btn-details-close';
  closeBtn.type = 'button';
  header.appendChild(closeBtn);
  panel.appendChild(header);

  const subInfo = el(
    'p',
    'media-card-meta',
    'Tutte le modifiche vengono cifrate sul dispositivo con AES-256-GCM prima dell\'invio.'
  );
  panel.appendChild(subInfo);

  const errorBox = el('div', 'alert-banner error hidden');
  errorBox.id = 'item-details-error';
  panel.appendChild(errorBox);

  // 1. Rename field
  const nameGroup = el('div', 'details-field-group');
  const nameLabel = el('label', 'form-label', 'Nome file');
  nameLabel.htmlFor = 'input-item-rename';
  const nameInput = el('input', 'form-input');
  nameInput.id = 'input-item-rename';
  nameInput.type = 'text';
  nameInput.maxLength = 180;
  nameInput.value = item.meta.name;
  nameInput.autocomplete = 'off';
  const nameHint = el(
    'div',
    'media-card-meta',
    'Se ometti l\'estensione, viene mantenuta quella originale.'
  );
  nameGroup.append(nameLabel, nameInput, nameHint);
  panel.appendChild(nameGroup);

  // 2. Date / TakenAt field
  const dateGroup = el('div', 'details-field-group');
  const dateLabel = el('label', 'form-label', 'Data e ora di scatto');
  dateLabel.htmlFor = 'input-item-taken-at';
  const dateInput = el('input', 'form-input mono-nums');
  dateInput.id = 'input-item-taken-at';
  dateInput.type = 'datetime-local';
  dateInput.value = toDatetimeLocalValue(item.meta.takenAt || item.createdAt);
  dateGroup.append(dateLabel, dateInput);
  panel.appendChild(dateGroup);

  // 3. Encrypted Tags editor
  let currentTags: string[] = normalizeTagsList(item.meta.tags);

  const tagsGroup = el('div', 'details-field-group');
  const tagsHead = el('div', 'details-field-head');
  const tagsLabel = el('label', 'form-label', 'Tag cifrati');
  tagsLabel.htmlFor = 'input-item-tag-add';
  const tagsCountEl = el('span', 'media-card-meta mono-nums', `${currentTags.length}/${MAX_ITEM_TAGS}`);
  tagsHead.append(tagsLabel, tagsCountEl);
  tagsGroup.appendChild(tagsHead);

  const tagInputRow = el('div', 'details-tag-input-row');
  const tagInput = el('input', 'form-input');
  tagInput.id = 'input-item-tag-add';
  tagInput.type = 'text';
  tagInput.placeholder = 'Aggiungi tag (es. viaggio, famiglia) + Invio';
  tagInput.autocomplete = 'off';

  const addTagBtn = el('button', 'btn btn-ghost', 'Aggiungi');
  addTagBtn.id = 'btn-item-tag-add';
  addTagBtn.type = 'button';
  tagInputRow.append(tagInput, addTagBtn);
  tagsGroup.appendChild(tagInputRow);

  const activeTagsContainer = el('div', 'details-tags-list');
  activeTagsContainer.id = 'item-details-tags-list';
  tagsGroup.appendChild(activeTagsContainer);

  const suggestionsWrap = el('div', 'details-tag-suggestions');
  suggestionsWrap.id = 'item-details-tag-suggestions';
  tagsGroup.appendChild(suggestionsWrap);
  panel.appendChild(tagsGroup);

  const renderTagsEditor = () => {
    tagsCountEl.textContent = `${currentTags.length}/${MAX_ITEM_TAGS}`;
    activeTagsContainer.textContent = '';

    if (currentTags.length === 0) {
      activeTagsContainer.appendChild(
        el('span', 'media-card-meta', 'Nessun tag assegnato.')
      );
    } else {
      for (const tag of currentTags) {
        const btn = el('button', 'details-tag-remove-btn', `#${tag}  ×`);
        btn.type = 'button';
        btn.setAttribute('aria-label', `Rimuovi tag ${tag}`);
        btn.addEventListener('click', () => {
          currentTags = currentTags.filter((t) => t !== tag);
          renderTagsEditor();
        });
        activeTagsContainer.appendChild(btn);
      }
    }

    suggestionsWrap.textContent = '';
    const availableSuggestions = vaultTags
      .filter((s) => !currentTags.includes(s.tag))
      .slice(0, 8);
    if (availableSuggestions.length > 0 && currentTags.length < MAX_ITEM_TAGS) {
      suggestionsWrap.appendChild(el('span', 'media-card-meta', 'Suggeriti:'));
      for (const s of availableSuggestions) {
        const sBtn = el('button', 'details-tag-suggest-btn', `+ #${s.tag}`);
        sBtn.type = 'button';
        sBtn.addEventListener('click', () => {
          if (currentTags.length >= MAX_ITEM_TAGS || currentTags.includes(s.tag)) return;
          currentTags = [...currentTags, s.tag];
          renderTagsEditor();
        });
        suggestionsWrap.appendChild(sBtn);
      }
    }
  };

  const commitPendingTagInput = () => {
    const raw = tagInput.value.trim();
    if (!raw) return;
    const incoming = normalizeTagsList(raw);
    if (incoming.length === 0) {
      const single = normalizeTag(raw);
      if (single && !currentTags.includes(single) && currentTags.length < MAX_ITEM_TAGS) {
        currentTags = [...currentTags, single];
      }
    } else {
      for (const t of incoming) {
        if (!currentTags.includes(t) && currentTags.length < MAX_ITEM_TAGS) {
          currentTags = [...currentTags, t];
        }
      }
    }
    tagInput.value = '';
    renderTagsEditor();
  };

  addTagBtn.addEventListener('click', commitPendingTagInput);
  tagInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ',') {
      ev.preventDefault();
      commitPendingTagInput();
    }
  });
  renderTagsEditor();

  // 4. Encrypted Notes / Caption
  const notesGroup = el('div', 'details-field-group');
  const notesHead = el('div', 'details-field-head');
  const notesLabel = el('label', 'form-label', 'Nota cifrata');
  notesLabel.htmlFor = 'input-item-notes';
  const notesCountEl = el('span', 'media-card-meta mono-nums', `${(item.meta.notes ?? '').length}/${MAX_NOTE_LENGTH}`);
  notesHead.append(notesLabel, notesCountEl);

  const notesArea = el('textarea', 'form-input details-notes-textarea');
  notesArea.id = 'input-item-notes';
  notesArea.rows = 3;
  notesArea.maxLength = MAX_NOTE_LENGTH;
  notesArea.placeholder = 'Aggiungi una didascalia o nota privata (ricercabile localmente)...';
  notesArea.value = item.meta.notes ?? '';
  notesArea.addEventListener('input', () => {
    notesCountEl.textContent = `${notesArea.value.length}/${MAX_NOTE_LENGTH}`;
  });
  notesGroup.append(notesHead, notesArea);
  panel.appendChild(notesGroup);

  // Footer actions
  const actions = el('div', 'modal-footer-actions');
  const cancelBtn = el('button', 'btn btn-ghost', 'Annulla');
  cancelBtn.id = 'btn-details-cancel';
  cancelBtn.type = 'button';

  const saveBtn = el('button', 'btn btn-primary', 'Salva modifiche');
  saveBtn.id = 'btn-item-details-save';
  saveBtn.type = 'button';
  actions.append(cancelBtn, saveBtn);
  panel.appendChild(actions);

  backdrop.appendChild(panel);
  container.appendChild(backdrop);

  let isSaving = false;

  const showError = (msg: string) => {
    errorBox.textContent = msg;
    errorBox.classList.remove('hidden');
  };

  const cleanup = () => {
    window.removeEventListener('keydown', onKeyDown);
    if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
  };

  const handleClose = () => {
    if (isSaving) return;
    cleanup();
    callbacks.onClose();
  };

  const onKeyDown = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      handleClose();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  closeBtn.addEventListener('click', handleClose);
  cancelBtn.addEventListener('click', handleClose);
  backdrop.addEventListener('click', (ev) => {
    if (ev.target === backdrop) handleClose();
  });

  saveBtn.addEventListener('click', async () => {
    if (isSaving) return;
    errorBox.classList.add('hidden');
    commitPendingTagInput();

    const renameCheck = validateAndNormalizeRename(nameInput.value, item.meta.name);
    if (!renameCheck.ok) {
      showError(renameCheck.error);
      nameInput.focus();
      return;
    }

    let nextTakenAt = item.meta.takenAt || item.createdAt;
    if (dateInput.value.trim()) {
      const parsed = new Date(dateInput.value);
      if (!Number.isFinite(parsed.getTime())) {
        showError('Data di scatto non valida.');
        dateInput.focus();
        return;
      }
      nextTakenAt = parsed.getTime();
    }

    const normalizedNotes = normalizeItemNotes(notesArea.value);
    const normalizedTags = normalizeTagsList(currentTags);

    isSaving = true;
    saveBtn.disabled = true;
    saveBtn.textContent = 'Cifratura...';

    try {
      const updated = await client.updateItemMeta(item.id, {
        name: renameCheck.name,
        takenAt: nextTakenAt,
        tags: normalizedTags,
        notes: normalizedNotes ?? '',
      });
      cleanup();
      callbacks.onSaved(updated);
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Errore durante il salvataggio dei metadati.';
      if (rawMsg.includes('409') || rawMsg.toLowerCase().includes('version')) {
        await client.syncItems().catch(() => {});
        showError('Elemento aggiornato da un altro dispositivo. Chiudi e riapri per applicare le modifiche.');
      } else {
        showError(rawMsg);
      }
      isSaving = false;
      saveBtn.disabled = false;
      saveBtn.textContent = 'Salva modifiche';
    }
  });

  nameInput.focus();
  return cleanup;
}
