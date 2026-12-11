import { getAuthHeaders } from '../lib/auth';

const API_BASE_URL = import.meta.env.VITE_API_URL || '';

export interface NotificationData {
  pendingPayments: any[];
  overduePayments: any[];
  cashBalance: number;
  minSafeBalance: number;
  totalPending: number;
  totalOverdue: number;
  pendingCount: number;
  overdueCount: number;
}

export interface CalendarData {
  [date: string]: any[];
}

export interface DateDetailsResponse {
  date: string;
  payments: any[];
  count: number;
}

// In-memory cache
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes TTL
let notificationCache: { data: NotificationData; timestamp: number; orgId: string } | null = null;
const calendarCache: Map<string, { data: CalendarData; timestamp: number }> = new Map();

// Clear cache (useful when data changes)
export const clearHomeCache = () => {
  notificationCache = null;
  calendarCache.clear();
};

// Get notifications and financial summary
export const getNotifications = async (organizationId: string, forceRefresh = false): Promise<NotificationData> => {
  // Check cache first
  if (!forceRefresh && notificationCache &&
      notificationCache.orgId === organizationId &&
      Date.now() - notificationCache.timestamp < CACHE_TTL) {
    return notificationCache.data;
  }

  try {
    const response = await fetch(
      `${API_BASE_URL}/api/home/notifications?organization_id=${organizationId}`,
      {
        method: 'GET',
        headers: await getAuthHeaders(),
        credentials: 'include', // Include cookies if using session auth
      }
    );

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const result = await response.json();
    const data = result.data;

    // Store in cache
    notificationCache = { data, timestamp: Date.now(), orgId: organizationId };

    return data;
  } catch (error) {
    console.error('Error fetching notifications:', error);
    throw error;
  }
};

// Get calendar data
export const getCalendar = async (
  organizationId: string,
  startDate?: string,
  endDate?: string,
  forceRefresh = false
): Promise<CalendarData> => {
  const cacheKey = `${organizationId}-${startDate}-${endDate}`;

  // Check cache first
  if (!forceRefresh) {
    const cached = calendarCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
      return cached.data;
    }
  }

  try {
    let url = `${API_BASE_URL}/api/home/calendar?organization_id=${organizationId}`;
    if (startDate) url += `&start_date=${startDate}`;
    if (endDate) url += `&end_date=${endDate}`;

    const response = await fetch(url, {
      method: 'GET',
      headers: await getAuthHeaders(),
      credentials: 'include',
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const result = await response.json();
    const data = result.data;

    // Store in cache
    calendarCache.set(cacheKey, { data, timestamp: Date.now() });

    return data;
  } catch (error) {
    console.error('Error fetching calendar:', error);
    throw error;
  }
};

// Get payment details for a specific date
export const getDateDetails = async (
  organizationId: string,
  date: string
): Promise<DateDetailsResponse> => {
  try {
    const response = await fetch(
      `${API_BASE_URL}/api/home/calendar/${date}?organization_id=${organizationId}`,
      {
        method: 'GET',
        headers: await getAuthHeaders(),
        credentials: 'include',
      }
    );

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const result = await response.json();
    return result.data;
  } catch (error) {
    console.error('Error fetching date details:', error);
    throw error;
  }
};
