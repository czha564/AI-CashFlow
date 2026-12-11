// controllers/analyticsController.js
const { getCashflowStats } = require('../services/cashflowDashboard');

const getCashflowAnalytics = async (req, res, next) => {
  try {
    const { orgId } = req.auth; 

    const { period } = req.query; // 前端传 ?period=week

    const timeframe = period || 'month';

    // 校验 period 是否合法
    if (!['week', 'month', 'quarter', 'year'].includes(timeframe)) {
      return res.status(400).json({ 
        error: 'Invalid period parameter. Use week, month, quarter, or year.' 
      });
    }

    const data = await getCashflowStats({
      org_id: orgId,     
      timeframe: timeframe
    });

    return res.status(200).json({
      success: true,
      meta: {
        orgId, 
        period: timeframe,
        generatedAt: new Date().toISOString()
      },
      data: data 
    });

  } catch (error) {
    next(error);
  }
};

module.exports = {
  getCashflowAnalytics
};