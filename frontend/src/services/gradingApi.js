import { apiClient } from './apiClient';
import { filenameFromDisposition, saveBlob } from '../utils/download';

const data = (r) => r.data.data;

export const getClassGrades = (period, classId) => apiClient.get(`/grading/${period}`, { params: { classId } }).then(data);
export const getStudentGrade = (period, classId, studentId) => apiClient.get(`/grading/${period}/student/${studentId}`, { params: { classId } }).then(data);
export const getStudentGradesAcrossClasses = (studentId) => apiClient.get(`/grading/student/${studentId}`).then(data);
export const recalculateClass = (classId) => apiClient.post('/grading/recalculate', { classId }).then(data);
export const recalculateStudent = (classId, studentId) => apiClient.post('/grading/recalculate', { classId, studentId }).then(data);
// Grading criteria of one class (its instructor manages them): period weights and the components of each period.
export const getClassCriteria = (classId) => apiClient.get('/grading/configuration', { params: { classId } }).then(data);
export const saveClassCriteria = (classId, { periodWeights, periods, combined }) => apiClient.put('/grading/configuration', { classId, periodWeights, periods, combined: combined === true }, { timeout: 120000 }).then(data);
export const resetClassCriteria = (classId) => apiClient.delete('/grading/configuration', { params: { classId }, timeout: 120000 }).then(data);

// Sharing one student's grading sheet with that student (private link, optional time limit).
export const getGradeShare = (classId, studentId) => apiClient.get(`/grading/share/${studentId}`, { params: { classId } }).then(data);
export const setGradeShare = (classId, studentId, durationHours, scope) => apiClient.put(`/grading/share/${studentId}`, { classId, durationHours, scope }).then(data);
export const stopGradeShare = (classId, studentId) => apiClient.delete(`/grading/share/${studentId}`, { params: { classId } }).then(data);
// The same for several students at once: { shared, emailed, noEmail: [names], emailFailed: [names], … }.
export const setGradeShareMany = (classId, studentIds, { durationHours, scope, email }) =>
  apiClient.post('/grading/share/bulk', { classId, studentIds, durationHours, scope, email }, { timeout: 120000 }).then(data);
export const stopGradeShareMany = (classId, studentIds) => apiClient.post('/grading/share/bulk/stop', { classId, studentIds }).then(data);
export const emailGradeShare = (classId, studentId) => apiClient.post(`/grading/share/${studentId}/email`, { classId }, { timeout: 45000 }).then(data);

async function download(url, params, fallback) {
  const response = await apiClient.get(url, { params, responseType: 'blob' });
  saveBlob(response.data, filenameFromDisposition(response.headers['content-disposition'], fallback));
}

export const exportClassGrades = (period, classId, format) => download(`/grading/${period}/export`, { classId, format }, `evsu-grades.${format}`);
export const exportStudentReport = (period, classId, studentId, format) =>
  download(`/grading/${period}/student/${studentId}/export`, { classId, format }, `evsu-grade-report.${format}`);
