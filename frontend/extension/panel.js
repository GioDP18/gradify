/**
 * The small box shown on the portal page: it fills the grades, says what happened, and fills
 * the other pages of the list by opening each one in turn. It never saves or submits.
 */
(() => {
  if (window.__gradifyHelperPanel) {
    window.__gradifyHelperPanel.restart();
    return;
  }
  const Fill = globalThis.GradifyFill;
  const isTop = window.top === window;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  const state = { grades: null, slot: null, replace: false, choosing: false, last: null, done: new Map(), closed: false, walking: false, stop: false, note: null };
  let host = null;
  let body = null;
  let observer = null;
  let timer = null;

  const CSS = `
    :host { all: initial; }
    .box { position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; width: 340px; max-width: calc(100vw - 32px); max-height: calc(100vh - 32px);
      overflow: auto; background: #fff; color: #1f2933; border: 1px solid #d5dbe1; border-radius: 12px; box-shadow: 0 12px 32px rgba(15, 23, 42, .22);
      font: 14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
    .head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 14px; background: #7a1212; color: #fff; border-radius: 11px 11px 0 0; }
    .head strong { font-size: 14px; }
    .head button { background: transparent; border: 0; color: #fff; font-size: 18px; line-height: 1; cursor: pointer; padding: 2px 6px; border-radius: 6px; }
    .head button:hover, .head button:focus-visible { background: rgba(255, 255, 255, .2); outline: none; }
    .main { padding: 12px 14px 14px; }
    p { margin: 0 0 8px; }
    .muted { color: #5b6672; font-size: 13px; }
    .big { font-size: 15px; font-weight: 600; }
    .warn { background: #fff7e6; border: 1px solid #f1d08a; border-radius: 8px; padding: 8px 10px; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
    .actions button { font: inherit; font-size: 13px; padding: 6px 10px; border-radius: 8px; border: 1px solid #c3cad2; background: #fff; color: #1f2933; cursor: pointer; }
    .actions button.primary { background: #7a1212; border-color: #7a1212; color: #fff; }
    .actions button:focus-visible { outline: 2px solid #1d4ed8; outline-offset: 2px; }
    details { margin: 8px 0; font-size: 13px; }
    summary { cursor: pointer; font-weight: 600; }
    ul { margin: 6px 0 0; padding-left: 18px; }
    li { margin-bottom: 2px; }
    .key { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 12px; color: #5b6672; margin-top: 8px; }
    .dot { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 4px; vertical-align: -1px; }
  `;

  function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key === 'class') node.className = value;
      else if (key === 'onClick') node.addEventListener('click', value);
      else if (key === 'text') node.textContent = value;
      else node.setAttribute(key, value);
    }
    for (const child of [].concat(children)) if (child) node.append(child);
    return node;
  }

  function mount() {
    if (host) return;
    host = document.createElement('div');
    host.id = 'gradify-helper-panel';
    const root = host.attachShadow({ mode: 'open' });
    root.append(el('style', { text: CSS }));
    body = el('div', { class: 'main', role: 'status' });
    root.append(el('div', { class: 'box', role: 'region', 'aria-label': 'Gradify Portal Helper' }, [
      el('div', { class: 'head' }, [el('strong', { text: 'Gradify Portal Helper' }), el('button', { type: 'button', 'aria-label': 'Close the helper', title: 'Close', text: '×', onClick: close })]),
      body,
    ]));
    document.documentElement.append(host);
  }

  function close() {
    state.closed = true;
    observer?.disconnect();
    clearTimeout(timer);
    document.removeEventListener('focusin', onPick, true);
    Fill.unmarkAll(document);
    host?.remove();
    host = null;
    window.__gradifyHelperPanel = null;
  }

  const REASONS = {
    unseen: 'Not on a page filled so far',
    nograde: 'No grade in Gradify yet',
    kept: 'The box already has a different grade',
    cannot: 'The box does not accept this grade',
  };

  function render() {
    const { grades, last } = state;
    const show = isTop || (last && last.found > 0);
    if (!show) {
      host?.remove();
      host = null;
      return;
    }
    mount();
    const parts = [];
    const actions = [];

    if (!grades) {
      parts.push(el('p', { class: 'big', text: 'No grades to fill yet' }));
      parts.push(el('p', { text: 'Open the Grading page in Gradify, choose “Fill in the portal”, and send the grades to this helper first.' }));
    } else {
      parts.push(el('p', { class: 'muted', text: `${grades.classLabel} · ${grades.periodLabel} · ${grades.valueLabel}` }));
      if (state.choosing || last.needsChoice) {
        parts.push(el('p', { class: 'big', text: 'Which box is for this grade?' }));
        parts.push(el('p', { text: 'Each student has more than one box on this page. Click the box where one student’s grade should go, and the helper will use that column for everyone.' }));
        if (state.choosing && !last.needsChoice) actions.push(el('button', { type: 'button', text: 'Cancel', onClick: () => { state.choosing = false; run(); } }));
      } else if (last.found === 0) {
        parts.push(el('p', { class: 'big', text: 'No student of this class was found here' }));
        parts.push(el('p', {
          text: document.querySelector('iframe, frame')
            ? 'Open the page that lists the students with a box for each grade. If the list is shown inside this page, look for a second helper box there.'
            : 'Open the page that lists the students with a box for each grade. The helper matches them by student number.',
        }));
        actions.push(el('button', { type: 'button', class: 'primary', text: 'Try again', onClick: run }));
      } else {
        const count = (status) => last.results.filter((r) => r.status === status).length;
        // Boxes that now hold the right grade, whether typed just now or on an earlier look.
        const right = count('filled') + count('same');
        const kept = count('kept');
        parts.push(el('p', { class: 'big', text: right ? `${plural(right, 'grade')} filled on this page` : 'Nothing was filled on this page' }));
        const total = grades.students.length;
        const done = [...state.done.values()].filter((s) => s === 'filled' || s === 'same').length;
        parts.push(el('p', { text: `${done} of ${plural(total, 'student')} done so far.` }));
        if (kept) parts.push(el('p', { class: 'warn', text: `${plural(kept, 'box')} already ${kept === 1 ? 'has' : 'have'} a different grade and ${kept === 1 ? 'was' : 'were'} left as ${kept === 1 ? 'it is' : 'they are'}.` }));
        if (last.others) parts.push(el('p', { class: 'warn', text: `${plural(last.others, 'student')} on this page ${last.others === 1 ? 'is' : 'are'} not in the Gradify class, so ${last.others === 1 ? 'that box was' : 'those boxes were'} not touched.` }));

        const left = grades.students.filter((s) => !['filled', 'same'].includes(state.done.get(Fill.norm(s.studentNumber))));
        if (left.length) {
          parts.push(el('details', {}, [
            el('summary', { text: `Not filled yet (${left.length})` }),
            el('ul', {}, left.map((s) => el('li', { text: `${s.studentNumber} ${s.name}: ${REASONS[state.done.get(Fill.norm(s.studentNumber)) ?? 'unseen']}` }))),
          ]));
        } else {
          parts.push(el('p', { class: 'big', text: 'Every student in the class is filled.' }));
        }
        if (state.walking) parts.push(el('p', { class: 'warn', text: 'Going through the other pages of the list…' }));
        else if (state.note) parts.push(el('p', { class: state.note === 'end' ? 'muted' : 'warn', text: NOTES[state.note] }));
        if (!state.walking) parts.push(el('p', { class: 'muted', text: 'Check the grades on every page, then save or submit on the portal yourself.' }));
        parts.push(el('div', { class: 'key' }, [
          el('span', {}, [el('span', { class: 'dot', style: 'background:#1a7f4b' }), 'Filled']),
          el('span', {}, [el('span', { class: 'dot', style: 'background:#b7791f' }), 'Left as it is']),
          el('span', {}, [el('span', { class: 'dot', style: 'background:#c0392b' }), 'Could not fill']),
        ]));

        if (state.walking) actions.push(el('button', { type: 'button', class: 'primary', text: 'Stop', onClick: () => { state.stop = true; } }));
        else {
          if (state.note === 'stopped') actions.push(el('button', { type: 'button', class: 'primary', text: 'Continue with the other pages', onClick: walk }));
          actions.push(el('button', { type: 'button', class: state.note === 'stopped' ? '' : 'primary', text: 'Fill this page again', onClick: run }));
        }
        if (kept && !state.walking) actions.push(el('button', { type: 'button', text: `Replace ${plural(kept, 'different grade')}`, onClick: () => { state.replace = true; run(); state.replace = false; } }));
        if (last.slots > 1 && !state.walking) actions.push(el('button', { type: 'button', text: 'Use a different column', onClick: () => { state.choosing = true; render(); } }));
      }
    }
    actions.push(el('button', { type: 'button', text: 'Close', onClick: close }));
    body.replaceChildren(...parts, el('div', { class: 'actions' }, actions));
  }

  function onPick(event) {
    if (!state.grades || !(state.choosing || state.last?.needsChoice)) return;
    const slot = Fill.slotForBox(event.target, state.grades.students);
    if (!slot) return;
    state.slot = slot;
    state.choosing = false;
    run();
    walk();
  }

  function run() {
    if (state.closed) return;
    if (state.grades) {
      state.last = Fill.fill(document, state.grades.students, { period: state.grades.period, slot: state.slot, replace: state.replace });
      for (const r of state.last.results) {
        const before = state.done.get(r.student.key);
        // A student already filled on an earlier look stays filled.
        if (!(before === 'filled' && r.status === 'same')) state.done.set(r.student.key, r.status);
      }
      if (state.last.slot) state.slot = state.last.slot;
    }
    render();
  }

  const NOTES = {
    end: 'Every page of the list was gone through.',
    stopped: 'Stopped before the last page.',
    separate: 'This list opens each page as a new page, so the helper stops here. Save this page, open the next one, and click the helper’s icon again.',
    stuck: 'The next page did not open. Open it yourself and the helper will fill it.',
  };
  const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
  const listed = () => Fill.scan(document, state.grades.students, { period: state.grades.period, slot: state.slot }).listed;

  /** Fills the rest of the list: opens each next page in turn, the way you would, and fills it. */
  async function walk() {
    if (state.walking || !state.grades) return;
    state.walking = true;
    state.stop = false;
    state.note = null;
    const seen = new Set();
    try {
      for (let pages = 0; pages < 300; pages += 1) {
        const { last } = state;
        if (state.closed || !last || last.found === 0 || last.needsChoice) break;
        if (state.stop) { state.note = 'stopped'; break; }
        const before = listed();
        seen.add(before);
        const next = Fill.findNext(document, last.rows[0]?.row);
        if (!next) { state.note = pages > 0 ? 'end' : null; break; }
        if (next.leavesPage) { state.note = 'separate'; break; }
        render();
        next.el.click();
        let opened = false;
        for (let waited = 0; waited < 8000 && !opened; waited += 200) {
          await sleep(200);
          const now = listed();
          opened = Boolean(now) && now !== before;
        }
        if (state.closed) break;
        if (!opened) { state.note = 'stuck'; break; }
        await sleep(250); // let the page finish drawing the rows
        run();
        if (seen.has(listed())) { state.note = 'end'; break; }
      }
    } finally {
      state.walking = false;
      if (!state.closed) render();
    }
  }

  function watch() {
    observer = new MutationObserver((changes) => {
      // Our own box being added or removed is not a change of the list.
      const ours = (c) => [...c.addedNodes, ...c.removedNodes].every((n) => n.id === 'gradify-helper-panel');
      if (changes.every(ours)) return;
      clearTimeout(timer);
      timer = setTimeout(() => { if (!state.choosing && !state.walking) run(); }, 400);
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    document.addEventListener('focusin', onPick, true);
  }

  function start() {
    chrome.storage.local.get('gradifyGrades', (stored) => {
      state.grades = stored?.gradifyGrades ?? null;
      state.done = new Map();
      state.slot = null;
      state.note = null;
      run();
      walk();
    });
  }

  window.__gradifyHelperPanel = { restart: start };
  watch();
  start();
})();
