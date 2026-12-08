import { PenLine, ClipboardList, FileText, ListChecks } from 'lucide-react';

/**
 * The assessment modules share pages and components; this describes their differences.
 * `component` is the grading-component name shown to instructors for context.
 * `componentKey` is the key of that component in a class's grading criteria.
 */
export const ASSESSMENT_TYPES = {
  quizzes: {
    key: 'quizzes',
    componentKey: 'WRITTEN',
    path: '/quizzes',
    api: '/quizzes',
    title: 'Written Quizzes',
    singular: 'quiz',
    Singular: 'Quiz',
    component: 'Written Tasks/Quizzes',
    icon: PenLine,
  },
  activities: {
    key: 'activities',
    componentKey: 'PERFORMANCE',
    path: '/activities',
    api: '/activities',
    title: 'Performance Activities',
    singular: 'activity',
    Singular: 'Activity',
    component: 'Performance Tasks/Assignments',
    icon: ClipboardList,
  },
  examinations: {
    key: 'examinations',
    componentKey: 'EXAM',
    path: '/examinations',
    api: '/examinations',
    title: 'Examinations',
    singular: 'examination',
    Singular: 'Examination',
    component: 'Exam',
    icon: FileText,
  },
};

/** A component the instructor added to a class's grading criteria has a page of its own, like the three above. */
export function customAssessmentType(componentKey, label) {
  const name = label || 'Assessment';
  return {
    key: `custom:${componentKey}`,
    componentKey,
    path: `/components/${componentKey}`,
    api: `/components/${componentKey}`,
    title: name,
    singular: 'item',
    Singular: 'Item',
    component: name,
    icon: ListChecks,
  };
}

/** The name of an added component, looked up in the classes that have it. */
export function componentLabel(classes, componentKey) {
  for (const cls of classes ?? []) {
    const found = cls.components?.find((c) => c.key === componentKey);
    if (found) return found.label;
  }
  return null;
}

/** Whether a class's grading criteria have this component (a class listed without its components counts as having the built-in ones). */
export function classHasComponent(cls, componentKey) {
  if (!cls?.components) return Object.values(ASSESSMENT_TYPES).some((t) => t.componentKey === componentKey);
  return cls.components.some((c) => c.key === componentKey);
}

/**
 * The assessment pages of several classes together (the Assessments menu when each page picks its
 * own class): the built-in pages any of them uses, then every component an instructor added.
 * Two added components with the same name are told apart by their class.
 */
export function assessmentTypesAcross(classes) {
  const builtIn = Object.values(ASSESSMENT_TYPES);
  if (classes.length === 0) return builtIn;
  const types = builtIn.filter((t) => classes.some((cls) => classHasComponent(cls, t.componentKey)));
  const added = [];
  for (const cls of classes) {
    for (const c of cls.components ?? []) {
      if (builtIn.some((t) => t.componentKey === c.key) || added.some((a) => a.key === c.key)) continue;
      added.push({ key: c.key, label: c.label, cls });
    }
  }
  const shared = (label) => added.filter((a) => a.label === label).length > 1;
  for (const a of added) {
    const type = customAssessmentType(a.key, a.label);
    types.push(shared(a.label) ? { ...type, title: `${type.title} (${a.cls.subjectCode} · ${a.cls.section})` } : type);
  }
  return types;
}

/** The assessment pages of a class, in the order of its grading components (the sidebar's Assessments menu). */
export function assessmentTypesFor(cls) {
  const builtIn = Object.values(ASSESSMENT_TYPES);
  if (!cls?.components) return builtIn;
  return cls.components.map((c) => builtIn.find((t) => t.componentKey === c.key) ?? customAssessmentType(c.key, c.label));
}
