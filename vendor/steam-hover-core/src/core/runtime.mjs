/** Browser wiring shared by both standalone releases. */
export function startSteamHover({
    createClient,
    mountPreview,
    createAdapter,
    cleanTitle,
    sourceToolFactory,
    colorTag,
    window: win = window,
    document: doc = document
}) {
    const id = createAdapter.siteId;
    const sourceTools = sourceToolFactory({ window: win, document: doc });
    const modern = typeof GM === 'object' ? GM : {};
    const storage = {
        getValue: typeof GM_getValue === 'function' ? GM_getValue : modern.getValue?.bind(modern),
        setValue: typeof GM_setValue === 'function' ? GM_setValue : modern.setValue?.bind(modern),
        addValueChangeListener:
            typeof GM_addValueChangeListener === 'function'
                ? GM_addValueChangeListener
                : modern.addValueChangeListener?.bind(modern)
    };
    const gmRequest = (options) => {
        if (typeof GM_xmlhttpRequest === 'function') return GM_xmlhttpRequest(options);
        if (!modern.xmlHttpRequest)
            throw new Error('A userscript manager with cross-origin request support is required.');
        let settled = false;
        const opts = { ...options };
        for (const event of ['onload', 'onerror', 'ontimeout', 'onabort']) {
            opts[event] = (result) => {
                if (settled) return;
                settled = true;
                options[event]?.(result);
            };
        }
        const request = modern.xmlHttpRequest(opts);
        request?.then?.(opts.onload, opts.onerror);
        return { abort: () => request?.abort?.() };
    };
    if (!storage.getValue || !storage.setValue) throw new Error('Userscript storage is unavailable.');
    let adapter;
    const client = createClient({
        ...storage,
        gmRequest,
        DOMParser: win.DOMParser,
        isHidden: () => doc.hidden,
        storageKey: `${id}SteamHoverData_v3`,
        settingsKey: `${id}SteamHoverSettings_v1`,
        findSourceAppIds: (source) => adapter?.findAppIds?.(source)
    });
    const theme = () => {
        const chosen = client.getSettings().theme;
        return chosen === 'light' || chosen === 'dark' ? chosen : id === '1337x' ? 'light' : 'dark';
    };
    adapter = createAdapter({ window: win, document: doc, cleanTitle, sourceTools, colorTag, getTheme: theme });
    const tagFilter = createSteamTagFilter({
        doc,
        win,
        adapter,
        client,
        theme,
        onStart: () => view.hide(),
        onSettled: () => schedulePump()
    });
    const view = mountPreview({
        client,
        adapter,
        openTagFilter: (source) => {
            view.hide();
            tagFilter.open(source);
        },
        window: win,
        document: doc,
        addStyle: typeof GM_addStyle === 'function' ? GM_addStyle : undefined
    });
    let disposed = false;
    let initialized = false;
    let workGeneration = 0;
    let scanTimer = null;
    let pumpTimer = null;
    let observer = null;
    const queue = new Map();
    const active = new Map();
    const done = new Set();
    const observed = new WeakSet();

    function enqueue(link, priority = 'nearby') {
        if (disposed || client.getSettings().preload === 'hover') return;
        const source = adapter.getSource(link);
        if (!source || done.has(source.key) || active.has(source.key)) return;
        const old = queue.get(source.key);
        if (!old || priority === 'nearby') queue.set(source.key, { source, priority });
        schedulePump();
    }
    function schedulePump(delay = 0) {
        if (disposed || pumpTimer !== null) return;
        pumpTimer = win.setTimeout(() => {
            pumpTimer = null;
            pump();
        }, delay);
    }
    function pump() {
        if (disposed || tagFilter.scanning || client.getSettings().preload === 'hover') return;
        // Leave transport capacity available for an active hover. Hidden tabs warm serially.
        const limit = doc.hidden ? 1 : 2;
        const sorted = [...queue.entries()].sort(
            (a, b) => Number(b[1].priority === 'nearby') - Number(a[1].priority === 'nearby')
        );
        while (active.size < limit && sorted.length) {
            const [key, job] = sorted.shift();
            queue.delete(key);
            const controller = new AbortController();
            const generation = workGeneration;
            active.set(key, controller);
            client
                .loadPreview(job.source, { priority: job.priority, signal: controller.signal })
                .then(() => {
                    if (generation === workGeneration) done.add(key);
                })
                .catch((error) => {
                    if (generation === workGeneration && error.code !== 'ABORTED') done.add(key);
                })
                .finally(() => {
                    if (active.get(key) === controller) active.delete(key);
                    if (generation === workGeneration) schedulePump(doc.hidden ? 350 : 40);
                });
        }
    }
    function scan() {
        scanTimer = null;
        if (disposed || client.getSettings().preload === 'hover') return;
        const all = client.getSettings().preload === 'all';
        for (const link of adapter.getLinks()) {
            if (observer && !observed.has(link)) {
                observer.observe(link);
                observed.add(link);
            }
            const rect = link.getBoundingClientRect();
            const nearby = rect.bottom >= -600 && rect.top <= win.innerHeight + 600;
            if (nearby || all) enqueue(link, nearby ? 'nearby' : 'background');
        }
    }
    function scheduleScan() {
        if (disposed || scanTimer !== null) return;
        scanTimer = win.setTimeout(scan, 100);
    }
    function resetPreloads() {
        workGeneration++;
        for (const controller of active.values()) controller.abort();
        active.clear();
        queue.clear();
        done.clear();
        scheduleScan();
    }
    const unsubscribe = client.subscribe((event) => {
        if (event.kind === 'clear') {
            tagFilter.clear();
            view.hide();
            resetPreloads();
        }
        if (event.kind === 'settings') {
            view.refreshSettings();
            tagFilter.refreshTheme();
            resetPreloads();
        }
    });
    const visibility = () => {
        client.onVisibilityChange?.();
        scheduleScan();
        schedulePump();
    };
    function initialize() {
        if (initialized || disposed) return;
        initialized = true;
        if (typeof win.IntersectionObserver === 'function') {
            observer = new win.IntersectionObserver(
                (entries) => {
                    for (const entry of entries) if (entry.isIntersecting) enqueue(entry.target, 'nearby');
                },
                { rootMargin: '600px 0px' }
            );
        }
        scan();
        doc.addEventListener('visibilitychange', visibility);
        win.addEventListener('scroll', scheduleScan, { passive: true });
        win.addEventListener('resize', scheduleScan, { passive: true });
        mutations.observe(doc.body, { childList: true, subtree: true });
    }
    const mutations = new win.MutationObserver((records) => {
        if (
            records.some((record) =>
                [...record.addedNodes, ...record.removedNodes].some(
                    (node) =>
                        node.nodeType === 1 &&
                        (node.matches?.(adapter.selector) || node.querySelector?.(adapter.selector))
                )
            )
        )
            scheduleScan();
    });
    Promise.resolve(client.ready)
        .then(() => {
            if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', initialize, { once: true });
            else if (typeof win.requestIdleCallback === 'function')
                win.requestIdleCallback(initialize, { timeout: 1000 });
            else win.setTimeout(initialize, 0);
        })
        .catch((error) => {
            if (client.getSettings().debug) console.error('[Steam Hover] Initialization failed:', error.message);
        });

    const register =
        typeof GM_registerMenuCommand === 'function'
            ? GM_registerMenuCommand
            : modern.registerMenuCommand?.bind(modern);
    const clearCache = async () => {
        await client.clear();
        view.hide();
        resetPreloads();
    };
    if (id === '1337x') win.clearSteamHoverCache = clearCache;
    else win.clearCsrinruSteamHoverCache = clearCache;
    register?.(`${adapter.name}: Settings`, () => openPanel('settings'));
    register?.('Clear cached Steam data', clearCache);
    register?.('Export match corrections', () => openPanel('export'));
    register?.('Import match corrections', () => openPanel('import'));
    register?.('Steam Hover diagnostics', () => openPanel('debug'));
    let panel = null;
    let panelTrigger = null;
    function openPanel(mode) {
        view.hide();
        if (panel) panel.close();
        panelTrigger = doc.activeElement;
        panel = doc.createElement('dialog');
        panel.className = 'steamHoverSettingsDialog';
        panel.setAttribute('aria-labelledby', 'steamHoverSettingsTitle');
        panel.style.cssText = `background:${theme() === 'dark' ? '#1c1c1c' : '#f0f0f0'};color:${theme() === 'dark' ? '#eee' : '#111'};border:1px solid #777;border-radius:8px;padding:20px;max-width:min(480px,90vw);max-height:85vh;overflow:auto;font:14px/1.5 system-ui;`;
        const title = doc.createElement('h2');
        title.id = 'steamHoverSettingsTitle';
        title.style.cssText = 'font-size:18px;margin:0 0 12px';
        title.textContent =
            mode === 'settings'
                ? 'Steam Hover settings'
                : mode === 'debug'
                  ? 'Steam Hover diagnostics'
                  : mode === 'import'
                    ? 'Import match corrections'
                    : 'Export match corrections';
        panel.appendChild(title);
        const status = doc.createElement('p');
        status.setAttribute('role', 'status');
        status.style.cssText = 'overflow-wrap:anywhere';
        const close = doc.createElement('button');
        close.type = 'button';
        close.textContent = 'Close';
        close.style.cssText = 'margin:12px 8px 0 0';
        close.addEventListener('click', () => panel?.close());
        if (mode === 'settings') {
            const values = client.getSettings();
            const fields = {};
            for (const [name, label, options] of [
                [
                    'preload',
                    'Preload',
                    [
                        ['nearby', 'Nearby rows'],
                        ['all', 'Entire page'],
                        ['hover', 'On hover only']
                    ]
                ],
                [
                    'theme',
                    'Theme',
                    [
                        ['site', 'Site default'],
                        ['light', 'Light'],
                        ['dark', 'Dark']
                    ]
                ],
                [
                    'reviewPurchaseType',
                    'Review purchases',
                    [
                        ['1', 'All purchases'],
                        ['0', 'Steam purchases']
                    ]
                ]
            ]) {
                const wrapper = doc.createElement('label');
                wrapper.style.cssText = 'display:block;margin:12px 0';
                wrapper.append(doc.createTextNode(`${label} `));
                const select = doc.createElement('select');
                select.name = name;
                select.setAttribute('aria-label', label);
                for (const [value, text] of options) {
                    const option = doc.createElement('option');
                    option.value = value;
                    option.textContent = text;
                    select.appendChild(option);
                }
                select.value = String(values[name]);
                wrapper.appendChild(select);
                panel.appendChild(wrapper);
                fields[name] = select;
            }
            const debugLabel = doc.createElement('label');
            debugLabel.style.display = 'block';
            const debug = doc.createElement('input');
            debug.type = 'checkbox';
            debug.checked = Boolean(values.debug);
            debugLabel.append(debug, doc.createTextNode(' Enable diagnostic logging'));
            panel.appendChild(debugLabel);
            const explanation = doc.createElement('p');
            explanation.textContent =
                'Nearby rows and Entire page also warm real Steam tags while the tab is hidden, at a slower bounded rate. Browser suspension can pause work. On hover only disables automatic warming.';
            panel.appendChild(explanation);
            const save = doc.createElement('button');
            save.type = 'button';
            save.textContent = 'Save settings';
            save.style.marginRight = '8px';
            save.addEventListener('click', async () => {
                await client.updateSettings({
                    preload: fields.preload.value,
                    theme: fields.theme.value,
                    debug: debug.checked,
                    reviewPurchaseType: Number(fields.reviewPurchaseType.value)
                });
                view.refreshSettings();
                resetPreloads();
                panel?.close();
            });
            panel.appendChild(save);
        } else {
            const area = doc.createElement('textarea');
            area.setAttribute(
                'aria-label',
                mode === 'import'
                    ? 'Match corrections JSON'
                    : mode === 'export'
                      ? 'Exported match corrections JSON'
                      : 'Diagnostic report JSON'
            );
            area.style.cssText =
                'display:block;width:100%;box-sizing:border-box;min-height:220px;font:12px/1.4 monospace;';
            area.readOnly = mode !== 'import';
            if (mode === 'export') area.value = JSON.stringify(client.exportCorrections(), null, 2);
            if (mode === 'debug')
                area.value = JSON.stringify(
                    {
                        ...client.getDebugReport(),
                        preload: { hidden: doc.hidden, active: active.size, queued: queue.size, warmed: done.size }
                    },
                    null,
                    2
                );
            panel.appendChild(area);
            if (mode === 'import') {
                const submit = doc.createElement('button');
                submit.type = 'button';
                submit.textContent = 'Import corrections';
                submit.addEventListener('click', async () => {
                    try {
                        await client.importCorrections(JSON.parse(area.value));
                        resetPreloads();
                        status.textContent = 'Corrections imported. They are validated against Steam when used.';
                    } catch (error) {
                        status.textContent = `Import failed: ${error.message}`;
                    }
                });
                panel.appendChild(submit);
            } else {
                const download = doc.createElement('button');
                download.type = 'button';
                download.textContent = 'Download JSON';
                download.addEventListener('click', () => {
                    const url = win.URL.createObjectURL(new win.Blob([area.value], { type: 'application/json' }));
                    const anchor = doc.createElement('a');
                    anchor.href = url;
                    anchor.download = `${id}-steam-hover-${mode}.json`;
                    doc.body.appendChild(anchor);
                    anchor.click();
                    anchor.remove();
                    win.setTimeout(() => win.URL.revokeObjectURL(url), 1000);
                });
                panel.appendChild(download);
            }
        }
        panel.append(status, close);
        const ownPanel = panel;
        panel.addEventListener('close', () => {
            ownPanel.remove();
            if (panel === ownPanel) panel = null;
            if (panelTrigger?.isConnected) panelTrigger.focus({ preventScroll: true });
        });
        doc.body.appendChild(panel);
        if (typeof panel.showModal === 'function') panel.showModal();
        else {
            panel.setAttribute('open', '');
            panel.setAttribute('role', 'dialog');
        }
    }

    return {
        client,
        adapter,
        view,
        scan,
        dispose() {
            disposed = true;
            tagFilter.dispose();
            workGeneration++;
            for (const controller of active.values()) controller.abort();
            active.clear();
            queue.clear();
            if (scanTimer !== null) win.clearTimeout(scanTimer);
            if (pumpTimer !== null) win.clearTimeout(pumpTimer);
            observer?.disconnect();
            mutations.disconnect();
            unsubscribe();
            view.dispose();
            client.dispose?.();
            doc.removeEventListener('visibilitychange', visibility);
            doc.removeEventListener('DOMContentLoaded', initialize);
            win.removeEventListener('scroll', scheduleScan);
            win.removeEventListener('resize', scheduleScan);
            panel?.close();
        }
    };
}

function createSteamTagFilter({ doc, win, adapter, client, theme, onStart, onSettled }) {
    const selectedTags = new Set();
    const hidden = new Set();
    const style = doc.createElement('style');
    style.textContent = '.steamHoverFilteredRow { display: none !important; }';
    (doc.head || doc.documentElement).append(style);
    const bar = doc.createElement('div');
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Steam tag filter');
    bar.style.cssText =
        'position:fixed;bottom:12px;left:50%;transform:translateX(-50%);z-index:2147483000;width:max-content;max-width:calc(100vw - 44px);padding:8px 12px;border:1px solid #777;border-radius:6px;font:14px/1.4 system-ui;overflow-wrap:anywhere;';
    const summary = doc.createElement('div');
    const status = doc.createElement('div');
    status.setAttribute('role', 'status');
    const clearButton = doc.createElement('button');
    clearButton.type = 'button';
    clearButton.style.marginTop = '4px';
    clearButton.addEventListener('click', () => clear());
    bar.append(summary, status, clearButton);
    let scan = null;
    let picker = null;
    let returnLink = null;
    let activeMode = 'any';
    let pageTags = null;
    let pageResults = new Map();
    let refreshPickerTags = null;

    function setColors(element) {
        const dark = theme() === 'dark';
        element.style.colorScheme = dark ? 'dark' : 'light';
        element.style.background = dark ? '#1c1c1c' : '#f5f5f5';
        element.style.color = dark ? '#eee' : '#111';
    }

    function clear(restoreFocus = true) {
        scan?.abort();
        scan = null;
        for (const row of hidden) row.classList.remove('steamHoverFilteredRow');
        hidden.clear();
        selectedTags.clear();
        activeMode = 'any';
        bar.remove();
        if (restoreFocus && returnLink?.isConnected) returnLink.focus({ preventScroll: true });
        returnLink = null;
        onSettled();
    }

    function getScanEntries() {
        const rows = new Map();
        for (const link of adapter.getLinks()) {
            const item = adapter.getSource(link);
            if (item?.row && !rows.has(item.row)) rows.set(item.row, item);
        }
        return [...rows.values()].map((source) => ({ source, key: client.filterMatchKey(source) }));
    }

    function isCurrentEntry({ source, key }) {
        const current = source.row.isConnected && adapter.getSource(source.link);
        return current && client.filterMatchKey(current) === key;
    }

    async function collectPageTags(entries, signal, reportProgress) {
        const results = new Array(entries.length);
        let next = 0;
        let checked = 0;
        const progress = () => reportProgress(`Checking ${checked} of ${entries.length} Steam listings…`);
        progress();

        async function checkRows() {
            while (!signal.aborted && next < entries.length) {
                const index = next++;
                const entry = entries[index];
                let found = null;
                try {
                    found = await client.loadFilterTags(entry.source, { signal, scan: true });
                } catch {
                    // Unmatched titles and provider failures cannot confirm a tag match.
                }
                if (signal.aborted) return;
                results[index] = { ...entry, tags: found };
                checked++;
                progress();
            }
        }

        await Promise.all([checkRows(), checkRows()]);
        if (signal.aborted) return [];
        return results;
    }

    function rememberPageTags(results) {
        pageResults = new Map(results.map((result) => [result.source.row, result]));
        const tagsOnPage = new Map();
        for (const { tags } of results) {
            for (const tag of tags || []) tagsOnPage.set(tag.toLowerCase(), tag);
        }
        pageTags = [...tagsOnPage.values()].sort((a, b) => a.localeCompare(b));
        refreshPickerTags?.();
    }

    async function apply(source, tags, mode) {
        clear(false);
        onStart();
        returnLink = source.link;
        activeMode = mode;
        for (const tag of tags) selectedTags.add(tag);
        const requiredTags = tags.map((tag) => tag.toLowerCase());
        const match = (names) => {
            const hasTag = (tag) => names.includes(tag);
            return mode === 'all' ? requiredTags.every(hasTag) : requiredTags.some(hasTag);
        };
        summary.textContent = `Match ${mode}: ${tags.join(', ')}`;
        setColors(bar);
        doc.body.append(bar);
        const cachedResults = [];
        const pending = [];
        for (const entry of getScanEntries()) {
            const cached = pageResults.get(entry.source.row);
            // An unverified listing was checked too. Its result stays unverified until a new scan.
            if (cached?.key === entry.key) cachedResults.push({ ...entry, tags: cached.tags });
            else pending.push(entry);
        }
        if (pending.length) {
            const controller = new win.AbortController();
            scan = controller;
            clearButton.textContent = 'Cancel scan';
            clearButton.focus({ preventScroll: true });
            const newResults = await collectPageTags(
                pending,
                controller.signal,
                (message) => (status.textContent = message)
            );
            if (controller.signal.aborted) return;
            scan = null;
            cachedResults.push(...newResults);
        }
        const results = cachedResults.filter(isCurrentEntry);
        rememberPageTags(results);
        let matched = 0;
        let unverified = 0;
        for (const { source: item, tags: listingTags } of results) {
            if (listingTags && match(listingTags.map((tag) => tag.toLowerCase()))) matched++;
            else {
                if (!listingTags) unverified++;
                hidden.add(item.row);
                item.row.classList.add('steamHoverFilteredRow');
            }
        }
        status.textContent = `Showing ${matched} of ${results.length} game listings.${unverified ? ` Steam tags could not be verified for ${unverified}.` : ''}`;
        clearButton.textContent = 'Clear filter';
        if (!pending.length) clearButton.focus({ preventScroll: true });
        onSettled();
    }

    function open(source) {
        if (picker || !source?.row) return;
        const dialog = doc.createElement('dialog');
        picker = dialog;
        dialog.setAttribute('aria-label', 'Filter this page by Steam tags');
        dialog.style.cssText =
            'box-sizing:border-box;width:420px;max-width:calc(100vw - 32px);max-height:85vh;overflow:auto;border:1px solid #777;border-radius:8px;padding:16px;font:14px/1.4 system-ui;';
        setColors(dialog);
        const title = doc.createElement('strong');
        title.textContent = 'Filter this page by Steam tags';
        const form = doc.createElement('form');
        const modes = doc.createElement('fieldset');
        modes.style.cssText =
            'display:flex;flex-wrap:wrap;gap:4px 16px;min-width:0;margin:10px 0;padding:4px 0;border:0;';
        const modeLegend = doc.createElement('legend');
        modeLegend.textContent = 'Match mode';
        modeLegend.style.cssText = 'font:inherit;font-weight:600;color:inherit;margin:0;padding:0;border:0;';
        modes.append(modeLegend);
        for (const mode of ['any', 'all']) {
            const label = doc.createElement('label');
            const input = doc.createElement('input');
            input.type = 'radio';
            input.name = 'steam-tag-match-mode';
            input.value = mode;
            input.checked = mode === activeMode;
            label.append(input, doc.createTextNode(` Match ${mode}`));
            modes.append(label);
        }
        const fields = doc.createElement('fieldset');
        const legend = doc.createElement('legend');
        legend.textContent = 'Steam tags';
        legend.style.cssText = modeLegend.style.cssText;
        const tagsGrid = doc.createElement('div');
        tagsGrid.style.cssText =
            'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,155px),1fr));gap:4px 12px;max-height:42vh;overflow:auto;padding:4px 2px;';
        fields.append(legend, tagsGrid);
        fields.style.cssText = 'min-width:0;margin:10px 0;padding:0;border:0;';
        const otherTags = doc.createElement('details');
        otherTags.style.marginTop = '8px';
        const otherSummary = doc.createElement('summary');
        otherSummary.textContent = 'Other tags on this page';
        const pageTagStatus = doc.createElement('p');
        pageTagStatus.setAttribute('role', 'status');
        pageTagStatus.textContent = 'Scan this page to find tags from other games.';
        const scanButton = doc.createElement('button');
        scanButton.type = 'button';
        scanButton.textContent = 'Scan page for tags';
        scanButton.style.marginBlockStart = '6px';
        scanButton.disabled = true;
        const findTag = doc.createElement('input');
        findTag.type = 'search';
        findTag.hidden = true;
        findTag.placeholder = 'Find a tag';
        findTag.setAttribute('aria-label', 'Find other Steam tags');
        findTag.addEventListener('keydown', (event) => {
            if (event.key === 'Enter') event.preventDefault();
        });
        const otherGrid = doc.createElement('div');
        otherGrid.style.cssText = tagsGrid.style.cssText;
        otherGrid.style.maxHeight = '24vh';
        function searchPageTags() {
            const query = findTag.value.trim().toLowerCase();
            for (const label of otherGrid.children) {
                label.style.display = label.textContent.toLowerCase().includes(query) ? 'flex' : 'none';
            }
        }
        findTag.addEventListener('input', searchPageTags);
        otherTags.append(otherSummary, pageTagStatus, scanButton, findTag, otherGrid);
        fields.append(otherTags);
        const loading = doc.createElement('p');
        loading.setAttribute('role', 'status');
        loading.textContent = 'Loading Steam tags…';
        const submit = doc.createElement('button');
        submit.type = 'submit';
        submit.textContent = 'Apply filter';
        submit.disabled = true;
        const cancel = doc.createElement('button');
        cancel.type = 'button';
        cancel.textContent = 'Cancel';
        cancel.style.marginLeft = '8px';
        cancel.addEventListener('click', () => dialog.close());
        form.append(modes, fields, loading, submit, cancel);
        const controller = new win.AbortController();
        const gameTags = new Map();
        let applied = false;
        dialog.addEventListener('close', () => {
            controller.abort();
            if (scan === controller) {
                scan = null;
                onSettled();
            }
            dialog.remove();
            picker = null;
            refreshPickerTags = null;
            if (!applied && source.link.isConnected) source.link.focus({ preventScroll: true });
        });
        form.addEventListener('change', () => {
            submit.disabled = !fields.querySelector('input:checked');
        });
        form.addEventListener('submit', (event) => {
            event.preventDefault();
            const tags = [...fields.querySelectorAll('input:checked')].map((input) => input.value);
            if (!tags.length) return;
            const mode = modes.querySelector('input:checked').value;
            applied = true;
            dialog.close();
            void apply(source, tags, mode);
        });
        dialog.append(title, form);
        doc.body.append(dialog);
        dialog.showModal();
        function tagOption(tag) {
            const label = doc.createElement('label');
            label.style.cssText = 'display:flex;align-items:baseline;gap:4px;overflow-wrap:anywhere;';
            const input = doc.createElement('input');
            input.type = 'checkbox';
            input.value = tag;
            input.checked = selectedTags.has(tag);
            label.append(input, doc.createTextNode(` ${tag}`));
            return label;
        }
        refreshPickerTags = () => {
            if (!dialog.open) return;
            const checked = new Set([...otherGrid.querySelectorAll('input:checked')].map((input) => input.value));
            otherGrid.replaceChildren();
            for (const tag of new Set([...(pageTags || []), ...checked])) {
                if (gameTags.has(tag.toLowerCase())) continue;
                const option = tagOption(tag);
                option.querySelector('input').checked = checked.has(tag);
                otherGrid.append(option);
            }
            const hasOtherTags = otherGrid.childElementCount > 0;
            pageTagStatus.textContent = hasOtherTags
                ? ''
                : pageTags
                  ? 'No other tags were found.'
                  : 'Scan this page to find tags from other games.';
            pageTagStatus.hidden = hasOtherTags;
            scanButton.hidden = hasOtherTags;
            findTag.hidden = !hasOtherTags;
            searchPageTags();
        };
        scanButton.addEventListener('click', async () => {
            if (scan) {
                pageTagStatus.textContent = 'A page scan is already running.';
                return;
            }
            scan = controller;
            scanButton.disabled = true;
            const results = await collectPageTags(
                getScanEntries(),
                controller.signal,
                (message) => (pageTagStatus.textContent = message)
            );
            if (controller.signal.aborted || scan !== controller) return;
            scan = null;
            const needsFocus = otherTags.open && [doc.body, scanButton].includes(doc.activeElement);
            rememberPageTags(results.filter(isCurrentEntry));
            scanButton.disabled = false;
            if (needsFocus) (findTag.hidden ? scanButton : findTag).focus({ preventScroll: true });
            onSettled();
        });
        function showTags(tags) {
            if (!dialog.open) return;
            loading.textContent = tags?.length ? '' : 'Steam tags for this game are unavailable.';
            for (const tag of [...selectedTags, ...(tags || [])]) {
                const key = tag.toLowerCase();
                if (!gameTags.has(key)) gameTags.set(key, tag);
            }
            for (const tag of gameTags.values()) tagsGrid.append(tagOption(tag));
            scanButton.disabled = false;
            refreshPickerTags();
            submit.disabled = !fields.querySelector('input:checked');
        }
        client
            .loadFilterTags(source, { signal: controller.signal, priority: 'hover' })
            .then(showTags, () => showTags(null));
    }

    return {
        open,
        clear() {
            pageTags = null;
            pageResults.clear();
            clear(false);
            if (picker?.open) picker.close();
        },
        refreshTheme() {
            setColors(bar);
            if (picker) setColors(picker);
        },
        get scanning() {
            return Boolean(scan);
        },
        dispose() {
            picker?.close();
            clear(false);
            style.remove();
        }
    };
}
