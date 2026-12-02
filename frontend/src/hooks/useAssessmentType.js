import { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { useClassContext } from '../context/ClassContext';
import { ASSESSMENT_TYPES, componentLabel, customAssessmentType } from '../config/assessmentTypes';

/**
 * The assessment type a page works with: one of the three built-in ones, or (typeKey "custom")
 * the component named in the address, which an instructor added to a class's grading criteria.
 */
export function useAssessmentType(typeKey) {
  const { componentKey } = useParams();
  const { activeClass, classes } = useClassContext();
  const label = typeKey === 'custom' ? componentLabel([activeClass, ...classes].filter(Boolean), componentKey) : null;
  return useMemo(() => (typeKey === 'custom' ? customAssessmentType(componentKey, label) : ASSESSMENT_TYPES[typeKey]), [typeKey, componentKey, label]);
}
