import { getAuthHeaders } from '../lib/auth';

const API_BASE_URL = import.meta.env.VITE_API_URL || '';

export interface CustomerCreateData {
  customer_name: string;
  identity_number: string;
  contact_email: string;
  contact_person?: string;
  organization_id?: string;
}
export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// Get all customers
export const getCustomers = async (organizationId?: string): Promise<any[]> => {
  try {
    let url = `${API_BASE_URL}/api/customers`;
    if (organizationId) {
      url += `?organization_id=${organizationId}`;
    }

    const response = await fetch(url, {
      method: 'GET',
      headers: await getAuthHeaders(),
      credentials: 'include',
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const result = await response.json();
    return result;
  } catch (error) {
    console.error('Error fetching customers:', error);
    throw error;
  }
};

// Create a new customer
export const createCustomer = async (customerData: CustomerCreateData): Promise<any> => {
  try {
    const response = await fetch(`${API_BASE_URL}/api/customers`, {
      method: 'POST',
      headers: await getAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify(customerData),
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.error || `HTTP error! status: ${response.status}`);
    }

    const result = await response.json();
    return result;
  } catch (error) {
    console.error('Error creating customer:', error);
    throw error;
  }
};


import { ClientBehaviorStats } from '../types'; 

export interface CustomerCreateData {
  customer_name: string;
  identity_number: string;
  contact_email: string;
  contact_person?: string;
  organization_id?: string;
}

export const getCustomerBehavior = async (clientId: string): Promise<ClientBehaviorStats> => {
  try {
    const response = await fetch(`${API_BASE_URL}/api/customers/${clientId}/behavior`, {
      method: 'GET',
      headers: await getAuthHeaders(),
      credentials: 'include',
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.message || `HTTP error! status: ${response.status}`);
    }

    const result: ClientBehaviorStats = await response.json();
    return result;
  } catch (error) {
    console.error(`Error fetching behavior for customer ${clientId}:`, error);
    throw error;
  }
};

export const updateCustomer = async (customerId: string, updateData: Partial<CustomerCreateData>): Promise<any> => {
  try {
    const response = await fetch(`${API_BASE_URL}/api/customers/${customerId}`, { 
      method: 'PUT',
      headers: await getAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify(updateData),
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.error || `HTTP error! status: ${response.status}`);
    }

    const result = await response.json();
    return result;
  } catch (error) {
    console.error(`Error updating customer ${customerId}:`, error);
    throw error;
  }
};

export const deleteCustomer = async (customerId: string): Promise<void> => {
  try {
    const response = await fetch(`${API_BASE_URL}/api/customers/${customerId}`, { 
      method: 'DELETE',
      headers: await getAuthHeaders(),
      credentials: 'include',
    }); 
    if (!response.ok) {
      const errorData = await response.json();
      throw new ApiError(
        errorData.error || 'Delete failed', 
        response.status, 
        errorData.code
        );
    } 
  } catch (error) {
    console.error(`Error deleting customer ${customerId}:`, error);
    throw error;
  } 
};