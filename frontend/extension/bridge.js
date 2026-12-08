/**
 * Runs on Gradify pages only. It tells Gradify the helper is installed, and keeps the grades
 * Gradify sends so they can be filled into the portal page later. Nothing leaves this browser.
 */
(() => {
  const VERSION = chrome.runtime.getManifest().version;
  const MAX_STUDENTS = 1000;
  document.documentElement.dataset.gradifyHelper = VERSION;

  const text = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '');

  function clean(payload) {
    if (!payload || !Array.isArray(payload.students) || payload.students.length === 0 || payload.students.length > MAX_STUDENTS) return null;
    const students = [];
    for (const s of payload.students) {
      const studentNumber = text(s?.studentNumber, 40).trim();
      if (!studentNumber) continue;
      students.push({ studentNumber, name: text(s.name, 160), value: text(s.value, 20).trim() });
    }
    if (students.length === 0) return null;
    return {
      classLabel: text(payload.classLabel, 200),
      periodLabel: text(payload.periodLabel, 40),
      period: text(payload.period, 20),
      valueLabel: text(payload.valueLabel, 60),
      sentAt: new Date().toISOString(),
      students,
    };
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const message = event.data;
    if (!message || message.source !== 'gradify' || message.type !== 'GRADIFY_PORTAL_GRADES') return;
    const reply = (ok) => window.postMessage({ source: 'gradify-helper', type: 'GRADIFY_PORTAL_GRADES_RESULT', id: message.id, ok }, window.location.origin);
    const grades = clean(message.payload);
    if (!grades) return reply(false);
    try {
      chrome.storage.local.set({ gradifyGrades: grades }, () => reply(!chrome.runtime.lastError));
    } catch {
      // The helper was updated or removed while this page stayed open.
      reply(false);
    }
  });
})();
