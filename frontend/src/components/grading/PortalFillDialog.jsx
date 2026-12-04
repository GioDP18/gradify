import { useEffect, useId, useMemo, useState } from 'react';
import { CircleCheck, Download, Send, TriangleAlert } from 'lucide-react';
import Modal from '../common/Modal';
import Segmented from '../common/Segmented';
import ActionButton from '../common/ActionButton';
import { HELPER_DOWNLOAD, VALUE_KINDS, buildPortalGrades, helperInstalled, sendToHelper } from '../../utils/portalFill';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Hands the grades on the sheet to the Gradify Portal Helper (a browser add-on), which types
 * them into the university portal's grade boxes, matching students by student number.
 * A web page cannot type into another site, which is why the helper is needed.
 */
export default function PortalFillDialog({ open, onClose, rows, classLabel, period, periodLabel }) {
  const marksId = useId();
  const [kind, setKind] = useState('grade');
  const [withMarks, setWithMarks] = useState(true);
  const [installed, setInstalled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(null);
  const [problem, setProblem] = useState(false);

  // A fresh start each time the dialog opens.
  useEffect(() => {
    if (!open) return;
    setInstalled(helperInstalled());
    setSent(null);
    setProblem(false);
  }, [open]);

  const grades = useMemo(() => buildPortalGrades({ rows, kind, withMarks, classLabel, period, periodLabel }), [rows, kind, withMarks, classLabel, period, periodLabel]);
  const ready = grades.students.filter((s) => s.value).length;
  const empty = grades.students.length - ready;
  const pending = rows.filter((r) => !r.current).length;
  const marked = rows.filter((r) => r.current && ['INCOMPLETE', 'DROPPED'].includes(r.completionStatus)).length;

  const send = async () => {
    setBusy(true);
    setProblem(false);
    const ok = await sendToHelper(grades);
    setBusy(false);
    if (ok) setSent({ ready, total: grades.students.length });
    else setProblem(true);
  };

  return (
    <Modal open={open} title="Fill in the portal" onClose={onClose} closeDisabled={busy}
      footer={<button type="button" className="btn btn-primary" onClick={onClose} disabled={busy}>{sent ? 'Done' : 'Cancel'}</button>}>
      {sent ? (
        <div role="status">
          <p className="d-flex align-items-center gap-2 fw-semibold text-success">
            <CircleCheck size={18} aria-hidden="true" /> The helper has {plural(sent.ready, 'grade')} ready ({periodLabel})
          </p>
          <p className="fw-semibold small mb-2">Next, in this same browser:</p>
          <ol className="mb-3">
            <li>Open the portal page that lists the students with a box for each grade.</li>
            <li>Click the <strong>Gradify Portal Helper</strong> icon in the browser toolbar (it may be under the puzzle-piece button), then <strong>Fill grades on this page</strong>.</li>
            <li>The helper fills the page and then goes through the other pages of the list by itself. Check the grades, then save or submit them on the portal yourself.</li>
          </ol>
          <p className="small text-muted-evsu mb-0">The helper never saves or submits anything. If you change grades in Gradify afterwards, send them again.</p>
        </div>
      ) : !installed ? (
        <div>
          <p>
            Gradify can type these grades into the portal for you, matching each student by student number. For that, this browser needs a small add-on,
            the <strong>Gradify Portal Helper</strong>. It works in Chrome and Edge on a computer.
          </p>
          <p className="fw-semibold small mb-2">Set it up once:</p>
          <ol className="mb-3">
            <li>
              <a href={HELPER_DOWNLOAD} download className="d-inline-flex align-items-center gap-1"><Download size={15} aria-hidden="true" /> Download the helper</a>, then
              unzip it (right-click the file, Extract All).
            </li>
            <li>In the browser&rsquo;s address bar, go to <strong>chrome://extensions</strong> (in Edge: <strong>edge://extensions</strong>).</li>
            <li>Turn on <strong>Developer mode</strong>, click <strong>Load unpacked</strong>, and choose the unzipped <strong>gradify-portal-helper</strong> folder.</li>
            <li>Reload this page and open &ldquo;Fill in the portal&rdquo; again.</li>
          </ol>
          <p className="small text-muted-evsu mb-0">The helper keeps the grades in this browser only, and it never saves or submits anything on the portal.</p>
        </div>
      ) : (
        <div>
          <p className="mb-3">
            Send the <strong>{periodLabel}</strong> grades of <strong>{classLabel}</strong> to the Gradify Portal Helper. On the portal page it types each grade into the
            box in that student&rsquo;s row, matching by student number.
          </p>

          <p className="fw-semibold small mb-2">What should go in each box?</p>
          <Segmented label="What to fill in" className="mb-1">
            {VALUE_KINDS.map((k) => (
              <button key={k.value} type="button" aria-pressed={kind === k.value} onClick={() => setKind(k.value)}>{k.label}</button>
            ))}
          </Segmented>
          <p className="small text-muted-evsu mb-3">For example: {VALUE_KINDS.find((k) => k.value === kind).example}</p>

          <div className="form-check mb-3">
            <input id={marksId} type="checkbox" className="form-check-input" checked={withMarks} onChange={(e) => setWithMarks(e.target.checked)} />
            <label htmlFor={marksId} className="form-check-label">Write INC and DRP for students with those marks</label>
            <p className="small text-muted-evsu mb-0">
              {marked ? `${plural(marked, 'student')} on this sheet ${marked === 1 ? 'has' : 'have'} one.` : 'No student on this sheet has one.'} If the portal&rsquo;s box takes numbers only, the helper leaves it empty and tells you.
            </p>
          </div>

          <p className="mb-2">
            <strong>{ready}</strong> of {plural(grades.students.length, 'student')} {ready === 1 ? 'has' : 'have'} something to fill in.
            {empty > 0 && <> The other {empty} {empty === 1 ? 'has' : 'have'} no grade yet and will be left empty.</>}
          </p>
          {pending > 0 && (
            <p className="alert alert-warning d-flex align-items-start gap-2 small py-2" role="status">
              <TriangleAlert size={16} aria-hidden="true" className="flex-shrink-0 mt-1" />
              <span>{plural(pending, 'grade')} {pending === 1 ? 'is' : 'are'} waiting to be recalculated. Close this, choose Recalculate, then come back to include {pending === 1 ? 'it' : 'them'}.</span>
            </p>
          )}
          {problem && (
            <p className="alert alert-danger small py-2" role="alert">
              The helper did not answer. Reload this page and try again. If it still does not work, check that the Gradify Portal Helper is turned on in the browser&rsquo;s Extensions page.
            </p>
          )}

          <ActionButton className="btn btn-primary d-inline-flex align-items-center gap-2" icon={Send} busy={busy} busyLabel="Sending…" onClick={send} disabled={ready === 0}>
            Send {plural(ready, 'grade')} to the helper
          </ActionButton>
        </div>
      )}
    </Modal>
  );
}
