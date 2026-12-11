const express = require('express');
const { getProjectsController,
    createProjectController, deleteProjectController } = require('../controllers/projects.controller');

const router = express.Router();

router.get('/', getProjectsController);
router.post('/', createProjectController);
router.delete('/:id', deleteProjectController);

module.exports = router;