const summary = document.getElementById('summary');
const fillButton = document.getElementById('fill');
const forgetButton = document.getElementById('forget');
const problem = document.getElementById('problem');

function line(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function show(grades) {
  summary.replaceChildren();
  fillButton.hidden = !grades;
  forgetButton.hidden = !grades;
  if (!grades) {
    summary.append(
      line('p', 'No grades have been sent yet.'),
      line('p', 'In Gradify, open Grading, choose “Fill in the portal”, and send the grades here. Then come back to the portal page and open this helper again.', 'muted'),
    );
    return;
  }
  const withGrade = grades.students.filter((s) => s.value).length;
  const card = line('div', '', 'card');
  card.append(
    line('strong', grades.classLabel),
    line('span', `${grades.periodLabel} · ${grades.valueLabel}`),
    line('div', `${withGrade} of ${grades.students.length} students have a grade to fill · sent ${new Date(grades.sentAt).toLocaleString()}`, 'muted'),
  );
  summary.append(card, line('p', 'Open the portal page that lists the students with a box for each grade, then:', 'muted'));
}

chrome.storage.local.get('gradifyGrades', (stored) => show(stored?.gradifyGrades ?? null));

fillButton.addEventListener('click', async () => {
  problem.hidden = true;
  fillButton.disabled = true;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['core.js', 'panel.js'] });
    window.close();
  } catch {
    problem.textContent = 'The helper cannot work on this page. Open the portal page with the list of students and try again. For a page saved on this computer, turn on “Allow access to file URLs” for the helper in the browser’s Extensions page.';
    problem.hidden = false;
    fillButton.disabled = false;
  }
});

forgetButton.addEventListener('click', () => {
  chrome.storage.local.remove('gradifyGrades', () => show(null));
});
