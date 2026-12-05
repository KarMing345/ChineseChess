// ============================================================
// dialog.js — accessible confirmation dialog (U-03, Nielsen #5 error prevention).
// role="alertdialog", focus moves into the dialog and is trapped there,
// Esc = cancel, Enter on the focused button. The safe choice gets focus first.
// Returns Promise<boolean>.
// ============================================================
import { t } from './i18n.js';

let open = null;

export function confirmDialog({ title, body, ok, danger = false }) {
  if (open) return Promise.resolve(false); // never stack dialogs (double clicks)
  return new Promise((resolve) => {
    const prev = document.activeElement;
    const wrap = document.createElement('div');
    wrap.className = 'dlg-wrap';
    wrap.innerHTML = `
      <div class="dlg" role="alertdialog" aria-modal="true" aria-labelledby="dlg-t" aria-describedby="dlg-b">
        <h2 id="dlg-t">${title}</h2>
        <p id="dlg-b">${body}</p>
        <div class="dlg-row">
          <button type="button" class="btn ghost" data-r="0">${t('dlg.cancel')}</button>
          <button type="button" class="btn ${danger ? 'danger' : 'primary'}" data-r="1">${ok}</button>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    open = wrap;
    const btns = [...wrap.querySelectorAll('button')];
    const done = (v) => {
      document.removeEventListener('keydown', key, true);
      wrap.remove();
      open = null;
      if (prev && prev.focus) prev.focus();
      resolve(v);
    };
    const key = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
      else if (e.key === 'Tab') { // focus trap
        e.preventDefault();
        const i = btns.indexOf(document.activeElement);
        btns[(i + (e.shiftKey ? btns.length - 1 : 1)) % btns.length].focus();
      } else e.stopPropagation(); // game shortcuts are disabled while the dialog is open
    };
    document.addEventListener('keydown', key, true);
    for (const b of btns) b.addEventListener('click', () => done(b.dataset.r === '1'));
    wrap.addEventListener('pointerdown', (e) => { if (e.target === wrap) done(false); });
    btns[0].focus(); // the SAFE choice is focused
  });
}

export const dialogOpen = () => !!open;
