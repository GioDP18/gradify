import { Router } from 'express';
import { body, query } from 'express-validator';
import { validate } from '../middleware/validate.js';
import { requireTrustedOrigin } from '../middleware/originCheck.js';
import * as grading from '../services/grading/grading.service.js';
import { sendSuccess } from '../utils/response.js';

/**
 * Grading criteria, per class. The instructor of a class reads and changes its criteria: the
 * period weights, and the components of each period (rename, re-weight, add, remove).
 *   GET    /?classId=   the class's criteria
 *   PUT    /            save them ({ classId, periodWeights, periods, combined })
 *                        combined: true = compute all scores of the term as one (no period weights)
 *   DELETE /?classId=   go back to the default criteria
 */
const router = Router();

const classIdQuery = query('classId').isMongoId().withMessage('Choose a class.');

router.get('/', validate([classIdQuery]), async (req, res) => sendSuccess(res, await grading.getClassCriteria(req.user.id, req.validatedQuery.classId)));
router.put(
  '/',
  requireTrustedOrigin,
  validate([
    body('classId').isMongoId().withMessage('Choose a class.'),
    body('combined').optional().isBoolean({ strict: true }).withMessage('The grading criteria are not valid.'),
    body('periodWeights').if(body('combined').not().equals('true')).isObject().withMessage('The grading criteria are not valid.'),
    body('periods').isObject().withMessage('The grading criteria are not valid.'),
  ]),
  async (req, res) => sendSuccess(res, await grading.updateClassCriteria(req.user.id, req.body.classId, { periodWeights: req.body.periodWeights, periods: req.body.periods, combined: req.body.combined === true }, req)),
);
router.delete('/', requireTrustedOrigin, validate([classIdQuery]), async (req, res) =>
  sendSuccess(res, await grading.restoreDefaultCriteria(req.user.id, req.validatedQuery.classId, req)),
);

export default router;
