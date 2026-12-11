import { supabase } from './supabase';

/**
 * Session timeout callback - will be set by App component
 * This allows us to show a notification and redirect to landing page
 */
let onSessionTimeout: (() => void) | null = null;

export const setSessionTimeoutCallback = (callback: () => void) => {
  onSessionTimeout = callback;
};

/**
 * Enhanced fetch wrapper with automatic token refresh and session timeout handling
 */
export const authenticatedFetch = async (
  url: string,
  options: RequestInit = {}
): Promise<Response> => {
  try {
    // Get current session and check if token needs refresh
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();

    if (sessionError || !session) {
      console.log('[API] Token expired - triggering silent logout');
      if (onSessionTimeout) {
        onSessionTimeout();
      }
      // Return a 401 response instead of throwing
      return new Response(JSON.stringify({ error: 'Session expired' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // Check if token is about to expire (within 30 minutes)
    // Being proactive ensures we always have a fresh token
    const expiresAt = session.expires_at || 0;
    const now = Math.floor(Date.now() / 1000);
    const timeUntilExpiry = expiresAt - now;

    // If token expires in less than 30 minutes, refresh it proactively
    if (timeUntilExpiry < 1800) {
      console.log(`[API] Token expiring in ${Math.floor(timeUntilExpiry / 60)} minutes, refreshing...`);
      const { data: { session: newSession }, error: refreshError } = await supabase.auth.refreshSession();

      if (refreshError || !newSession) {
        console.log('[API] Token refresh failed - triggering silent logout');
        if (onSessionTimeout) {
          onSessionTimeout();
        }
        // Return a 401 response instead of throwing
        return new Response(JSON.stringify({ error: 'Session expired' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      console.log('[API] Token refreshed successfully, new expiry:', new Date(newSession.expires_at! * 1000).toLocaleString());
    }

    // Get fresh token after potential refresh
    const { data: { session: currentSession } } = await supabase.auth.getSession();

    if (!currentSession) {
      console.log('[API] No session after refresh - triggering silent logout');
      if (onSessionTimeout) {
        onSessionTimeout();
      }
      // Return a 401 response instead of throwing
      return new Response(JSON.stringify({ error: 'Session expired' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // Add authentication header
    const headers = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${currentSession.access_token}`,
      ...options.headers,
    };

    // Make the request
    const response = await fetch(url, {
      ...options,
      headers,
      credentials: 'include',
    });

    // Handle 401 Unauthorized
    if (response.status === 401) {
      console.log('[API] 401 Unauthorized - triggering silent logout');
      if (onSessionTimeout) {
        onSessionTimeout();
      }
      // Return the 401 response to let callers handle it silently
      return response;
    }

    return response;
  } catch (error) {
    // If it's a network error or other error, log it but don't show to user
    console.log('[API] Request failed (suppressed):', error);
    // Return a generic error response instead of throwing
    return new Response(JSON.stringify({ error: 'Request failed' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
};

/**
 * Helper function to get API base URL
 */
export const getApiBaseUrl = (): string => {
  // Default to same-origin so production (nginx) can reverse-proxy /api to backend.
  // If you deploy frontend/backend separately, set VITE_API_URL to your backend origin (e.g. https://api.example.com).
  return import.meta.env.VITE_API_URL || '';
};

/**
 * Convenience wrapper for GET requests
 */
export const apiGet = async (endpoint: string): Promise<any> => {
  const url = `${getApiBaseUrl()}${endpoint}`;
  const response = await authenticatedFetch(url, { method: 'GET' });

  // If 401, session expired and user is being logged out - return null silently
  if (response.status === 401) {
    console.log('[API] GET request blocked - session expired');
    return null;
  }

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Request failed' }));
    throw new Error(error.error || error.message || `HTTP error! status: ${response.status}`);
  }

  return response.json();
};

/**
 * Convenience wrapper for POST requests
 */
export const apiPost = async (endpoint: string, data: any): Promise<any> => {
  const url = `${getApiBaseUrl()}${endpoint}`;
  const response = await authenticatedFetch(url, {
    method: 'POST',
    body: JSON.stringify(data),
  });

  // If 401, session expired and user is being logged out - return null silently
  if (response.status === 401) {
    console.log('[API] POST request blocked - session expired');
    return null;
  }

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Request failed' }));
    throw new Error(error.error || error.message || `HTTP error! status: ${response.status}`);
  }

  return response.json();
};

/**
 * Convenience wrapper for PUT requests
 */
export const apiPut = async (endpoint: string, data: any): Promise<any> => {
  const url = `${getApiBaseUrl()}${endpoint}`;
  const response = await authenticatedFetch(url, {
    method: 'PUT',
    body: JSON.stringify(data),
  });

  // If 401, session expired and user is being logged out - return null silently
  if (response.status === 401) {
    console.log('[API] PUT request blocked - session expired');
    return null;
  }

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Request failed' }));
    throw new Error(error.error || error.message || `HTTP error! status: ${response.status}`);
  }

  return response.json();
};

/**
 * Convenience wrapper for DELETE requests
 */
export const apiDelete = async (endpoint: string): Promise<any> => {
  const url = `${getApiBaseUrl()}${endpoint}`;
  const response = await authenticatedFetch(url, { method: 'DELETE' });

  // If 401, session expired and user is being logged out - return null silently
  if (response.status === 401) {
    console.log('[API] DELETE request blocked - session expired');
    return null;
  }

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Request failed' }));
    throw new Error(error.error || error.message || `HTTP error! status: ${response.status}`);
  }

  return response.json();
};
