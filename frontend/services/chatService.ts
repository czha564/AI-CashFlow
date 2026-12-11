import { getAuthHeaders } from '../lib/auth';

const API_BASE_URL = import.meta.env.VITE_API_URL || '';


export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatResponse {
  text: string;
  role: 'assistant';
}

/**
 * 发送聊天消息到后端
 */
export const sendCashflowChat = async (
  message: string,
  history: ChatMessage[]
): Promise<ChatResponse> => {
  const url = `${API_BASE_URL}/api/analytics/cashflow/chat`;

  const response = await fetch(url, {
    method: 'POST',
    headers: await getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify({
      message,
      history
    }),
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const err: any = new Error(body.error || 'Failed to send message');
    err.status = response.status;
    throw err;
  }

  return await response.json();
};