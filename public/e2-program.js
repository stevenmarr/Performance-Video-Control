'use strict';
// Event Master adapter for the programming window. The shell does not speak
// JSON-RPC. This file only posts the existing /api/sys/:id/program ops.
(function () {
  const root = document.getElementById('e2program');
  if (!root || !window.CC || !window.CCSYS || !window.ProgramShell) return;
  let busy = false;
  function owner() {
    const tab = document.querySelector('.tab[data-tab="xprogram"]');
    return (tab && tab.dataset.owner) || 'e2';
  }
  function model() {
    const st = window.CCSYS.state && window.CCSYS.state();
    const id = owner();
    const view = st && st.views && st.views[id];
    return (view && view.program) || (window.CCSYS.view() && window.CCSYS.view().program) || null;
  }
  async function act(body) {
    const polling = body && body.op === 'poll';
    if (busy && !polling) return;
    if (!polling) busy = true;
    try {
      await window.CC.api('POST', `/api/sys/${owner()}/program`, body);
      await window.CCSYS.refetch();
    } catch (e) {
      window.CC.toast(e.message, true);
    } finally {
      if (!polling) busy = false;
      shell.render(model());
    }
  }
  const shell = window.ProgramShell.create(root, {
    act,
    toast: (m, bad) => window.CC.toast(m, bad),
  });
  window.CCSYS.onRender(() => {
    if (document.body.classList.contains('tab-xprogram')) shell.render(model());
  });
  setInterval(() => {
    if (!document.body.classList.contains('tab-xprogram')) return;
    if (shell.dragging()) return;
    act({ op: 'poll' });
  }, 1000);
  window.addEventListener('keydown', (ev) => {
    if (!document.body.classList.contains('tab-xprogram')) return;
    const tag = ev.target && ev.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (ev.target && ev.target.isContentEditable)) return;
    if (ev.key === 'f' || ev.key === 'F') {
      if (ev.altKey || ev.metaKey || ev.ctrlKey) return;
      shell.fit();
      ev.preventDefault();
      return;
    }
    const step = ev.shiftKey ? 10 : 1;
    const map = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const dir = map[ev.key];
    if (!dir) return;
    shell.nudge(dir[0], dir[1], step);
    ev.preventDefault();
  });
})();
