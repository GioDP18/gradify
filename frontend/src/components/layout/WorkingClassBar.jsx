import { useId } from 'react';
import { Link, useMatches } from 'react-router-dom';
import { ArrowLeftRight } from 'lucide-react';
import { useClassContext, formatClassLabel, formatTerm } from '../../context/ClassContext';

const termShort = (cls) => `${cls.schoolYear} ${cls.semester === 'SUMMER' ? 'Summer' : cls.semester === 'FIRST' ? '1st' : '2nd'}`;

/**
 * Tells class pages which class they show, so attendance and scores never land in the wrong class.
 *  - Working class on (Settings): the Class selector is shown but locked on that class, with a note
 *    saying why; the class is changed on the Classes page or with the dashboard filter.
 *  - Working class off: the Class selector can be changed, and each page remembers its own choice.
 *    An assessment page lists only the classes that use its component.
 * Shown on pages marked `classScoped` or `classPicker`.
 */
export default function WorkingClassBar() {
  const id = useId();
  const matches = useMatches();
  const { activeClass, activeClasses, pageClasses, selectClass, workingClass } = useClassContext();
  const handles = matches.map((m) => m.handle ?? {});
  const picker = handles.some((h) => h.classScoped || h.classPicker);
  if (!activeClass || !picker) return null;

  if (!workingClass) {
    return (
      <div className="evsu-working-class">
        <label htmlFor={id} className="evsu-working-class__label mb-0">Class</label>
        <select id={id} className="form-select form-select-sm evsu-working-class__select" value={activeClass.id} onChange={(e) => selectClass(e.target.value)}>
          {pageClasses.map((cls) => (
            <option key={cls.id} value={cls.id}>{formatClassLabel(cls)} ({termShort(cls)})</option>
          ))}
        </select>
        <span className="evsu-working-class__meta">{activeClass.subjectTitle}, {formatTerm(activeClass)}</span>
      </div>
    );
  }

  return (
    <div className="evsu-working-class" role="note" aria-label="Working class">
      <label htmlFor={id} className="evsu-working-class__label mb-0">Class</label>
      <select id={id} className="form-select form-select-sm evsu-working-class__select" value={activeClass.id} disabled aria-describedby={`${id}-note`}>
        <option value={activeClass.id}>{formatClassLabel(activeClass)} ({termShort(activeClass)})</option>
      </select>
      <span className="evsu-working-class__meta">{activeClass.subjectTitle}, {formatTerm(activeClass)}</span>
      {activeClasses.length > 1 && (
        <Link to="/classes" className="evsu-working-class__switch">
          <ArrowLeftRight size={14} aria-hidden="true" /> Switch class
        </Link>
      )}
      <p id={`${id}-note`} className="evsu-working-class__note">
        This page follows your working class. To choose a class on each page instead, turn off <Link to="/settings">Use a working class</Link> in Settings.
      </p>
    </div>
  );
}
