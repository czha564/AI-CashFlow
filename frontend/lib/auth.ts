import { supabase } from './supabase';

/**
 * Get the current session's access token
 * Returns null if user is not authenticated
 *
 * Note: We call getUser() first to validate the token with the server.
 * This triggers an automatic token refresh if the current token is expired.
 * Then we get the (potentially refreshed) session to extract the access_token.
 */
export const getAuthToken = async (): Promise<string | null> => {
  try {
    // Validate token with server (triggers refresh if expired)
    const { error: userError } = await supabase.auth.getUser();

    if (userError) {
      console.warn('Token validation failed:', userError.message);
      return null;
    }

    // Get the (now validated/refreshed) session
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();

    if (sessionError || !session) {
      return null;
    }

    return session.access_token;
  } catch (error) {
    console.error('Error getting auth token:', error);
    return null;
  }
};

/**
 * Get headers with authentication token
 * Includes Authorization header if user is authenticated
 */
export const getAuthHeaders = async (): Promise<HeadersInit> => {
  const token = await getAuthToken();
  
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
  };
  
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  
  return headers;
};
