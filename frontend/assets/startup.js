// Visual only: the existing controllers still decide if/when access is allowed.
(() => {
    'use strict';
    const root = document.documentElement;
    const area = document.currentScript?.dataset.startupArea;
    if (area !== 'tech' && area !== 'admin') return;
    const SEEN = 'connectylon.startup.admin.seen';
    const duration = 720;
    const navigation = window.performance?.getEntriesByType?.('navigation')?.[0]?.type;
    const reload = navigation === 'reload' ||
        (!navigation && window.performance?.navigation?.type === 1);
    let seen = false;
    try { seen = window.sessionStorage.getItem(SEEN) === '1'; } catch {}
    const mode = reload ? 'reload' : (area === 'tech' || !seen) ? 'first' : null;
    root.dataset.cyStartupArea = area;
    const theme = document.querySelector('meta[name="theme-color"]');
    const restTheme = theme?.dataset.cyRestingTheme || theme?.content;
    if (mode) root.dataset.cyStartup = mode;
    if (theme && restTheme) theme.content = mode === 'first' ? '#0B1533' : restTheme;

    let registered = false, finishing = false, fallback, cleanupTimer;
    function allowedAdminRoles() {
        return window.location.pathname.endsWith('/cliente.html') ? ['GERENCIA', 'TECNICO'] : ['GERENCIA'];
    }
    function allowedAdmin() {
        const session = window.connectYlonAuth?.getSession?.();
        return !!session && allowedAdminRoles().includes(session.perfil);
    }
    function clear() {
        window.clearTimeout(cleanupTimer);
        delete root.dataset.cyStartup;
        delete root.dataset.cyExiting;
    }
    function finish() {
        if (finishing || (area === 'admin' && !allowedAdmin())) return;
        finishing = true;
        window.clearTimeout(fallback);
        if (area === 'admin') {
            try { window.sessionStorage.setItem(SEEN, '1'); } catch {}
        }
        if (theme && restTheme) theme.content = restTheme;
        if (!mode) return;
        const overlay = document.getElementById('cy-startup');
        if (!overlay || document.hidden || window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
            clear();
            return;
        }
        // Start the exit immediately after readiness; no minimum splash time.
        // Layout is read once to establish the starting opacity even on fast loads.
        overlay.getBoundingClientRect();
        root.dataset.cyExiting = '1';
        overlay.addEventListener('transitionend', event => {
            if (event.target === overlay && event.propertyName === 'opacity') clear();
        });
        cleanupTimer = window.setTimeout(clear, duration + 100);
    }
    function waitFor(tasks) {
        if (area !== 'admin') return;
        registered = true;
        // Queries begin in the original controllers. A failed query must not
        // hide its normal error/retry UI. The safety timeout is admin-only.
        Promise.allSettled(tasks).then(finish);
        if (mode && !finishing && fallback === undefined)
            fallback = window.setTimeout(finish, 12000);
    }
    window.connectYlonStartup = Object.freeze({ finish, waitFor });
    if (area === 'admin') {
        document.addEventListener('DOMContentLoaded', () => {
            if (registered) return;
            // Unexpected controller failure: still enforce the original role
            // check; never reveal a protected page to an unauthenticated user.
            if (allowedAdmin()) finish();
            else window.connectYlonAuth?.requireRole?.(allowedAdminRoles());
        }, { once: true });
    }
})();
