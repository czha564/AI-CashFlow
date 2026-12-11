const express = require('express');
const router = express.Router();


const analyticsController = require('../../controllers/analyticsController');
const {
  getCashflowInsightHandler,
  getCashflowInsightItemsHandler,
  getCashflowInsightItemsSummaryHandler
} = require('../../controllers/cashflowInsightController');
const chatController = require('../../controllers/chatController');

// GET /api/analytics/cashflow?period=week
router.get('/', analyticsController.getCashflowAnalytics);

// GET /api/analytics/cashflow/insight?period=month
router.get('/insight', getCashflowInsightHandler);

// GET /api/analytics/cashflow/insight/items/summary?period=month
router.get('/insight/items/summary', getCashflowInsightItemsSummaryHandler);

// GET /api/analytics/cashflow/insight/items?period=month&module=ar_overdue
router.get('/insight/items', getCashflowInsightItemsHandler);

// POST /api/analytics/cashflow/chat
router.post('/chat', chatController.chatController);
    
module.exports = router;

