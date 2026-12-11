import { confirmDialog } from './dialog.js';
import { t } from './i18n.js';

async function request(path, body, token) {
  const response = await fetch(new URL(`api/lan/${path}`, location.href), {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(4500),
  });
  if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('unavailable');
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

const knownErrors = new Set(['missing', 'full', 'stale', 'illegal']);
const errorText = (error) => t(knownErrors.has(error.message) ? `lan.${error.message}` : 'lan.unavailable');
const $ = (id) => document.getElementById(id);

export class LanLobby {
  constructor(game) {
    this.game = game;
    this.session = null;
    this.generation = 0;
    this.pending = false;
    $('btn-lan').addEventListener('click', () => this.open());
    $('lan-create').addEventListener('click', () => this.enter('create', {}));
    $('lan-join-form').addEventListener('submit', (event) => {
      event.preventDefault();
      this.enter('join', { code: $('lan-code').value });
    });
    $('lan-result-back').addEventListener('click', () => this.leave());
  }

  open() {
    this.game.audio.init();
    this.game.audio.select();
    this.game.hud.show('lan');
    this.renderLobby();
    const generation = this.generation;
    request('info').then(({ addresses, network }) => {
      if (generation !== this.generation) return;
      this.addresses = addresses;
      this.network = network;
      $('lan-status').textContent = network ? '' : t('lan.loopback');
      this.renderLobby();
    }).catch(() => {
      if (generation === this.generation && !this.session && !this.pending) $('lan-status').textContent = t('lan.unavailable');
    });
  }

  renderLobby() {
    $('lan-entry').classList.toggle('hidden', !!this.session);
    $('lan-wait').classList.toggle('hidden', !this.session);
    $('lan-create').disabled = $('lan-join').disabled = this.pending;
    if (!this.session) return;
    $('lan-invite').textContent = t('lan.invite');
    $('lan-room-code').textContent = this.session.code;
    $('lan-addresses').textContent = this.network === false ? t('lan.loopback')
      : this.addresses?.length ? this.addresses.join('   ') : t('lan.noAddress');
  }

  async enter(action, body) {
    if (this.pending || this.session) return;
    this.pending = true;
    const generation = ++this.generation;
    $('lan-status').textContent = '';
    this.renderLobby();
    try {
      const { token, side, state } = await request(action, body);
      if (generation !== this.generation) {
        // The player backed out before the response arrived.
        request(`${state.code}/leave`, {}, token).catch(() => {});
        return;
      }
      this.session = { token, side, code: state.code, revision: 0 };
      this.apply(state);
      this.schedule();
    } catch (error) {
      if (generation === this.generation) $('lan-status').textContent = errorText(error);
    } finally {
      if (generation === this.generation) {
        this.pending = false;
        this.renderLobby();
      }
    }
  }

  schedule() {
    clearTimeout(this.timer);
    if (this.session && !this.session.over) this.timer = setTimeout(() => this.poll(), 600);
  }

  async poll() {
    const session = this.session;
    if (!session) return;
    if (session.submitting || session.leaving) { this.schedule(); return; }
    try {
      const state = await request(session.code, undefined, session.token);
      if (this.session === session && !session.leaving && !session.submitting) this.apply(state);
    } catch (error) {
      if (this.session !== session || session.leaving || session.submitting) return;
      if (error.message === 'missing' || error.message === 'access') {
        this.clear();
        this.game.toMenu();
        this.game.hud.show('lan');
        $('lan-status').textContent = t('lan.missing');
        return;
      }
      session.offline = true;
      if (session.started) this.game.setLanConnection(false);
      else $('lan-status').textContent = t('lan.connection');
    } finally {
      if (this.session === session) this.schedule();
    }
  }

  apply(state) {
    const session = this.session;
    if (session.over || state.revision < session.revision) return;
    session.offline = false;
    if (session.started && state.status === 'waiting') return;
    if (state.status === 'waiting') {
      $('lan-status').textContent = t('lan.wait');
      // A host can create a room before the initial address request has returned.
      if (!this.addresses) request('info').then(({ addresses, network }) => {
        if (this.session !== session) return;
        this.addresses = addresses;
        this.network = network;
        this.renderLobby();
      }).catch(() => {});
      return;
    }
    if (!session.started) {
      session.started = true;
      this.game.beginLan(session.side, session.code);
    }
    session.revision = state.revision;
    session.turn = state.turn;
    session.over = state.status === 'over';
    this.game.syncLan(state);
  }

  async move(move) {
    const session = this.session;
    if (!session?.started || session.over || session.offline || session.submitting || session.leaving || session.turn !== session.side) return;
    session.submitting = true;
    this.game.deselect();
    this.game.phase = 'busy';
    try {
      const state = await request(`${session.code}/move`, { revision: session.revision, move }, session.token);
      if (this.session === session && !session.leaving) this.apply(state);
    } catch (error) {
      if (this.session === session && !session.leaving && !session.over) {
        this.game.hud.toast(errorText(error), '', true);
        if (!knownErrors.has(error.message)) this.game.setLanConnection(false);
      }
    } finally {
      if (this.session === session) {
        session.submitting = false;
        this.schedule();
      }
    }
  }

  clear() {
    this.generation++;
    clearTimeout(this.timer);
    this.session = null;
    this.pending = false;
    this.renderLobby();
    $('lan-status').textContent = '';
    $('lan-code').value = '';
  }

  async leave() {
    const session = this.session;
    if (session?.leaving) return;
    if (session?.started && !session.over) {
      const ok = await confirmDialog({ title: t('lan.leaveTitle'), body: t('lan.leaveBody'), ok: t('lan.leave'), danger: true });
      if (!ok || this.session !== session) return;
    }
    if (session && !session.over) {
      session.leaving = true;
      try { await request(`${session.code}/leave`, {}, session.token); }
      catch (error) {
        if (!['missing', 'access'].includes(error.message)) {
          session.leaving = false;
          this.game.hud.toast(t('lan.connection'), '', true);
          if (!session.started) $('lan-status').textContent = t('lan.connection');
          this.schedule();
          return;
        }
      }
    }
    this.clear();
    this.game.toMenu();
  }
}
