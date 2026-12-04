import type { VisualThemeSettings } from '../../platform/visuals/reskin-profile';

/** Move existing controls, retaining their IDs, values and event handlers. */
export function setupAppearancePage(): void {
  const panel = document.querySelector<HTMLElement>('.panel[data-panel="visual"]');
  const editor = document.getElementById('visualCustomEditor');
  const presets = panel?.querySelector<HTMLElement>('[aria-label="Visual presets"]');
  const stats = panel?.querySelector<HTMLElement>('[aria-label="RemiStats appearance"]');
  if (!panel || !editor || !presets || !stats || panel.querySelector('.appearance-workspace')) return;
  presets.classList.add('appearance-presets');
  const heading = presets.querySelector('h3')!;
  heading.textContent = 'Choose a starting point';
  const actions = presets.querySelector<HTMLElement>('.inline-actions')!;
  const commit = document.createElement('div');
  commit.className = 'appearance-commit-bar';
  commit.innerHTML = '<div><strong id="appearanceSaveState" role="status" aria-live="polite">Current appearance</strong><p>Review and apply changes to update X. Save theme also keeps a named copy.</p></div>';
  panel.append(commit);
  commit.append(actions);
  document.getElementById('visualApply')!.textContent = 'Review & apply';
  document.getElementById('visualSaveAs')!.textContent = 'Save theme';
  const message = document.getElementById('visualMessage')!;
  message.setAttribute('role', 'status');
  commit.append(message);

  const themeToolbar = editor.querySelector<HTMLElement>('.theme-toolbar')!;
  themeToolbar.querySelector('h3')!.remove();
  themeToolbar.classList.add('appearance-theme-fields');
  const basics = editor.querySelector<HTMLElement>('.theme-basics')!;
  for (const id of ['visualThemeName', 'visualProfile']) themeToolbar.append(document.getElementById(id)!.closest('label')!);
  presets.append(themeToolbar);
  const description = document.createElement('p');
  description.className = 'appearance-guidance';
  description.textContent = 'Presets include appearance and interaction sounds. Custom edits affect appearance. Review and apply when ready; feature controls marked “Saves immediately” update as you use them.';
  heading.after(description);
  editor.querySelector(':scope > .setting-note')?.remove();
  const basicsHeading = document.createElement('h3');
  basicsHeading.textContent = 'Fonts & color';
  basics.prepend(basicsHeading);
  basics.append(editor.querySelector('.appearance-color-row')!);
  editor.removeAttribute('aria-label');
  editor.classList.add('appearance-sections');
  const locked = document.getElementById('visualUseRemiliaProfileColor')!.closest('label')!;
  const lockHelp = document.createElement('p');
  lockHelp.className = 'appearance-account-help';
  lockHelp.textContent = 'Sign in with RemiliaNET to use your profile color. You can choose your own theme color instead.';
  locked.after(lockHelp);
  const location = editor.querySelector('[data-appearance-group="avatars-media"] summary');
  if (location) location.textContent = 'Apply avatar shape to';
  const statsHelp = document.createElement('p');
  statsHelp.className = 'appearance-guidance';
  statsHelp.textContent = 'Icon visibility saves immediately. Other appearance changes use Review & apply.';
  stats.querySelector('h3')!.after(statsHelp);

  const sharing = document.createElement('details');
  sharing.className = 'appearance-sharing';
  sharing.innerHTML = '<summary>Import, export & backup</summary><p>Theme files and codes contain appearance choices. Settings packs include appearance and performance.</p><h3>Theme</h3><div class="inline-actions" data-theme-transfer></div><h3>Settings pack</h3><div class="inline-actions" data-pack-transfer></div><p>Importing a theme loads it into the editor. Importing a settings pack opens a review before applying it.</p>';
  for (const id of ['visualExport', 'visualCopyShare', 'visualImport', 'visualImportShare']) sharing.querySelector('[data-theme-transfer]')!.append(document.getElementById(id)!);
  for (const id of ['profilePackExport', 'profilePackImport']) sharing.querySelector('[data-pack-transfer]')!.append(document.getElementById(id)!);
  for (const id of ['visualImportFile', 'profilePackImportFile']) sharing.append(document.getElementById(id)!);
  stats.querySelector('.inline-actions')?.remove();
  editor.append(stats);
  const maxxer = editor.querySelector('[data-appearance-group="maxxer"]')!;
  const display = panel.querySelector('[aria-label="Milady Maxxer display"]')!;
  const immediate = document.createElement('p');
  immediate.className = 'appearance-guidance';
  immediate.textContent = 'Saves immediately: Maxxer enabled, detection controls and account lists. Style changes use Review & apply.';
  maxxer.append(immediate);
  for (const child of [...display.children]) if (!child.classList.contains('setting-group-header')) maxxer.append(child);
  display.remove();
  const lists = panel.querySelector<HTMLElement>('[aria-label="Milady Maxxer handle lists"]')!;
  lists.querySelector('h3')!.textContent = 'Account lists · saves immediately';
  editor.append(lists);
  const resource = panel.querySelector<HTMLElement>('.resource-links');
  if (resource) sharing.append(resource);
  const workspace = document.createElement('div');
  workspace.className = 'appearance-workspace';
  const preview = document.createElement('aside');
  preview.className = 'appearance-live-preview';
  preview.setAttribute('aria-label', 'Appearance preview');
  preview.innerHTML = '<h3>Live preview</h3><p class="appearance-guidance">Sample post · updates as you edit</p><div class="appearance-preview-scene"><div class="appearance-preview-nav"><span>Home</span><span>Notifications <i></i></span></div><article><div class="appearance-preview-person"><span class="appearance-preview-avatar" aria-hidden="true">m</span><div><strong>Sample account</strong><span>@example · now</span></div></div><p class="appearance-preview-text">A little more personality for your timeline.</p><div class="appearance-preview-media" role="img" aria-label="Sample media">milXdy</div><blockquote>A quoted post with a little room to breathe.</blockquote><div class="appearance-preview-actions"><span>♡ 12</span><span>↻ 3</span><span>☆ 690</span></div></article><div class="appearance-preview-window">App window <span>×</span></div></div><p class="appearance-guidance">Illustrates fonts, color, avatars, media, spacing and app windows. X content and available account colors may differ.</p>';
  workspace.append(editor, preview);
  presets.after(commit);
  panel.append(workspace, sharing);
}

const fonts: Record<string, string> = {
  twitter: 'Arial, sans-serif', system: 'system-ui, sans-serif',
  hei: '"Milxdy Remilia Hei", sans-serif', mincho: '"Milxdy Remilia Mincho", serif', menlo: '"Milxdy Remilia Menlo", monospace',
};

export function renderAppearancePresentation(theme: VisualThemeSettings, dirty: boolean): void {
  const preview = document.querySelector<HTMLElement>('.appearance-live-preview');
  if (!preview) return;
  const state = document.getElementById('appearanceSaveState')!;
  state.textContent = dirty ? 'Unapplied changes' : 'Current appearance';
  state.dataset.dirty = String(dirty);
  const scene = preview.querySelector<HTMLElement>('.appearance-preview-scene')!;
  const accent = theme.interfaceAccentColor || '#1f6f5b';
  scene.style.setProperty('--preview-accent', accent);
  scene.style.fontFamily = fonts[theme.uiFont];
  scene.dataset.wash = String(theme.backgroundFade);
  scene.querySelector<HTMLElement>('.appearance-preview-text')!.style.fontFamily = fonts[theme.tweetFont];
  scene.querySelector<HTMLElement>('.appearance-preview-avatar')!.style.borderRadius = theme.mediaAdvanced ? `${theme.pfpRounding / 2}%` : ({ circle: '50%', 'rounded-square': '12.5%', square: '0' })[theme.pfpShape];
  const media = scene.querySelector<HTMLElement>('.appearance-preview-media')!;
  media.style.borderRadius = theme.mediaAdvanced ? `${theme.mediaRounding / 2}%` : theme.squareMedia ? '0' : '16px';
  media.style.height = `${theme.maxMediaHeight > 0 ? Math.min(150, Math.max(60, theme.maxMediaHeight / 4)) : 150}px`;
  scene.querySelector<HTMLElement>('blockquote')!.style.marginTop = `${theme.mediaAdvanced ? theme.quoteSpacing : theme.quoteMediaGap ? 16 : 0}px`;
  scene.querySelector<HTMLElement>('.appearance-preview-window')!.dataset.style = theme.appWindowStyle;
  scene.querySelector<HTMLElement>('.appearance-preview-window')!.style.boxShadow = theme.appShadows ? '0 5px 15px #0003' : 'none';
  scene.querySelector<HTMLElement>('.appearance-preview-actions')!.dataset.box = String(theme.remistatsBox);
}
