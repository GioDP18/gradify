import { apiClient } from './apiClient';

const data = (r) => r.data.data;

/** Administrator: instructor accounts. */
export const listAccounts = () => apiClient.get('/admin/users').then(data);
export const createInstructor = (account) => apiClient.post('/admin/users', account).then(data);
export const setAccountStatus = (id, status) => apiClient.put(`/admin/users/${id}/status`, { status }).then(data);
export const setAccountPassword = (id, password) => apiClient.put(`/admin/users/${id}/password`, { password }).then(data);

/** Administrator: system settings. { instructorCriteria } = instructors may grade with their own weights. */
export const getSettings = () => apiClient.get('/admin/settings').then(data);
export const updateSettings = (changes) => apiClient.patch('/admin/settings', changes).then(data);
