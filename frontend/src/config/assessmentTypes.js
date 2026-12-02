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

/** The assessment pages of a class, in the order of its grading components (the sidebar's Assessments menu). */
export function assessmentTypesFor(cls) {
  const builtIn = Object.values(ASSESSMENT_TYPES);
  if (!cls?.components) return builtIn;
  return cls.components.map((c) => builtIn.find((t) => t.componentKey === c.key) ?? customAssessmentType(c.key, c.label));
}
