const { getProjects, createProject, deleteProject } = require('../services/projects.services');

function parsePaging(query) {
    const limit = query?.limit != null ? Number(query.limit) : undefined;
    const offset = query?.offset != null ? Number(query.offset) : undefined;
    return {
        limit: Number.isFinite(limit) ? limit : undefined,
        offset: Number.isFinite(offset) ? offset : undefined
    };
}

const getProjectsController = async (req, res) => {
    try {
        // Use organization_id from authenticated user (set by auth middleware)
        const orgId = req.auth?.orgId;
        if (!orgId) {
            return res.status(403).json({ error: 'No organization associated with user' });
        }
        const paging = parsePaging(req.query);
        const projects = await getProjects(orgId, paging);
        res.status(200).json(projects);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

const createProjectController = async (req, res) => {
    try {
        // Use organization_id from authenticated user (set by auth middleware)
        const orgId = req.auth?.orgId;
        if (!orgId) {
            return res.status(403).json({ error: 'No organization associated with user' });
        }
        const project = await createProject({
            ...req.body,
            organization_id: orgId  // Always use the authenticated user's org
        });
        res.status(201).json(project);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

const deleteProjectController = async (req, res) => {
  const { id } = req.params;

  try {
    await deleteProject(id);
    res.status(200).json({ 
      success: true, 
      message: 'Project deleted successfully' 
    });
  } catch (error) {
    if (error.code === 'HAS_CONTRACTS') {
      return res.status(409).json({ 
        error: error.message,
        code: 'HAS_CONTRACTS' 
      });
    }
    
    if (error.code === 'DB_CONSTRAINT_VIOLATION') {
      return res.status(409).json({ 
        error: 'Cannot delete: Project is linked to other records.',
        code: 'DB_CONSTRAINT_VIOLATION'
      });
    }
    console.error('Delete Project Error:', error);
    res.status(500).json({ error: error.message || 'Server error' });
  }
};


module.exports = {
    getProjectsController,
    createProjectController,
    deleteProjectController
};
