import { sendSuccess } from '../utils/response.js';
import * as classService from '../services/class.service.js';
import { body } from 'express-validator';
import { Router } from 'express';
import * as controller from '../controllers/class.controller.js';
import { validate } from '../middleware/validate.js';
import { idParam } from '../validators/common.validators.js';
import { createClassRules, updateClassRules, listClassRules } from '../validators/class.validators.js';
import { enrollRules, enrollmentStatusRules } from '../validators/student.validators.js';
import * as enrollment from '../controllers/enrollment.controller.js';
import { importClass, MAX_CLASS_LIST_STUDENTS } from '../services/classImport.service.js';

const router = Router();

router.get('/', validate(listClassRules), controller.list);
router.post('/', validate(createClassRules), controller.create);
// A class and its students in one step, from a class list the app read (see classImport.service.js).
router.post(
  '/import',
  validate([
    ...createClassRules,
    body('students').isArray({ min: 1, max: MAX_CLASS_LIST_STUDENTS }).withMessage(`The list must have 1 to ${MAX_CLASS_LIST_STUDENTS} students.`),
    body('dryRun').optional().isBoolean({ strict: true }).withMessage('That choice is not valid.'),
    body('skipInvalid').optional().isBoolean({ strict: true }).withMessage('That choice is not valid.'),
  ]),
  async (req, res) => {
    const result = await importClass(req.user.id, req.body, { dryRun: req.body.dryRun === true, skipInvalid: req.body.skipInvalid === true }, req);
    return sendSuccess(res, result, { status: result.dryRun ? 200 : 201 });
  },
);
router.get('/:id', validate([idParam()]), controller.get);
router.put('/:id', validate([idParam(), ...updateClassRules]), controller.update);
// DELETE archives the class; academic records are never destroyed.
router.delete('/:id', validate([idParam()]), controller.archive);
router.post('/:id/restore', validate([idParam()]), controller.restore);
// QR self-enrollment: on/off, and a new private link (old QR codes stop working).
router.put('/:id/self-enrollment', validate([idParam(), body('open').isBoolean({ strict: true }).withMessage('That choice is not valid.')]), async (req, res) =>
  sendSuccess(res, await classService.setSelfEnrollment(req.user.id, req.params.id, req.body.open, req)),
);
router.post('/:id/self-enrollment/link', validate([idParam()]), async (req, res) =>
  sendSuccess(res, await classService.regenerateJoinToken(req.user.id, req.params.id, req)),
);

// Enrollments (class roster)
router.get('/:id/enrollments', validate([idParam()]), enrollment.roster);
router.post('/:id/enrollments', validate([idParam(), ...enrollRules]), enrollment.enroll);
router.put('/:id/enrollments/:studentId', validate([idParam(), idParam('studentId'), ...enrollmentStatusRules]), enrollment.setStatus);
router.delete('/:id/enrollments/:studentId', validate([idParam(), idParam('studentId')]), enrollment.remove);

export default router;
