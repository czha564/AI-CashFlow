import { getAuthHeaders } from '../lib/auth';

const API_BASE_URL = import.meta.env.VITE_API_URL || '';

export interface ProjectCreateData {
  project_name: string;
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

// Get all projects with contracts
export const getProjects = async (organizationId?: string): Promise<any[]> => {
  try {
    let url = `${API_BASE_URL}/api/projects`;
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

    // Transform API response to match frontend Project type
    const transformedProjects = result.map((project: any) => ({
      ...project,
      name: project.project_name, // Frontend uses 'name'
      shortName: project.project_name,
      companyName: project.project_name, // For search compatibility
      entityType: 'Company' as const,
      taxId: project.organization_id || '',
      logo: 'blue',
      activeContracts: project.total_contracts || 0,
      totalRevenue: project.total_revenue || 0,
      outstandingAmount: project.outstanding_amount || 0,
      healthScore: 85,
      // Transform contracts array to match frontend Contract type
      contracts: (project.contracts || []).map((contract: any) => ({
        id: contract.id,
        projectId: contract.project_id,
        customerId: contract.customer_id,
        contractNumber: contract.contract_number,
        clientName: contract.title || 'Untitled Contract',
        amount: contract.total_amount || 0,
        paidAmount: contract.total_paid || 0,
        dueDate: contract.expiration_date || '',
        issueDate: contract.signed_date || '',
        status: contract.status || 'PENDING',
        type: contract.direction || 'receivable',
        archived: false
      }))
    }));

    return transformedProjects;
  } catch (error) {
    console.error('Error fetching projects:', error);
    throw error;
  }
};

// Create a new project
export const createProject = async (projectData: ProjectCreateData): Promise<any> => {
  try {
    const response = await fetch(`${API_BASE_URL}/api/projects`, {
      method: 'POST',
      headers: await getAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify(projectData),
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.error || `HTTP error! status: ${response.status}`);
    }

    const result = await response.json();

    // Transform API response to match frontend Project type
    const transformedProject = {
      ...result,
      name: result.project_name,
      shortName: result.project_name,
      companyName: result.project_name,
      entityType: 'Company' as const,
      taxId: result.organization_id || '',
      logo: 'blue',
      activeContracts: 0,
      totalRevenue: 0,
      outstandingAmount: 0,
      healthScore: 85,
      contracts: []
    };

    return transformedProject;
  } catch (error) {
    console.error('Error creating project:', error);
    throw error;
  }
};

// Delete a project by ID
export const deleteProject = async (projectId: string): Promise<void> => {
  try { 
    const response = await fetch(`${API_BASE_URL}/api/projects/${projectId}`, {
      method: 'DELETE',
      headers: await getAuthHeaders(),
      credentials: 'include',
    });
    if (!response.ok) {
      const errorData = await response.json();
      throw new ApiError(
        errorData.error || 'Delete failed', 
        response.status, 
        errorData.code // { code: 'HAS_CONTRACTS' }
      );
    } 
  } catch (error) {
    console.error('Error deleting project:', error);
    throw error;
  }
};