import { createConnectionElements } from "../../src/extension/popup/remilia-connection-elements";
import { DEFAULT_VISUAL_THEME } from '../../src/platform/visuals/reskin-profile';
import { renderAppearancePresentation } from '../../src/extension/popup/settings-appearance-view';
import { setupRemiliaSettingLocks, updateRemiliaSettingLocks } from '../../src/extension/popup/remilia-setting-locks';
import { visualEditorElements, appendSavedConfigurationsControl } from '../../src/extension/popup/visual-editor-controls';
import { setupSettingsView } from '../../src/extension/popup/settings-view';
import { setupSettingsTiles } from '../../src/extension/popup/settings-tiles';
import { setupColorControls } from '../../src/extension/popup/settings-colors';
import { setupSettingsTooltips } from '../../src/extension/popup/settings-tooltips';
const mode = new URL(location.href).searchParams.get('testView') || 'tab';
(globalThis as any).chrome = { runtime: { sendMessage: async () => ({}) }, tabs: { getCurrent: async () => mode === 'tab' ? { id: 1 } : undefined }, storage: { local: { get: async () => ({}), set: async () => {} }, onChanged: { addListener() {} } } };
(async () => {
  try {
    const stable = document.createElement('style');
    stable.textContent = '*,*::before,*::after { transition:none !important; animation:none !important; }';
    document.head.append(stable);
    await setupSettingsView();
    appendSavedConfigurationsControl(document.querySelector<HTMLElement>('[data-pack-transfer]') ?? document.getElementById('visualApply')!.parentElement, async () => {}, () => {});
    for (const control of visualEditorElements()) {
      const key = control.id.slice(6, 7).toLowerCase() + control.id.slice(7);
      const value = (DEFAULT_VISUAL_THEME as any)[key];
      if (value === undefined) continue;
      if (control instanceof HTMLInputElement && control.type === 'checkbox') control.checked = value;
      else control.value = String(value);
    }
    document.querySelector('[data-visual-preset="moderate"]')!.setAttribute('aria-pressed', 'true');
    (document.getElementById('visualThemeSelect') as HTMLSelectElement).add(new Option('A saved theme with a longer descriptive name', 'saved'));
    (document.getElementById('visualThemeName') as HTMLInputElement).value = 'My theme';
    (document.getElementById('visualDeleteTheme') as HTMLButtonElement).disabled = true;
    const connection = await createConnectionElements();
    if (!connection) throw new Error('Login controls were not initialized');
    connection.setBusy(true);
    connection.setMessage('Opening Remilia Login…');
    if (!connection.reconnect?.disabled || !connection.reconnect.textContent?.includes('Opening Remilia Login')) throw new Error('Login click has no visible busy feedback');
    const connectionTip = document.getElementById('remiliaConnectionDetails')!;
    if (getComputedStyle(connectionTip).display === 'none') throw new Error('Login progress remains hidden');
    connection.setBusy(false);
    connection.setMessage('Remilia rejected the secure connection request.', 'error');
    if (getComputedStyle(connectionTip).display === 'none' || connection.message?.dataset.kind !== 'error') throw new Error('Login failure remains hidden');
    connection.setMessage('');
    delete connectionTip.closest<HTMLElement>('.remilia-info')!.dataset.tooltipOpen;
    document.getElementById('topbarAccountName')!.textContent = 'Sample account';
    document.getElementById('remiliaIdentity')?.remove();
    setupSettingsTiles();
    setupColorControls();
    setupSettingsTooltips();
    setupRemiliaSettingLocks();
    renderAppearancePresentation(DEFAULT_VISUAL_THEME, false);
    await document.fonts.ready;
    const expected = mode === 'tab' ? document.documentElement.clientWidth : 440;
    if (Math.abs(document.documentElement.getBoundingClientRect().width - expected) > 1) throw new Error('Settings root does not match view width');
    // Chrome measures the action popup before expanding its initial viewport.
    // Its preferred width must not depend on that temporary narrow viewport.
    if (mode === 'popup' && window.innerWidth < 440) {
      if (Math.abs(document.body.getBoundingClientRect().width - 440) > 1) throw new Error('Popup body collapsed during startup');
      (globalThis as any).__settingsViewResult = { passed: true, mode, width: window.innerWidth, preferredWidth: expected, startup: true };
      return;
    }
    const connect = document.getElementById('remiliaConnect') as HTMLButtonElement;
    connect.hidden = false;
    document.getElementById('remiliaConnection')!.dataset.phase = 'disconnected';
    const luminance = (color: string) => {
      const rgb = color.match(/[\d.]+/g)!.slice(0, 3).map(Number).map(v => { const c = v / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
      return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
    };
    const tooltip = document.getElementById('remiliaConnectionDetails')!;
    const scopes = tooltip.querySelector<HTMLElement>('.remilia-scopes')!;
    const scopeText = scopes.querySelector<HTMLElement>('li strong')!;
    const scopeDetail = document.createElement('small'); scopeDetail.textContent = 'Read your account details'; scopes.querySelector('li div')!.append(scopeDetail);
    tooltip.style.display = 'block';
    for (const theme of ['light', 'dark']) {
      document.documentElement.dataset.theme = theme;
      for (const accountTheme of ['default', 'dark', 'color']) {
        tooltip.dataset.accountTheme = accountTheme;
        for (const hue of [0, 120, 270]) {
          tooltip.style.setProperty('--account-hue', String(hue));
          const bg = luminance(getComputedStyle(scopes).backgroundColor);
          for (const text of [scopeText, scopeDetail]) {
            const fg = luminance(getComputedStyle(text).color);
            if ((Math.max(bg, fg) + .05) / (Math.min(bg, fg) + .05) < 4.5) throw new Error(`${theme}/${accountTheme}/${hue}: unreadable permission text`);
          }
          if (theme === 'dark' && luminance(getComputedStyle(tooltip).backgroundColor) > .1) throw new Error('Dark account popover uses a light background');
        }
      }
    }
    tooltip.style.removeProperty('display');
    delete tooltip.dataset.accountTheme;
    let checked = 0;
    for (const theme of ['light', 'dark']) {
      document.documentElement.dataset.theme = theme;
      for (const signedIn of [false, true]) {
        updateRemiliaSettingLocks(signedIn);
        const topbar = document.querySelector<HTMLElement>('.topbar')!;
        topbar.dataset.signedIn = String(signedIn);
        document.getElementById('topbarAccount')!.hidden = !signedIn;
        document.getElementById('remiliaSignedIn')!.hidden = !signedIn;
        (document.getElementById('remiliaDisconnect') as HTMLButtonElement).hidden = !signedIn;
        connect.hidden = signedIn;
        for (const panel of document.querySelectorAll<HTMLElement>('.panel')) {
          document.querySelectorAll('.panel').forEach(candidate => candidate.classList.toggle('is-active', candidate === panel));
          const expanded = mode === 'tab' && panel.dataset.panel === 'visual';
          if (expanded) {
            document.querySelector<HTMLDetailsElement>('.appearance-sharing')!.open = true;
            document.querySelector<HTMLDetailsElement>('#visualCustomEditor details')!.open = true;
            document.getElementById('advancedMediaFields')!.hidden = false;
          }
          await new Promise(requestAnimationFrame);
          if (document.documentElement.scrollWidth > window.innerWidth + 1 || document.body.scrollWidth > document.body.clientWidth + 1) {
            const edge = Math.min(window.innerWidth, document.body.getBoundingClientRect().right);
            const overflowing = Array.from(document.querySelectorAll<HTMLElement>('body *')).filter(el => el.getBoundingClientRect().width > 0 && (el.getBoundingClientRect().right > edge + 1 || el.scrollWidth > el.clientWidth + 5)).slice(0, 12).map(el => `${el.tagName}.${el.className}#${el.id}:right=${el.getBoundingClientRect().right},width=${el.getBoundingClientRect().width},scroll=${el.scrollWidth}/${el.clientWidth},overflow=${getComputedStyle(el).overflow}`);
            const first = Array.from(document.querySelectorAll<HTMLElement>('.app *')).find(el => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().right > edge + 1);
            const chain = []; for (let node = first; node && chain.length < 6; node = node.parentElement || undefined) chain.push({ tag: node.tagName, cls: node.className, style: node.getAttribute('style'), width: node.getBoundingClientRect().width, grid: getComputedStyle(node).gridTemplateColumns, position: getComputedStyle(node).position });
            throw new Error(`${mode}/${window.innerWidth}/${theme}/${signedIn}/${panel.dataset.panel}: horizontal overflow root=${document.documentElement.scrollWidth}/${window.innerWidth},body=${document.body.scrollWidth}/${document.body.clientWidth} ${JSON.stringify(overflowing)} ${JSON.stringify(chain)}`);
          }
          if (expanded) {
            document.querySelector<HTMLDetailsElement>('.appearance-sharing')!.open = false;
            document.querySelector<HTMLDetailsElement>('#visualCustomEditor details')!.open = false;
            document.getElementById('advancedMediaFields')!.hidden = true;
          }
          checked++;
        }
      }
    }
    const openTab = document.getElementById('settingsOpenTab') as HTMLButtonElement;
    if (openTab.hidden !== (mode === 'tab')) throw new Error('Open in tab availability is wrong');
    if (mode === 'popup') {
      const tabs = document.querySelector<HTMLElement>('.tabs')!;
      if (openTab.parentElement !== tabs || !openTab.querySelector('svg') || openTab.textContent?.trim() || !openTab.getAttribute('aria-label')) throw new Error('Open in tab is not an accessible icon in the navigation row');
      if (Math.abs(openTab.getBoundingClientRect().bottom - tabs.querySelector('.tab')!.getBoundingClientRect().bottom) > 1) throw new Error('Open in tab creates another row');
      if (Math.abs(openTab.getBoundingClientRect().right - tabs.getBoundingClientRect().right) > 1) throw new Error('Open in tab is not right aligned');
      if (getComputedStyle(openTab).backgroundColor !== 'rgba(0, 0, 0, 0)' || getComputedStyle(openTab).borderTopWidth !== '0px') throw new Error('Open in tab still has a tab background or border');
      openTab.classList.add('is-soft-pressed');
      if (tabs.scrollHeight > tabs.clientHeight || getComputedStyle(tabs).overflowY !== 'hidden' || getComputedStyle(openTab).translate !== 'none') throw new Error(`Held open-in-tab creates vertical scroll overflow: ${tabs.scrollHeight}/${tabs.clientHeight}`);
      openTab.classList.remove('is-soft-pressed');
      const width = tabs.style.width;
      tabs.style.width = '220px';
      if (getComputedStyle(tabs).overflowX !== 'auto' || tabs.scrollWidth <= tabs.clientWidth) throw new Error('Narrow tabs cannot scroll horizontally');
      tabs.scrollLeft = tabs.scrollWidth;
      if (openTab.getBoundingClientRect().right > tabs.getBoundingClientRect().right + 1) throw new Error('Open in tab cannot be reached by scrolling');
      tabs.style.width = width;
      tabs.scrollLeft = 0;
    }
    const panel = document.querySelector<HTMLElement>('.panel[data-panel="visual"]')!;
    document.querySelectorAll('.panel').forEach(candidate => candidate.classList.toggle('is-active', candidate === panel));
    document.documentElement.dataset.theme = 'dark';
    document.querySelector<HTMLElement>('.topbar')!.dataset.signedIn = 'false';
    document.getElementById('topbarAccount')!.hidden = true; document.getElementById('remiliaSignedIn')!.hidden = true; connect.hidden = false;
    document.querySelectorAll<HTMLButtonElement>('.tab[data-panel]').forEach(tab => tab.classList.toggle('is-active', tab.dataset.panel === 'visual'));
    updateRemiliaSettingLocks(false);
    const columns = mode === 'tab' ? getComputedStyle(document.querySelector('.appearance-workspace')!).gridTemplateColumns.split(' ').length : 1;
    if (mode === 'tab') {
      const logo = document.querySelector<HTMLImageElement>('.topbar-logo')!;
      if (window.innerWidth >= 1280 && logo.getBoundingClientRect().width < 280) throw new Error('Fullscreen logo remains popup-sized');
      if (window.innerWidth >= 1280 && columns < 2) throw new Error('Wide appearance page does not use available space');
      if (!document.querySelector('.appearance-sharing #visualExport') || document.querySelector('[aria-label="RemiStats appearance"] #visualExport')) throw new Error('Theme transfer remains grouped with RemiStats');
      if (!document.querySelector('.appearance-presets #visualThemeName') || !document.querySelector('.appearance-presets #visualThemeSelect') || !document.querySelector('.appearance-presets #visualProfile')) throw new Error('Theme workflow is fragmented');
      if (!(document.getElementById('visualUiFont') as HTMLSelectElement).selectedOptions[0]?.textContent) throw new Error('Interface font has no visible value');
      const check = document.querySelector<HTMLInputElement>('[data-control="remistats.icons.enabled"]')!;
      if (getComputedStyle(check).opacity !== '1' || check.getBoundingClientRect().width < 16) throw new Error('Setting state is not visible');
      const lockLabel = document.getElementById('visualUseRemiliaProfileColor')!.closest('label')!;
      if (!lockLabel.textContent?.includes('Remilia profile color') || getComputedStyle(document.querySelector('.appearance-account-help')!).display === 'none') throw new Error('Locked profile color has no explanation');
      renderAppearancePresentation({ ...DEFAULT_VISUAL_THEME, interfaceAccentColor: '#7744aa', pfpShape: 'circle', squareMedia: false, uiFont: 'menlo' }, true);
      if (document.getElementById('appearanceSaveState')!.textContent !== 'Unapplied changes') throw new Error('Pending changes are not identified');
      if (document.querySelector<HTMLElement>('.appearance-preview-avatar')!.style.borderRadius !== '50%' || document.querySelector<HTMLElement>('.appearance-preview-media')!.style.borderRadius !== '16px') throw new Error('Preview does not respond to edits');
      if (!document.querySelector<HTMLElement>('.appearance-preview-scene')!.style.fontFamily.includes('Menlo')) throw new Error('Preview does not reflect font selection');
      await document.fonts.load('14px "Milxdy Remilia Menlo"');
      if (!document.fonts.check('14px "Milxdy Remilia Menlo"')) throw new Error('Preview font asset is unavailable');
      renderAppearancePresentation(DEFAULT_VISUAL_THEME, false);
      if (document.getElementById('appearanceSaveState')!.textContent !== 'Current appearance') throw new Error('Applied status does not reset');
    }
    (globalThis as any).__settingsViewResult = { passed: true, mode, width: window.innerWidth, checked, columns };
  } catch (error) { (globalThis as any).__settingsViewResult = { passed: false, error: error instanceof Error ? error.stack : String(error) }; }
})();
