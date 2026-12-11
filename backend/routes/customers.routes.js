const express = require('express');
const {
  getCustomersController,
  createCustomerController,
  getCustomerBehaviorController,
  matchCustomerController,
  updateCustomerController,
  deleteCustomerController
} = require('../controllers/customers.controller');


const router = express.Router();

router.get('/', getCustomersController);
router.post('/', createCustomerController);

router.post('/match', matchCustomerController);

router.get('/:id/behavior', getCustomerBehaviorController);

router.put('/:id', updateCustomerController);
router.delete('/:id', deleteCustomerController);

module.exports = router;