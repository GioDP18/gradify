import {
  LayoutDashboard,
  School,
  Users,
  CalendarCheck,
  GraduationCap,
  Settings,
  UserCog,
  UserRound,
  Bot,
} from 'lucide-react';
import { assessmentTypesAcross, assessmentTypesFor } from '../../config/assessmentTypes';

/** The AI assistant that answers questions about using Gradify (both roles). */
const ASSISTANT = { to: '/assistant', label: 'Chat', icon: Bot, ready: true };

/**
 * Sidebar navigation, grouped by what an instructor is doing. `ready: false` items render
 * disabled (never as dead links); every module is currently available.
 */
/**
 * "Assessments" follows the grading components of the class being worked on: the built-in pages
 * that the class still uses, then a page for each component its instructor added.
 */
const assessmentItems = (scope) =>
  (Array.isArray(scope) ? assessmentTypesAcross(scope) : assessmentTypesFor(scope)).map((type) => ({ to: type.path, label: type.title, icon: type.icon, ready: true }));
const ASSESSMENTS_GROUP = { label: 'Assessments', items: assessmentItems(null) };

export const NAV_GROUPS = [
  { label: null, items: [{ to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true, ready: true }] },
  {
    label: 'Class records',
    items: [
      { to: '/classes', label: 'Classes', icon: School, ready: true },
      { to: '/students', label: 'Students', icon: Users, ready: true },
      { to: '/attendance', label: 'Attendance', icon: CalendarCheck, ready: true },
    ],
  },
  ASSESSMENTS_GROUP,
  { label: 'Results', items: [{ to: '/grading', label: 'Grading', icon: GraduationCap, ready: true }] },
  { label: 'Assistant', items: [ASSISTANT] },
  { label: 'Preferences', items: [{ to: '/settings', label: 'Settings', icon: Settings, ready: true }] },
];

/** The administrator has no classes: instructor accounts and their own profile. */
export const ADMIN_NAV_GROUPS = [
  {
    label: 'Administration',
    items: [
      { to: '/settings/users', label: 'Instructor accounts', icon: UserCog, ready: true },
    ],
  },
  { label: 'Account', items: [{ to: '/settings/profile', label: 'My profile', icon: UserRound, ready: true }] },
  { label: 'Assistant', items: [ASSISTANT] },
  // `end`: its sub-pages have their own links above.
  { label: 'Preferences', items: [{ to: '/settings', label: 'Settings', icon: Settings, end: true, ready: true }] },
];

/**
 * The sidebar for a role. For instructors, `scope` shapes Assessments: the working class (its own
 * components), or, when each page picks its own class, the list of classes (all their components).
 */
export function navGroupsFor(role, scope) {
  if (role === 'ADMIN') return ADMIN_NAV_GROUPS;
  if (Array.isArray(scope) ? scope.length === 0 : !scope?.components) return NAV_GROUPS;
  const items = assessmentItems(scope);
  return NAV_GROUPS.flatMap((group) => (group !== ASSESSMENTS_GROUP ? [group] : items.length ? [{ ...group, items }] : []));
}

export const NAV_ITEMS = NAV_GROUPS.flatMap((group) => group.items);
