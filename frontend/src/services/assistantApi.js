import { apiClient } from './apiClient';

const data = (response) => response.data.data;

// The Chat page shows its own signs of work (the typing indicator, the list loading), so its
// requests do not move the progress bar at the top of the page.
const QUIET = { progress: false };

/** Whether the assistant is set up on the server: { available }. */
export const getAssistant = () => apiClient.get('/assistant', QUIET).then(data);

/**
 * Asks the assistant. `messages` is the conversation so far, oldest first, ending with the
 * question: [{ role: 'user' | 'assistant', content }]. `chatId` is the saved chat it continues
 * (none for a new chat). Resolves to { reply, chat }: `chat` is { id, title, updatedAt } when the
 * account keeps its chat history (the conversation was saved there), otherwise null.
 */
export const sendChat = (messages, chatId) =>
  apiClient.post('/assistant/chat', { messages: messages.map(({ role, content }) => ({ role, content })), ...(chatId ? { chatId } : {}) }, { ...QUIET, timeout: 90000 }).then(data);

/** The account's saved chats, newest first: [{ id, title, updatedAt }]. */
export const listChats = () => apiClient.get('/assistant/chats', QUIET).then(data);

/** One saved chat with its messages: { id, title, updatedAt, messages }. */
export const getChat = (id) => apiClient.get(`/assistant/chats/${id}`, QUIET).then(data);

export const deleteChat = (id) => apiClient.delete(`/assistant/chats/${id}`, QUIET).then(data);
