import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Pencil, Plus, RotateCcw, School, Trash2, UserCheck } from 'lucide-react';
import { useClassContext, formatClassLabel } from '../../context/ClassContext';
import { useClassCriteria, useResetClassCriteria, useSaveClassCriteria } from '../../hooks/useGrading';
import { useUnsavedChangesPrompt } from '../../hooks/useUnsavedChangesPrompt';
import { useToast } from '../../components/common/Toast';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import Spinner from '../../components/common/Spinner';
import { EmptyState, ErrorState, Skeleton } from '../../components/common/States';
import { formatGrade } from '../../utils/format';

const PERIODS = [
  { key: 'MIDTERM', label: 'Midterm' },
  { key: 'FINALS', label: 'Finals' },
];
const WEIGHT_PATTERN = /^\d{1,3}(\.\d{1,2})?$/;
const NAME_MAX = 60;

/** Sum of weight inputs, in hundredths, for the live "must total 100%" check (validation display only). */
const totalCents = (values) => values.reduce((sum, v) => sum + (WEIGHT_PATTERN.test(String(v).trim()) ? Math.round(Number(v) * 100) : NaN), 0);

/** The key of a component the instructor adds: CUSTOM_ + 8 random capital letters. */
function newComponentKey(taken) {
  for (;;) {
    let key = 'CUSTOM_';
    for (let i = 0; i < 8; i += 1) key += String.fromCharCode(65 + Math.floor(Math.random() * 26));
    if (!taken.includes(key)) return key;
  }
}

/** The components every class starts with; one that was removed from a period can be put back by name. */
const BUILT_IN = [
  { key: 'ATTENDANCE', label: 'Attendance' },
  { key: 'WRITTEN', label: 'Written Tasks/Quizzes' },
  { key: 'PERFORMANCE', label: 'Performance Tasks/Assignments' },
  { key: 'EXAM', label: 'Exam' },
];

/** Midterm and Finals are managed separately: each period has its own list of components. */
function toForm(criteria) {
  return {
    // true = every score of the term is computed as one for the final grade (no period weights).
    combined: criteria.combined === true,
    periodWeights: Object.fromEntries(PERIODS.map((p) => [p.key, String(criteria.periodWeights[p.key])])),
    periods: Object.fromEntries(PERIODS.map((p) => [p.key, criteria.periods[p.key].components.map((c) => ({ key: c.key, records: c.records ?? 0, label: c.label, weight: String(c.weight) }))])),
  };
}

function conversionRows(table) {
  return [...table].sort((a, b) => b.minPercent - a.minPercent).map((b) => ({
    range: b.minPercent === b.maxPercent ? `${b.minPercent}%` : `${b.minPercent}–${b.maxPercent}%`,
    grade: formatGrade(b.grade),
  }));
}

/** Grading criteria of one class: its instructor sets the period weights and the components. */
export default function GradingSettingsPage() {
  const toast = useToast();
  const { activeClasses, activeClass, isLoading: classesLoading } = useClassContext();
  const [params, setParams] = useSearchParams();
  const wanted = params.get('classId');
  const cls = activeClasses.find((c) => c.id === wanted) ?? activeClass ?? activeClasses[0] ?? null;
  const classId = cls?.id ?? null;

  const { data: criteria, isPending, error, refetch } = useClassCriteria(classId);
  const save = useSaveClassCriteria();
  const reset = useResetClassCriteria();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(null);
  const [newName, setNewName] = useState({ MIDTERM: '', FINALS: '' });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [serverErrors, setServerErrors] = useState([]);

  const loaded = criteria && criteria.class?.id === classId ? criteria : null;
  useEffect(() => {
    if (loaded && !editing) setForm(toForm(loaded));
  }, [loaded, editing]);

  const dirty = useMemo(() => Boolean(editing && loaded && form && JSON.stringify(form) !== JSON.stringify(toForm(loaded))), [editing, loaded, form]);
  const leavePrompt = useUnsavedChangesPrompt(dirty);

  if (!classesLoading && !cls) {
    return (
      <div className="evsu-card">
        <EmptyState icon={School} title="Create a class first" description="Grading criteria belong to a class. Each class you teach can have its own weights and components."
          action={<Link to="/classes" className="btn btn-primary">Go to Classes</Link>} />
      </div>
    );
  }

  const classPicker = (
    <div className="evsu-card p-3 mb-3 d-flex flex-wrap align-items-center gap-2">
      <label htmlFor="criteria-class" className="form-label mb-0 fw-semibold">Class</label>
      <select id="criteria-class" className="form-select w-auto flex-grow-1" style={{ maxWidth: '28rem' }} value={classId ?? ''} disabled={editing || !cls}
        onChange={(e) => { setServerErrors([]); setParams({ classId: e.target.value }, { replace: true }); }}>
        {activeClasses.map((c) => <option key={c.id} value={c.id}>{formatClassLabel(c)} — {c.subjectTitle}</option>)}
      </select>
      <span className="small text-muted-evsu">{editing ? 'Save or cancel your changes to choose another class.' : 'Each class has its own grading criteria.'}</span>
    </div>
  );

  if (!loaded || !form) {
    return (
      <>
        {classPicker}
        {error
          ? <div className="evsu-card"><ErrorState title="Could not load the grading criteria" error={error} onRetry={refetch} /></div>
          : <div className="evsu-card p-4" aria-busy={isPending}><Skeleton width="40%" height="1.5rem" /><Skeleton className="mt-3" height="8rem" /></div>}
      </>
    );
  }

  const maxComponents = loaded.maxComponents ?? 12;
  // An empty period weight counts as 0.
  const periodTotal = totalCents(PERIODS.map((p) => form.periodWeights[p.key].trim() || '0'));
  const componentTotals = Object.fromEntries(PERIODS.map((p) => [p.key, totalCents(form.periods[p.key].map((c) => c.weight))]));
  const nameProblems = PERIODS.some((p) => form.periods[p.key].some((c) => !c.label.trim() || c.label.length > NAME_MAX));
  const valid = (form.combined || periodTotal === 10000) && PERIODS.every((p) => form.periods[p.key].length > 0 && componentTotals[p.key] === 10000) && !nameProblems;
  /** What each period loses with this save: [{ period, label, records }]. */
  const removed = PERIODS.flatMap((p) => loaded.periods[p.key].components
    .filter((c) => !form.periods[p.key].some((f) => f.key === c.key))
    .map((c) => ({ period: p.label, label: c.label, records: c.records ?? 0 })));
  /**
   * Components a period does not have but could take as they are: those of the other period,
   * those just removed from it, and the built-in ones. Taking one keeps its records and its page.
   */
  const candidatesFor = (period) => {
    const other = period === 'MIDTERM' ? 'FINALS' : 'MIDTERM';
    const pool = [...form.periods[other], ...loaded.periods[period].components, ...loaded.periods[other].components, ...BUILT_IN];
    const seen = new Set(form.periods[period].map((c) => c.key));
    return pool.filter((c) => (seen.has(c.key) ? false : seen.add(c.key))).map((c) => ({ key: c.key, label: c.label }));
  };
  const busy = save.isPending || reset.isPending;

  /** Midterm and Finals always total 100%: changing one sets the other. */
  const setPeriodWeight = (key, value) => setForm((f) => {
    const other = key === 'MIDTERM' ? 'FINALS' : 'MIDTERM';
    const number = Number(value); // an empty box is 0, so the other becomes 100
    const balanced = (value.trim() === '' || WEIGHT_PATTERN.test(value.trim())) && number <= 100 ? String(Math.round((100 - number) * 100) / 100) : f.periodWeights[other];
    return { ...f, periodWeights: { ...f.periodWeights, [key]: value, [other]: balanced } };
  });
  const setComponent = (period, componentKey, field, value) =>
    setForm((f) => ({ ...f, periods: { ...f.periods, [period]: f.periods[period].map((c) => (c.key === componentKey ? { ...c, [field]: value } : c)) } }));
  const removeComponent = (period, componentKey) => setForm((f) => ({ ...f, periods: { ...f.periods, [period]: f.periods[period].filter((c) => c.key !== componentKey) } }));
  /** Adds a component to ONE period. A name the other period already uses is the same component (one page, one set of records). */
  const addComponent = (period, existing) => {
    const name = (existing?.label ?? newName[period]).trim();
    if (!name) return;
    const match = existing ?? candidatesFor(period).find((c) => c.label.trim().toLowerCase() === name.toLowerCase());
    setForm((f) => {
      const taken = PERIODS.flatMap((x) => f.periods[x.key].map((c) => c.key));
      const key = match?.key ?? newComponentKey(taken);
      if (f.periods[period].some((c) => c.key === key)) return f;
      const records = loaded.periods[period].components.find((c) => c.key === key)?.records ?? 0;
      return { ...f, periods: { ...f.periods, [period]: [...f.periods[period], { key, records, label: match?.label ?? name, weight: '0' }] } };
    });
    if (!existing) setNewName((n) => ({ ...n, [period]: '' }));
  };

  const startEditing = () => { setForm(toForm(loaded)); setServerErrors([]); setNewName({ MIDTERM: '', FINALS: '' }); setEditing(true); };
  const stopEditing = () => { setEditing(false); setServerErrors([]); setNewName({ MIDTERM: '', FINALS: '' }); };

  const submit = async () => {
    setServerErrors([]);
    const body = {
      combined: form.combined,
      // Computed as one, the period weights are not used: the ones the class had are kept for later.
      periodWeights: form.combined && periodTotal !== 10000 ? loaded.periodWeights : Object.fromEntries(PERIODS.map((p) => [p.key, Number(form.periodWeights[p.key])])),
      periods: Object.fromEntries(PERIODS.map((p) => [p.key, { components: form.periods[p.key].map((c) => ({ key: c.key, label: c.label.trim(), weight: Number(c.weight) })) }])),
    };
    try {
      await save.mutateAsync({ classId, criteria: body });
      toast.success(`Grading criteria saved for ${formatClassLabel(cls)}. Its grades were recalculated.`);
      setConfirmOpen(false);
      setEditing(false);
    } catch (err) {
      setConfirmOpen(false);
      setServerErrors(Array.isArray(err.details) && err.details.length ? [...new Set(err.details.map((d) => d.message))] : [err.message]);
    }
  };

  const restoreDefault = async () => {
    try {
      await reset.mutateAsync({ classId });
      toast.success(`${formatClassLabel(cls)} now uses the default criteria. Its grades were recalculated.`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setConfirmReset(false);
    }
  };

  const totalHint = (cents) => (
    <span className={cents === 10000 ? 'text-success' : 'text-danger'}>
      Total {Number.isNaN(cents) ? '—' : `${cents / 100}%`}{cents === 10000 ? '' : ' (must be 100%)'}
    </span>
  );
  const recordsNote = (c) => (c.records ? `${c.records} record${c.records === 1 ? '' : 's'}` : 'no records');

  return (
    <>
      {leavePrompt}
      {classPicker}

      <div className="evsu-page-header">
        <div>
          <h2 className="h5 mb-1">Grading criteria of {formatClassLabel(cls)}</h2>
          <p className="text-muted-evsu small mb-0">
            {loaded.isDefault
              ? 'This class uses the default criteria (the official EVSU Criteria for Grading).'
              : <>This class has its own criteria{loaded.updatedAt ? `, last changed ${new Date(loaded.updatedAt).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' })}` : ''}.</>}
          </p>
        </div>
        {!editing ? (
          <div className="d-flex flex-wrap gap-2">
            {!loaded.isDefault && (
              <button type="button" className="btn btn-light d-inline-flex align-items-center gap-2" onClick={() => setConfirmReset(true)} disabled={busy}>
                <RotateCcw size={16} aria-hidden="true" /> Use the default criteria
              </button>
            )}
            <button type="button" className="btn btn-outline-primary d-inline-flex align-items-center gap-2" onClick={startEditing} disabled={busy}>
              <Pencil size={16} aria-hidden="true" /> Edit criteria
            </button>
          </div>
        ) : (
          <div className="d-flex flex-wrap gap-2">
            <button type="button" className="btn btn-light" onClick={stopEditing} disabled={busy}>Cancel</button>
            <button type="button" className="btn btn-primary" onClick={() => setConfirmOpen(true)} disabled={!valid || !dirty || busy}>Save criteria</button>
          </div>
        )}
      </div>

      <div className="alert alert-info small d-flex gap-2" role="note">
        <UserCheck size={18} className="flex-shrink-0 mt-1" aria-hidden="true" />
        <span>
          You manage the criteria of each of your classes: how the final grade is computed, the period weights, and the components of each period. Midterm and Finals are
          managed separately: in each one you can rename a component, change its weight, remove it, or add your own. A component you add gets its own page under <strong>Assessments</strong> in the menu,
          where you record its items and scores. Saving recalculates the grades of <strong>this class only</strong>.
        </span>
      </div>

      {serverErrors.length > 0 && (
        <div className="alert alert-danger small" role="alert">
          <strong>The criteria were not saved:</strong>
          <ul className="mb-0">{serverErrors.map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      )}

      <section className="evsu-card p-3 p-md-4 mb-3" aria-labelledby="final-grade-method">
        <h3 id="final-grade-method" className="h6 mb-2">How the final grade is computed</h3>
        {editing ? (
          <div role="radiogroup" aria-labelledby="final-grade-method">
            {[
              [false, 'By period', 'Midterm and Finals are each computed from their own scores, then combined by the period weights below.'],
              [true, 'All as one', 'Every score of the term, Midterm and Finals together, is computed as one final grade. No period weights.'],
            ].map(([value, title, text]) => (
              <div className="form-check mb-2" key={title}>
                <input id={`method-${title}`} type="radio" name="final-grade-method" className="form-check-input" checked={form.combined === value}
                  onChange={() => setForm((f) => ({ ...f, combined: value }))} />
                <label htmlFor={`method-${title}`} className="form-check-label"><span className="fw-semibold">{title}</span><span className="d-block small text-muted-evsu">{text}</span></label>
              </div>
            ))}
          </div>
        ) : (
          <p className="mb-0">
            <strong>{loaded.combined ? 'All as one' : 'By period'}</strong>
            <span className="d-block small text-muted-evsu">
              {loaded.combined
                ? 'Every score of the term, Midterm and Finals together, is computed as one final grade. No period weights.'
                : 'Midterm and Finals are each computed from their own scores, then combined by the period weights below.'}
            </span>
          </p>
        )}
        {form.combined && (
          <p className="alert alert-info small mt-3 mb-0" role="note">
            The final grade uses the <strong>{loaded.periods.FINALS.label}</strong> components below over the records of the whole term: Midterm and Finals sessions and scores are added together.
            The Midterm grade is still computed on its own with the Midterm components, for reference, and is not weighed into the final grade.
          </p>
        )}
      </section>

      {!form.combined && (
      <section className="evsu-card p-3 p-md-4 mb-3" aria-labelledby="period-weights">
        <div className="d-flex flex-wrap justify-content-between gap-2 mb-2">
          <h3 id="period-weights" className="h6 mb-0">Period weights in the final grade</h3>
          {editing && <span className="small">{totalHint(periodTotal)}</span>}
        </div>
        <div className="row g-3">
          {PERIODS.map((p) => (
            <div key={p.key} className="col-sm-6 col-lg-3">
              <label htmlFor={`pw-${p.key}`} className="form-label small">{p.label} weight (%)</label>
              {editing ? (
                <input id={`pw-${p.key}`} className="form-control" inputMode="decimal" value={form.periodWeights[p.key]} onChange={(e) => setPeriodWeight(p.key, e.target.value)} />
              ) : (
                <p id={`pw-${p.key}`} className="h5 mb-0">{loaded.periodWeights[p.key]}%</p>
              )}
            </div>
          ))}
        </div>
        {editing && <p className="small text-muted-evsu mt-2 mb-0">The two always total 100%: change one and the other follows.</p>}
      </section>
      )}

      <div className="row g-3 mb-3">
        {PERIODS.map((p) => (
          <div key={p.key} className="col-lg-6">
            <section className="evsu-card p-3 p-md-4 h-100" aria-labelledby={`components-${p.key}`}>
              <div className="d-flex flex-wrap justify-content-between gap-2 mb-2">
                <h3 id={`components-${p.key}`} className="h6 mb-0">
                  {loaded.periods[p.key].label}
                  {form.combined && <span className="fw-normal text-muted-evsu small"> · {p.key === 'FINALS' ? 'whole term (Midterm and Finals records)' : 'for reference'}</span>}
                </h3>
                {editing && <span className="small">{totalHint(componentTotals[p.key])}</span>}
              </div>
              <table className="table evsu-table mb-0">
                <caption className="visually-hidden">{p.label} components</caption>
                <thead>
                  <tr>
                    <th scope="col">Component</th>
                    <th scope="col" className="text-end" style={{ width: '7rem' }}>Weight (%)</th>
                    {editing && <th scope="col" style={{ width: '3rem' }}><span className="visually-hidden">Remove</span></th>}
                  </tr>
                </thead>
                <tbody>
                  {form.periods[p.key].map((c, i) => (
                    <tr key={c.key}>
                      <td data-label="Component">
                        {editing ? (
                          <input className="form-control form-control-sm" aria-label={`${p.label} component ${i + 1} name`} value={c.label} maxLength={NAME_MAX}
                            onChange={(e) => setComponent(p.key, c.key, 'label', e.target.value)} />
                        ) : c.label}
                      </td>
                      <td data-label="Weight" className="text-end">
                        {editing ? (
                          <input className="form-control form-control-sm text-end" inputMode="decimal" aria-label={`${c.label || `Component ${i + 1}`} weight (${p.label})`} value={c.weight}
                            onChange={(e) => setComponent(p.key, c.key, 'weight', e.target.value)} />
                        ) : `${c.weight}%`}
                      </td>
                      {editing && (
                        <td className="text-end">
                          <button type="button" className="btn btn-sm btn-light" onClick={() => removeComponent(p.key, c.key)} disabled={form.periods[p.key].length === 1}
                            aria-label={`Remove ${c.label || `component ${i + 1}`} from ${p.label}`} title={`Remove from ${p.label} (${recordsNote(c)} in ${p.label})`}>
                            <Trash2 size={15} aria-hidden="true" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>

              {editing && (
                <div className="border-top mt-3 pt-3">
                  <form className="d-flex flex-wrap gap-2 align-items-start" onSubmit={(e) => { e.preventDefault(); addComponent(p.key); }}>
                    <div className="flex-grow-1">
                      <label htmlFor={`new-component-${p.key}`} className="visually-hidden">Name of the new {p.label} component</label>
                      <input id={`new-component-${p.key}`} className="form-control form-control-sm" maxLength={NAME_MAX} placeholder="e.g. Projects, Recitation, Laboratory" value={newName[p.key]}
                        onChange={(e) => setNewName((n) => ({ ...n, [p.key]: e.target.value }))} disabled={form.periods[p.key].length >= maxComponents} />
                    </div>
                    <button type="submit" className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1" disabled={!newName[p.key].trim() || form.periods[p.key].length >= maxComponents}
                      aria-label={`Add component to ${p.label}`}>
                      <Plus size={15} aria-hidden="true" /> Add component
                    </button>
                  </form>
                  {form.periods[p.key].length >= maxComponents ? (
                    <p className="small text-muted-evsu mt-2 mb-0">A period can have at most {maxComponents} components.</p>
                  ) : (
                    <>
                      {candidatesFor(p.key).length > 0 && (
                        <div className="d-flex flex-wrap align-items-center gap-1 mt-2">
                          <span className="small text-muted-evsu">Or add:</span>
                          {candidatesFor(p.key).map((c) => (
                            <button key={c.key} type="button" className="btn btn-sm btn-light" onClick={() => addComponent(p.key, c)} aria-label={`Add ${c.label} to ${p.label}`}>
                              <Plus size={13} aria-hidden="true" /> {c.label}
                            </button>
                          ))}
                        </div>
                      )}
                      <p className="small text-muted-evsu mt-2 mb-0">
                        Added to {p.label} only, with a weight of 0%: give it a weight and lower the others so {p.label} still totals 100%.
                      </p>
                    </>
                  )}
                </div>
              )}
            </section>
          </div>
        ))}
      </div>

      <div className="row g-3 mb-3">
        <div className="col-lg-6">
          <section className="evsu-card p-3 p-md-4 h-100" aria-labelledby="conversion">
            <h3 id="conversion" className="h6">Grade conversion (Handbook §53.2)</h3>
            <p className="small text-muted-evsu">The same for every class. The computed percentage is rounded half-up to a whole number, then converted. Passing grade: {formatGrade(loaded.gradeConversion.passingGrade)}.</p>
            <details>
              <summary className="small">Show conversion table</summary>
              <div className="evsu-conversion-grid mt-2">
                {conversionRows(loaded.gradeConversion.table).map((r) => (
                  <div key={r.range} className="small"><span className="text-muted-evsu">{r.range}</span> → <strong>{r.grade}</strong></div>
                ))}
              </div>
            </details>
            <ul className="small mt-3 mb-0">
              {loaded.gradeConversion.remarks.map((r) => (
                <li key={r.label}>{formatGrade(r.minGrade)}{r.maxGrade !== r.minGrade ? `–${formatGrade(r.maxGrade)}` : ''}: {r.label}</li>
              ))}
            </ul>
          </section>
        </div>
        <div className="col-lg-6">
          <section className="evsu-card p-3 p-md-4 h-100" aria-labelledby="inc-rule">
            <h3 id="inc-rule" className="h6">Special marks</h3>
            <ul className="small mb-0">
              <li><strong>INC</strong> — any required score is missing. Must be completed within {loaded.incompleteRule.complianceMonths} months after the term ends; otherwise it becomes {formatGrade(loaded.incompleteRule.lapseGrade)} (Handbook §55.1).</li>
              <li><strong>DRP</strong> — the student was dropped from the class.</li>
              <li>Missing scores are never counted as zero. A period with no items in a component is <em>not computable</em> (weights are never redistributed).</li>
              <li>Attendance = (Present + Excused) ÷ sessions. Every other component = total scores ÷ total possible scores.</li>
            </ul>
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title={`Save the grading criteria of ${formatClassLabel(cls)}?`}
        message={(
          <>
            Every grade in <strong>this class</strong> is recalculated with these criteria, including grades students can already see through a shared link. Your other classes are not affected.
            {removed.length > 0 && (
              <span className="d-block mt-2">
                Removed: {removed.map((c) => `${c.label} from ${c.period} (${recordsNote(c)})`).join(', ')}. Its records are kept but no longer count toward that period, and its page leaves the menu when neither period uses it.
              </span>
            )}
          </>
        )}
        confirmLabel={busy ? 'Saving…' : 'Save and recalculate'}
        tone="primary"
        busy={busy}
        onConfirm={submit}
        onCancel={() => setConfirmOpen(false)}
      />
      <ConfirmDialog
        open={confirmReset}
        title={`Use the default criteria for ${formatClassLabel(cls)}?`}
        message="This class goes back to the official EVSU criteria and its grades are recalculated. Records of components you added are kept but no longer count toward the grade."
        confirmLabel={busy ? 'Saving…' : 'Use the default criteria'}
        tone="primary"
        busy={busy}
        onConfirm={restoreDefault}
        onCancel={() => setConfirmReset(false)}
      />
      {busy && <span className="visually-hidden" role="status"><Spinner label="Recalculating grades" /></span>}
    </>
  );
}
