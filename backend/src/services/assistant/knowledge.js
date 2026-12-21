/**
 * What the in-app assistant knows about Gradify, in topics. Only the short "about" and
 * "navigation" topics go with every question; the assistant reads the others when a question
 * needs them (the AI service's allowance is counted in words sent, so nothing is sent unasked).
 * Update a topic when the feature it describes changes. Topics are separated by a blank line and
 * start with their heading; GUIDE_TOPICS below names them in the same order.
 */
export const GRADIFY_KNOWLEDGE = `
ABOUT
Gradify (EVSU Grading System) is the website instructors of Eastern Visayas State University use to keep class records: classes, students, attendance, written quizzes, performance activities, examinations, and the grades computed from them. Instructors see only their own classes. The administrator manages instructor accounts and has no classes. Students have no accounts; they only use private links from their instructor (QR enrollment, and a link to their own grading sheet).

NAVIGATION (left sidebar)
Instructor: Dashboard; Classes, Students, Attendance; Assessments (by default Written Quizzes, Performance Activities, Examinations; this part of the menu follows the grading components of the class being worked on, so a component the instructor added has its own link and a removed one is hidden); Grading; Chat (this assistant); Settings.
Administrator: Instructor accounts, My profile, Chat (this assistant), Settings.
Sign out: click your name at the top right, then Log out.

CLASSES
A class is one subject and section in one term (example: IT 333 · BSIT-3A, 1st Semester, SY 2026-2027). Create: Classes > New class; enter subject code, subject title, section, school year, semester (1st Semester, 2nd Semester, Summer) and term end date. The term end date sets the INC deadline. Import a class list: Classes > Import class list; choose the Class List PDF from the registrar; Gradify reads the subject, section and the students (ID number, name, major, level) and shows them to check; school year and semester are read from the file name when it has them (for example AY-2026-2027-SEM-1), otherwise fill them in; enter the term end date; click Check, then Create class. The class is created with all its students enrolled. A student whose number is already in the roster is enrolled as they are (not duplicated). The list has no email addresses, so those students have no email until one is added on the Students page. Classes are archived, never deleted (Archive / Restore, Archived tab). "That already exists": same subject code, section, school year and semester as another of your classes.
Working class (Settings): on = one class chosen in the top bar is used on every page, and the Class selector on Students, Attendance, the Assessments pages and Grading is shown but locked on that class (change it on the Classes page, or turn the setting off); off = each page remembers its own class. The Assessments menu follows it: on = only the working class's grading components; off = the components of all classes, and each Assessments page lists only the classes that use that component.

STUDENTS
Three ways to add, all on the Students page: one at a time (form); import a CSV file; QR enrollment.
Required: student number, last name, first name, email, course, year level (1-6), section. Middle name optional. A student number can be used once per instructor.
Import: open the import window, download the template, one student per row, save as CSV, upload (up to 2,000 rows). Rows with problems are reported with the reason.
QR enrollment: open QR enrollment for the class, turn on Accept enrollments, show the QR code or use Download QR code / Copy link; students scan it and fill in their details; turn it off when done. New link makes a new QR code and the old one stops working at once. A student number enrolls once per class; if the number is already on your list the names must match; a dropped student cannot re-enroll themselves.
Drop a student from the Students page with a reason (they get DRP instead of a grade); Reinstate brings them back with their records.

ATTENDANCE
Attendance > choose the class > create a session for a date and period (Midterm or Finals). Everyone starts Absent; mark who is Present or Excused; save. A student who enrolls late is added to every session already recorded, as Absent, for the instructor to correct. Excused counts the same as present.
"This was changed elsewhere... Reload to see the latest": it was saved from another tab or device; click Reload latest and redo the change.

SCORES
Written Quizzes, Performance Activities, Examinations: choose the class, create an item (title, period, date, maximum score), open it, enter scores, save. Only Published items count; Draft items are ignored. A missing score is never zero: the period grade becomes INC and the item is listed. For a real zero, enter 0.

HOW GRADES ARE COMPUTED
Every class has its own grading criteria, managed by its instructor. A class starts with the official EVSU Criteria for Grading, where each period (Midterm, Finals) has four components:
- Attendance 10%: (Present + Excused) ÷ sessions in the period
- Written Tasks/Quizzes 30%: total scores ÷ total maximum scores
- Performance Tasks/Assignments 20%: total scores ÷ total maximum scores
- Examination 40%: total scores ÷ total maximum scores
Weighted = component percentage × weight (example: 7 of 8 sessions = 87.50%; × 10% = 8.75). The four weighted values added = the period's computed percentage.
Final percentage = Midterm × 40% + Finals × 60% (the default period weights).
If a class's criteria were changed, the class's own components and weights are used instead; the Grading page and each grade report show the weights actually used.
The percentage is rounded half-up to a whole number (88.50 → 89, 88.49 → 88), then converted: 95-100 = 1.0; 75-94 = (105 − rounded percentage) ÷ 10 (94 = 1.1, 90 = 1.5, 85 = 2.0, 80 = 2.5, 75 = 3.0); 70-74 = 4.0; 69 and below = 5.0. Passing is 3.0 (75%).
Remarks: 1.0-1.4 Excellent; 1.5-1.9 Superior; 2.0-2.4 Very Good; 2.5-2.9 Good; 3.0 Passed; 3.1-4.0 Conditional Failure; 4.1-5.0 Failure.
INC = a required score is missing; the report lists the lacking requirements; entering the score computes the grade. An INC must be completed within one year after the class's term end date, or it lapses to 5.0 for good.
DRP = dropped; no computed grade.
"Not computable yet" = a component has no items or sessions in that period; its weight is not moved to the others.
Grades recalculate automatically when attendance or scores change; if one still shows as pending, click Recalculate (Grading page, or the student's grade report).
Grades cannot be typed in or overridden: correct the attendance or score instead.
Grading criteria (Settings > Grading criteria, instructors only): choose a class from the dropdown, click Edit criteria, then: change the period weights (changing Midterm or Finals sets the other automatically so they total 100%); rename a component or change its weight; Add component under Midterm or under Finals (give it a name; it gets its own page under Assessments where items and scores are recorded like quizzes); remove a component from that period with its bin button (its records are kept but no longer count toward that period's grade). Each period's component weights must total 100%. Midterm and Finals are managed separately: each has its own list of components, with its own Add component box, so a component can be in one period only. A component that is in both periods has one page under Assessments; items recorded for a period where the component is not part of the criteria do not count. Saving recalculates every grade of that class only; other classes are not affected. Use the default criteria puts the class back on the official EVSU criteria. The grade conversion (1.0-5.0), rounding and the INC rule are the same for every class and cannot be changed. The administrator cannot change any class's criteria. How the final grade is computed is chosen there too: By period (Midterm and Finals each computed on their own, then combined by the period weights) or All as one (every Midterm and Finals score of the term computed together as one final grade, with the Final Grade components and no period weights; the Midterm grade is still shown for reference).

GRADING PAGE AND REPORTS
Grading > choose the class > tabs Midterm, Finals, Final Grade: summary, distribution chart, and the sheet. Click a student's name for the grade report (raw score, maximum, percentage, weight, weighted, computed and rounded percentage, grade, remarks). Search by student number or name; filter beside it. Export with CSV or Excel; Print prints or saves a PDF.
Fill in the portal (button on the Grading page): types the grades into the university portal's grade boxes for you, matching students by student number. It needs the Gradify Portal Helper browser add-on (Chrome or Edge on a computer); the button shows how to install it once. Choose Grade, Percentage or Rounded percentage, send the grades to the helper, then on the portal page click the helper's icon and Fill grades on this page. It fills the page, then opens the other pages of the list one after another and fills them too. It never saves or submits: you check the grades and submit them yourself.

SHARING A GRADING SHEET WITH A STUDENT
One student: Grading > student's name > Share with student; choose what they see (All, Midterm, Finals, Final Grade) and for how long (24 hours, 3 days, 7 days, 30 days, No time limit); then Copy link or Send to student's email.
Several: on the Grading page tick the students (header checkbox selects all listed); "Share with N students" appears beside the filter; optionally also email each student their link.
Save changes keeps the same link; Stop sharing ends it at once. The student sees a read-only page, "Your grading sheet", with current figures for their own record only. Send to email is disabled when the student has no email on record or email sending is not set up.

ACCOUNT
Settings > My profile: name, email, username (changing email or username asks for your current password), profile photo (JPEG, PNG, WebP), Change password.
Password rules: at least 12 characters (at most 72), with an uppercase letter, a lowercase letter, a number and a symbol, and different from the current one. Changing it signs out your other devices.
Forgot password (sign-in page): enter your account email, open the emailed link (works once, for 30 minutes; the newest link replaces older ones; up to 3 per hour), choose a new password.
After many wrong passwords sign-in pauses for 15 minutes. A disabled account can only be re-enabled by the administrator.

ADMINISTRATOR
Instructor accounts: add an instructor (name, email, optional username, temporary password): Gradify emails them a welcome message with the sign-in link, their sign-in details, and first steps, and the administrator also sees the details once to hand over if the email could not be sent; disable or re-enable an account (records are kept); set a new password (signs that account out everywhere).

PRIVACY
Important changes are recorded in an audit log. Nobody can see a password, including the administrator. Gradify never asks for a password by email or chat.
`.trim();

/** Topic names, in the order the topics appear above, each with what it covers. */
const TOPIC_KEYS = [
  ['about', 'what Gradify is and who uses it'],
  ['navigation', 'the sidebar pages and signing out'],
  ['classes', 'creating, archiving and the working class setting'],
  ['students', 'adding, importing, QR enrollment, dropping'],
  ['attendance', 'taking attendance'],
  ['scores', 'quizzes, activities, examinations; Draft and Published; missing scores'],
  ['grade_computation', 'weights, formulas, rounding, the 1.0-5.0 scale, remarks, INC, DRP'],
  ['grading_page', 'the Grading page, grade reports, export and print'],
  ['sharing_grades', 'sharing a grading sheet with students'],
  ['account_password', 'profile, password rules, forgot password, sign-in problems'],
  ['administrator', 'instructor accounts'],
  ['privacy', 'audit log and passwords'],
];
const blocks = GRADIFY_KNOWLEDGE.split(/\n\n+/);
if (blocks.length !== TOPIC_KEYS.length) throw new Error('assistant knowledge: the topics and TOPIC_KEYS are out of step');

/** topic name → its text (heading included). */
export const GUIDE = Object.freeze(Object.fromEntries(TOPIC_KEYS.map(([key], i) => [key, blocks[i]])));
/** The topics the assistant can read on request: name → what it covers. */
export const GUIDE_TOPICS = Object.freeze(Object.fromEntries(TOPIC_KEYS.filter(([key]) => !['about', 'navigation'].includes(key))));
/** Sent with every question. */
export const GUIDE_BASICS = `${GUIDE.about}\n\n${GUIDE.navigation}`;
