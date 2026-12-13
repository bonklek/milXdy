import { groupAppSettings } from '../../src/extension/popup/settings-navigation';
import { setupTabSearch } from '../../src/extension/popup/settings-search';
import { setupBundledAppSettings } from '../../src/extension/popup/bundled-app-settings';
import { FIRST_PARTY_APPS } from '../../src/platform/app-sdk/first-party-registry';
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
(globalThis as any).chrome = { runtime: { getManifest: () => ({ version: "0.2.6" }), sendMessage: async () => ({}) }, tabs: { getCurrent: async () => mode === 'tab' ? { id: 1 } : undefined }, storage: { sync: { get: async () => ({}) }, local: { get: async () => ({}), set: async () => {} }, onChanged: { addListener() {}, removeListener() {} } } };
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
    setupBundledAppSettings(FIRST_PARTY_APPS);
    setupBundledAppSettings(FIRST_PARTY_APPS, true);
    groupAppSettings();
    setupTabSearch();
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
    verifyNavigation();
    verifyScopeContrast();
    let checked=await verifyPanelWidths(connect);
    const columns=await verifyAppearanceLayout(connect);
    (globalThis as any).__settingsViewResult = { passed: true, mode, width: window.innerWidth, checked, columns };
  } catch (error) { (globalThis as any).__settingsViewResult = { passed: false, error: error instanceof Error ? error.stack : String(error) }; }
})();

function verifyScopeContrast() {
  const luminance=(color: string) => {
    const rgb=color.match(/[\d.]+/g)!.slice(0,3).map(Number).map(v => { const c=v/255; return c<=.04045? c/12.92:((c+.055)/1.055)**2.4; });
    return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
  };
  const tooltip=document.getElementById('remiliaConnectionDetails')!;
  const scopes=tooltip.querySelector<HTMLElement>('.remilia-scopes')!;
  const scopeText=scopes.querySelector<HTMLElement>('li strong')!;
  const scopeDetail=document.createElement('small'); scopeDetail.textContent='Read your account details'; scopes.querySelector('li div')!.append(scopeDetail);
  tooltip.style.display='block';
  for(const theme of ['light','dark']) {
    document.documentElement.dataset.theme=theme;
    for(const accountTheme of ['default','dark','color']) {
      tooltip.dataset.accountTheme=accountTheme;
      for(const hue of [0,120,270]) {
        tooltip.style.setProperty('--account-hue',String(hue));
        const bg=luminance(getComputedStyle(scopes).backgroundColor);
        for(const text of [scopeText,scopeDetail]) {
          const fg=luminance(getComputedStyle(text).color);
          if((Math.max(bg,fg)+.05)/(Math.min(bg,fg)+.05)<4.5) throw new Error(`${theme}/${accountTheme}/${hue}: unreadable permission text`);
        }
        if(theme==='dark'&&luminance(getComputedStyle(tooltip).backgroundColor)>.1) throw new Error('Dark account popover uses a light background');
      }
    }
  }
  tooltip.style.removeProperty('display');
  delete tooltip.dataset.accountTheme;
}

async function verifyPanelWidths(connect: HTMLButtonElement) {
  let checked=0;
  for(const theme of ['light','dark']) {
    document.documentElement.dataset.theme=theme;
    for(const signedIn of [false,true]) {
      updateRemiliaSettingLocks(signedIn);
      const topbar=document.querySelector<HTMLElement>('.topbar')!;
      topbar.dataset.signedIn=String(signedIn);
      document.getElementById('topbarAccount')!.hidden=!signedIn;
      document.getElementById('remiliaSignedIn')!.hidden=!signedIn;
      (document.getElementById('remiliaDisconnect') as HTMLButtonElement).hidden=!signedIn;
      connect.hidden=signedIn;
      const logo = topbar.querySelector(".topbar-logo")!.getBoundingClientRect();
      const account = topbar.querySelector(".remilia-connection")!.getBoundingClientRect();
      if (logo.right > account.left && logo.bottom > account.top && account.width > 0) {
        throw new Error(`Logo overlaps account controls at ${innerWidth}px`);
      }
      for(const panel of document.querySelectorAll<HTMLElement>('.panel')) {
        document.querySelector<HTMLButtonElement>(`.category[data-panel="${panel.dataset.panel}"]`)!.click();
        if (!panel.classList.contains("is-active")) throw new Error("Category did not open");
        const topics = panel.querySelectorAll<HTMLButtonElement>("[data-topic]:not([hidden])");
        if (!topics.length) throw new Error("No topics in " + panel.id);
        for (const button of topics) {
          button.click();
          if (!panel.querySelector(".topic-list[hidden]") || !panel.querySelector("[data-topic-label]:not(.topic-away)")) throw new Error("Missing topic " + button.dataset.topic);
          if (!panel.querySelector<HTMLElement>("[data-topic-label]:not(.topic-away)")?.offsetWidth) throw new Error("Empty topic " + button.dataset.topic);
          const expanded=mode==='tab'&&panel.dataset.panel==='visual';
          if(expanded) {
            document.querySelector<HTMLDetailsElement>('.appearance-sharing')!.open=true;
            document.querySelector<HTMLDetailsElement>('#visualCustomEditor details')!.open=true;
            document.getElementById('advancedMediaFields')!.hidden=false;
          }

          if(document.documentElement.scrollWidth>window.innerWidth+1||document.body.scrollWidth>document.body.clientWidth+1) {
            const edge=Math.min(window.innerWidth,document.body.getBoundingClientRect().right);
            const overflowing=Array.from(document.querySelectorAll<HTMLElement>('body *')).filter(el => el.getBoundingClientRect().width>0&&(el.getBoundingClientRect().right>edge+1||el.scrollWidth>el.clientWidth+5)).slice(0,12).map(el => `${el.tagName}.${el.className}#${el.id}:right=${el.getBoundingClientRect().right},width=${el.getBoundingClientRect().width},scroll=${el.scrollWidth}/${el.clientWidth},overflow=${getComputedStyle(el).overflow}`);
            const first=Array.from(document.querySelectorAll<HTMLElement>('.app *')).find(el => el.getBoundingClientRect().width>0&&el.getBoundingClientRect().right>edge+1);
            const chain=[]; for(let node=first;node&&chain.length<6;node=node.parentElement||undefined) chain.push({ tag: node.tagName,cls: node.className,style: node.getAttribute('style'),width: node.getBoundingClientRect().width,grid: getComputedStyle(node).gridTemplateColumns,position: getComputedStyle(node).position });
            throw new Error(`${mode}/${window.innerWidth}/${theme}/${signedIn}/${panel.dataset.panel}: horizontal overflow root=${document.documentElement.scrollWidth}/${window.innerWidth},body=${document.body.scrollWidth}/${document.body.clientWidth} ${JSON.stringify(overflowing)} ${JSON.stringify(chain)}`);
          }
          if(expanded) {
            document.querySelector<HTMLDetailsElement>('.appearance-sharing')!.open=false;
            document.querySelector<HTMLDetailsElement>('#visualCustomEditor details')!.open=false;
            document.getElementById('advancedMediaFields')!.hidden=true;
          }
          const back = panel.querySelector<HTMLButtonElement>(".topic-parent")!;
          const visibleBack = back.offsetWidth ? back : document.getElementById("settingsBack")!;
          if (!visibleBack.offsetWidth) throw new Error("Topic has no back button");
          visibleBack.click();
          if (document.activeElement !== button) throw new Error("Back did not restore topic focus");
          checked++;
        }
      }
    }
  }
  return checked;
}

async function verifyAppearanceLayout(connect: HTMLButtonElement) {
  const openTab=document.getElementById('settingsOpenTab') as HTMLButtonElement;
  if(openTab.hidden!==(mode==='tab')) throw new Error('Open in tab availability is wrong');
  if(mode==='popup') {
    if (!openTab.getAttribute('aria-label') || openTab.getBoundingClientRect().right > window.innerWidth) throw new Error('Missing full settings action');
  }
  document.querySelector<HTMLButtonElement>('.category[data-panel="visual"]')!.click();
  document.querySelector<HTMLButtonElement>('#settings-visual [data-topic=themes]')!.click();
  document.documentElement.dataset.theme='dark';
  document.querySelector<HTMLElement>('.topbar')!.dataset.signedIn='false';
  document.getElementById('topbarAccount')!.hidden=true; document.getElementById('remiliaSignedIn')!.hidden=true; connect.hidden=false;
  document.querySelectorAll<HTMLButtonElement>('.tab[data-panel]').forEach(tab => tab.classList.toggle('is-active',tab.dataset.panel==='visual'));
  updateRemiliaSettingLocks(false);
  const columns=mode==='tab'? getComputedStyle(document.querySelector('.appearance-workspace')!).gridTemplateColumns.split(' ').length:1;
  if(mode==='tab') {
    const logo=document.querySelector<HTMLImageElement>('.topbar-logo')!;
    if (logo.getBoundingClientRect().width > 180 || logo.getBoundingClientRect().width < 100) throw new Error('Settings brand overflows or disappears');
    if(window.innerWidth>=1280&&columns<2) throw new Error('Wide appearance page does not use available space');
    if(!document.querySelector('.appearance-sharing #visualExport')||document.querySelector('[aria-label="RemiStats appearance"] #visualExport')) throw new Error('Theme transfer remains grouped with RemiStats');
    if(!document.querySelector('.appearance-presets #visualThemeName')||!document.querySelector('.appearance-presets #visualThemeSelect')||!document.querySelector('.appearance-presets #visualProfile')) throw new Error('Theme workflow is fragmented');
    if(!(document.getElementById('visualUiFont') as HTMLSelectElement).selectedOptions[0]?.textContent) throw new Error('Interface font has no visible value');
    document.querySelector<HTMLButtonElement>('#settings-visual [data-topic=remilia]')!.click();
    const check=document.querySelector<HTMLInputElement>('[data-control="remistats.icons.enabled"]')!;
    if(getComputedStyle(check).opacity!=='1'||check.getBoundingClientRect().width<16) throw new Error('Setting state is not visible');
    document.querySelector<HTMLButtonElement>('#settings-visual [data-topic=themes]')!.click();
    const lockLabel=document.getElementById('visualUseRemiliaProfileColor')!.closest('label')!;
    if(!lockLabel.textContent?.includes('Remilia profile color')||getComputedStyle(document.querySelector('.appearance-account-help')!).display==='none') throw new Error('Locked profile color has no explanation');
    renderAppearancePresentation({ ...DEFAULT_VISUAL_THEME,interfaceAccentColor: '#7744aa',pfpShape: 'circle',squareMedia: false,uiFont: 'menlo' },true);
    if(document.getElementById('appearanceSaveState')!.textContent!=='Unapplied changes') throw new Error('Pending changes are not identified');
    if(document.querySelector<HTMLElement>('.appearance-preview-avatar')!.style.borderRadius!=='50%'||document.querySelector<HTMLElement>('.appearance-preview-media')!.style.borderRadius!=='16px') throw new Error('Preview does not respond to edits');
    if(!document.querySelector<HTMLElement>('.appearance-preview-scene')!.style.fontFamily.includes('Menlo')) throw new Error('Preview does not reflect font selection');
    await document.fonts.load('14px "Milxdy Remilia Menlo"');
    if(!document.fonts.check('14px "Milxdy Remilia Menlo"')) throw new Error('Preview font asset is unavailable');
    renderAppearancePresentation(DEFAULT_VISUAL_THEME,false);
    if(document.getElementById('appearanceSaveState')!.textContent!=='Current appearance') throw new Error('Applied status does not reset');
  }
  return columns;
}

function verifyNavigation() {
  const compact = mode === "popup" || innerWidth < 900;
  const menu = document.querySelector<HTMLElement>(".settings-nav")!;
  if (menu.dataset.mode !== (compact ? "menu" : "sidebar")) throw new Error("Unexpected navigation mode");
  const categories = document.querySelectorAll<HTMLButtonElement>(".category");
  if (categories.length !== 7) throw new Error("Missing settings category");
  for (const button of categories) {
    if (!button.offsetWidth || button.getBoundingClientRect().right > innerWidth) throw new Error("Unreachable category");
    button.click();
    if (document.querySelector(".panel.is-active")?.id !== button.getAttribute("aria-controls")) throw new Error("Incorrect category");
    const panel = document.getElementById(button.getAttribute("aria-controls")!)!;
    if (!panel.classList.contains("topic-index") || panel.querySelector("input")?.offsetWidth) throw new Error("Controls leaked onto the topic list");
    const inaccessible = [...panel.querySelectorAll<HTMLElement>("input, select, textarea, button:not([data-topic], .topic-parent), a")].filter(node => !node.closest("[data-topic-label]"));
    if (inaccessible.length) throw new Error(panel.id + " has unreachable controls " + inaccessible.map(n => n.id || n.dataset.control || n.textContent?.slice(0,20)).join(", "));
    if (compact) {
      document.getElementById("settingsBack")!.click();
      if (document.activeElement !== button || document.querySelector(".panel.is-active")) throw new Error("Lost menu focus");
    }
  }
  const search = document.getElementById("tabSearchInput") as HTMLInputElement;
  for (const [query, page, topic] of [["Facelord Fixer", "feed", "facelord"], ["Besties", "remilia", "friends"], ["TTS engine", "audio", "voice"], ["Like style", "visual", "interface"]]) {
    document.getElementById("settingsSearchToggle")!.click();
    search.value = query;
    search.dispatchEvent(new Event("input"));
    document.querySelector<HTMLButtonElement>(".settings-search-result")?.click();
    const target = document.querySelector<HTMLElement>(".settings-search-target");
    if (location.hash !== "#" + page + "/" + topic || !target?.offsetWidth || target.closest<HTMLElement>(".panel.is-active")?.dataset.panel !== page) throw new Error("Cannot reach " + query);
    target.classList.remove("settings-search-target");
  }

}
