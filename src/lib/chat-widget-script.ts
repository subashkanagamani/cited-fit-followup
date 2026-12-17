/**
 * The embeddable website-chat widget, served by /api/public/chat/widget. Plain ES2017 in a shadow root so the
 * host site's CSS cannot break it (and it cannot break the site). Install:
 *   <script src="https://…/api/public/chat/widget" data-key="WIDGET_KEY" async></script>
 */
export function widgetScript(base: string) {
  return SCRIPT.replace('__BASE__', JSON.stringify(base));
}

const SCRIPT = String.raw`(function () {
  if (window.__revoChat) return; window.__revoChat = true;
  var BASE = __BASE__;
  var me = document.currentScript || document.querySelector('script[data-key][src*="/api/public/chat/widget"]');
  if (!me) return;
  var KEY = me.getAttribute('data-key') || '';
  var PREVIEW = me.getAttribute('data-preview') === '1';
  var AUTO_OPEN = me.getAttribute('data-open') === '1';
  if (!/^[a-f0-9]{16,64}$/.test(KEY)) return;
  var store = { get: function (k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }, set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  var SKEY = 'revo_chat_' + KEY;
  var vid = store.get('revo_chat_vid'); if (!vid) { vid = Math.random().toString(36).slice(2) + Date.now().toString(36); store.set('revo_chat_vid', vid); }
  var state = store.get(SKEY) || {}; // {cid, token, after}
  var cfg = null, open = false, status = 'bot', busy = false, pollTimer = null, unread = 0, rendered = {};

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(s) {
    return esc(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>').replace(/\n/g, '<br>');
  }
  function api(path, opts) {
    return fetch(BASE + '/api/public/chat/' + path, opts).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j; }); });
  }
  function utm() { var o = {}; try { new URLSearchParams(location.search).forEach(function (v, k) { if (/^utm_/.test(k)) o[k] = v; }); } catch (e) {} return o; }

  api('config?key=' + KEY + (PREVIEW ? '&preview=1' : '')).then(function (c) { cfg = c; build(); if (AUTO_OPEN) toggle(true); else startAutoOpen(); }).catch(function () {});

  var host, root, panel, list, input, sendBtn, launcher, badge, dot, sub, errBox;
  function build() {
    host = document.createElement('div'); host.id = 'revo-chat';
    host.style.cssText = 'position:fixed;z-index:2147483000;bottom:20px;' + (cfg.position === 'left' ? 'left' : 'right') + ':20px;';
    document.body.appendChild(host);
    root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    ['keydown', 'keyup', 'keypress'].forEach(function (t) { host.addEventListener(t, function (e) { e.stopPropagation(); }); });
    var C = cfg.color, A = cfg.accent || cfg.color;
    // Match the host site: use its body font and its own icon as the assistant's avatar.
    var FONT = 'system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif';
    try { var bf = getComputedStyle(document.body).fontFamily; if (bf && !/[<>{};]/.test(bf)) FONT = bf + ',' + FONT; } catch (e) {}
    var ICON = cfg.avatar && /^(https:\/\/|data:image\/)/.test(cfg.avatar) ? cfg.avatar : '';
    if (!ICON) try { var li = document.querySelector('link[rel="apple-touch-icon"]') || document.querySelector('link[rel~="icon"][type="image/png"]') || document.querySelector('link[rel~="icon"]'); if (li && li.href && /^https?:/.test(li.href)) ICON = li.href; } catch (e) {}
    root.innerHTML = '<style>' +
      ':host{all:initial}*{box-sizing:border-box;font-family:' + FONT + '}' +
      '.l{width:58px;height:58px;border-radius:50%;border:0;background:' + A + ';color:#fff;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.2);display:flex;align-items:center;justify-content:center;position:relative;transition:transform .15s}.l:hover{transform:scale(1.05)}' +
      '.bd{position:absolute;top:-2px;right:-2px;min-width:20px;height:20px;border-radius:10px;background:#e11d48;color:#fff;font-size:11px;font-weight:700;display:none;align-items:center;justify-content:center;padding:0 5px}' +
      '.p{position:absolute;bottom:72px;' + (cfg.position === 'left' ? 'left' : 'right') + ':0;width:380px;height:min(620px,calc(100vh - 110px));background:#fff;border-radius:18px;box-shadow:0 16px 48px rgba(15,23,42,.22);display:none;flex-direction:column;overflow:hidden;border:1px solid #e6e8ef}' +
      '.p.o{display:flex}.h{background:' + C + ';color:#fff;padding:14px 16px;display:flex;align-items:center;gap:10px}.av{width:36px;height:36px;border-radius:50%;background:rgba(255,255,255,.22);display:flex;align-items:center;justify-content:center;font-weight:700;overflow:hidden;flex-shrink:0}.av img{width:100%;height:100%;object-fit:cover;background:#fff}' +
      '.ht{flex:1;min-width:0}.hn{font-weight:650;font-size:15px}.hs{font-size:12px;opacity:.9;display:flex;align-items:center;gap:5px}.dt{width:7px;height:7px;border-radius:50%;background:#4ade80}' +
      '.ib{background:rgba(255,255,255,.16);border:0;color:#fff;border-radius:8px;height:30px;padding:0 9px;cursor:pointer;font-size:12px}.ib:hover{background:rgba(255,255,255,.28)}' +
      '.m{flex:1;overflow-y:auto;padding:14px;background:#f7f8fb;display:flex;flex-direction:column;gap:8px}' +
      '.b{max-width:85%;padding:9px 12px;border-radius:14px;font-size:14px;line-height:1.45;word-wrap:break-word;white-space:normal}.b a{color:inherit}' +
      '.v{align-self:flex-end;background:' + C + ';color:#fff;border-bottom-right-radius:4px}.bo{align-self:flex-start;background:#fff;color:#1f2430;border:1px solid #e6e8ef;border-bottom-left-radius:4px}' +
      '.ag{align-self:flex-start;background:#eef6ff;color:#1f2430;border:1px solid #d6e6fb;border-bottom-left-radius:4px}.an{font-size:11px;color:#6b7280;margin:0 0 2px 4px;align-self:flex-start}' +
      '.sy{align-self:center;font-size:12px;color:#6b7280;text-align:center;padding:2px 10px}' +
      '.src{align-self:flex-start;font-size:12px;color:#6b7280;margin:-2px 0 0 4px}.src a{color:#4b5563}' +
      '.ch{display:flex;flex-wrap:wrap;gap:6px;align-self:flex-start}.cp{border:1px solid ' + C + ';color:' + C + ';background:#fff;border-radius:16px;padding:6px 11px;font-size:13px;cursor:pointer}.cp:hover{background:' + C + ';color:#fff}' +
      '.bk{align-self:flex-start;background:' + A + ';color:#fff;border-radius:10px;padding:9px 14px;font-size:14px;text-decoration:none;font-weight:600}' +
      '.f{align-self:stretch;background:#fff;border:1px solid #e6e8ef;border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:8px}.f p{margin:0;font-size:13px;color:#4b5563}' +
      '.f input{border:1px solid #d7dae3;border-radius:9px;padding:9px 10px;font-size:14px;width:100%;outline:none}.f input:focus{border-color:' + C + '}.f button{background:' + A + ';color:#fff;border:0;border-radius:9px;padding:9px;font-size:14px;font-weight:600;cursor:pointer}' +
      '.ty{align-self:flex-start;background:#fff;border:1px solid #e6e8ef;border-radius:14px;padding:10px 14px;display:flex;gap:4px}.ty i{width:6px;height:6px;border-radius:50%;background:#9ca3af;animation:t 1s infinite}.ty i:nth-child(2){animation-delay:.15s}.ty i:nth-child(3){animation-delay:.3s}@keyframes t{0%,60%,100%{opacity:.3}30%{opacity:1}}' +
      '.c{display:flex;gap:8px;padding:10px;border-top:1px solid #eef0f4;background:#fff}.c textarea{flex:1;resize:none;border:1px solid #d7dae3;border-radius:12px;padding:9px 11px;font-size:14px;max-height:110px;outline:none;font-family:inherit}.c textarea:focus{border-color:' + C + '}' +
      '.s{width:40px;border:0;border-radius:12px;background:' + A + ';color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center}.s:disabled{opacity:.5;cursor:default}' +
      '.e{color:#b91c1c;font-size:12px;padding:0 12px 6px;display:none}.ft{text-align:center;font-size:11px;color:#9ca3af;padding:0 0 8px;background:#fff}.ft a{color:#9ca3af;text-decoration:none}' +
      '@media (max-width:480px){.p{position:fixed;inset:0;width:100%;height:100%;border-radius:0;bottom:0}}' +
      '.tz{position:absolute;bottom:72px;' + (cfg.position === 'left' ? 'left' : 'right') + ':0;width:270px;max-width:calc(100vw - 40px);background:#fff;color:#1f2430;border-radius:16px;box-shadow:0 12px 36px rgba(15,23,42,.18);padding:12px 34px 12px 12px;font-size:14px;line-height:1.45;cursor:pointer;display:flex;gap:10px;align-items:flex-start;animation:rcin .35s ease}' +
      '.tz .ta{width:32px;height:32px;border-radius:50%;flex-shrink:0;overflow:hidden;background:' + C + ';color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px}.tz .ta img{width:100%;height:100%;object-fit:cover;background:#fff}' +
      '.tz .tx{position:absolute;top:6px;right:6px;width:22px;height:22px;border:0;border-radius:50%;background:#f1f3f7;color:#6b7280;cursor:pointer;font-size:14px;line-height:22px;padding:0}' +
      '.p.o{animation:rcin .25s ease}.l.bn{animation:rcbn .9s ease 2}' +
      '@keyframes rcin{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}@keyframes rcbn{0%,100%{transform:none}30%{transform:translateY(-8px)}55%{transform:translateY(0)}75%{transform:translateY(-3px)}}' +
      '@media (prefers-reduced-motion:reduce){.tz,.p.o,.l.bn{animation:none}}' +
      '</style>' +
      '<div class="p" role="dialog" aria-label="Chat"><div class="h"><div class="av">' + (ICON ? '<img alt="" src="' + esc(ICON) + '">' : esc((cfg.botName || 'A').charAt(0).toUpperCase())) + '</div><div class="ht"><div class="hn">' + esc(cfg.botName) + (cfg.company && cfg.botName.toLowerCase().indexOf(cfg.company.toLowerCase()) < 0 ? ' · ' + esc(cfg.company) : '') + '</div><div class="hs"><span class="dt"></span><span class="sb"></span></div></div>' +
      (cfg.handoff ? '<button class="ib hu" type="button">Talk to a person</button>' : '') + '<button class="ib x" type="button" aria-label="Close chat">✕</button></div>' +
      '<div class="m" aria-live="polite"></div><div class="e"></div><div class="c"><textarea rows="1" placeholder="Type your message…" aria-label="Message"></textarea><button class="s" type="button" aria-label="Send"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z"/></svg></button></div>' +
      (cfg.branding ? '<div class="ft"><a href="https://outreach.revcapturer.in" target="_blank" rel="noopener">Powered by RevoLogic</a></div>' : '') + '</div>' +
      '<button class="l" type="button" aria-label="Open chat"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg><span class="bd"></span></button>';
    panel = root.querySelector('.p'); list = root.querySelector('.m'); input = root.querySelector('textarea'); sendBtn = root.querySelector('.s');
    launcher = root.querySelector('.l'); badge = root.querySelector('.bd'); dot = root.querySelector('.dt'); sub = root.querySelector('.sb'); errBox = root.querySelector('.e');
    launcher.onclick = function () { toggle(!open); };
    root.querySelector('.x').onclick = function () { toggle(false); };
    var hu = root.querySelector('.hu'); if (hu) hu.onclick = function () { send({ event: 'handoff' }); };
    sendBtn.onclick = function () { submitText(); };
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submitText(); } });
    input.addEventListener('input', function () { input.style.height = 'auto'; input.style.height = Math.min(110, input.scrollHeight) + 'px'; });
    setStatus(status);
    if (state.cid) poll(true);
  }

  function setStatus(s) {
    status = s;
    var live = s === 'waiting' || s === 'human';
    dot.style.background = live || cfg.online ? '#4ade80' : '#facc15';
    sub.textContent = s === 'waiting' ? 'Connecting you with the team…' : s === 'human' ? 'You\'re chatting with the team' : cfg.online ? 'AI assistant · team online' : 'AI assistant';
    var hu = root.querySelector('.hu'); if (hu) hu.style.display = live ? 'none' : '';
  }

  function toggle(v, auto) {
    open = v; panel.classList.toggle('o', v);
    hideTeaser(); seen();
    if (v) {
      unread = 0; badge.style.display = 'none';
      if (!state.cid && !list.childElementCount) intro();
      // Opened by itself: don't move focus (no keyboard popping up, no page jump).
      setTimeout(function () { if (!auto) input.focus(); list.scrollTop = list.scrollHeight; }, 50);
    }
    schedule();
  }

  // ---- Opens by itself once a visitor has spent cfg.autoOpen seconds looking at the page (once per visit). ----
  var SEEN_KEY = 'revo_chat_seen_' + KEY, teaser = null;
  function seen() { try { sessionStorage.setItem(SEEN_KEY, '1'); } catch (e) {} }
  function wasSeen() { try { return sessionStorage.getItem(SEEN_KEY) === '1'; } catch (e) { return false; } }
  function hideTeaser() { if (teaser) { teaser.remove(); teaser = null; } }
  function showTeaser() {
    hideTeaser();
    teaser = document.createElement('div'); teaser.className = 'tz'; teaser.setAttribute('role', 'button'); teaser.setAttribute('aria-label', 'Open chat');
    var av = cfg.avatar && /^(https:\/\/|data:image\/)/.test(cfg.avatar) ? '<img alt="" src="' + esc(cfg.avatar) + '">' : esc((cfg.botName || 'A').charAt(0).toUpperCase());
    teaser.innerHTML = '<span class="ta">' + av + '</span><span>' + esc(cfg.greeting || 'Hi! How can we help?') + '</span><button class="tx" type="button" aria-label="Dismiss">×</button>';
    teaser.querySelector('.tx').onclick = function (e) { e.stopPropagation(); hideTeaser(); seen(); };
    teaser.onclick = function () { toggle(true); };
    launcher.parentNode.insertBefore(teaser, launcher);
    launcher.classList.add('bn'); setTimeout(function () { launcher.classList.remove('bn'); }, 2000);
  }
  function startAutoOpen() {
    var secs = Number(cfg.autoOpen || 0);
    if (!secs || PREVIEW || AUTO_OPEN || wasSeen() || state.cid) return;
    // Count from when the page opened (the widget may load a few seconds later to keep the page fast).
    var visible = document.visibilityState === 'visible' && window.performance ? Math.min(performance.now() / 1000, secs) : 0;
    var t = setInterval(function () {
      if (open || wasSeen()) { clearInterval(t); return; }
      if (document.visibilityState === 'visible') visible += 0.5;
      if (visible < secs) return;
      clearInterval(t);
      // Phones get a small greeting above the button instead of a full-screen chat taking over the page.
      if (window.innerWidth <= 480) { showTeaser(); seen(); } else toggle(true, true);
    }, 500);
  }

  function intro() {
    addBubble({ role: 'bot', content: cfg.greeting, meta: {} });
    if (cfg.captureMode === 'before_chat' && cfg.leadFields.length) { addForm(cfg.leadFields.map(function (f) { return f.key; }), 'Before we start, tell us a little about you:'); input.disabled = true; sendBtn.disabled = true; return; }
    if (cfg.suggestions && cfg.suggestions.length) {
      var ch = document.createElement('div'); ch.className = 'ch';
      cfg.suggestions.forEach(function (q) { var b = document.createElement('button'); b.className = 'cp'; b.type = 'button'; b.textContent = q; b.onclick = function () { ch.remove(); input.value = q; submitText(); }; ch.appendChild(b); });
      list.appendChild(ch);
    }
  }

  function addBubble(m) {
    if (m.id && rendered[m.id]) return; if (m.id) rendered[m.id] = 1;
    if (m.meta && m.meta.greeting && list.querySelector('.bo')) return; // greeting already shown locally
    if (m.role === 'agent' && m.meta && m.meta.author) { var an = document.createElement('div'); an.className = 'an'; an.textContent = m.meta.author; list.appendChild(an); }
    var el = document.createElement('div');
    el.className = m.role === 'visitor' ? 'b v' : m.role === 'system' ? 'sy' : m.role === 'agent' ? 'b ag' : 'b bo';
    el.innerHTML = fmt(m.content); list.appendChild(el);
    var meta = m.meta || {};
    if (meta.sources && meta.sources.length) {
      var s = document.createElement('div'); s.className = 'src';
      s.innerHTML = 'Sources: ' + meta.sources.map(function (x) { return '<a href="' + esc(x.url) + '" target="_blank" rel="noopener">' + esc(x.title) + '</a>'; }).join(' · ');
      list.appendChild(s);
    }
    if (meta.booking && /^https?:\/\//.test(meta.booking)) { var a = document.createElement('a'); a.className = 'bk'; a.href = meta.booking; a.target = '_blank'; a.rel = 'noopener'; a.textContent = '📅 Book a meeting'; list.appendChild(a); }
    if (meta.form && meta.form.length && m.role !== 'visitor') addForm(meta.form);
    list.scrollTop = list.scrollHeight;
  }

  function addForm(fields, title) {
    var labels = {}; cfg.leadFields.forEach(function (f) { labels[f.key] = f.label; });
    var f = document.createElement('form'); f.className = 'f';
    f.innerHTML = '<p>' + esc(title || 'Leave your details and we\'ll follow up:') + '</p>' + fields.map(function (k) {
      var t = k === 'email' ? 'email' : k === 'phone' ? 'tel' : 'text';
      return '<input name="' + esc(k) + '" type="' + t + '" placeholder="' + esc(labels[k] || k) + '"' + (k === 'email' ? ' required' : '') + ' autocomplete="' + (k === 'name' ? 'name' : k === 'email' ? 'email' : k === 'phone' ? 'tel' : k === 'company' ? 'organization' : 'off') + '">';
    }).join('') + '<button type="submit">Send</button>';
    f.onsubmit = function (e) {
      e.preventDefault(); var lead = {};
      fields.forEach(function (k) { var v = f.querySelector('[name="' + k + '"]').value.trim(); if (v) lead[k] = v; });
      if (!lead.email && !lead.phone) { showErr('Please add your email.'); return; }
      f.remove(); input.disabled = false; sendBtn.disabled = false; send({ event: 'lead', lead: lead });
    };
    list.appendChild(f); list.scrollTop = list.scrollHeight;
  }

  function showErr(t) { errBox.textContent = t || ''; errBox.style.display = t ? 'block' : 'none'; }
  var typingEl = null;
  function typing(on) { if (on && !typingEl) { typingEl = document.createElement('div'); typingEl.className = 'ty'; typingEl.innerHTML = '<i></i><i></i><i></i>'; list.appendChild(typingEl); list.scrollTop = list.scrollHeight; } else if (!on && typingEl) { typingEl.remove(); typingEl = null; } }

  function submitText() {
    var t = input.value.trim(); if (!t || busy) return;
    input.value = ''; input.style.height = 'auto';
    var chips = list.querySelector('.ch'); if (chips) chips.remove();
    addBubble({ role: 'visitor', content: t, meta: {} });
    send({ event: 'message', text: t });
  }

  function send(payload) {
    busy = true; sendBtn.disabled = true; showErr('');
    if (status === 'bot') typing(true);
    var body = { key: KEY, preview: PREVIEW, cid: state.cid || '', token: state.token || '', visitor: vid, page: location.href, referrer: document.referrer, utm: utm() };
    for (var k in payload) body[k] = payload[k];
    api('message', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) {
      if (r.token) { state = { cid: r.cid, token: r.token, after: 0 }; }
      (r.messages || []).forEach(function (m) {
        if (m.id > (state.after || 0)) state.after = m.id;
        if (m.role === 'visitor' && payload.event === 'message') { rendered[m.id] = 1; return; }
        addBubble(m);
      });
      store.set(SKEY, state); setStatus(r.status || status);
    }).catch(function (e) { showErr(e.message); }).then(function () { typing(false); busy = false; sendBtn.disabled = false; schedule(); });
  }

  function poll(all) {
    if (!state.cid) return;
    api('poll?key=' + KEY + (PREVIEW ? '&preview=1' : '') + '&cid=' + encodeURIComponent(state.cid) + '&token=' + encodeURIComponent(state.token) + '&after=' + (all ? 0 : state.after || 0)).then(function (r) {
      (r.messages || []).forEach(function (m) {
        if (m.id > (state.after || 0)) state.after = m.id;
        if (!rendered[m.id]) { addBubble(m); if (!open && m.role !== 'visitor') { unread++; badge.textContent = unread; badge.style.display = 'flex'; } }
      });
      store.set(SKEY, state); setStatus(r.status);
    }).catch(function (e) { if (/not found/i.test(e.message)) { state = {}; store.set(SKEY, state); } }).then(schedule);
  }

  function schedule() {
    clearTimeout(pollTimer);
    if (!state.cid) return;
    var live = status === 'waiting' || status === 'human';
    var ms = open ? (live ? 3000 : 10000) : (live ? 8000 : 0);
    if (ms) pollTimer = setTimeout(function () { if (!busy) poll(false); else schedule(); }, ms);
  }
})();`;
