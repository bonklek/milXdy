import { getPreview } from "../../src/apps/wiki-links/preview";
import { isGrokActionControl } from "../../src/lib/grok-action-control";
import { homeLinkHasVisibleNavigationLabels } from "../../src/apps/root-visuals/home-logo-layout";
import { markTweetHeaderScaffold, tweetHeaderScaffoldPresent } from "../../src/platform/runtime/tweet-header-scaffold";
import { markDisplayNameText } from '../../src/platform/visuals/display-name';
import { installChatJumpControl, syncChatJumpControl } from '../../src/apps/reminet-chat/jump-control';
import { normalizeVisualTheme } from '../../src/platform/visuals/reskin-profile';
import css from '../../src/platform/visuals/reskin.css';
import composerCss from '../../src/platform/runtime/composer-action.css';
import { setComposerActionIcon, syncComposerActionColor } from '../../src/platform/runtime/composer-action-visual';
import { NON_FOLLOWED_GIF_FILTER_KEY, setupFeedMediaFilters, VIDEO_POST_FILTER_KEY } from '../../src/platform/runtime/feed-media-filters';

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function verifyVideoPostFilter(): Promise<void> {
  type StorageListener = Parameters<typeof chrome.storage.onChanged.addListener>[0];
  const originalChrome = globalThis.chrome;
  const listeners = new Set<StorageListener>();
  const saved: Record<string, boolean> = {};
  const change = (key: string, newValue: boolean) => {
    saved[key] = newValue;
    for (const listener of listeners) listener({ [key]: { newValue } }, 'local');
  };
  Object.assign(globalThis, { chrome: {
    runtime: { id: 'fixture-extension' },
    storage: { local: { get: async (defaults: object) => ({ ...defaults, ...saved }) }, onChanged: {
      addListener: (listener: StorageListener) => listeners.add(listener),
      removeListener: (listener: StorageListener) => listeners.delete(listener),
    } },
  } });
  const feed = document.createElement('section');
  feed.innerHTML = [
    '<article data-testid="tweet"><video></video>Video caption</article>',
    '<article data-testid="tweet"><div data-testid="quoteTweet"><div data-testid="videoPlayer"></div></div></article>',
    '<article data-testid="tweet"><img alt="Photo"></article>',
    '<article data-testid="tweet"><div data-testid="User-Name" data-following="false"></div><img src="data:image/gif,stub" aria-label="GIF"></article>',
    '<article data-testid="tweet">Post rendered before its media</article>',
    '<video></video>',
  ].join('');
  document.body.append(feed);
  let dispose: (() => void) | undefined;
  try {
    const [video, quote, photo, gifImage, lazy, outsideVideo] = Array.from(feed.children) as HTMLElement[];
    const hidden = (post: HTMLElement) => getComputedStyle(post).display === 'none';
    dispose = await setupFeedMediaFilters();
    check(!hidden(video) && !hidden(quote), 'Video posts should be visible by default');
    change(NON_FOLLOWED_GIF_FILTER_KEY, true);
    change(VIDEO_POST_FILTER_KEY, true);
    check(hidden(video) && hidden(quote) && !hidden(photo), 'Filter must hide video and quoted video posts while keeping photos visible');
    lazy.innerHTML = '<div data-testid="videoComponent"></div>';
    check(hidden(lazy), 'A post must be filtered when its video arrives');
    let pauses = 0;
    let outsidePauses = 0;
    video.querySelector('video')!.pause = () => { pauses++; };
    (outsideVideo as HTMLVideoElement).pause = () => { outsidePauses++; };
    outsideVideo.dispatchEvent(new Event('play'));
    video.querySelector('video')!.dispatchEvent(new Event('play'));
    check(pauses === 1 && outsidePauses === 0 && !hidden(outsideVideo), 'Only videos in filtered posts should be stopped');
    change(VIDEO_POST_FILTER_KEY, false);
    check(!hidden(video) && !hidden(quote) && !hidden(lazy) && hidden(gifImage), 'Disabling the video filter must preserve the independent GIF filter');
    video.querySelector('video')!.dispatchEvent(new Event('play'));
    check(pauses === 1, 'The video filter should stop intercepting playback when disabled');
  } finally {
    dispose?.();
    feed.remove();
    Object.assign(globalThis, { chrome: originalChrome });
  }
}

(async () => {
try {
  const originalFetch = window.fetch;
  const originalChrome = (globalThis as any).chrome;
  const previewCache: Record<string, unknown> = {};
  (globalThis as any).chrome = { storage: { local: { get: async () => ({}), set: async (value: object) => Object.assign(previewCache, value) } } };
  window.fetch = async (input) => new Response(JSON.stringify(String(input).includes('action=parse')
    ? { parse: { text: { '*': '<table class="infobox"><tr><td>Metadata<img src="/images/example.png"></td></tr></table><p>An informative lead paragraph.</p><script>untrusted()</script>' } } }
    : { query: { pages: { 1: { title: 'Example', fullurl: 'https://wiki.remilia.org/Example' } } } }));
  try {
    const preview = await getPreview('Example', 'https://wiki.remilia.org/Example');
    check(preview.extract === 'An informative lead paragraph.', 'Parse fallback did not extract article information');
    check(preview.thumbnail === 'https://wiki.remilia.org/images/example.png', 'Parse fallback lost article image');
    check(Object.keys(previewCache).length === 1, 'Useful parsed preview not cached');
  } finally { window.fetch = originalFetch; (globalThis as any).chrome = originalChrome; }
  verifyHeaderControls();
  let composerThemesChecked=verifyComposerThemes();
  let namesChecked=verifyDisplayNames();
  verifyBoostAndChat();
  const result = document.createElement('pre');
  result.id = 'result';
  await verifyVideoPostFilter();
  const outcome = { passed: true, namesChecked, composerThemesChecked, chatDismissal: true, boostRestore: true, videoPostFilter: true };
  (globalThis as any).__miscResult = outcome;
  result.textContent = JSON.stringify(outcome);
  document.body.append(result);
} catch (error) {
  const result = document.createElement('pre');
  result.id = 'result';
  const outcome = { passed: false, error: String(error) };
  (globalThis as any).__miscResult = outcome;
  result.textContent = JSON.stringify(outcome);
  document.body.append(result);
}

})();

function verifyHeaderControls() {
  const grokPost=document.createElement('article');
  grokPost.innerHTML='<div data-testid="User-Name"><a href="/grok">Grok</a></div><div data-testid="tweetText">Tell Grok an idea</div><button data-testid="caret" aria-label="More"></button>';
  check(!Array.from(grokPost.querySelectorAll<HTMLElement>('*')).some(isGrokActionControl),'Grok author or body mistaken for action');
  const grokAction=document.createElement('button');
  grokAction.setAttribute('aria-label','Grok actions');
  grokPost.append(grokAction);
  check(Array.from(grokPost.querySelectorAll<HTMLElement>('*')).find(isGrokActionControl)===grokAction,'Real Grok action was not matched');
  const logoHeader=document.createElement('header');
  logoHeader.setAttribute('role','banner');
  logoHeader.innerHTML='<h1><a href="/home" data-logo></a></h1><nav><a href="/home"><svg width="24" height="24"><title>Home</title></svg><div style="font:20px system-ui">Home</div></a></nav>';
  document.body.append(logoHeader);
  const homeLogo=logoHeader.querySelector<HTMLAnchorElement>('[data-logo]')!;
  const label=logoHeader.querySelector<HTMLElement>('nav a div')!;
  check(homeLinkHasVisibleNavigationLabels(homeLogo),'Expanded navigation with DIV labels keeps square logo');
  label.textContent='Notifications · 7';
  check(homeLinkHasVisibleNavigationLabels(homeLogo),'Decorated navigation labels keep square logo');
  label.textContent='Notificaciones';
  check(homeLinkHasVisibleNavigationLabels(homeLogo),'Localized navigation keeps square logo');
  label.hidden=true;
  check(!homeLinkHasVisibleNavigationLabels(homeLogo),'Icon-only navigation incorrectly expands logo');
  label.hidden=false;
  label.parentElement!.style.display='none';
  check(!homeLinkHasVisibleNavigationLabels(homeLogo),'Hidden navigation ancestor incorrectly expands logo');
  label.parentElement!.style.display='';
  label.style.cssText='position:absolute;width:1px;height:1px;overflow:hidden';
  check(!homeLinkHasVisibleNavigationLabels(homeLogo),'Screen-reader-only label incorrectly expands logo');
  label.style.cssText='font:20px system-ui';
  check(homeLinkHasVisibleNavigationLabels(homeLogo),'Restored navigation does not expand logo');
  const sidebarWrapper=document.createElement('div');
  sidebarWrapper.style.cssText='height:0;overflow:visible';
  logoHeader.append(sidebarWrapper);
  sidebarWrapper.append(label.closest('nav')!);
  check(homeLinkHasVisibleNavigationLabels(homeLogo),'Visible sidebar inside zero-height wrapper keeps square logo');
  sidebarWrapper.style.overflow='hidden';
  check(!homeLinkHasVisibleNavigationLabels(homeLogo),'Clipped zero-height sidebar incorrectly expands logo');
  sidebarWrapper.style.cssText='display:contents';
  check(homeLinkHasVisibleNavigationLabels(homeLogo),'Boxless visible sidebar keeps square logo');
  logoHeader.remove();
}

function verifyComposerThemes() {
  const style=document.createElement('style');
  style.textContent=css;
  document.head.append(style);
  const composerStyle=document.createElement('style');
  composerStyle.textContent=composerCss;
  document.head.append(composerStyle);
  const toolbar=document.createElement('div');
  toolbar.innerHTML='<button disabled style="color:rgb(113,118,123);opacity:.4"><svg></svg></button><div data-native-wrapper><button data-native style="color:rgb(113,118,123)"><svg></svg></button></div><span class="milxdy-composer-actions"><button class="milxdy-composer-action" data-factory></button><button class="milxdy-composer-action" data-drafts style="color:rgb(0,0,0)"><svg class="milxdy-composer-drafts-icon"></svg></button></span>';
  document.body.append(toolbar);
  const factory=toolbar.querySelector<HTMLButtonElement>('[data-factory]')!;
  const native=toolbar.querySelector<HTMLButtonElement>('[data-native]')!;
  const nativeWrapper=toolbar.querySelector<HTMLElement>('[data-native-wrapper]')!;
  const customWrapper=toolbar.querySelector<HTMLElement>('.milxdy-composer-actions')!;
  const drafts=toolbar.querySelector<SVGElement>('[data-drafts] svg')!;
  const asset='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="#8198aa" d="M4 4h16v16H4Z"/></svg>');
  const originalTheme=document.documentElement.getAttribute('data-milxdy-x-theme');
  let composerThemesChecked=0;
  for(const [theme,color] of [['light','rgb(83, 100, 113)'],['dark','rgb(113, 118, 123)'],['dim','rgb(139, 152, 165)']]) {
    document.documentElement.dataset.milxdyXTheme=theme;
    native.style.color=color;
    nativeWrapper.style.filter=theme==='dark'? 'brightness(2.5)':'none';
    toolbar.style.filter='brightness(1.1)';
    syncComposerActionColor(toolbar);
    setComposerActionIcon(factory,asset);
    const icon=factory.firstElementChild!;
    check(getComputedStyle(icon).backgroundColor===getComputedStyle(native.querySelector('svg')!).color,`${theme}: Factory brightness differs`);
    check(getComputedStyle(drafts).stroke===getComputedStyle(native.querySelector('svg')!).color,`${theme}: Drafts brightness differs`);
    check(getComputedStyle(customWrapper).filter===getComputedStyle(nativeWrapper).filter,`${theme}: Custom icons miss native wrapper filter or duplicate shared filter`);
    check(getComputedStyle(toolbar.querySelector('button[disabled]')!).opacity==='0.4','Disabled native control lost its state');
    setComposerActionIcon(factory,asset);
    check(factory.firstElementChild===icon,'Unchanged icon was replaced');
    composerThemesChecked++;
  }
  if(originalTheme===null) delete document.documentElement.dataset.milxdyXTheme;
  else document.documentElement.dataset.milxdyXTheme=originalTheme;
  toolbar.remove(); composerStyle.remove();
  return composerThemesChecked;
}

function verifyDisplayNames() {
  let namesChecked=0;
  for(const profile of ['max','moderate']) {
    document.documentElement.dataset.milxdyReskinProfile=profile;
    for(const width of [140,220,360]) {
      for(const name of ['Long display name with many letters','👩🏽‍🚀 e\u0301 検証された長い名前','短い名']) {
        for(const badge of ['','42','42 🪲 100']) {
          const article=document.createElement('article');
          article.style.width=`${width}px`;
          article.innerHTML='<div data-milxdy-tweet-header="true"><div data-milxdy-display-name-cluster="true"><div data-milxdy-display-name-row="true"><a data-milxdy-display-name="true"><div><span></span></div></a><svg style="width:12px;height:12px" aria-label="Verified"></svg></div></div><div data-milxdy-metadata-row="true">@user · 1h</div></div>';
          const link=article.querySelector<HTMLElement>('a')!;
          link.querySelector('span')!.textContent=name;
          markDisplayNameText(link);
          if(badge) {
            const slot=document.createElement('span');
            slot.className='reminet-badge-slot';
            slot.textContent=badge;
            link.parentElement!.append(slot);
          }
          document.body.append(article);
          const owner=link.querySelector<HTMLElement>('[data-milxdy-display-name-text]')!;
          check(owner.textContent===name,'Name text changed');
          check(getComputedStyle(owner).textOverflow==='ellipsis','Missing native ellipsis');
          check(getComputedStyle(owner).overflowX==='hidden','Text owner must constrain overflow');
          check(getComputedStyle(link).overflowX==='visible','Link clips the name');
          check(getComputedStyle(link.parentElement!).overflowX==='visible','Row clips the name');
          check(getComputedStyle(link.parentElement!.parentElement!).overflowX==='visible','Cluster clips the name');
          check(owner.clientWidth<=link.parentElement!.clientWidth+1,'Name exceeds its row');
          const slot=article.querySelector<HTMLElement>('.reminet-badge-slot');
          if(slot) check(link.getBoundingClientRect().right<=slot.getBoundingClientRect().left+1,'Badge overlaps name');
          namesChecked++;
          article.remove();
        }
      }
    }
  }
  const emojiName=document.createElement('a');
  emojiName.textContent='Name';
  markDisplayNameText(emojiName);
  emojiName.innerHTML='<span>Name<img alt="👩🏽‍🚀"></span>';
  markDisplayNameText(emojiName);
  check(!emojiName.hasAttribute('data-milxdy-display-name-text'),'Stale outer name marker remains');
  check(emojiName.querySelector('[data-milxdy-display-name-text]')===emojiName.firstElementChild,
    'Inline emoji must stay with its text owner');
  const recycled=document.createElement('article');
  recycled.innerHTML='<div data-testid="User-Name"><div><div><a href="/user"><span>Original name</span></a></div></div><div><span>@user</span><time>1h</time></div></div>';
  const ownsNode=() => true;
  markTweetHeaderScaffold(recycled,ownsNode);
  check(tweetHeaderScaffoldPresent(recycled,ownsNode),'Initial header cache invalid');
  const recycledLink=recycled.querySelector('a')!;
  recycledLink.innerHTML='<div><span>Long replaced display name 👩🏽‍🚀</span></div>';
  check(!tweetHeaderScaffoldPresent(recycled,ownsNode),'Replaced text incorrectly reuses cached header');
  // This is the same predicate and repair used by runtime signature caching.
  if(!tweetHeaderScaffoldPresent(recycled,ownsNode)) markTweetHeaderScaffold(recycled,ownsNode);
  check(tweetHeaderScaffoldPresent(recycled,ownsNode),'Replaced header did not repair');
  check(recycledLink.querySelector('[data-milxdy-display-name-text]')===recycledLink.querySelector('span'),'Replacement text owner missing');
  return namesChecked;
}

function verifyBoostAndChat() {
  document.documentElement.dataset.milxdyVisualHideBoostButton='true';
  const controls=document.createElement('article');
  controls.innerHTML='<button data-testid="boostButton">Boost</button><button data-testid="retweet">Repost</button><p><a href="https://ads.x.com/example">Ordinary post link</a></p>';
  document.body.append(controls);
  check(getComputedStyle(controls.querySelector('[data-testid="boostButton"]')!).display==='none','Boost is visible by default');
  check(getComputedStyle(controls.querySelector('[data-testid="retweet"]')!).display!=='none','Repost was hidden');
  check(getComputedStyle(controls.querySelector('p a')!).display!=='none','Ordinary post link was hidden');
  document.documentElement.dataset.milxdyVisualHideBoostButton='false';
  check(getComputedStyle(controls.querySelector('[data-testid="boostButton"]')!).display!=='none','Boost does not restore');
  check(normalizeVisualTheme({},'min').hideBoostButton===true,'Old saved theme loses default');
  check(normalizeVisualTheme({ hideBoostButton: false },'max').hideBoostButton===false,'Explicit opt-out lost');

  const chat=document.createElement('section');
  chat.innerHTML='<div data-role="messages" tabindex="0" style="height:100px;overflow:auto"><div style="height:1000px"></div></div><div data-role="jump-controls" hidden><button data-role="jump-bottom">↓</button><button data-role="dismiss-jump">×</button></div>';
  document.body.append(chat);
  installChatJumpControl(chat);
  const messages=chat.querySelector<HTMLElement>('[data-role="messages"]')!;
  const prompt=chat.querySelector<HTMLElement>('[data-role="jump-controls"]')!;
  syncChatJumpControl(chat,true);
  check(!prompt.hidden,'Jump prompt absent above bottom');
  chat.querySelector<HTMLButtonElement>('[data-role="dismiss-jump"]')!.click();
  check(prompt.hidden,'Dismiss did not hide prompt');
  syncChatJumpControl(chat,true);
  check(prompt.hidden,'Render resurrected dismissed prompt');
  messages.scrollTop=messages.scrollHeight;
  messages.dispatchEvent(new Event('scroll'));
  messages.scrollTop=0;
  messages.dispatchEvent(new Event('scroll'));
  check(!prompt.hidden,'Prompt did not rearm after reaching bottom');
  chat.querySelector<HTMLButtonElement>('[data-role="jump-bottom"]')!.click();
  check(messages.scrollTop>800&&prompt.hidden,'Jump did not reach bottom');
  messages.scrollTop=0;
  syncChatJumpControl(chat,false);
  check(prompt.hidden,'Signed-out chat shows jump prompt');
}
