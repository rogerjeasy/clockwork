// The evidence pack's verify.html (F7.4): a supervisor or auditor opens it in
// any browser, picks the unpacked pack, and checks it on their own computer.
// It loads nothing and sends nothing; its whole code is in the file, short
// enough to read. It recomputes what VERIFY.txt describes (every file's digest,
// every event's hash and link), then lets them step through the decision
// timeline and the clocks as they stood after each event (replay.json).
// Every value from the pack is written with textContent, never as HTML.

const STYLE = String.raw`
:root { color-scheme: light dark; --fg: #172b4d; --muted: #505f79; --line: #dfe1e6; --ok: #216e4e; --bad: #ae2e24; --accent: #0c66e4; --card: #ffffff; --bg: #f7f8f9; }
@media (prefers-color-scheme: dark) { :root { --fg: #dee4ea; --muted: #9fadbc; --line: #38414a; --ok: #7ee2b8; --bad: #fd9891; --accent: #579dff; --card: #22272b; --bg: #1d2125; } }
* { box-sizing: border-box; }
body { margin: 0; font: 14px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--fg); background: var(--bg); }
main { max-width: 860px; margin: 0 auto; padding: 24px 16px 48px; }
h1 { font-size: 22px; margin: 0 0 8px; } h2 { font-size: 17px; margin: 28px 0 8px; }
p { margin: 6px 0; } .muted { color: var(--muted); }
.card { background: var(--card); border: 1px solid var(--line); border-radius: 6px; padding: 14px; margin: 12px 0; min-width: 0; overflow-wrap: anywhere; }
#drop { border: 2px dashed var(--line); border-radius: 6px; padding: 18px; text-align: center; }
#drop.over { border-color: var(--accent); }
label { display: inline-block; margin: 6px 12px 6px 0; }
button { font: inherit; min-height: 32px; padding: 4px 12px; border-radius: 4px; border: 1px solid var(--line); background: var(--card); color: var(--fg); cursor: pointer; }
button:disabled { opacity: .5; cursor: default; }
button:focus-visible, input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
ul, ol { padding-left: 20px; } li { margin: 4px 0; }
.ok { color: var(--ok); font-weight: 600; } .bad { color: var(--bad); font-weight: 600; }
code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; overflow-wrap: anywhere; }
.row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
input[type=range] { flex: 1 1 200px; min-width: 0; }
.changed { border-left: 3px solid var(--accent); padding-left: 8px; }
`;

const SCRIPT = String.raw`
'use strict';
// SHA-256 (FIPS 180-4), written out so the check depends on nothing but this file.
var K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
function sha256(bytes) {
  var h = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  var length = bytes.length, total = ((length + 9 + 63) >> 6) << 6;
  var data = new Uint8Array(total); data.set(bytes); data[length] = 0x80;
  var view = new DataView(data.buffer), bits = length * 8;
  view.setUint32(total - 8, Math.floor(bits / 0x100000000)); view.setUint32(total - 4, bits >>> 0);
  var w = new Uint32Array(64);
  for (var offset = 0; offset < total; offset += 64) {
    for (var t = 0; t < 16; t++) w[t] = view.getUint32(offset + t * 4);
    for (t = 16; t < 64; t++) {
      var a0 = w[t - 15], a1 = w[t - 2];
      var s0 = ((a0 >>> 7) | (a0 << 25)) ^ ((a0 >>> 18) | (a0 << 14)) ^ (a0 >>> 3);
      var s1 = ((a1 >>> 17) | (a1 << 15)) ^ ((a1 >>> 19) | (a1 << 13)) ^ (a1 >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
    }
    var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], k = h[7];
    for (t = 0; t < 64; t++) {
      var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      var t1 = (k + S1 + ((e & f) ^ (~e & g)) + K[t] + w[t]) >>> 0;
      var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      var t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      k = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + k) >>> 0;
  }
  return h.map(function (x) { return ('00000000' + x.toString(16)).slice(-8); }).join('');
}

// Canonical JSON, as VERIFY.txt step 2 states it.
function canonical(value) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number' && isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(function (key) {
      return JSON.stringify(key) + ':' + canonical(value[key]);
    }).join(',') + '}';
  }
  throw new TypeError('A value JSON cannot hold');
}

// VERIFY.txt step 2 and 3: each event's hash, its link to the one before, and the count.
function checkChain(log) {
  var prev = log.genesisHash, encoder = new TextEncoder();
  for (var i = 0; i < log.events.length; i++) {
    var event = log.events[i], body = {};
    Object.keys(event).forEach(function (key) { if (key !== 'hash') body[key] = event[key]; });
    if (event.seq !== i + 1) return { ok: false, events: log.events.length, brokenAt: i + 1, reason: 'sequence_gap' };
    if (event.prev_hash !== prev) return { ok: false, events: log.events.length, brokenAt: event.seq, reason: 'broken_link' };
    if (sha256(encoder.encode(canonical(body))) !== event.hash) return { ok: false, events: log.events.length, brokenAt: event.seq, reason: 'hash_mismatch' };
    prev = event.hash;
  }
  return { ok: true, events: log.events.length, head: log.events.length ? prev : null };
}

// VERIFY.txt step 1: every file the manifest lists, by size and digest.
function checkFiles(manifest, files) {
  return manifest.files.map(function (listed) {
    var bytes = files.get(listed.path);
    if (!bytes) {
      var base = listed.path.split('/').pop(), found = [];
      files.forEach(function (b, path) { if (path.split('/').pop() === base) found.push(b); });
      bytes = found.length === 1 ? found[0] : undefined;
    }
    if (!bytes) return { path: listed.path, status: 'missing' };
    var ok = bytes.length === listed.bytes && sha256(bytes) === listed.sha256;
    return { path: listed.path, status: ok ? 'match' : 'differs' };
  });
}

var REASONS = { sequence_gap: 'an event is missing or out of order', broken_link: 'an event does not follow the one before it', hash_mismatch: 'an event was changed after it was recorded' };
var STATES = { needs_decision: 'Needs decision', not_started: 'Not started', running: 'Running', due_soon: 'Due soon', overdue: 'Overdue', paused: 'Paused', target: 'Target', target_passed: 'Target passed', submitted: 'Submitted', amended: 'Amended', not_required: 'Not required' };

function utc(at) { return at ? at.slice(0, 16).replace('T', ' ') + ' UTC' : ''; }
function el(tag, text, cls) { var node = document.createElement(tag); if (text !== undefined) node.textContent = text; if (cls) node.className = cls; return node; }
function mark(ok, text) { var p = el('p'); p.append(el('span', ok ? '✓ ' : '✗ ', ok ? 'ok' : 'bad'), document.createTextNode(text)); return p; }

async function readAll(list) {
  var files = new Map();
  for (var i = 0; i < list.length; i++) {
    var file = list[i], path = file.webkitRelativePath || file.name;
    // A chosen folder adds its own name in front: the manifest's paths start inside it.
    if (file.webkitRelativePath) path = path.split('/').slice(1).join('/');
    files.set(path, new Uint8Array(await file.arrayBuffer()));
  }
  return files;
}

function json(files, path) {
  var bytes = files.get(path);
  return bytes ? JSON.parse(new TextDecoder().decode(bytes)) : null;
}

function showReplay(replay) {
  var section = document.getElementById('replay'); section.hidden = false;
  var body = document.getElementById('replay-body'); body.textContent = '';
  if (!replay || !replay.steps.length) { body.append(el('p', 'This pack holds no replay.', 'muted')); return; }
  var names = new Map(replay.obligations.map(function (o) { return [o.key, o]; }));
  var index = replay.steps.length - 1;
  var row = el('div', undefined, 'row');
  var prev = el('button', 'Previous event'), next = el('button', 'Next event');
  var range = el('input'); range.type = 'range'; range.min = '1'; range.max = String(replay.steps.length);
  range.setAttribute('aria-label', 'Event');
  var label = el('span');
  row.append(prev, range, next, label);
  var view = el('div', undefined, 'card'); view.setAttribute('role', 'status');
  body.append(row, view);
  function render() {
    var step = replay.steps[index], before = replay.steps[index - 1];
    var was = new Map(before ? before.clocks.map(function (c) { return [c.key, c]; }) : []);
    range.value = String(index + 1); prev.disabled = index === 0; next.disabled = index === replay.steps.length - 1;
    label.textContent = 'Event ' + (index + 1) + ' of ' + replay.steps.length;
    view.textContent = '';
    view.append(el('p', step.title, 'ok'), el('p', 'Recorded ' + utc(step.at) + ' · Awareness ' + utc(step.awarenessAt), 'muted'));
    var list = el('ul');
    if (!step.clocks.length) view.append(el('p', 'No clock was running yet.', 'muted'));
    step.clocks.forEach(function (clock) {
      var o = names.get(clock.key) || { title: clock.key, counterpart: '', entity: null };
      var old = was.get(clock.key), changed = !old || old.state !== clock.state || old.dueAt !== clock.dueAt;
      var item = el('li', undefined, changed ? 'changed' : '');
      item.append(el('strong', o.title), document.createTextNode(' — ' + (STATES[clock.state] || clock.state) + (changed ? ' (changed here)' : '')));
      item.append(el('div', [o.entity ? o.entity + ' to ' + o.counterpart : o.counterpart, clock.dueAt ? 'Due ' + utc(clock.dueAt) : 'No deadline yet'].filter(Boolean).join(' · '), 'muted'));
      list.append(item);
    });
    view.append(list);
  }
  prev.onclick = function () { index -= 1; render(); };
  next.onclick = function () { index += 1; render(); };
  range.oninput = function () { index = Number(range.value) - 1; render(); };
  render();
}

function showTimeline(timeline) {
  var section = document.getElementById('timeline'); section.hidden = false;
  var list = document.getElementById('timeline-list'); list.textContent = '';
  (timeline ? timeline.entries : []).forEach(function (entry) {
    var item = el('li');
    item.append(el('strong', utc(entry.at) + ' '), document.createTextNode(entry.title));
    item.append(el('div', 'by ' + entry.by + ' · hash ', 'muted'));
    item.lastChild.append(el('code', entry.hash));
    list.append(item);
  });
}

async function verify(list) {
  var out = document.getElementById('result'); out.textContent = '';
  var files = await readAll(list);
  var manifest = json(files, 'manifest.json'), log = json(files, 'evidence-log.json');
  if (!manifest || !log) { out.append(mark(false, 'Choose the unpacked pack: manifest.json and evidence-log.json are needed.')); return; }
  var card = el('div', undefined, 'card');
  card.append(el('p', 'Incident ' + manifest.issueKey + ', pack generated ' + utc(manifest.generatedAt)));
  var results = checkFiles(manifest, files), good = results.filter(function (r) { return r.status === 'match'; }).length;
  card.append(mark(good === results.length, good + ' of ' + results.length + ' files match the manifest.'));
  var problems = el('ul');
  results.forEach(function (r) { if (r.status !== 'match') problems.append(el('li', r.path + ': ' + (r.status === 'missing' ? 'not chosen or missing' : 'differs from the manifest'), 'bad')); });
  if (problems.children.length) card.append(problems);
  var chain = checkChain(log);
  if (chain.ok) {
    card.append(mark(true, 'Chain intact: all ' + chain.events + ' event hashes recomputed and matched.'));
    var stated = manifest.chain && manifest.chain.headHash;
    card.append(mark(!stated || stated === chain.head, stated && stated !== chain.head ? 'The manifest states another chain head.' : 'Chain head matches the manifest.'));
    var head = el('p', 'Chain head ', 'muted'); head.append(el('code', chain.head || '(empty)'));
    card.append(head, el('p', 'Compare the chain head with the one on every page of evidence-record.pdf and on the incident in Jira: if they match, nothing was changed, removed or reordered since.', 'muted'));
  } else {
    card.append(mark(false, 'Chain broken at event ' + chain.brokenAt + ': ' + REASONS[chain.reason] + '.'));
  }
  out.append(card);
  showTimeline(json(files, 'timeline.json'));
  showReplay(json(files, 'replay.json'));
}

if (typeof document !== 'undefined') {
  document.getElementById('folder').onchange = function (e) { verify(e.target.files); };
  document.getElementById('files').onchange = function (e) { verify(e.target.files); };
  var drop = document.getElementById('drop');
  drop.ondragover = function (e) { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = function () { drop.classList.remove('over'); };
  drop.ondrop = function (e) { e.preventDefault(); drop.classList.remove('over'); verify(e.dataTransfer.files); };
}
`;

/** The page itself; its script also runs alone, which is how its checks are tested. */
export const VERIFY_PAGE_SCRIPT = SCRIPT;

export const VERIFY_PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>Verify a Clockwork evidence pack</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>Verify this evidence pack</h1>
<p>This page checks the pack on your own computer. It loads nothing and sends nothing anywhere, and it needs no Clockwork or Jira account. Its whole code is in this file; VERIFY.txt describes the same checks, to run by hand.</p>
<div class="card">
<p><label>Choose the unpacked pack folder <input type="file" id="folder" webkitdirectory multiple></label></p>
<p><label>or choose all of its files <input type="file" id="files" multiple></label></p>
<div id="drop">or drop the files here</div>
</div>
<section id="result" aria-live="polite"></section>
<section id="replay" hidden>
<h2>Replay</h2>
<p class="muted">The clocks as they stood right after each recorded event, rebuilt by Clockwork's deterministic engine when the pack was made.</p>
<div id="replay-body"></div>
</section>
<section id="timeline" hidden>
<h2>Timeline</h2>
<ol id="timeline-list"></ol>
</section>
</main>
<script>${SCRIPT}</script>
</body>
</html>
`;
