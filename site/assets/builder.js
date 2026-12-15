/* Rule-Hub · Stash 在线配置工坊前端控制器 */
(function () {
  'use strict';

  const STORAGE_KEY = 'rulehub_stash_builder_v1';
  const THEME_KEY = 'rulehub_theme_v1';
  const SOUND_KEY = 'rulehub_sound_v1';
  const APPEARANCE_KEY = 'rulehub_appearance_v1';

  const CATEGORY_LABELS = [
    { key: 'all', label: '全部' },
    { key: 'ai', label: 'AI' },
    { key: 'streaming', label: '流媒体' },
    { key: 'social', label: '社交' },
    { key: 'gaming', label: '游戏' },
    { key: 'advertising', label: '广告拦截' },
    { key: 'domestic', label: '国内直连' },
    { key: 'infrastructure', label: '基础服务' },
    { key: 'other', label: '其他' },
  ];

  const CATEGORY_CN = {
    ai: 'AI 服务',
    streaming: '流媒体',
    social: '社交',
    gaming: '游戏',
    advertising: '广告拦截',
    domestic: '国内直连',
    infrastructure: '基础服务',
    other: '其他',
  };

  const ROUTE_LABELS = {
    proxy: { text: '走代理', cls: 'badge-blue' },
    direct: { text: '直连', cls: 'badge-green' },
    reject: { text: '拦截', cls: 'badge-rose' },
  };

  const REGION_PRESETS = [
    { label: '🇭🇰 香港', pattern: '(港|HK|hk|Hong Kong|HongKong|hongkong)' },
    { label: '🇹🇼 台湾', pattern: '(台|新北|彰化|TW|Taiwan)' },
    { label: '🇯🇵 日本', pattern: '(日本|川日|东京|大阪|泉日|埼玉|沪日|深日|JP|Japan)' },
    { label: '🇸🇬 新加坡', pattern: '(新加坡|坡|狮城|SG|Singapore)' },
    { label: '🇺🇸 美国', pattern: '(美|波特兰|达拉斯|俄勒冈|凤凰城|费利蒙|硅谷|拉斯维加斯|洛杉矶|圣何塞|西雅图|芝加哥|US|United States)' },
    { label: '🇰🇷 韩国', pattern: '(KR|Korea|KOR|首尔|韩|韓)' },
  ];

  let presetsData = { schemes: [], rulesetMeta: {}, onlineTemplates: [] };
  let iconsData = null;
  let catalogEntries = [];
  let catalogById = new Map();

  let initialSound = true;
  try {
    if (localStorage.getItem(SOUND_KEY) === '0') initialSound = false;
  } catch (_) {}

  let ui = {
    soundEnabled: initialSound,
    darkMode: !document.documentElement.classList.contains('light-mode'),
    islandTimer: null,
    expandedPreviewSchemes: new Set(),
    catalogCategory: 'all',
    catalogProvider: 'all',
    catalogSearch: '',
    catalogLimit: 45,
    mobileSubtab: 'catalog',
    editingGroupSourceName: null,
    editingGroupObj: null,
    editingLocalSetId: null,
    editingFlowCatalogId: null,
    lastGenerated: null,
  };

  let state = loadInitialState();

  function defaultState() {
    return {
      activeTab: 'rules',
      workshopOpen: false,
      selectedSchemeId: 'acl4ssr-full',
      showGroupEmojis: true,
      subscriptions: [],
      localNodes: [],
      importedSchemes: [],
      customizations: {},
      localRuleSets: [],
      exportOptions: {
        outputMode: 'config',
        overrideName: '',
        overrideDesc: '',
        preferMrs: true,
        useGroupIcons: true,
        hideEmojiWhenIcon: true,
        useInlineProviders: true,
        enforceNoResolve: true,
        includeDns: true,
        includePlaceholderProvider: true,
      },
    };
  }

  function loadInitialState() {
    const def = defaultState();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return def;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return def;
      return {
        ...def,
        ...parsed,
        exportOptions: { ...def.exportOptions, ...(parsed.exportOptions || {}) },
        customizations: parsed.customizations && typeof parsed.customizations === 'object' ? parsed.customizations : {},
        subscriptions: Array.isArray(parsed.subscriptions) ? parsed.subscriptions : [],
        localNodes: Array.isArray(parsed.localNodes) ? parsed.localNodes : [],
        importedSchemes: Array.isArray(parsed.importedSchemes) ? parsed.importedSchemes : [],
        localRuleSets: Array.isArray(parsed.localRuleSets) ? parsed.localRuleSets : [],
      };
    } catch (_) {
      return def;
    }
  }

  function persistState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // -------------------------------------------------------------------------
  // 声效与灵动岛通知
  // -------------------------------------------------------------------------

  let audioCtx = null;
  function playSound(type = 'tap') {
    if (!ui.soundEnabled) return;
    try {
      if (!audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx) audioCtx = new Ctx();
      }
      if (!audioCtx) return;
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      if (type === 'success') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(587.33, now);
        osc.frequency.setValueAtTime(880, now + 0.07);
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc.start(now);
        osc.stop(now + 0.23);
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(type === 'switch' ? 380 : 520, now);
        osc.frequency.exponentialRampToValueAtTime(type === 'switch' ? 620 : 200, now + 0.04);
        gain.gain.setValueAtTime(0.06, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
        osc.start(now);
        osc.stop(now + 0.05);
      }
    } catch (_) {}
  }

  function collapseIsland() {
    const island = document.getElementById('dynamic-island');
    if (island) island.classList.remove('island-visible');
    if (ui.islandTimer) {
      clearTimeout(ui.islandTimer);
      ui.islandTimer = null;
    }
  }

  function notifyIsland(title, subtitle, icon = '✈️', badge = 'Stash') {
    playSound('success');
    const island = document.getElementById('dynamic-island');
    if (!island) return;
    const titleEl = document.getElementById('island-exp-title');
    const subEl = document.getElementById('island-exp-sub');
    const iconEl = document.getElementById('island-exp-icon');
    const badgeEl = document.getElementById('island-exp-badge');
    if (titleEl) titleEl.textContent = title;
    if (subEl) subEl.textContent = subtitle;
    if (iconEl) iconEl.textContent = icon;
    if (badgeEl) badgeEl.textContent = badge;
    island.classList.add('island-visible');
    if (ui.islandTimer) clearTimeout(ui.islandTimer);
    ui.islandTimer = setTimeout(collapseIsland, 2600);
  }

  function safeCopy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    }
    fallbackCopy(text);
    return Promise.resolve();
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (_) {}
    document.body.removeChild(ta);
  }

  // -------------------------------------------------------------------------
  // 方案与定制层读取辅助
  // -------------------------------------------------------------------------

  function allSchemes() {
    return [...(presetsData.schemes || []), ...(state.importedSchemes || [])];
  }

  function getActiveBaseScheme() {
    const list = allSchemes();
    return list.find((s) => s.id === state.selectedSchemeId) || list[1] || list[0] || {
      id: 'empty', name: '空白方案', summary: '自定义规则方案', groups: [], rulesets: []
    };
  }

  function ensureCustomization(schemeId) {
    if (!state.customizations[schemeId]) {
      state.customizations[schemeId] = {
        groupOrder: null,
        deletedGroups: [],
        addedGroups: [],
        renames: {},
        patches: {},
        catalogFlows: [],
        enabledLocalIds: [],
        supplements: {},
        networkSettings: StashEngine.defaultNetworkSettings(),
      };
    }
    return state.customizations[schemeId];
  }

  function getEffectiveScheme(schemeObj) {
    const base = schemeObj || getActiveBaseScheme();
    const cust = state.customizations[base.id] || {};
    return StashEngine.buildEffectiveScheme(base, cust, state.localRuleSets);
  }

  function countSchemeRules(baseScheme, eff) {
    let total = 0;
    const metaMap = presetsData.rulesetMeta || {};
    for (const rs of eff.rulesets || []) {
      if (rs.kind === 'inline') {
        if (String(rs.rule || '').toUpperCase() !== 'FINAL') total += 1;
      } else {
        const tailIdx = (rs.url || '').indexOf('/Clash/');
        const meta = metaMap[rs.url] || (tailIdx !== -1 ? metaMap[rs.url.slice(tailIdx)] : null);
        total += meta ? meta.ruleCount : 1;
      }
    }
    return total;
  }

  function formatGroupDisplayName(name) {
    if (state.showGroupEmojis) return name;
    return StashEngine.stripLeadingEmoji(name) || name;
  }

  // -------------------------------------------------------------------------
  // 顶部 Bento、Tab 切换与整体渲染
  // -------------------------------------------------------------------------

  function renderBentoSummary() {
    const base = getActiveBaseScheme();
    const eff = getEffectiveScheme(base);
    const cust = state.customizations[base.id] || {};
    const ruleCnt = countSchemeRules(base, eff);

    document.getElementById('bento-scheme-name').textContent = base.name;
    document.getElementById('bento-scheme-sub').textContent = `${ruleCnt.toLocaleString()} 条 · ${eff.groups.length} 个策略组`;

    const enabledSubs = state.subscriptions.filter((s) => s.enabled !== false).length;
    const enabledNodes = state.localNodes.filter((n) => n.enabled !== false).length;
    document.getElementById('bento-sources-val').textContent = `${enabledSubs} 订阅 · ${enabledNodes} 节点`;

    const suppCnt = Object.values(cust.supplements || {}).reduce((acc, arr) => acc + (arr ? arr.length : 0), 0);
    const customTotal = (cust.catalogFlows || []).length + (cust.enabledLocalIds || []).length + suppCnt;
    document.getElementById('bento-custom-val').textContent = `${customTotal} 项定制规则`;
    document.getElementById('bento-catalog-sub').textContent = `${catalogEntries.length} 项在线规则库`;
    const exportModeEl = document.getElementById('bento-export-mode');
    if (exportModeEl) {
      exportModeEl.textContent = state.exportOptions.outputMode === 'override' ? '分流覆写 .stoverride' : '完整配置 .yaml';
    }
    const islandCountEl = document.getElementById('island-count');
    if (islandCountEl) islandCountEl.textContent = `${eff.groups.length} 组 · Stash`;
  }

  function renderAll() {
    renderBentoSummary();
    updateTabVisibility();
    if (state.activeTab === 'sources') renderSourcesTab();
    if (state.activeTab === 'rules') renderRulesTab();
    if (state.activeTab === 'export') renderExportTab();
  }

  function updateTabVisibility() {
    for (const tab of ['sources', 'rules', 'export']) {
      const sec = document.getElementById(`tab-${tab}`);
      const btn = document.getElementById(`stage-btn-${tab}`);
      const dock = document.getElementById(`dock-${tab}`);
      const active = state.activeTab === tab;
      if (sec) sec.classList.toggle('hidden', !active);
      if (btn) btn.classList.toggle('active', active);
      if (dock) dock.classList.toggle('active', active);
    }
  }

  // -------------------------------------------------------------------------
  // TAB 1: 订阅与节点渲染与事件
  // -------------------------------------------------------------------------

  function renderSourcesTab() {
    const subWrap = document.getElementById('sub-list-container');
    if (subWrap) {
      if (!state.subscriptions.length) {
        subWrap.innerHTML = `<div class="p-5 rounded-2xl bg-black/20 border border-dashed border-white/15 text-center text-xs text-[var(--text-muted)]">暂未添加远程代理集。若暂不填写，导出时也可开启占位或 <span class="font-mono">include-all</span>。</div>`;
      } else {
        subWrap.innerHTML = state.subscriptions.map((s, idx) => `
          <div class="p-3.5 rounded-2xl bg-black/25 border border-white/10 flex items-center justify-between gap-3">
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="text-sm font-bold truncate">${esc(s.name)}</span>
                ${s.userAgent ? `<span class="badge-soft badge-purple font-mono">UA: ${esc(s.userAgent)}</span>` : ''}
                ${s.filter ? `<span class="badge-soft badge-cyan font-mono">保留: ${esc(s.filter)}</span>` : ''}
                ${s.excludeFilter ? `<span class="badge-soft badge-amber font-mono">排除: ${esc(s.excludeFilter)}</span>` : ''}
              </div>
              <div class="text-[11px] font-mono text-[var(--text-muted)] truncate mt-1">${esc(s.url)}</div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <button onclick="BuilderApp.toggleSubscription(${idx})" class="ios-switch ${s.enabled !== false ? 'on' : ''}" role="switch" title="启用/停用"></button>
              <button onclick="BuilderApp.removeSubscription(${idx})" class="mini-icon-btn text-rose-400" title="删除">✕</button>
            </div>
          </div>
        `).join('');
      }
    }

    const nodeWrap = document.getElementById('node-list-container');
    const q = (document.getElementById('node-search-input')?.value || '').trim().toLowerCase();
    const filteredNodes = state.localNodes
      .map((n, idx) => ({ n, idx }))
      .filter(({ n }) => !q || n.name.toLowerCase().includes(q) || (n.regionName || '').toLowerCase().includes(q) || (n.type || '').includes(q));

    const badge = document.getElementById('node-count-badge');
    if (badge) badge.textContent = `${state.localNodes.filter((n) => n.enabled !== false).length} / ${state.localNodes.length} 个已启用`;

    if (nodeWrap) {
      if (!filteredNodes.length) {
        nodeWrap.innerHTML = `<div class="p-5 rounded-2xl bg-black/20 border border-dashed border-white/15 text-center text-xs text-[var(--text-muted)]">暂无自有节点，请在上方粘贴节点 URI / Base64 / YAML 后导入。</div>`;
      } else {
        nodeWrap.innerHTML = filteredNodes.map(({ n, idx }) => `
          <div class="p-3 rounded-2xl bg-black/25 border border-white/10 flex items-center justify-between gap-2.5">
            <div class="flex items-center gap-2.5 min-w-0 flex-1">
              <span class="text-lg shrink-0">${esc(n.flag || '🌐')}</span>
              <div class="min-w-0 flex-1">
                <div class="text-xs font-bold truncate">${esc(n.name)}</div>
                <div class="text-[11px] font-mono text-[var(--text-muted)] truncate">${esc(String(n.type || '').toUpperCase())} · ${esc(n.server)}:${esc(n.port)}</div>
              </div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <button onclick="BuilderApp.toggleNode(${idx})" class="ios-switch ${n.enabled !== false ? 'on' : ''}" role="switch"></button>
              <button onclick="BuilderApp.removeNode(${idx})" class="mini-icon-btn text-rose-400" title="删除">✕</button>
            </div>
          </div>
        `).join('');
      }
    }
  }

  // -------------------------------------------------------------------------
  // TAB 2: 分流规则（方案列表 View A / 定制工作台 View B）
  // -------------------------------------------------------------------------

  function renderRulesTab() {
    const overview = document.getElementById('rules-overview-view');
    const workshop = document.getElementById('rules-workshop-view');
    if (state.workshopOpen) {
      overview.classList.add('hidden');
      workshop.classList.remove('hidden');
      renderWorkshop();
    } else {
      overview.classList.remove('hidden');
      workshop.classList.add('hidden');
      renderSchemeOverview();
    }
  }

  function renderSchemeCard(scheme, isBundled) {
    const eff = getEffectiveScheme(scheme);
    const ruleCnt = countSchemeRules(scheme, eff);
    const isSelected = state.selectedSchemeId === scheme.id;
    const isExpanded = ui.expandedPreviewSchemes.has(scheme.id);
    const cust = state.customizations[scheme.id] || {};
    const customFlowsCount = (cust.catalogFlows || []).length + (cust.enabledLocalIds || []).length;

    const groupsPreviewHtml = isExpanded ? `
      <div class="mt-3 pt-3 border-t border-white/10 flex flex-wrap gap-1.5" onclick="event.stopPropagation()">
        ${eff.groups.map((g, gIdx) => `
          <span onclick="BuilderApp.openSchemeAndGroup('${esc(scheme.id)}', ${gIdx})" class="badge-soft badge-blue cursor-pointer hover:brightness-125">
            ${esc(formatGroupDisplayName(g.name))} <span class="opacity-70 ml-1">${esc(g.kind)}</span>
          </span>
        `).join('')}
      </div>
    ` : '';

    return `
      <article onclick="BuilderApp.selectAndCustomizeScheme('${esc(scheme.id)}')" class="scheme-card cursor-pointer ${isSelected ? 'selected' : ''}">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2 flex-wrap">
              <h4 class="text-base font-bold truncate">${esc(scheme.name)}</h4>
              ${customFlowsCount ? `<span class="badge-soft badge-amber">+${customFlowsCount} 定制</span>` : ''}
            </div>
            <p class="text-xs text-[var(--text-muted)] mt-1.5 leading-relaxed">${esc(scheme.summary || '')}</p>
            <div class="text-[11px] font-mono text-cyan-400/90 mt-2">
              ${ruleCnt.toLocaleString()} 条 · ${eff.groups.length} 个策略组
            </div>
          </div>
          <button
            onclick="event.stopPropagation(); BuilderApp.selectScheme('${esc(scheme.id)}')"
            class="radio-circle ${isSelected ? 'checked' : ''}"
            title="设为当前启用方案"
            aria-label="选择 ${esc(scheme.name)}"
          >${isSelected ? '✓' : ''}</button>
        </div>

        <div class="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between gap-2" onclick="event.stopPropagation()">
          <button onclick="BuilderApp.toggleExpandGroups('${esc(scheme.id)}')" class="text-xs text-[var(--text-muted)] hover:text-[var(--text-main)] flex items-center gap-1">
            <span>查看策略组</span><span>${isExpanded ? '⌃' : '⌄'}</span>
          </button>
          <div class="flex items-center gap-1.5">
            ${!isBundled && scheme.sourceUrl ? `<button onclick="BuilderApp.refreshImportedScheme('${esc(scheme.id)}')" class="mini-icon-btn" title="刷新上游规则">↻</button>` : ''}
            ${!isBundled ? `<button onclick="BuilderApp.deleteImportedScheme('${esc(scheme.id)}')" class="mini-icon-btn text-rose-400" title="删除方案">🗑️</button>` : ''}
            <button onclick="BuilderApp.selectAndCustomizeScheme('${esc(scheme.id)}')" class="text-xs text-ios-cyan font-semibold hover:underline">定制 ›</button>
          </div>
        </div>
        ${groupsPreviewHtml}
      </article>
    `;
  }

  function renderSchemeOverview() {
    const bundledEl = document.getElementById('bundled-schemes-grid');
    if (bundledEl) {
      bundledEl.innerHTML = (presetsData.schemes || []).map((s) => renderSchemeCard(s, true)).join('');
    }

    const importedEl = document.getElementById('imported-schemes-grid');
    const customCntEl = document.getElementById('custom-schemes-count');
    const imported = state.importedSchemes || [];
    if (customCntEl) customCntEl.textContent = `${imported.length} 个已导入方案`;

    const hasSelfConfig = imported.some((s) => (s.sourceUrl || '').includes('Self-Configuration'));
    const selfTpl = (presetsData.onlineTemplates || [])[0];
    const quickCardHtml = (!hasSelfConfig && selfTpl) ? `
      <article class="scheme-card border-dashed">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <h4 class="text-base font-bold">${esc(selfTpl.name)}</h4>
              <span class="badge-soft badge-purple">推荐在线方案</span>
            </div>
            <p class="text-xs text-[var(--text-muted)] mt-1.5 leading-relaxed">${esc(selfTpl.summary)}</p>
            <div class="text-[11px] font-mono text-[var(--text-muted)] mt-2 truncate">从 raw.githubusercontent.com 按需下载</div>
          </div>
          <button id="btn-quick-selfconfig" onclick="BuilderApp.importOnlineTemplate('self-configuration')" class="ios-btn px-3.5 py-2 rounded-2xl bg-gradient-to-r from-ios-blue to-ios-indigo text-white text-xs font-semibold shrink-0 shadow-md">
            ⬇️ 导入
          </button>
        </div>
      </article>
    ` : '';

    if (importedEl) {
      importedEl.innerHTML = quickCardHtml + imported.map((s) => renderSchemeCard(s, false)).join('');
      if (!quickCardHtml && !imported.length) {
        importedEl.innerHTML = `<div class="p-6 rounded-3xl ios-glass text-xs text-[var(--text-muted)]">暂无已导入方案，可点击右上角「导入规则方案」。</div>`;
      }
    }
  }

  // -------------------------------------------------------------------------
  // View B: 规则定制工作台渲染（截图 1 复刻）
  // -------------------------------------------------------------------------

  function renderWorkshop() {
    const base = getActiveBaseScheme();
    const eff = getEffectiveScheme(base);
    const cust = ensureCustomization(base.id);

    document.getElementById('workshop-scheme-title').textContent = base.name;
    document.getElementById('menu-emoji-toggle-label').textContent = state.showGroupEmojis ? '隐藏策略组 Emoji' : '显示策略组 Emoji';

    const clearBtn = document.getElementById('workshop-search-clear');
    if (clearBtn) clearBtn.classList.toggle('hidden', !ui.catalogSearch);

    // 移动端双栏显隐
    const catPane = document.getElementById('workshop-pane-catalog');
    const grpPane = document.getElementById('workshop-pane-groups');
    if (catPane && grpPane) {
      catPane.classList.toggle('mobile-pane-hidden', ui.mobileSubtab !== 'catalog');
      grpPane.classList.toggle('mobile-pane-hidden', ui.mobileSubtab !== 'groups');
    }

    renderCatalogSection(cust);
    renderLocalRuleSetsSection(cust);
    renderGroupsSection(eff, cust);
  }

  function renderCatalogSection(cust) {
    // Provider chips
    document.querySelectorAll('[data-cat-provider]').forEach((el) => {
      el.classList.toggle('active', el.dataset.catProvider === ui.catalogProvider);
    });

    // Category strip
    const strip = document.getElementById('catalog-category-strip');
    if (strip) {
      strip.innerHTML = CATEGORY_LABELS.map((c) => `
        <button onclick="BuilderApp.setCatalogCategory('${c.key}')" class="cat-chip ${ui.catalogCategory === c.key ? 'active' : ''}">${c.label}</button>
      `).join('');
    }

    const needle = ui.catalogSearch.trim().toLowerCase();
    const filtered = catalogEntries.filter((e) => {
      if (ui.catalogProvider !== 'all' && e.provider !== ui.catalogProvider) return false;
      if (ui.catalogCategory !== 'all' && e.category !== ui.catalogCategory) return false;
      if (!needle) return true;
      return e.name.toLowerCase().includes(needle)
        || (CATEGORY_CN[e.category] || '').toLowerCase().includes(needle)
        || e.provider.toLowerCase().includes(needle)
        || (e.aliases || []).some((a) => a.toLowerCase().includes(needle));
    });

    const badge = document.getElementById('catalog-total-badge');
    if (badge) {
      badge.textContent = needle || ui.catalogCategory !== 'all' || ui.catalogProvider !== 'all'
        ? `${filtered.length} / ${catalogEntries.length} 项`
        : `${catalogEntries.length} 项`;
    }

    const addedMap = new Map((cust.catalogFlows || []).map((cf) => [cf.catalogId, cf]));
    const visible = filtered.slice(0, ui.catalogLimit);
    const listBox = document.getElementById('catalog-list-box');
    const loadWrap = document.getElementById('catalog-load-more-wrap');
    const remEl = document.getElementById('catalog-remaining-count');

    if (listBox) {
      if (!visible.length) {
        listBox.innerHTML = `<div class="p-6 text-center text-xs text-[var(--text-muted)]">没有匹配的在线规则，请更换关键词或切换分类。</div>`;
      } else {
        listBox.innerHTML = visible.map((e) => {
          const addedFlow = addedMap.get(e.id);
          const providerText = e.provider === 'acl4ssr' ? 'ACL4SSR' : 'blackmatrix7';
          const subText = addedFlow
            ? `已加入 → ${addedFlow.policyName}`
            : `${providerText} · ${e.suggestedPolicyName || CATEGORY_CN[e.category] || '规则集'}${e.ruleCount ? ` · ${e.ruleCount} 条` : ''}`;
          const routeMeta = ROUTE_LABELS[e.defaultRoute] || ROUTE_LABELS.proxy;
          return `
            <div class="catalog-row">
              <div class="flex items-center gap-3 min-w-0 flex-1">
                <div class="catalog-icon-tile">${esc(e.emoji)}</div>
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-2">
                    <span class="text-sm font-semibold truncate">${esc(e.name)}</span>
                    <span class="badge-soft ${routeMeta.cls}">${routeMeta.text}</span>
                  </div>
                  <div class="text-[11px] text-[var(--text-muted)] truncate mt-0.5">${esc(subText)}</div>
                </div>
              </div>
              <button
                onclick="BuilderApp.handleCatalogButton('${esc(e.id)}')"
                class="catalog-add-btn ${addedFlow ? 'added' : ''}"
                title="${addedFlow ? '编辑流向或移除' : '加入当前规则方案'}"
              >${addedFlow ? '✓' : '+'}</button>
            </div>
          `;
        }).join('');
      }
    }

    if (loadWrap && remEl) {
      const rem = filtered.length - visible.length;
      loadWrap.classList.toggle('hidden', rem <= 0);
      remEl.textContent = rem;
    }
  }

  function renderLocalRuleSetsSection(cust) {
    const box = document.getElementById('local-rulesets-box');
    if (!box) return;
    const enabledSet = new Set(cust.enabledLocalIds || []);
    const q = ui.catalogSearch.trim().toLowerCase();
    const list = (state.localRuleSets || []).filter((ls) => !q || ls.name.toLowerCase().includes(q) || (ls.policyName || '').toLowerCase().includes(q));

    if (!list.length) {
      box.innerHTML = `<div class="p-5 text-center text-xs text-[var(--text-muted)]">暂无自建规则集。点击右上角「＋ 新建规则集」，可输入多条规则或规则集链接，更新上游方案时不会被覆盖。</div>`;
      return;
    }
    box.innerHTML = list.map((ls) => {
      const isAdded = enabledSet.has(ls.id);
      const count = ls.remoteUrl ? '远程规则集' : `${String(ls.rulesText || '').split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith('#')).length} 条内联规则`;
      return `
        <div class="catalog-row">
          <div class="flex items-center gap-3 min-w-0 flex-1">
            <div class="catalog-icon-tile">📦</div>
            <div class="min-w-0 flex-1">
              <div class="text-sm font-semibold truncate">${esc(ls.name)}</div>
              <div class="text-[11px] text-[var(--text-muted)] truncate mt-0.5">${esc(count)} → ${esc(ls.policyName)}</div>
            </div>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <button onclick="BuilderApp.openLocalRuleSetModal('${esc(ls.id)}')" class="mini-icon-btn" title="编辑">✎</button>
            <button onclick="BuilderApp.deleteLocalRuleSet('${esc(ls.id)}')" class="mini-icon-btn text-rose-400" title="删除">🗑️</button>
            <button onclick="BuilderApp.toggleLocalRuleSet('${esc(ls.id)}')" class="catalog-add-btn ${isAdded ? 'added' : ''}" title="${isAdded ? '从当前方案移除' : '加入当前方案'}">${isAdded ? '✓' : '+'}</button>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderGroupsSection(eff, cust) {
    const box = document.getElementById('scheme-groups-box');
    if (!box) return;
    const q = ui.catalogSearch.trim().toLowerCase();
    const groups = eff.groups || [];
    const filtered = groups.map((g, idx) => ({ g, idx })).filter(({ g }) => (
      !q || g.name.toLowerCase().includes(q) || g.kind.toLowerCase().includes(q)
    ));

    if (!filtered.length) {
      box.innerHTML = `<div class="p-6 text-center text-xs text-[var(--text-muted)]">当前没有匹配的策略组</div>`;
      return;
    }

    const supplements = cust.supplements || {};
    box.innerHTML = filtered.map(({ g, idx }) => {
      const suppCount = (supplements[g.name] || supplements[g.sourceName] || []).length;
      const ruleCount = (eff.rulesets || []).filter((r) => r.groupName === g.name).length;
      const emoji = StashEngine.resolveGroupEmoji(g);
      const displayName = formatGroupDisplayName(g.name);
      const hasLead = Boolean(StashEngine.leadingEmoji(displayName));
      return `
        <div class="group-row-card">
          <div onclick="BuilderApp.openGroupDetailModal(${idx})" class="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
            ${!hasLead && state.showGroupEmojis ? `<span class="text-base shrink-0">${esc(emoji)}</span>` : ''}
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="text-sm font-semibold truncate">${esc(displayName)}</span>
                <span class="badge-soft badge-blue font-mono">${esc(g.kind)}</span>
                ${suppCount ? `<span class="badge-soft badge-amber">+${suppCount} 补充</span>` : ''}
              </div>
              <div class="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                ${g.members.length} 个候选成员 · ${ruleCount} 条规则流
              </div>
            </div>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button onclick="BuilderApp.moveGroup(${idx}, -1)" ${idx === 0 ? 'disabled' : ''} class="mini-icon-btn" title="上移">↑</button>
            <button onclick="BuilderApp.moveGroup(${idx}, 1)" ${idx === groups.length - 1 ? 'disabled' : ''} class="mini-icon-btn" title="下移">↓</button>
            <button onclick="BuilderApp.openGroupDetailModal(${idx})" class="mini-icon-btn" title="编辑详情">›</button>
          </div>
        </div>
      `;
    }).join('');
  }

  // -------------------------------------------------------------------------
  // 策略组详情与分组补充规则 Sheet
  // -------------------------------------------------------------------------

  function openGroupDetailModal(groupIdx) {
    playSound('tap');
    const eff = getEffectiveScheme();
    const g = eff.groups[groupIdx];
    if (!g) return;
    ui.editingGroupSourceName = g.name;
    ui.editingGroupObj = JSON.parse(JSON.stringify(g));
    renderGroupDetailContent();
    openModal('group-detail-modal');
  }

  function openNewGroupModal() {
    playSound('tap');
    const eff = getEffectiveScheme();
    const proxyGrp = eff.groups.find((g) => /节点选择|proxy/i.test(g.name));
    ui.editingGroupSourceName = '__NEW__';
    ui.editingGroupObj = {
      name: '✨ 新建策略组',
      kind: 'select',
      members: proxyGrp ? [{ type: 'ref', value: proxyGrp.name }, { type: 'ref', value: 'DIRECT' }] : [{ type: 'pattern', value: '.*' }, { type: 'ref', value: 'DIRECT' }],
      excludeFilter: '',
      testUrl: 'http://www.gstatic.com/generate_204',
      interval: 300,
      tolerance: 50,
      strategy: 'consistent-hashing',
      policyPriority: '',
    };
    renderGroupDetailContent();
    openModal('group-detail-modal');
  }

  function renderGroupDetailContent() {
    const g = ui.editingGroupObj;
    const isNew = ui.editingGroupSourceName === '__NEW__';
    const base = getActiveBaseScheme();
    const cust = ensureCustomization(base.id);
    const eff = getEffectiveScheme(base);

    const patterns = (g.members || []).filter((m) => m.type === 'pattern').map((m) => m.value);
    const refs = (g.members || []).filter((m) => m.type === 'ref').map((m) => m.value);
    const suppList = cust.supplements[ui.editingGroupSourceName] || [];

    const candidateOptions = [
      ...eff.groups.map((x) => x.name).filter((n) => n !== g.name),
      'DIRECT',
      'REJECT',
      'REJECT-DROP',
    ];

    const container = document.getElementById('group-detail-content');
    container.innerHTML = `
      <div class="flex items-center justify-between pb-3 border-b border-white/10">
        <div>
          <h3 class="text-base sm:text-lg font-bold">${isNew ? '新建策略组' : `策略组设置 · ${esc(g.name)}`}</h3>
          <p class="text-xs text-[var(--text-muted)]">支持 Stash 5.1+ smart 智能组、地区正则筛选与分组补充规则</p>
        </div>
        <button onclick="BuilderApp.closeModal('group-detail-modal')" class="ios-btn w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-sm">✕</button>
      </div>

      <div class="space-y-4 mt-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs text-[var(--text-muted)] mb-1">策略组名称（可带 Emoji）</label>
            <input id="gd-name" type="text" class="b-input" value="${esc(g.name)}" />
          </div>
          <div>
            <label class="block text-xs text-[var(--text-muted)] mb-1">策略类型</label>
            <select id="gd-kind" class="b-select" onchange="BuilderApp.onGroupKindChange(this.value)">
              <option value="select" ${g.kind === 'select' ? 'selected' : ''}>select · 手动选择</option>
              <option value="url-test" ${g.kind === 'url-test' ? 'selected' : ''}>url-test · 自动测速</option>
              <option value="fallback" ${g.kind === 'fallback' ? 'selected' : ''}>fallback · 故障转移</option>
              <option value="load-balance" ${g.kind === 'load-balance' ? 'selected' : ''}>load-balance · 负载均衡</option>
              <option value="smart" ${g.kind === 'smart' ? 'selected' : ''}>smart · 智能优选 (Stash 5.1+)</option>
            </select>
          </div>
        </div>

        <div id="gd-probe-params" class="${['url-test', 'fallback', 'load-balance'].includes(g.kind) ? '' : 'hidden'} grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-2xl bg-black/20 border border-white/10">
          <div>
            <label class="block text-[11px] text-[var(--text-muted)] mb-1">测速 URL</label>
            <input id="gd-test-url" type="text" class="b-input font-mono" value="${esc(g.testUrl || 'http://www.gstatic.com/generate_204')}" />
          </div>
          <div>
            <label class="block text-[11px] text-[var(--text-muted)] mb-1">间隔（秒）</label>
            <input id="gd-interval" type="number" class="b-input font-mono" value="${esc(g.interval || 300)}" />
          </div>
          <div>
            <label class="block text-[11px] text-[var(--text-muted)] mb-1">${g.kind === 'load-balance' ? '策略 (strategy)' : '容差 tolerance (ms)'}</label>
            ${g.kind === 'load-balance'
              ? `<select id="gd-strategy" class="b-select"><option value="consistent-hashing" ${g.strategy === 'consistent-hashing' ? 'selected' : ''}>consistent-hashing</option><option value="round-robin" ${g.strategy === 'round-robin' ? 'selected' : ''}>round-robin</option></select>`
              : `<input id="gd-tolerance" type="number" class="b-input font-mono" value="${esc(g.tolerance || 50)}" />`}
          </div>
        </div>

        <div id="gd-smart-params" class="${g.kind === 'smart' ? '' : 'hidden'} p-3 rounded-2xl bg-black/20 border border-white/10">
          <label class="block text-[11px] text-[var(--text-muted)] mb-1">Stash smart 权重 (policy-priority，可选)</label>
          <input id="gd-policy-priority" type="text" class="b-input font-mono" value="${esc(g.policyPriority || '')}" placeholder="如：Premium:0.7;HK:0.8;x3:1.5" />
        </div>

        <!-- 节点正则筛选 -->
        <div class="p-3.5 rounded-2xl bg-black/20 border border-white/10 space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <label class="text-xs font-semibold">节点正则筛选 (filter，多个用反引号 \` 分隔)</label>
            <button onclick="BuilderApp.setGroupFilterPattern('.*')" class="text-[11px] text-ios-cyan hover:underline">填入全节点 .*</button>
          </div>
          <input id="gd-filter" type="text" class="b-input font-mono" value="${esc(patterns.join('`'))}" placeholder="留空表示不从订阅筛选节点，如 (港|HK|Hong Kong)" />
          <div class="flex flex-wrap gap-1.5">
            ${REGION_PRESETS.map((rp, i) => `
              <button onclick="BuilderApp.appendGroupRegionFilter(${i})" class="cat-chip text-[11px]">${rp.label}</button>
            `).join('')}
          </div>
          <div>
            <label class="block text-[11px] text-[var(--text-muted)] mb-1">排除正则 (exclude-filter，可选)</label>
            <input id="gd-exclude-filter" type="text" class="b-input font-mono" value="${esc(g.excludeFilter || '')}" placeholder="如：官网|到期|剩余流量" />
          </div>
        </div>

        <!-- 候选策略与子成员顺序 -->
        <div class="p-3.5 rounded-2xl bg-black/20 border border-white/10 space-y-2.5">
          <div class="flex items-center justify-between">
            <label class="text-xs font-semibold">候选成员策略（按顺序排列）</label>
          </div>
          <div class="space-y-1.5">
            ${refs.length ? refs.map((r, rIdx) => `
              <div class="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs">
                <span class="truncate font-medium">${esc(r)}</span>
                <div class="flex items-center gap-1 shrink-0">
                  <button onclick="BuilderApp.moveEditingRef(${rIdx}, -1)" ${rIdx === 0 ? 'disabled' : ''} class="mini-icon-btn">↑</button>
                  <button onclick="BuilderApp.moveEditingRef(${rIdx}, 1)" ${rIdx === refs.length - 1 ? 'disabled' : ''} class="mini-icon-btn">↓</button>
                  <button onclick="BuilderApp.removeEditingRef(${rIdx})" class="mini-icon-btn text-rose-400">✕</button>
                </div>
              </div>
            `).join('') : `<div class="text-[11px] text-[var(--text-muted)]">暂无引用其他策略组</div>`}
          </div>
          <div class="flex gap-2 pt-1">
            <select id="gd-add-ref-select" class="b-select flex-1">
              ${candidateOptions.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}
            </select>
            <button onclick="BuilderApp.addEditingRef()" class="ios-btn px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold shrink-0">＋ 添加候选</button>
          </div>
        </div>

        ${!isNew ? `
        <!-- 分组补充规则（最优先命中） -->
        <div class="p-3.5 rounded-2xl bg-black/20 border border-white/10 space-y-2.5">
          <div>
            <div class="text-xs font-semibold">补充规则（直达当前策略组，最优先匹配）</div>
            <div class="text-[11px] text-[var(--text-muted)]">排在所有模板规则最前；支持直接粘贴完整 URL、*.域名 或 IP 段</div>
          </div>
          <div class="flex flex-col sm:flex-row gap-2">
            <select id="gd-supp-kind" class="b-select sm:w-36 shrink-0">
              <option value="domainSuffix">域名及子域名</option>
              <option value="domain">仅此域名</option>
              <option value="keyword">包含关键词</option>
              <option value="ipRange">IP 段</option>
            </select>
            <input id="gd-supp-input" type="text" class="b-input font-mono flex-1" placeholder="如：claude.ai 或 203.0.113.0/24" />
            <button onclick="BuilderApp.addSupplementRuleToEditingGroup()" class="ios-btn px-3.5 py-2 rounded-xl bg-ios-blue text-white text-xs font-semibold shrink-0">添加</button>
          </div>
          <div class="space-y-1.5">
            ${suppList.length ? suppList.map((sr, sIdx) => `
              <div class="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-mono">
                <span class="truncate text-cyan-300">${esc(sr.line)}</span>
                <button onclick="BuilderApp.removeSupplementRule(${sIdx})" class="mini-icon-btn text-rose-400">✕</button>
              </div>
            `).join('') : `<div class="text-[11px] text-[var(--text-muted)]">暂无补充规则</div>`}
          </div>
        </div>` : ''}
      </div>

      <div class="mt-5 pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
        ${!isNew ? `<button onclick="BuilderApp.deleteEditingGroup()" class="ios-btn px-3.5 py-2 rounded-xl bg-rose-500/15 text-rose-300 border border-rose-400/25 text-xs font-semibold">🗑️ 删除策略组</button>` : '<span></span>'}
        <div class="flex gap-2">
          <button onclick="BuilderApp.closeModal('group-detail-modal')" class="ios-btn px-4 py-2 rounded-xl bg-white/10 text-xs font-semibold">取消</button>
          <button onclick="BuilderApp.saveEditingGroup()" class="ios-btn px-4 py-2 rounded-xl bg-gradient-to-r from-ios-blue to-ios-indigo text-white text-xs font-semibold">保存设置</button>
        </div>
      </div>
    `;
  }

  function syncDraftFieldsFromDom() {
    const g = ui.editingGroupObj;
    if (!g) return;
    const nameEl = document.getElementById('gd-name');
    const kindEl = document.getElementById('gd-kind');
    const urlEl = document.getElementById('gd-test-url');
    const intEl = document.getElementById('gd-interval');
    const tolEl = document.getElementById('gd-tolerance');
    const stratEl = document.getElementById('gd-strategy');
    const prioEl = document.getElementById('gd-policy-priority');
    const filterEl = document.getElementById('gd-filter');
    const exFilterEl = document.getElementById('gd-exclude-filter');

    if (nameEl) g.name = nameEl.value.trim() || g.name;
    if (kindEl) g.kind = kindEl.value;
    if (urlEl) g.testUrl = urlEl.value.trim() || 'http://www.gstatic.com/generate_204';
    if (intEl) g.interval = Number(intEl.value) || 300;
    if (tolEl) g.tolerance = Number(tolEl.value) || 50;
    if (stratEl) g.strategy = stratEl.value;
    if (prioEl) g.policyPriority = prioEl.value.trim();
    if (exFilterEl) g.excludeFilter = exFilterEl.value.trim();

    if (filterEl) {
      const refs = (g.members || []).filter((m) => m.type === 'ref');
      const pats = filterEl.value.split('`').map((s) => s.trim()).filter(Boolean).map((p) => ({ type: 'pattern', value: p }));
      g.members = [...refs, ...pats];
    }
  }

  // -------------------------------------------------------------------------
  // 在线规则库流向弹层
  // -------------------------------------------------------------------------

  function openFlowRouteModal(catalogId) {
    const base = getActiveBaseScheme();
    const cust = ensureCustomization(base.id);
    const flow = (cust.catalogFlows || []).find((cf) => cf.catalogId === catalogId);
    const entry = catalogById.get(catalogId);
    if (!flow || !entry) return;
    ui.editingFlowCatalogId = catalogId;

    const eff = getEffectiveScheme(base);
    const candidates = [
      ...eff.groups.map((g) => g.name),
      'DIRECT',
      'REJECT',
      'REJECT-DROP',
    ];
    if (!candidates.includes(flow.policyName)) candidates.unshift(flow.policyName);

    const box = document.getElementById('flow-route-content');
    box.innerHTML = `
      <div class="flex items-center justify-between pb-3 border-b border-white/10">
        <div class="flex items-center gap-2.5">
          <span class="text-2xl">${esc(entry.emoji)}</span>
          <div>
            <h3 class="text-base font-bold">${esc(entry.name)}</h3>
            <p class="text-[11px] font-mono text-[var(--text-muted)] truncate max-w-[300px]">${esc(entry.url)}</p>
          </div>
        </div>
        <button onclick="BuilderApp.closeModal('flow-route-modal')" class="ios-btn w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-sm">✕</button>
      </div>
      <div class="space-y-3 mt-4">
        <div>
          <label class="block text-xs text-[var(--text-muted)] mb-1">命中此规则集时的目标策略组</label>
          <select id="flow-policy-select" class="b-select">
            ${candidates.map((c) => `<option value="${esc(c)}" ${c === flow.policyName ? 'selected' : ''}>${esc(c)}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="mt-5 pt-4 border-t border-white/10 flex items-center justify-between gap-2">
        <button onclick="BuilderApp.removeCatalogFlow('${esc(catalogId)}')" class="ios-btn px-3.5 py-2 rounded-xl bg-rose-500/15 text-rose-300 border border-rose-400/25 text-xs font-semibold">从当前规则移除</button>
        <div class="flex gap-2">
          <button onclick="BuilderApp.closeModal('flow-route-modal')" class="ios-btn px-4 py-2 rounded-xl bg-white/10 text-xs font-semibold">取消</button>
          <button onclick="BuilderApp.saveCatalogFlowPolicy('${esc(catalogId)}')" class="ios-btn px-4 py-2 rounded-xl bg-gradient-to-r from-ios-blue to-ios-indigo text-white text-xs font-semibold">保存流向</button>
        </div>
      </div>
    `;
    openModal('flow-route-modal');
  }

  // -------------------------------------------------------------------------
  // TAB 3: 导出 Stash 渲染
  // -------------------------------------------------------------------------

  function renderExportTab() {
    const opts = state.exportOptions;
    const isOverride = opts.outputMode === 'override';

    document.getElementById('mode-card-config').classList.toggle('active', !isOverride);
    document.getElementById('mode-card-override').classList.toggle('active', isOverride);
    document.getElementById('override-meta-fields').classList.toggle('hidden', !isOverride);
    document.getElementById('row-placeholder-provider').classList.toggle('hidden', isOverride);

    const base = getActiveBaseScheme();
    const ovNameEl = document.getElementById('ov-name-input');
    const ovDescEl = document.getElementById('ov-desc-input');
    if (ovNameEl && !ovNameEl.value) ovNameEl.placeholder = `${base.name} · 自定义分流`;
    if (ovDescEl && !ovDescEl.value) ovDescEl.placeholder = `基于 ${base.name} 生成的 Stash 专属分流规则与策略组覆写`;

    for (const key of ['preferMrs', 'useGroupIcons', 'hideEmojiWhenIcon', 'useInlineProviders', 'enforceNoResolve', 'includeDns', 'includePlaceholderProvider']) {
      const btn = document.getElementById(`opt-${key}`);
      if (btn) {
        const on = Boolean(opts[key]);
        btn.classList.toggle('on', on);
        btn.setAttribute('aria-checked', String(on));
      }
    }

    const effective = getEffectiveScheme(base);
    const res = StashEngine.generateStashOutput({
      effectiveScheme: effective,
      subscriptions: state.subscriptions,
      localNodes: state.localNodes,
      rulesetMeta: presetsData.rulesetMeta || {},
      iconsData,
      ...opts,
    });
    ui.lastGenerated = res;

    document.getElementById('export-yaml-preview').textContent = res.yamlText;
    document.getElementById('export-stats-label').textContent = `${res.stats.groupCount} 策略组 · ${res.stats.ruleProviderCount} 规则集 · ${res.stats.ruleCount} 条规则 · ${res.stats.subscriptionCount} 订阅 · ${res.stats.nodeCount} 节点`;

    const vBox = document.getElementById('export-validation-box');
    const alerts = [];
    if (res.validation.ok) {
      alerts.push(`<div class="p-3 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 text-xs text-emerald-300 font-semibold">✅ Stash 语法与引用校验通过（0 错误 · 仅 Stash 格式）</div>`);
    } else {
      alerts.push(`<div class="p-3 rounded-2xl bg-rose-500/15 border border-rose-400/30 text-xs text-rose-300 space-y-1"><div class="font-bold">⚠️ 校验发现以下问题：</div>${res.validation.errors.map((e) => `<div>• ${esc(e)}</div>`).join('')}</div>`);
    }
    for (const w of res.warnings || []) {
      alerts.push(`<div class="p-3 rounded-2xl bg-amber-500/12 border border-amber-400/25 text-xs text-amber-300">ℹ️ ${esc(w)}</div>`);
    }
    vBox.innerHTML = alerts.join('');
  }

  // -------------------------------------------------------------------------
  // 公共模态窗、主题与外观管理
  // -------------------------------------------------------------------------

  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('open');
  }
  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
  }

  const APPEARANCE_DEFAULTS = { glass: 0, alpha: 90, orb: 0, orbBlur: 80, orbSpeed: 0 };
  const APPEARANCE_PRESETS = {
    smooth: { glass: 0, alpha: 90, orb: 0, orbBlur: 80, orbSpeed: 0 },
    balanced: { glass: 8, alpha: 85, orb: 24, orbBlur: 72, orbSpeed: 28 },
    visual: { glass: 20, alpha: 68, orb: 46, orbBlur: 92, orbSpeed: 16 },
  };
  let appearance = { ...APPEARANCE_DEFAULTS };
  try {
    const savedApp = JSON.parse(localStorage.getItem(APPEARANCE_KEY) || 'null');
    if (savedApp && typeof savedApp === 'object') appearance = { ...appearance, ...savedApp };
  } catch (_) {}

  function applyAppearance(patch) {
    if (patch) appearance = { ...appearance, ...patch };
    const d = document.documentElement;
    d.style.setProperty('--glass-blur', `${appearance.glass}px`);
    d.classList.toggle('glass-on', appearance.glass > 0);
    d.style.setProperty('--card-alpha', (appearance.alpha / 100).toFixed(3));
    d.style.setProperty('--orb-opacity', (appearance.orb / 100).toFixed(3));
    d.classList.toggle('orbs-on', appearance.orb > 0);
    d.classList.toggle('orbs-off', appearance.orb <= 0);
    try { localStorage.setItem(APPEARANCE_KEY, JSON.stringify(appearance)); } catch (_) {}
    const set = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
    set('val-glass', `${appearance.glass} px`);
    set('val-alpha', `${appearance.alpha}%`);
    set('val-orb', `${appearance.orb}%`);
  }

  // -------------------------------------------------------------------------
  // URL 拉取助手（支持 raw.githubusercontent.com 自动回退 jsDelivr CDN）
  // -------------------------------------------------------------------------

  async function fetchTextWithCdnFallback(rawUrl, extraFallback) {
    const urls = [rawUrl];
    if (extraFallback) urls.push(extraFallback);
    const ghMatch = rawUrl.match(/^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/);
    if (ghMatch) {
      urls.push(`https://cdn.jsdelivr.net/gh/${ghMatch[1]}/${ghMatch[2]}@${ghMatch[3]}/${ghMatch[4]}`);
    }
    let lastErr = null;
    for (const u of urls) {
      try {
        const resp = await fetch(u, { cache: 'no-cache' });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        return await resp.text();
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('网络拉取失败');
  }

  function syncPreferenceSwitches() {
    const themeIcon = document.getElementById('theme-icon');
    const themeSwitch = document.getElementById('pref-theme-switch');
    const soundSwitch = document.getElementById('pref-sound-switch');
    if (themeIcon) themeIcon.textContent = ui.darkMode ? '🌙' : '☀️';
    if (themeSwitch) {
      const isLight = !ui.darkMode;
      themeSwitch.classList.toggle('on', isLight);
      themeSwitch.setAttribute('aria-checked', String(isLight));
    }
    if (soundSwitch) {
      soundSwitch.classList.toggle('on', ui.soundEnabled);
      soundSwitch.setAttribute('aria-checked', String(ui.soundEnabled));
    }
  }

  // -------------------------------------------------------------------------
  // 暴露给 HTML 的 BuilderApp API
  // -------------------------------------------------------------------------

  window.BuilderApp = {
    openModal,
    closeModal,
    collapseIsland,

    scrollToTop() {
      playSound('tap');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },

    toggleIslandDetail() {
      const base = getActiveBaseScheme();
      notifyIsland(`当前方案：${base.name}`, `Stash 专属工坊 · 点击导出生成配置`, '✈️', 'Stash');
    },

    toggleSound() {
      ui.soundEnabled = !ui.soundEnabled;
      try { localStorage.setItem(SOUND_KEY, ui.soundEnabled ? '1' : '0'); } catch (_) {}
      const soundIcon = document.getElementById('sound-icon');
      if (soundIcon) soundIcon.textContent = ui.soundEnabled ? '🔊' : '🔇';
      syncPreferenceSwitches();
      if (ui.soundEnabled) playSound('success');
      notifyIsland(ui.soundEnabled ? '交互声效已开启' : '已切换为静音模式', 'Web Audio 合成引擎反馈', ui.soundEnabled ? '🔊' : '🔇', ui.soundEnabled ? 'Audio ON' : 'Muted');
    },

    toggleTheme() {
      playSound('switch');
      ui.darkMode = !ui.darkMode;
      document.documentElement.classList.toggle('light-mode', !ui.darkMode);
      syncPreferenceSwitches();
      try { localStorage.setItem(THEME_KEY, ui.darkMode ? 'dark' : 'light'); } catch (_) {}
      notifyIsland(ui.darkMode ? '已切换至深空暗黑模式' : '已切换至冰晶浅色模式', 'VisionOS 自适应光影已更新', ui.darkMode ? '🌙' : '☀️', ui.darkMode ? 'Dark' : 'Light');
    },

    openAppearanceModal() {
      playSound('tap');
      const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
      setVal('set-glass', appearance.glass);
      setVal('set-alpha', appearance.alpha);
      setVal('set-orb', appearance.orb);
      applyAppearance(null);
      syncPreferenceSwitches();
      openModal('appearance-modal');
    },

    onAppearanceInput(k, v) {
      applyAppearance({ [k]: Number(v) });
    },

    applyPreset(name) {
      playSound('tap');
      const p = name === 'reset' ? APPEARANCE_DEFAULTS : APPEARANCE_PRESETS[name];
      if (!p) return;
      applyAppearance({ ...p });
      this.openAppearanceModal();
    },

    setTab(tab) {
      playSound('switch');
      state.activeTab = tab;
      persistState();
      renderAll();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },

    // --- Tab 1: 订阅与节点 ---
    renderSourcesTab,
    fillSampleSub() {
      document.getElementById('sub-name-input').value = '主力机场';
      document.getElementById('sub-ua-input').value = 'Stash';
      document.getElementById('sub-url-input').value = 'https://example.com/api/v1/client/subscribe?token=demo';
      document.getElementById('sub-exclude-input').value = '官网|到期|剩余流量';
    },

    addSubscription() {
      const name = document.getElementById('sub-name-input').value.trim() || `订阅 ${state.subscriptions.length + 1}`;
      const url = document.getElementById('sub-url-input').value.trim();
      const userAgent = document.getElementById('sub-ua-input').value.trim();
      const filter = document.getElementById('sub-filter-input').value.trim();
      const excludeFilter = document.getElementById('sub-exclude-input').value.trim();
      const interval = Number(document.getElementById('sub-interval-input').value) || 86400;
      if (!/^https?:\/\//i.test(url)) {
        notifyIsland('订阅 URL 无效', '请输入以 http:// 或 https:// 开头的订阅链接', '⚠️', 'Error');
        return;
      }
      state.subscriptions.push({
        id: `sub_${Date.now().toString(36)}`,
        name, url, userAgent, filter, excludeFilter, interval, enabled: true,
      });
      document.getElementById('sub-name-input').value = '';
      document.getElementById('sub-url-input').value = '';
      persistState();
      renderBentoSummary();
      renderSourcesTab();
      notifyIsland('已添加远程代理集', name, '📡', 'Added');
    },

    toggleSubscription(idx) {
      playSound('tap');
      if (!state.subscriptions[idx]) return;
      state.subscriptions[idx].enabled = state.subscriptions[idx].enabled === false;
      persistState();
      renderBentoSummary();
      renderSourcesTab();
    },

    removeSubscription(idx) {
      playSound('tap');
      state.subscriptions.splice(idx, 1);
      persistState();
      renderBentoSummary();
      renderSourcesTab();
    },

    fillSampleNodes() {
      document.getElementById('node-import-textarea').value = [
        'vless://11111111-1111-1111-1111-111111111111@hk.example.com:443?security=reality&sni=itunes.apple.com&pbk=demoKey123&sid=abcd&fp=chrome&type=tcp#%E9%A6%99%E6%B8%AF%20HK%2001',
        'trojan://demoPass@jp.example.com:443?sni=jp.example.com#%E6%97%A5%E6%9C%AC%20JP%20Tokyo',
        'hysteria2://hy2Pass@us.example.com:443?sni=us.example.com#%E7%BE%8E%E5%9B%BD%20US%20Los%20Angeles',
      ].join('\n');
    },

    importNodesFromTextarea() {
      const ta = document.getElementById('node-import-textarea');
      const parsed = StashEngine.parseProxyInput(ta.value);
      if (!parsed.nodes.length) {
        notifyIsland('未识别到有效节点', parsed.warnings[0] || '请检查链接格式', '⚠️', 'Skip');
        return;
      }
      const existingNames = new Set(state.localNodes.map((n) => n.name));
      for (const node of parsed.nodes) {
        let finalName = node.name;
        let suffix = 2;
        while (existingNames.has(finalName)) { finalName = `${node.name} ${suffix++}`; }
        existingNames.add(finalName);
        node.name = finalName;
        node.raw.name = finalName;
        state.localNodes.push(node);
      }
      ta.value = '';
      persistState();
      renderBentoSummary();
      renderSourcesTab();
      notifyIsland(`成功导入 ${parsed.nodes.length} 个节点`, parsed.skipped.length ? `已跳过 ${parsed.skipped.length} 条无效行` : '已自动识别地区国旗', '⚡', 'Imported');
    },

    toggleNode(idx) {
      playSound('tap');
      if (!state.localNodes[idx]) return;
      state.localNodes[idx].enabled = state.localNodes[idx].enabled === false;
      persistState();
      renderBentoSummary();
      renderSourcesTab();
    },

    removeNode(idx) {
      playSound('tap');
      state.localNodes.splice(idx, 1);
      persistState();
      renderBentoSummary();
      renderSourcesTab();
    },

    clearAllNodes() {
      playSound('tap');
      state.localNodes = [];
      persistState();
      renderBentoSummary();
      renderSourcesTab();
      notifyIsland('已清空自有节点', '仅影响本地导入列表', '🗑️', 'Cleared');
    },

    // --- Tab 2: 方案与规则定制 ---
    selectScheme(schemeId) {
      playSound('switch');
      state.selectedSchemeId = schemeId;
      persistState();
      renderAll();
    },

    selectAndCustomizeScheme(schemeId) {
      playSound('tap');
      state.selectedSchemeId = schemeId;
      state.workshopOpen = true;
      persistState();
      renderAll();
    },

    openRulesWorkshop() {
      playSound('tap');
      state.activeTab = 'rules';
      state.workshopOpen = true;
      persistState();
      renderAll();
    },

    closeRulesWorkshop() {
      playSound('tap');
      state.workshopOpen = false;
      this.closeMoreMenu();
      persistState();
      renderAll();
    },

    openSchemeAndGroup(schemeId, groupIdx) {
      state.selectedSchemeId = schemeId;
      state.workshopOpen = true;
      persistState();
      renderAll();
      if (typeof groupIdx === 'number' && groupIdx >= 0) {
        openGroupDetailModal(groupIdx);
      }
    },

    toggleExpandGroups(schemeId) {
      playSound('tap');
      if (ui.expandedPreviewSchemes.has(schemeId)) ui.expandedPreviewSchemes.delete(schemeId);
      else ui.expandedPreviewSchemes.add(schemeId);
      renderSchemeOverview();
    },

    toggleMoreMenu(e) {
      if (e) e.stopPropagation();
      document.getElementById('workshop-more-menu')?.classList.toggle('hidden');
    },

    closeMoreMenu() {
      document.getElementById('workshop-more-menu')?.classList.add('hidden');
    },

    toggleShowEmojis() {
      playSound('switch');
      state.showGroupEmojis = !state.showGroupEmojis;
      this.closeMoreMenu();
      persistState();
      renderWorkshop();
    },

    restoreCurrentScheme() {
      playSound('tap');
      const base = getActiveBaseScheme();
      delete state.customizations[base.id];
      persistState();
      renderAll();
      notifyIsland('已恢复初始规则', `${base.name} 的所有定制修改已重置`, '↺', 'Reset');
    },

    createBlankScheme() {
      playSound('tap');
      const id = `custom_blank_${Date.now().toString(36)}`;
      state.importedSchemes.unshift({
        id,
        name: `自定义空白方案 ${state.importedSchemes.length + 1}`,
        summary: '仅包含节点选择、直连与拦截基础组，可自由叠加规则库',
        sourceUrl: '',
        isBundled: false,
        groups: [
          { name: '🚀 节点选择', kind: 'select', members: [{ type: 'ref', value: '♻️ 自动选择' }, { type: 'ref', value: 'DIRECT' }, { type: 'pattern', value: '.*' }], testUrl: 'http://www.gstatic.com/generate_204', interval: 300, tolerance: 50 },
          { name: '♻️ 自动选择', kind: 'url-test', members: [{ type: 'pattern', value: '.*' }], testUrl: 'http://www.gstatic.com/generate_204', interval: 300, tolerance: 50 },
          { name: '🎯 全球直连', kind: 'select', members: [{ type: 'ref', value: 'DIRECT' }, { type: 'ref', value: '🚀 节点选择' }], testUrl: 'http://www.gstatic.com/generate_204', interval: 300, tolerance: 50 },
          { name: '🛑 全球拦截', kind: 'select', members: [{ type: 'ref', value: 'REJECT' }, { type: 'ref', value: 'DIRECT' }], testUrl: 'http://www.gstatic.com/generate_204', interval: 300, tolerance: 50 },
          { name: '🐟 漏网之鱼', kind: 'select', members: [{ type: 'ref', value: '🚀 节点选择' }, { type: 'ref', value: '🎯 全球直连' }], testUrl: 'http://www.gstatic.com/generate_204', interval: 300, tolerance: 50 },
        ],
        rulesets: [
          { groupName: '🎯 全球直连', kind: 'inline', rule: 'GEOIP,CN,no-resolve' },
          { groupName: '🐟 漏网之鱼', kind: 'inline', rule: 'FINAL' },
        ],
      });
      state.selectedSchemeId = id;
      state.workshopOpen = true;
      persistState();
      renderAll();
    },

    async importOnlineTemplate(tplId) {
      const tpl = (presetsData.onlineTemplates || []).find((t) => t.id === tplId);
      if (!tpl) return;
      const btn = document.getElementById('btn-quick-selfconfig');
      if (btn) { btn.disabled = true; btn.textContent = '拉取中...'; }
      try {
        const text = await fetchTextWithCdnFallback(tpl.url, tpl.fallbackUrl);
        const parsed = StashEngine.parseRuleSchemeText(text, {
          id: `tpl_${tpl.id}_${Date.now().toString(36)}`,
          name: tpl.name,
          summary: tpl.summary,
          sourceUrl: tpl.url,
          isBundled: false,
        });
        state.importedSchemes.unshift(parsed);
        state.selectedSchemeId = parsed.id;
        persistState();
        renderAll();
        notifyIsland(`已导入 ${parsed.name}`, `${parsed.groups.length} 个策略组 · ${parsed.rulesets.length} 条规则流`, '🎉', 'Ready');
      } catch (err) {
        notifyIsland('拉取在线方案失败', err.message || '请检查网络连接', '⚠️', 'Failed');
        if (btn) { btn.disabled = false; btn.textContent = '⬇️ 导入'; }
      }
    },

    openImportSchemeModal() {
      playSound('tap');
      openModal('import-scheme-modal');
    },

    fillSelfConfigUrl() {
      const tpl = (presetsData.onlineTemplates || [])[0];
      if (!tpl) return;
      document.getElementById('import-scheme-name').value = tpl.name;
      document.getElementById('import-scheme-url').value = tpl.url;
    },

    async fetchImportSchemeUrl() {
      const url = document.getElementById('import-scheme-url').value.trim();
      const name = document.getElementById('import-scheme-name').value.trim();
      if (!/^https?:\/\//i.test(url)) {
        notifyIsland('请输入有效 URL', '支持 GitHub Raw / INI / Clash YAML 地址', '⚠️', 'Error');
        return;
      }
      const btn = document.getElementById('btn-fetch-scheme-url');
      if (btn) { btn.disabled = true; btn.textContent = '拉取中...'; }
      try {
        const text = await fetchTextWithCdnFallback(url);
        const autoName = name || decodeURIComponent(url.split('/').pop() || '导入方案').replace(/\.(ini|ya?ml|conf)$/i, '');
        const parsed = StashEngine.parseRuleSchemeText(text, { name: autoName, sourceUrl: url });
        if (!parsed.groups.length && !parsed.rulesets.length) {
          throw new Error('未解析出策略组或规则内容');
        }
        state.importedSchemes.unshift(parsed);
        state.selectedSchemeId = parsed.id;
        persistState();
        closeModal('import-scheme-modal');
        renderAll();
        notifyIsland(`导入成功：${parsed.name}`, `${parsed.groups.length} 策略组 · ${parsed.rulesets.length} 规则项`, '✅', 'Imported');
      } catch (err) {
        notifyIsland('拉取或解析失败', err.message || '网络不可达', '⚠️', 'Failed');
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = '拉取并解析'; }
      }
    },

    loadSchemeFile(inputEl) {
      const file = inputEl.files && inputEl.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        document.getElementById('import-scheme-text').value = String(reader.result || '');
        if (!document.getElementById('import-scheme-name').value) {
          document.getElementById('import-scheme-name').value = file.name.replace(/\.(ini|ya?ml|conf|txt)$/i, '');
        }
      };
      reader.readAsText(file);
    },

    confirmImportSchemeText() {
      const text = document.getElementById('import-scheme-text').value.trim();
      const name = document.getElementById('import-scheme-name').value.trim() || `导入方案 ${state.importedSchemes.length + 1}`;
      const url = document.getElementById('import-scheme-url').value.trim();
      if (!text) {
        notifyIsland('请输入规则方案内容', '或点击上方「拉取并解析」在线获取', '⚠️', 'Empty');
        return;
      }
      const parsed = StashEngine.parseRuleSchemeText(text, { name, sourceUrl: url });
      if (!parsed.groups.length && !parsed.rulesets.length) {
        notifyIsland('无法识别该方案格式', '请确认是 ACL4SSR INI 或 Clash/Stash YAML', '⚠️', 'Error');
        return;
      }
      state.importedSchemes.unshift(parsed);
      state.selectedSchemeId = parsed.id;
      persistState();
      closeModal('import-scheme-modal');
      renderAll();
      notifyIsland(`导入成功：${parsed.name}`, `${parsed.groups.length} 策略组 · ${parsed.rulesets.length} 规则项`, '✅', 'Imported');
    },

    async refreshImportedScheme(schemeId) {
      const target = state.importedSchemes.find((s) => s.id === schemeId);
      if (!target || !target.sourceUrl) return;
      notifyIsland('正在刷新上游方案', target.name, '↻', 'Syncing');
      try {
        const text = await fetchTextWithCdnFallback(target.sourceUrl);
        const parsed = StashEngine.parseRuleSchemeText(text, {
          id: target.id,
          name: target.name,
          summary: target.summary,
          sourceUrl: target.sourceUrl,
        });
        target.groups = parsed.groups;
        target.rulesets = parsed.rulesets;
        persistState();
        renderAll();
        notifyIsland('上游方案已刷新', '本地自建规则与补充规则保留不受影响', '✅', 'Synced');
      } catch (err) {
        notifyIsland('刷新失败', err.message || '请稍后再试', '⚠️', 'Error');
      }
    },

    deleteImportedScheme(schemeId) {
      playSound('tap');
      state.importedSchemes = state.importedSchemes.filter((s) => s.id !== schemeId);
      delete state.customizations[schemeId];
      if (state.selectedSchemeId === schemeId) {
        state.selectedSchemeId = (presetsData.schemes[0] && presetsData.schemes[0].id) || 'acl4ssr-full';
        state.workshopOpen = false;
      }
      persistState();
      renderAll();
    },

    // --- 规则定制工作台内操作 ---
    handleWorkshopSearch(val, clearFlag) {
      ui.catalogSearch = val;
      ui.catalogLimit = 45;
      if (clearFlag) {
        const inp = document.getElementById('workshop-search-input');
        if (inp) inp.value = '';
      }
      renderWorkshop();
    },

    setCatalogProvider(prov) {
      playSound('tap');
      ui.catalogProvider = prov;
      ui.catalogLimit = 45;
      renderWorkshop();
    },

    setCatalogCategory(cat) {
      playSound('tap');
      ui.catalogCategory = cat;
      ui.catalogLimit = 45;
      renderWorkshop();
    },

    loadMoreCatalog() {
      playSound('tap');
      ui.catalogLimit += 60;
      renderWorkshop();
    },

    setMobileSubtab(sub) {
      playSound('switch');
      ui.mobileSubtab = sub;
      document.getElementById('msub-catalog').classList.toggle('active', sub === 'catalog');
      document.getElementById('msub-groups').classList.toggle('active', sub === 'groups');
      renderWorkshop();
    },

    handleCatalogButton(catalogId) {
      const base = getActiveBaseScheme();
      const cust = ensureCustomization(base.id);
      const existing = (cust.catalogFlows || []).find((cf) => cf.catalogId === catalogId);
      if (existing) {
        playSound('tap');
        openFlowRouteModal(catalogId);
        return;
      }
      const entry = catalogById.get(catalogId);
      if (!entry) return;
      const eff = getEffectiveScheme(base);
      const flow = StashEngine.createCatalogFlowForScheme(entry, eff.groups);
      cust.catalogFlows.push(flow);
      persistState();
      renderBentoSummary();
      renderWorkshop();
      notifyIsland(`已加入「${entry.name}」`, `策略流向：${flow.policyName}`, entry.emoji || '✅', 'Added');
    },

    saveCatalogFlowPolicy(catalogId) {
      const sel = document.getElementById('flow-policy-select');
      const base = getActiveBaseScheme();
      const cust = ensureCustomization(base.id);
      const flow = (cust.catalogFlows || []).find((cf) => cf.catalogId === catalogId);
      if (flow && sel) {
        flow.policyName = sel.value;
        persistState();
      }
      closeModal('flow-route-modal');
      renderBentoSummary();
      renderWorkshop();
    },

    removeCatalogFlow(catalogId) {
      const base = getActiveBaseScheme();
      const cust = ensureCustomization(base.id);
      cust.catalogFlows = (cust.catalogFlows || []).filter((cf) => cf.catalogId !== catalogId);
      persistState();
      closeModal('flow-route-modal');
      renderBentoSummary();
      renderWorkshop();
      notifyIsland('已从当前方案移除', '不会删除其他方案的配置', '🗑️', 'Removed');
    },

    // --- 自建规则集 ---
    openLocalRuleSetModal(existingId) {
      playSound('tap');
      ui.editingLocalSetId = existingId || null;
      const eff = getEffectiveScheme();
      const dl = document.getElementById('policy-group-datalist');
      if (dl) {
        dl.innerHTML = [...eff.groups.map((g) => g.name), 'DIRECT', 'REJECT'].map((n) => `<option value="${esc(n)}"></option>`).join('');
      }
      const existing = (state.localRuleSets || []).find((ls) => ls.id === existingId);
      document.getElementById('local-rs-modal-title').textContent = existing ? '编辑自建规则集' : '新建自建规则集';
      document.getElementById('local-rs-name').value = existing ? existing.name : '';
      document.getElementById('local-rs-policy').value = existing ? existing.policyName : (eff.groups[0]?.name || '🚀 节点选择');
      document.getElementById('local-rs-body').value = existing ? (existing.remoteUrl || existing.rulesText || '') : '';
      openModal('local-ruleset-modal');
    },

    saveLocalRuleSet() {
      const name = document.getElementById('local-rs-name').value.trim();
      const policyName = document.getElementById('local-rs-policy').value.trim() || '🚀 节点选择';
      const body = document.getElementById('local-rs-body').value.trim();
      if (!name || !body) {
        notifyIsland('请填写完整信息', '规则集名称和规则内容不能为空', '⚠️', 'Empty');
        return;
      }
      const isUrl = /^https:\/\/\S+$/i.test(body) && !body.includes('\n');
      if (ui.editingLocalSetId) {
        const target = state.localRuleSets.find((ls) => ls.id === ui.editingLocalSetId);
        if (target) {
          target.name = name;
          target.policyName = policyName;
          target.remoteUrl = isUrl ? body : '';
          target.rulesText = isUrl ? '' : body;
        }
      } else {
        const newId = `local_${Date.now().toString(36)}`;
        state.localRuleSets.push({
          id: newId,
          name,
          policyName,
          remoteUrl: isUrl ? body : '',
          rulesText: isUrl ? '' : body,
        });
        const cust = ensureCustomization(getActiveBaseScheme().id);
        if (!cust.enabledLocalIds.includes(newId)) cust.enabledLocalIds.push(newId);
      }
      persistState();
      closeModal('local-ruleset-modal');
      renderBentoSummary();
      renderWorkshop();
      notifyIsland(`已保存自建规则集：${name}`, `目标策略：${policyName}`, '📦', 'Saved');
    },

    toggleLocalRuleSet(localId) {
      playSound('tap');
      const cust = ensureCustomization(getActiveBaseScheme().id);
      const idx = cust.enabledLocalIds.indexOf(localId);
      if (idx !== -1) cust.enabledLocalIds.splice(idx, 1);
      else cust.enabledLocalIds.push(localId);
      persistState();
      renderBentoSummary();
      renderWorkshop();
    },

    deleteLocalRuleSet(localId) {
      playSound('tap');
      state.localRuleSets = state.localRuleSets.filter((ls) => ls.id !== localId);
      for (const cust of Object.values(state.customizations)) {
        if (Array.isArray(cust.enabledLocalIds)) {
          cust.enabledLocalIds = cust.enabledLocalIds.filter((id) => id !== localId);
        }
      }
      persistState();
      renderBentoSummary();
      renderWorkshop();
    },

    // --- 策略组管理与排序 ---
    moveGroup(idx, delta) {
      playSound('tap');
      const base = getActiveBaseScheme();
      const eff = getEffectiveScheme(base);
      const order = eff.groups.map((g) => g.name);
      const targetIdx = idx + delta;
      if (targetIdx < 0 || targetIdx >= order.length) return;
      [order[idx], order[targetIdx]] = [order[targetIdx], order[idx]];
      const cust = ensureCustomization(base.id);
      cust.groupOrder = order;
      persistState();
      renderWorkshop();
    },

    openGroupDetailModal,
    openNewGroupModal,

    onGroupKindChange(val) {
      syncDraftFieldsFromDom();
      ui.editingGroupObj.kind = val;
      renderGroupDetailContent();
    },

    setGroupFilterPattern(pat) {
      const el = document.getElementById('gd-filter');
      if (el) el.value = pat;
    },

    appendGroupRegionFilter(presetIdx) {
      const rp = REGION_PRESETS[presetIdx];
      const el = document.getElementById('gd-filter');
      if (!rp || !el) return;
      const cur = el.value.trim();
      el.value = cur && cur !== '.*' ? `${cur}\`${rp.pattern}` : rp.pattern;
    },

    moveEditingRef(refIdx, delta) {
      syncDraftFieldsFromDom();
      const refs = ui.editingGroupObj.members.filter((m) => m.type === 'ref');
      const pats = ui.editingGroupObj.members.filter((m) => m.type === 'pattern');
      const dst = refIdx + delta;
      if (dst < 0 || dst >= refs.length) return;
      [refs[refIdx], refs[dst]] = [refs[dst], refs[refIdx]];
      ui.editingGroupObj.members = [...refs, ...pats];
      renderGroupDetailContent();
    },

    removeEditingRef(refIdx) {
      syncDraftFieldsFromDom();
      const refs = ui.editingGroupObj.members.filter((m) => m.type === 'ref');
      const pats = ui.editingGroupObj.members.filter((m) => m.type === 'pattern');
      refs.splice(refIdx, 1);
      ui.editingGroupObj.members = [...refs, ...pats];
      renderGroupDetailContent();
    },

    addEditingRef() {
      syncDraftFieldsFromDom();
      const sel = document.getElementById('gd-add-ref-select');
      if (!sel || !sel.value) return;
      const exists = ui.editingGroupObj.members.some((m) => m.type === 'ref' && m.value === sel.value);
      if (!exists) {
        const refs = ui.editingGroupObj.members.filter((m) => m.type === 'ref');
        const pats = ui.editingGroupObj.members.filter((m) => m.type === 'pattern');
        refs.push({ type: 'ref', value: sel.value });
        ui.editingGroupObj.members = [...refs, ...pats];
      }
      renderGroupDetailContent();
    },

    addSupplementRuleToEditingGroup() {
      syncDraftFieldsFromDom();
      const kind = document.getElementById('gd-supp-kind').value;
      const raw = document.getElementById('gd-supp-input').value;
      const parsed = StashEngine.parseSupplementRule(raw, kind);
      if (parsed.error) {
        notifyIsland('补充规则格式有误', parsed.error, '⚠️', 'Error');
        return;
      }
      const base = getActiveBaseScheme();
      const cust = ensureCustomization(base.id);
      const list = cust.supplements[ui.editingGroupSourceName] || [];
      if (!list.some((x) => x.line === parsed.line)) {
        list.push(parsed);
        cust.supplements[ui.editingGroupSourceName] = StashEngine.sortSupplementRules(list);
      }
      persistState();
      renderBentoSummary();
      renderGroupDetailContent();
      notifyIsland('已添加补充规则', `${parsed.line} → ${ui.editingGroupSourceName}`, '🎯', 'Added');
    },

    removeSupplementRule(idx) {
      syncDraftFieldsFromDom();
      const base = getActiveBaseScheme();
      const cust = ensureCustomization(base.id);
      const list = cust.supplements[ui.editingGroupSourceName] || [];
      list.splice(idx, 1);
      cust.supplements[ui.editingGroupSourceName] = list;
      persistState();
      renderBentoSummary();
      renderGroupDetailContent();
    },

    saveEditingGroup() {
      syncDraftFieldsFromDom();
      const g = ui.editingGroupObj;
      const oldName = ui.editingGroupSourceName;
      const base = getActiveBaseScheme();
      const cust = ensureCustomization(base.id);

      if (oldName === '__NEW__') {
        const eff = getEffectiveScheme(base);
        if (eff.groups.some((x) => x.name === g.name)) {
          notifyIsland('策略组重名', `「${g.name}」已存在，请换一个名称`, '⚠️', 'Duplicate');
          return;
        }
        cust.addedGroups.push(g);
      } else {
        if (g.name !== oldName) {
          cust.renames[oldName] = g.name;
          if (cust.supplements[oldName]) {
            cust.supplements[g.name] = cust.supplements[oldName];
            delete cust.supplements[oldName];
          }
          if (Array.isArray(cust.groupOrder)) {
            cust.groupOrder = cust.groupOrder.map((n) => (n === oldName ? g.name : n));
          }
        }
        cust.patches[g.name] = g;
      }
      persistState();
      closeModal('group-detail-modal');
      renderBentoSummary();
      renderWorkshop();
      notifyIsland('策略组已更新', g.name, '✅', 'Saved');
    },

    deleteEditingGroup() {
      const oldName = ui.editingGroupSourceName;
      const base = getActiveBaseScheme();
      const cust = ensureCustomization(base.id);
      if (!cust.deletedGroups.includes(oldName)) cust.deletedGroups.push(oldName);
      cust.addedGroups = (cust.addedGroups || []).filter((g) => g.name !== oldName);
      persistState();
      closeModal('group-detail-modal');
      renderBentoSummary();
      renderWorkshop();
      notifyIsland('已删除策略组', oldName, '🗑️', 'Deleted');
    },

    // --- DNS 与网络设置 ---
    openDnsModal() {
      playSound('tap');
      const base = getActiveBaseScheme();
      const cust = ensureCustomization(base.id);
      const net = { ...StashEngine.defaultNetworkSettings(), ...(cust.networkSettings || {}) };
      document.getElementById('dns-mode-select').value = net.mode || 'rule';
      document.getElementById('dns-log-select').value = net.logLevel || 'warning';
      document.getElementById('dns-enhanced-select').value = net.dnsMode || 'fake-ip';
      document.getElementById('dns-ipv6-switch').classList.toggle('on', net.ipv6 !== false);
      document.getElementById('dns-default-input').value = (net.defaultNameservers || []).join('\n');
      document.getElementById('dns-proxy-input').value = (net.proxyServerNameservers || []).join('\n');
      document.getElementById('dns-nameserver-input').value = (net.nameservers || []).join('\n');
      document.getElementById('dns-fakeip-filter-input').value = (net.fakeIpFilter || []).join('\n');
      openModal('dns-modal');
    },

    resetDnsDefaults() {
      const net = StashEngine.defaultNetworkSettings();
      document.getElementById('dns-mode-select').value = net.mode;
      document.getElementById('dns-log-select').value = net.logLevel;
      document.getElementById('dns-enhanced-select').value = net.dnsMode;
      document.getElementById('dns-ipv6-switch').classList.toggle('on', net.ipv6);
      document.getElementById('dns-default-input').value = net.defaultNameservers.join('\n');
      document.getElementById('dns-proxy-input').value = net.proxyServerNameservers.join('\n');
      document.getElementById('dns-nameserver-input').value = net.nameservers.join('\n');
      document.getElementById('dns-fakeip-filter-input').value = net.fakeIpFilter.join('\n');
    },

    saveDnsSettings() {
      const linesOf = (id) => document.getElementById(id).value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      const base = getActiveBaseScheme();
      const cust = ensureCustomization(base.id);
      cust.networkSettings = {
        overrideDns: true,
        mode: document.getElementById('dns-mode-select').value,
        logLevel: document.getElementById('dns-log-select').value,
        dnsMode: document.getElementById('dns-enhanced-select').value,
        ipv6: document.getElementById('dns-ipv6-switch').classList.contains('on'),
        defaultNameservers: linesOf('dns-default-input'),
        proxyServerNameservers: linesOf('dns-proxy-input'),
        nameservers: linesOf('dns-nameserver-input'),
        fakeIpFilter: linesOf('dns-fakeip-filter-input'),
      };
      persistState();
      closeModal('dns-modal');
      if (state.activeTab === 'export') renderExportTab();
      notifyIsland('DNS 与网络设置已保存', '导出 Stash 配置时自动应用', '🌐', 'Saved');
    },

    // --- 分流测试探测 ---
    openProbeModal() {
      playSound('tap');
      document.getElementById('probe-result-box').innerHTML = `<div class="text-[var(--text-muted)]">输入常见网站（如 <span class="font-mono">chatgpt.com</span>、<span class="font-mono">youtube.com</span>、<span class="font-mono">10.0.0.1</span>）即可检查当前规则顺序下的走向。</div>`;
      openModal('probe-modal');
    },

    runHostProbe() {
      const val = document.getElementById('probe-host-input').value;
      const eff = getEffectiveScheme();
      const res = StashEngine.probeHost(val, eff, presetsData.rulesetMeta || {});
      const box = document.getElementById('probe-result-box');
      if (res.error) {
        box.innerHTML = `<div class="p-3 rounded-xl bg-rose-500/15 text-rose-300">${esc(res.error)}</div>`;
        return;
      }
      const blocks = [];
      if (res.hit) {
        blocks.push(`
          <div class="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 space-y-1">
            <div class="font-bold text-emerald-300">命中策略：${esc(res.hit.groupName)}</div>
            <div class="font-mono text-[11px] text-slate-200">规则：${esc(res.hit.rule)}</div>
            <div class="text-[11px] text-[var(--text-muted)]">来源：${esc(res.hit.sourceLabel)}</div>
          </div>
        `);
      } else {
        blocks.push(`<div class="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-400/30">未在本地/内联规则命中（可能落在远程列表或最终兜底策略）。</div>`);
      }
      if (res.unresolvedIPRule) {
        blocks.push(`<div class="p-3 rounded-xl bg-amber-500/12 border border-amber-400/25 text-amber-300">⚠️ 前方存在未带 <span class="font-mono">no-resolve</span> 的 IP 规则 (${esc(res.unresolvedIPRule.rule)})，实际运行可能先触发本地 DNS 解析。</div>`);
      }
      if (res.remoteHints && res.remoteHints.length) {
        blocks.push(`<div class="p-3 rounded-xl bg-white/5 border border-white/10 text-[var(--text-muted)]">注：方案中含 ${res.remoteHints.length} 个远端规则集，以上结果基于本机内联/补充与残余规则顺序推演。</div>`);
      }
      box.innerHTML = blocks.join('');
    },

    // --- 另存为新方案 ---
    openSaveAsModal() {
      playSound('tap');
      const base = getActiveBaseScheme();
      document.getElementById('save-as-name').value = `${base.name} 定制副本`;
      openModal('save-as-modal');
    },

    confirmSaveAsScheme() {
      const name = document.getElementById('save-as-name').value.trim();
      if (!name) return;
      const eff = getEffectiveScheme();
      const id = `saved_${Date.now().toString(36)}`;
      state.importedSchemes.unshift({
        id,
        name,
        summary: `基于「${getActiveBaseScheme().name}」另存的定制方案`,
        sourceUrl: '',
        isBundled: false,
        groups: JSON.parse(JSON.stringify(eff.groups)),
        rulesets: JSON.parse(JSON.stringify(eff.rulesets)),
      });
      state.customizations[id] = {
        groupOrder: null,
        deletedGroups: [],
        addedGroups: [],
        renames: {},
        patches: {},
        catalogFlows: [],
        enabledLocalIds: [],
        supplements: {},
        networkSettings: JSON.parse(JSON.stringify(eff.networkSettings || StashEngine.defaultNetworkSettings())),
      };
      state.selectedSchemeId = id;
      persistState();
      closeModal('save-as-modal');
      renderAll();
      notifyIsland('已另存为新方案', name, '💾', 'Saved');
    },

    // --- Tab 3: 导出 Stash ---
    setExportOption(k, v) {
      playSound('tap');
      state.exportOptions[k] = v;
      persistState();
      renderBentoSummary();
      renderExportTab();
    },

    toggleExportOption(k) {
      playSound('tap');
      state.exportOptions[k] = !state.exportOptions[k];
      persistState();
      renderBentoSummary();
      renderExportTab();
    },

    downloadExportFile() {
      if (!ui.lastGenerated) renderExportTab();
      const isOverride = state.exportOptions.outputMode === 'override';
      const filename = isOverride ? 'stash-rules.stoverride' : 'stash-config.yaml';
      const blob = new Blob([ui.lastGenerated.yamlText], { type: 'text/yaml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notifyIsland(`已生成下载 ${filename}`, '请通过文件/隔空投送导入 Stash', '⬇️', 'Stash');
    },

    copyExportYaml() {
      if (!ui.lastGenerated) renderExportTab();
      safeCopy(ui.lastGenerated.yamlText);
      notifyIsland('已复制 Stash 配置全文', '可直接在 Stash 配置或覆写编辑中粘贴', '📋', 'Copied');
    },

    async shareExportFile() {
      if (!ui.lastGenerated) renderExportTab();
      const isOverride = state.exportOptions.outputMode === 'override';
      const filename = isOverride ? 'stash-rules.stoverride' : 'stash-config.yaml';
      try {
        const file = new File([ui.lastGenerated.yamlText], filename, { type: 'text/yaml' });
        if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
          await navigator.share({ title: filename, files: [file] });
          return;
        }
        if (navigator.share) {
          await navigator.share({ title: filename, text: ui.lastGenerated.yamlText });
          return;
        }
      } catch (_) {}
      this.copyExportYaml();
    },

    exportWorkspaceBackup() {
      const payload = JSON.stringify(state, null, 2);
      const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rule-hub-stash-builder-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notifyIsland('工坊备份已导出', '包含订阅、节点、定制规则与自建规则集', '💾', 'Backup');
    },

    importWorkspaceBackup(inputEl) {
      const file = inputEl.files && inputEl.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || ''));
          if (!parsed || typeof parsed !== 'object' || !parsed.selectedSchemeId) throw new Error('格式不匹配');
          state = { ...defaultState(), ...parsed };
          persistState();
          renderAll();
          notifyIsland('已恢复工坊备份', `方案：${getActiveBaseScheme().name}`, '✅', 'Restored');
        } catch (err) {
          notifyIsland('备份文件无效', err.message || '请检查 JSON 文件', '⚠️', 'Error');
        }
      };
      reader.readAsText(file);
    },
  };

  // -------------------------------------------------------------------------
  // 初始化启动
  // -------------------------------------------------------------------------

  async function loadJsonWithFallback(url, fallbackVal) {
    try {
      const resp = await fetch(url, { cache: 'no-cache' });
      if (!resp.ok) throw new Error(resp.status);
      return await resp.json();
    } catch (_) {
      return fallbackVal;
    }
  }

  window.addEventListener('click', (e) => {
    if (!e.target.closest('.more-menu-wrap')) {
      BuilderApp.closeMoreMenu();
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      for (const id of ['appearance-modal', 'import-scheme-modal', 'group-detail-modal', 'flow-route-modal', 'local-ruleset-modal', 'dns-modal', 'probe-modal', 'save-as-modal']) {
        closeModal(id);
      }
      BuilderApp.closeMoreMenu();
    }
  });

  window.addEventListener('scroll', () => {
    const btn = document.getElementById('back-to-top-btn');
    if (btn) btn.classList.toggle('visible', window.scrollY > 420);
  }, { passive: true });

  window.addEventListener('DOMContentLoaded', async () => {
    syncPreferenceSwitches();
    applyAppearance(null);

    const [p, ic, cat] = await Promise.all([
      loadJsonWithFallback('./assets/builder-data/presets.json', window.__BUILDER_PRESETS__),
      loadJsonWithFallback('./assets/builder-data/group-icons.json', window.__BUILDER_ICONS__),
      loadJsonWithFallback('./assets/builder-data/rule-catalog.json', window.__RULE_CATALOG__),
    ]);

    presetsData = (p && Array.isArray(p.schemes)) ? p : (window.__BUILDER_PRESETS__ || { schemes: [], rulesetMeta: {}, onlineTemplates: [] });
    iconsData = (ic && ic.fluentBase) ? ic : (window.__BUILDER_ICONS__ || null);
    const catObj = (cat && Array.isArray(cat.entries)) ? cat : (window.__RULE_CATALOG__ || { entries: [] });
    catalogEntries = catObj.entries || [];
    catalogById = new Map(catalogEntries.map((e) => [e.id, e]));

    // 若首次加载未选定有效方案，默认选中 ACL4SSR 全分组
    if (!allSchemes().some((s) => s.id === state.selectedSchemeId)) {
      state.selectedSchemeId = (presetsData.schemes.find((s) => s.id === 'acl4ssr-full') || presetsData.schemes[0] || { id: '' }).id;
    }

    renderAll();
  });
})();
