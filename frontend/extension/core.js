/**
 * Finds each student's grade box on whatever page is open and types the grade into it.
 *
 * It knows nothing about a particular portal. It looks for boxes that sit in the same row as a
 * student number it was given, so it works on any table (or list) laid out one student per row.
 * It types, and can find the control for the next page of the list. It never clicks Save or Submit.
 */
(() => {
  /** "2025-25637", "2025 25637" and "202525637" are the same student number. */
  const norm = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const TOKEN = /[A-Za-z0-9]+(?:[-–—_./][A-Za-z0-9]+)*/g;
  const MIN_KEY = 4;
  const TEXT_TYPES = ['text', 'number', 'tel', ''];

  function isBox(el) {
    if (!el || el.disabled || el.readOnly) return false;
    if (el.tagName === 'INPUT') {
      if (!TEXT_TYPES.includes((el.getAttribute('type') || '').toLowerCase())) return false;
    } else if (el.tagName !== 'SELECT') return false;
    return typeof el.checkVisibility === 'function' ? el.checkVisibility() : true;
  }

  function indexStudents(students) {
    const index = new Map();
    for (const s of students) {
      const key = norm(s.studentNumber);
      if (key.length >= MIN_KEY) index.set(key, { ...s, key });
    }
    return index;
  }

  /** The students (of the ones we know) whose number is printed inside this element. */
  function studentsIn(el, index) {
    const found = new Map();
    const look = (raw) => {
      if (!raw) return;
      const whole = index.get(norm(raw));
      if (whole) found.set(whole.key, whole);
      for (const token of raw.match(TOKEN) ?? []) {
        const hit = index.get(norm(token));
        if (hit) found.set(hit.key, hit);
      }
    };
    const walker = el.ownerDocument.createTreeWalker(el, 4 /* text */);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) look(node.nodeValue);
    // Some pages keep the number in a locked or hidden box instead of printing it.
    for (const input of el.querySelectorAll('input')) if (!isBox(input) && !['checkbox', 'radio', 'password', 'file'].includes(input.type)) look(input.value);
    return [...found.values()];
  }

  /** The row a box belongs to: its table row, or the nearest block around it that names one student. */
  function rowOf(box, index) {
    const tr = box.closest('tr, [role="row"]');
    if (tr) return tr;
    let el = box.parentElement;
    for (let depth = 0; el && el !== el.ownerDocument.body && depth < 8; depth += 1, el = el.parentElement) {
      const found = studentsIn(el, index).length;
      if (found === 1) return el;
      if (found > 1) return null;
    }
    return null;
  }

  /** Which column a box is in: its table cell, or its place among the boxes of its row. */
  function slotOf(box, row) {
    const cell = box.closest('td, th, [role="cell"], [role="gridcell"]');
    if (cell && row.contains(cell) && typeof cell.cellIndex === 'number' && cell.cellIndex >= 0) {
      const inCell = [...cell.querySelectorAll('input, select')].filter(isBox);
      return `c${cell.cellIndex}.${inCell.indexOf(box)}`;
    }
    return `i${[...row.querySelectorAll('input, select')].filter(isBox).indexOf(box)}`;
  }

  function headingOf(box, row) {
    const cell = box.closest('td, th');
    const table = row.closest('table');
    let heading = '';
    if (cell && table) {
      const headRow = table.tHead?.rows[table.tHead.rows.length - 1] ?? [...table.rows].find((r) => r.querySelector('th'));
      if (headRow && headRow !== row) heading = headRow.cells[cell.cellIndex]?.textContent ?? '';
    }
    return [heading, box.name, box.id, box.getAttribute('aria-label'), box.getAttribute('placeholder'), box.title].filter(Boolean).join(' ').toLowerCase();
  }

  /** How much a column looks like the one for the grade being filled. */
  function score(words, period) {
    let points = 0;
    if (/grade|rating|mark|score/.test(words)) points += 2;
    const mid = /mid|prelim/.test(words);
    const fin = /final/.test(words);
    if (period === 'midterm') points += (mid ? 3 : 0) - (fin && !mid ? 3 : 0);
    else points += (fin ? 3 : 0) - (mid ? 3 : 0);
    if (/remark|comment|note|search|unit|credit|absen/.test(words)) points -= 4;
    return points;
  }

  const numeric = (s) => (/^\s*-?\d+(\.\d+)?\s*$/.test(s) ? Number(s) : null);
  const same = (a, b) => {
    const x = String(a).trim();
    const y = String(b).trim();
    if (x.toLowerCase() === y.toLowerCase()) return true;
    const nx = numeric(x);
    const ny = numeric(y);
    return nx !== null && ny !== null && nx === ny;
  };

  /**
   * Looks at the page and works out which box belongs to which student.
   * → { rows: [{ row, student, box }], others, slots, slot, needsChoice }
   *   `others` = rows on the page that have a grade box but no student we know.
   */
  function scan(doc, students, options = {}) {
    const index = indexStudents(students);
    const byRow = new Map();
    for (const box of doc.querySelectorAll('input, select')) {
      if (!isBox(box)) continue;
      const row = rowOf(box, index);
      if (!row) continue;
      if (!byRow.has(row)) byRow.set(row, []);
      byRow.get(row).push(box);
    }

    const matched = [];
    const unmatched = [];
    for (const [row, boxes] of byRow) {
      const found = studentsIn(row, index);
      if (found.length === 1) matched.push({ row, student: found[0], boxes });
      else if (found.length === 0) unmatched.push({ row, boxes });
    }

    // Columns that hold a box, and how much each looks like the grade column.
    const slots = new Map();
    for (const { row, boxes } of matched) {
      for (const box of boxes) {
        const slot = slotOf(box, row);
        const points = score(headingOf(box, row), options.period);
        slots.set(slot, Math.max(slots.get(slot) ?? -Infinity, points));
      }
    }
    let slot = options.slot && slots.has(options.slot) ? options.slot : null;
    if (!slot && slots.size === 1) [slot] = slots.keys();
    if (!slot && slots.size > 1) {
      const ranked = [...slots].sort((a, b) => b[1] - a[1]);
      if (ranked[0][1] > 0 && ranked[0][1] > ranked[1][1]) [slot] = ranked[0];
    }

    const pick = (row, boxes) => boxes.find((box) => slotOf(box, row) === slot) ?? null;
    const tables = new Set(matched.map(({ row }) => row.closest('table') ?? row.parentElement));
    return {
      rows: slot ? matched.map(({ row, student, boxes }) => ({ row, student, box: pick(row, boxes) })).filter((r) => r.box) : [],
      others: slot ? unmatched.filter(({ row, boxes }) => tables.has(row.closest('table') ?? row.parentElement) && pick(row, boxes)).length : 0,
      found: matched.length,
      // Who is listed right now, in order: it changes when another page of the list opens.
      listed: matched.map(({ student }) => student.key).join(','),
      slots: slots.size,
      slot,
      needsChoice: matched.length > 0 && !slot,
    };
  }

  /** The column of a box the instructor pointed at, or null when it is not a student's box. */
  function slotForBox(box, students) {
    if (!isBox(box)) return null;
    const index = indexStudents(students);
    const row = rowOf(box, index);
    return row && studentsIn(row, index).length === 1 ? slotOf(box, row) : null;
  }

  const writes = new WeakMap();

  /** Types a value the way a person would, so the page notices it. False when the box cannot take it. */
  function type(box, value) {
    const view = box.ownerDocument.defaultView;
    // A page that keeps rewriting the box must not send us round in circles.
    const before = writes.get(box);
    const count = before && before.value === value ? before.count : 0;
    if (count >= 3) return false;
    let next = value;
    if (box.tagName === 'SELECT') {
      const option = [...box.options].find((o) => !o.disabled && (same(o.value, value) || same(o.textContent, value)));
      if (!option) return false;
      next = option.value;
    } else if ((box.getAttribute('type') || '').toLowerCase() === 'number' && numeric(value) === null) return false;
    const proto = box.tagName === 'SELECT' ? view.HTMLSelectElement.prototype : view.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(box, next);
    if (!same(box.value, next)) return false;
    writes.set(box, { value, count: count + 1 });
    for (const name of ['input', 'keyup', 'change']) box.dispatchEvent(new view.Event(name, { bubbles: true }));
    box.dispatchEvent(new view.Event('blur'));
    box.dispatchEvent(new view.Event('focusout', { bubbles: true }));
    return true;
  }

  const COLORS = { filled: '#1a7f4b', same: '#1a7f4b', kept: '#b7791f', cannot: '#c0392b', nograde: '#b7791f' };
  function mark(box, status) {
    if (box.dataset.gradifyFill === undefined) box.dataset.gradifyOutline = box.style.outline;
    box.dataset.gradifyFill = status;
    box.style.outline = `2px solid ${COLORS[status]}`;
    box.style.outlineOffset = '1px';
  }
  function unmarkAll(doc) {
    for (const box of doc.querySelectorAll('[data-gradify-fill]')) {
      box.style.outline = box.dataset.gradifyOutline ?? '';
      box.style.outlineOffset = '';
      delete box.dataset.gradifyFill;
      delete box.dataset.gradifyOutline;
    }
  }

  /**
   * Fills the boxes found by scan(). Each result is one of:
   *   filled  - typed now            same   - the box already had this grade
   *   kept    - the box has a different grade and was left alone (unless options.replace)
   *   nograde - Gradify has no grade for this student       cannot - the box does not accept it
   */
  function fill(doc, students, options = {}) {
    const found = scan(doc, students, options);
    const results = [];
    for (const { student, box } of found.rows) {
      let status;
      // A list still on its first choice has not been answered yet.
      const current = box.tagName === 'SELECT' && box.selectedIndex <= 0 ? '' : box.value.trim();
      if (!student.value) status = 'nograde';
      else if (same(box.value, student.value)) status = 'same';
      else if (current && !options.replace) status = 'kept';
      else status = type(box, student.value) ? 'filled' : 'cannot';
      mark(box, status);
      results.push({ student, status, box });
    }
    return { ...found, results };
  }

  const NEXT_WORDS = /^(next|next page|go to next page|›|»|>|>>|→|next\s*[›»>→])$/i;
  const classOf = (el) => (typeof el.className === 'string' ? el.className : el.getAttribute('class') ?? '');
  const hasWord = (el, word) => new RegExp(`(^|[\\s_-])${word}([\\s_-]|$)`, 'i').test(classOf(el));
  const isOff = (el) =>
    el.disabled || el.getAttribute('aria-disabled') === 'true' || hasWord(el, 'disabled') || (el.parentElement?.tagName === 'LI' && hasWord(el.parentElement, 'disabled'));
  const words = (el) => [el.getAttribute('aria-label'), el.getAttribute('title'), el.textContent].filter(Boolean).map((t) => t.trim());

  /**
   * The control that opens the next page of the list, or null on the last page (or when the list
   * has no pages). `near` is a row of the list: with several page bars, the closest one is used.
   * → { el, leavesPage }   leavesPage = clicking loads a different page instead of changing the list
   */
  function findNext(doc, near) {
    const controls = [...doc.querySelectorAll('a, button, [role="button"], [role="link"]')].filter((el) => {
      if (el.closest('#gradify-helper-panel')) return false;
      if (typeof el.checkVisibility === 'function' && !el.checkVisibility()) return false;
      // Never press something that would send a form.
      if (el.tagName === 'BUTTON' && el.form && (el.getAttribute('type') || 'submit').toLowerCase() === 'submit') return false;
      return true;
    });
    const found = [];
    for (const el of controls) {
      const named = el.getAttribute('rel') === 'next' || words(el).some((t) => NEXT_WORDS.test(t)) || hasWord(el, 'next') || (el.parentElement?.tagName === 'LI' && hasWord(el.parentElement, 'next'));
      if (named && !words(el).some((t) => /last/i.test(t))) found.push(el);
    }
    // A bar of page numbers without a "next": the number after the current one.
    for (const current of doc.querySelectorAll('[aria-current="page"], [aria-current="true"], .active, .current, .selected')) {
      const number = /^\d+$/.test(current.textContent.trim()) ? Number(current.textContent.trim()) : null;
      const bar = number === null ? null : current.closest('ul, ol, nav') ?? current.parentElement;
      if (!bar) continue;
      const after = controls.find((el) => bar.contains(el) && el.textContent.trim() === String(number + 1));
      if (after) found.push(after);
    }
    if (found.length === 0) return null;
    const depth = (el) => {
      let n = 0;
      for (let a = el; a; a = a.parentElement) n += 1;
      return n;
    };
    // How deep the smallest block holding both the control and the list is: deeper = closer.
    const closeness = (el) => {
      if (!near) return 0;
      let a = el;
      while (a && !a.contains(near)) a = a.parentElement;
      return a ? depth(a) : 0;
    };
    const el = found.sort((a, b) => closeness(b) - closeness(a))[0];
    if (isOff(el)) return null;
    const href = el.tagName === 'A' ? (el.getAttribute('href') ?? '').trim() : '';
    let leavesPage = false;
    if (href && !href.startsWith('#') && !/^javascript:/i.test(href)) {
      const view = doc.defaultView;
      const to = new view.URL(href, view.location.href);
      leavesPage = to.origin + to.pathname + to.search !== view.location.origin + view.location.pathname + view.location.search;
    }
    return { el, leavesPage };
  }

  globalThis.GradifyFill = { norm, scan, fill, slotForBox, unmarkAll, findNext };
})();
