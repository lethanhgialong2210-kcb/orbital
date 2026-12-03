const $ = s => document.querySelector(s);
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const icons = () => lucide.createIcons();
const SOLIDS = ['#8B5CF6','#6366F1','#38BDF8','#0f766e','#be185d','#b45309','#334155','#4c1d95','#1e3a8a','#14532d'];
const GRADS = ['linear-gradient(135deg,#8B5CF6,#6366F1)','linear-gradient(135deg,#6366F1,#38BDF8)','linear-gradient(135deg,#ec4899,#8B5CF6)',
  'linear-gradient(135deg,#10b981,#38BDF8)','linear-gradient(135deg,#f59e0b,#ef4444)','linear-gradient(135deg,#0f172a,#6366F1)','linear-gradient(135deg,#a78bfa,#f472b6)',
  'linear-gradient(135deg,#34d399,#059669)','linear-gradient(135deg,#38BDF8,#1e3a8a)','linear-gradient(135deg,#f472b6,#fb923c)'];
const EMOJI = ['❤️','😂','🔥','👍','🎉','✨'];
const MAX_IMG = 2 * 1024 * 1024, TYPES = ['image/png','image/jpeg','image/webp'];
let me, profile, convs = [], cur = null, msgChan = null, presChan = null, online = new Set(), signup = false;
let bg = safeParse(localStorage.getItem('orbital_bg')) || { type: 'gradient', value: GRADS[0] };

function safeParse(s) { try { return JSON.parse(s); } catch { return null; } }
const initials = p => (p?.display_name || p?.username || '?').slice(0, 1).toUpperCase();
const fmt = d => new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/* ---------- AUTH ---------- */
$('#aSwap').onclick = () => { signup = !signup; $('#aUser').hidden = !signup; $('#aGo').textContent = signup ? 'Create account' : 'Log in';
  $('#aSwap').textContent = signup ? 'Have an account? Log in' : 'New here? Create an account'; $('#aErr').textContent = ''; };
$('#authForm').onsubmit = async e => {
  e.preventDefault(); const err = $('#aErr'); err.textContent = '';
  const email = $('#aEmail').value.trim(), password = $('#aPass').value, username = $('#aUser').value.trim().toLowerCase();
  if (password.length < 8) return err.textContent = 'Password needs at least 8 characters.';
  if (signup && !/^[a-z0-9_]{3,20}$/.test(username)) return err.textContent = 'Username: 3-20 chars, a-z 0-9 _';
  const { data, error } = signup ? await sb.auth.signUp({ email, password, options: { data: { username } } })
                                 : await sb.auth.signInWithPassword({ email, password });
  if (error) err.textContent = error.message;
  else if (signup && !data.session) err.textContent = 'Check your email to confirm, then log in.';
};
$('#logout').onclick = () => sb.auth.signOut();
sb.auth.onAuthStateChange((_ev, session) => { session ? start(session.user) : stop(); });

async function start(user) {
  if (me?.id === user.id) return;
  me = user; $('#auth').hidden = true; $('#app').hidden = false;
  const { data } = await sb.from('profiles').select('*').eq('id', me.id).single(); profile = data;
  await loadConvs(); trackPresence(); renderBgUI(); icons();
}
function stop() {
  me = null; cur = null; leaveChat(); if (presChan) sb.removeChannel(presChan); presChan = null;
  $('#app').hidden = true; $('#auth').hidden = false; $('#room').hidden = true; $('#empty').hidden = false;
}

/* ---------- PRESENCE ---------- */
function trackPresence() {
  presChan = sb.channel('presence:orbital', { config: { presence: { key: me.id } } });
  presChan.on('presence', { event: 'sync' }, () => { online = new Set(Object.keys(presChan.presenceState())); renderList(); updateHeader(); })
    .subscribe(s => { if (s === 'SUBSCRIBED') presChan.track({ at: Date.now() }); });
}

/* ---------- CONVERSATIONS ---------- */
async function loadConvs() {
  const { data: mem, error } = await sb.from('conversation_members').select('conversation_id,user_id,profiles(id,username,display_name,avatar_url)');
  if (error) return console.error(error);
  const byConv = {};
  mem.forEach(m => { if (m.user_id !== me.id) byConv[m.conversation_id] = { id: m.conversation_id, other: m.profiles, last: null }; });
  convs = Object.values(byConv);
  if (convs.length) {
    const { data: ms } = await sb.from('messages').select('conversation_id,content,created_at').in('conversation_id', convs.map(c => c.id))
      .order('created_at', { ascending: false }).limit(200);
    (ms || []).forEach(m => { const c = byConv[m.conversation_id]; if (c && !c.last) c.last = m; });
  }
  convs.sort((a, b) => new Date(b.last?.created_at || 0) - new Date(a.last?.created_at || 0)); renderList();
}
function avatar(p, extra = '') {
  const a = el('div', 'av ' + (online.has(p?.id) ? 'on ' : '') + extra, p?.avatar_url ? '' : initials(p));
  if (p?.avatar_url) a.style.backgroundImage = `url("${encodeURI(p.avatar_url)}")`; return a;
}
function renderList(found) {
  const box = $('#list'); box.replaceChildren();
  const q = $('#search').value.trim().toLowerCase().replace(/^@/, '');
  convs.filter(c => !q || c.other.username.includes(q) || (c.other.display_name || '').toLowerCase().includes(q)).forEach(c => {
    const r = el('div', 'row' + (cur?.id === c.id ? ' sel' : '')); r.append(avatar(c.other));
    const m = el('div', 'meta'); m.append(el('b', '', c.other.display_name || c.other.username), el('div', 'muted sm', c.last?.content || 'No messages yet'));
    r.append(m, el('span', 'muted sm', c.last ? fmt(c.last.created_at) : '')); r.onclick = () => openConv(c); box.append(r);
  });
  (found || []).forEach(p => { const r = el('div', 'row'); r.append(avatar(p), el('div', 'meta', '')); r.querySelector('.meta').append(el('b', '', '@' + p.username), el('div', 'muted sm', 'Start conversation'));
    r.onclick = async () => { const { data, error } = await sb.rpc('open_direct', { other: p.id }); if (error) return alert('Could not open conversation.');
      $('#search').value = ''; await loadConvs(); openConv(convs.find(c => c.id === data)); }; box.append(r); });
}
let st;
$('#search').oninput = () => { clearTimeout(st); st = setTimeout(async () => {
  const q = $('#search').value.trim().toLowerCase().replace(/^@/, '').replace(/[^a-z0-9_]/g, '');
  if (q.length < 2) return renderList();
  const { data } = await sb.from('profiles').select('id,username,display_name,avatar_url').ilike('username', q + '%').neq('id', me.id).limit(8);
  renderList((data || []).filter(p => !convs.some(c => c.other.id === p.id)));
}, 250); };

/* ---------- CHAT ---------- */
function leaveChat() { if (msgChan) { sb.removeChannel(msgChan); msgChan = null; } }
function updateHeader() { if (!cur) return; $('#hAv').replaceWith(Object.assign(avatar(cur.other), { id: 'hAv' }));
  $('#hName').textContent = cur.other.display_name || cur.other.username; $('#hSt').textContent = online.has(cur.other.id) ? 'Online' : 'Offline'; }
async function openConv(c) {
  leaveChat(); cur = c; $('#empty').hidden = true; $('#room').hidden = false; $('#app').classList.add('chatting'); renderList(); updateHeader(); renderProfile();
  const box = $('#msgs'); box.replaceChildren();
  const { data } = await sb.from('messages').select('*').eq('conversation_id', c.id).order('created_at', { ascending: false }).limit(50);
  (data || []).reverse().forEach(addMsg); box.scrollTop = box.scrollHeight;
  msgChan = sb.channel('conv:' + c.id)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${c.id}` }, p => { addMsg(p.new); c.last = p.new; renderList(); })
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, p => document.querySelector(`[data-id="${p.old.id}"]`)?.remove())
    .on('broadcast', { event: 'reaction' }, ({ payload }) => playReaction(payload.emoji, payload.x * innerWidth, payload.y * innerHeight))
    .subscribe();
}
$('#back').onclick = () => { $('#app').classList.remove('chatting'); };

function bubbleStyle(node, type, value) {            // whitelist-only: never trust stored CSS
  if (type === 'solid' && SOLIDS.includes(value)) node.style.background = value;
  else if (type === 'gradient' && GRADS.includes(value)) node.style.background = value;
  else if (type === 'image') { const i = safeParse(value); const base = SUPABASE_URL + '/storage/v1/object/public/message-backgrounds/';
    if (i && typeof i.u === 'string' && i.u.startsWith(base) && !/["')\\\s]/.test(i.u)) { const d = Math.min(.8, Math.max(0, +i.d || 0));
      node.style.backgroundImage = `linear-gradient(rgba(0,0,0,${d}),rgba(0,0,0,${d})),url("${i.u}")`; node.style.backgroundPosition = `center ${Math.min(100, Math.max(0, +i.y || 50))}%`; } }
}
function addMsg(m) {
  const box = $('#msgs'); if (box.querySelector(`[data-id="${m.id}"]`)) return;
  const mine = m.sender_id === me.id, b = el('div', 'bubble ' + (mine ? 'out' : 'in')); b.dataset.id = m.id;
  if (mine) bubbleStyle(b, m.background_type, m.background_value);
  b.append(document.createTextNode(m.content), el('time', '', fmt(m.created_at)));
  const near = box.scrollHeight - box.scrollTop - box.clientHeight < 120; box.append(b); if (near || mine) box.scrollTop = box.scrollHeight;
}
async function sendMsg() {
  const t = $('#text'), content = t.value.trim(); if (!content || !cur) return; t.value = '';
  const { error } = await sb.from('messages').insert({ conversation_id: cur.id, sender_id: me.id, content, background_type: bg.type, background_value: bg.value });
  if (error) { t.value = content; alert('Message failed to send.'); }
}
$('#send').onclick = sendMsg; $('#text').onkeydown = e => { if (e.key === 'Enter') sendMsg(); };

/* ---------- DRAWER + NAV ---------- */
$('#openDrawer').onclick = () => $('#drawer').classList.add('open'); $('#closeDrawer').onclick = () => $('#drawer').classList.remove('open');
function renderProfile() { const p = $('#prof'); p.replaceChildren(avatar(cur.other), el('b', '', cur.other.display_name || cur.other.username), el('div', 'muted sm', '@' + cur.other.username)); }
document.querySelectorAll('.nav[data-v]').forEach(b => b.onclick = () => {
  document.querySelectorAll('.nav').forEach(n => n.classList.remove('on')); b.classList.add('on');
  $('#pTitle').textContent = b.dataset.tip; if (b.dataset.v === 'find') $('#search').focus(); if (b.dataset.v === 'set') $('#drawer').classList.add('open'); });

/* ---------- BUBBLE CUSTOMIZATION ---------- */
function saveBg() { localStorage.setItem('orbital_bg', JSON.stringify(bg)); renderBgUI(); }
function renderBgUI() {
  const tabs = $('#bgTabs'); tabs.replaceChildren();
  ['solid', 'gradient', 'image'].forEach(t => { const b = el('button', bg.type === t ? 'on' : '', t[0].toUpperCase() + t.slice(1));
    b.onclick = () => { bg = { type: t, value: t === 'solid' ? SOLIDS[0] : t === 'gradient' ? GRADS[0] : '' }; saveBg(); }; tabs.append(b); });
  const o = $('#bgOpts'); o.replaceChildren(); $('#imgCtl').hidden = bg.type !== 'image';
  if (bg.type !== 'image') (bg.type === 'solid' ? SOLIDS : GRADS).forEach(v => { const s = el('button', 'sw' + (bg.value === v ? ' on' : '')); s.style.background = v;
    s.setAttribute('aria-label', 'Background option'); s.onclick = () => { bg.value = v; saveBg(); }; o.append(s); });
  const pv = $('#preview'); pv.removeAttribute('style'); bubbleStyle(pv, bg.type, bg.value);
}
$('#bgFile').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  if (!TYPES.includes(f.type)) return alert('Use PNG, JPEG or WebP.'); if (f.size > MAX_IMG) return alert('Image must be under 2 MB.');
  const path = `${me.id}/${crypto.randomUUID()}.${f.type.split('/')[1].replace('jpeg', 'jpg')}`;       // uploaded once, reused by every message
  const { error } = await sb.storage.from('message-backgrounds').upload(path, f, { contentType: f.type });
  if (error) return alert('Upload failed.');
  const u = sb.storage.from('message-backgrounds').getPublicUrl(path).data.publicUrl;
  bg = { type: 'image', value: JSON.stringify({ u, y: +$('#bgPos').value, d: +$('#bgDim').value / 100 }) }; saveBg();
};
['#bgPos', '#bgDim'].forEach(s => $(s).oninput = () => { const i = safeParse(bg.value); if (bg.type !== 'image' || !i) return;
  i.y = +$('#bgPos').value; i.d = +$('#bgDim').value / 100; bg.value = JSON.stringify(i); saveBg(); });

/* ---------- ORBITAL REACTIONS ---------- */
const picker = $('#emojis'); EMOJI.forEach(e => { const b = el('button', '', e); b.onclick = ev => sendReaction(e, ev.clientX, ev.clientY); picker.append(b); });
$('#emojiBtn').onclick = () => picker.classList.toggle('open');
function sendReaction(emoji, x, y) {
  playReaction(emoji, x, y);                                          // only the event is sent, never frames
  msgChan?.send({ type: 'broadcast', event: 'reaction', payload: { emoji, x: x / innerWidth, y: y / innerHeight } });
}
let live = 0;
function playReaction(emoji, x, y) {   // elliptical orbit: tilted+squashed wrapper, counter-scaled emoji
  if (!EMOJI.includes(emoji) || live > 30) return; live++;
  const A = el('div', 'react'), B = el('div', 'orb'), C = el('span', '', emoji);
  const d = 1.9 + Math.random() * .9, s = Math.random() * 360, t = Math.random() * 180, e = .4 + Math.random() * .35;
  A.style.cssText = `left:${x - 17}px;top:${y - 17}px;transform:rotate(${t}deg) scaleY(${e})`;
  B.style.cssText = `--d:${d}s;--a0:${s}deg;--a1:${s + 150 + Math.random() * 120}deg;--r:${Math.max(innerWidth, innerHeight) * (.28 + Math.random() * .25)}px`;
  C.style.cssText = `display:block;transform:scaleY(${1 / e}) rotate(${-t}deg)`;
  B.onanimationend = () => { A.remove(); live--; }; B.append(C); A.append(B); $('#fx').append(A);
}
/* Background orbits turn only in response to interaction */
let spin = 0;
const spinOrbits = n => { spin += n; $('#orbits').style.setProperty('--spin', spin); };
document.addEventListener('click', e => { if (e.target.closest('.row,.nav,.sw,#send,#emojis button,#openDrawer')) spinOrbits(16); });
$('#text').addEventListener('keydown', e => { if (e.key === 'Enter') spinOrbits(10); });
icons();
