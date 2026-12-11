const {
  getCashflowInsight,
  getCashflowInsightItems,
  getCashflowInsightItemsSummary
} = require('../services/ai/cashflowInsight.service');

const getCashflowInsightHandler = async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    res.removeHeader('ETag');

    const { orgId } = req.auth;
    const { period, force } = req.query;
    const timeframe = period || 'month';

    if (!['week', 'month', 'year'].includes(timeframe)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid period parameter. Use week, month, or year.'
      });
    }

    try {
      const result = await getCashflowInsight({ orgId, timeframe, force: String(force) === 'true' });
      return res.status(200).json({ success: true, data: result });
    } catch (err) {
      const status =
        err?.statusCode ||
        (err?.code === 'GEMINI_RATE_LIMIT' ? 429 : err?.code === 'GEMINI_FAILED' ? 503 : 500);
      return res.status(status).json({
        success: false,
        error: err?.message ? String(err.message) : String(err),
        code: err?.code || 'INSIGHT_FAILED'
      });
    }
  } catch (error) {
    next(error);
  }
};

const getCashflowInsightItemsHandler = async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    res.removeHeader('ETag');

    const { orgId } = req.auth;
    const { period, module } = req.query;
    const timeframe = period || 'month';
    const moduleKey = String(module || '').trim();

    if (!['week', 'month', 'year'].includes(timeframe)) {
      return res.status(400).json({ success: false, error: 'Invalid period parameter. Use week, month, or year.' });
    }
    const allowed = new Set(['ar_overdue', 'ap_next30', 'ar_next30', 'aging_ar', 'fixed_variable', 'action_plan']);
    if (!allowed.has(moduleKey)) {
      return res.status(400).json({ success: false, error: 'Invalid module parameter.' });
    }

    const result = await getCashflowInsightItems({ orgId, timeframe, moduleKey });
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

const getCashflowInsightItemsSummaryHandler = async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    res.removeHeader('ETag');

    const { orgId } = req.auth;
    const { period } = req.query;
    const timeframe = period || 'month';

    if (!['week', 'month', 'year'].includes(timeframe)) {
      return res.status(400).json({ success: false, error: 'Invalid period parameter. Use week, month, or year.' });
    }

    const result = await getCashflowInsightItemsSummary({ orgId, timeframe });
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getCashflowInsightHandler,
  getCashflowInsightItemsHandler,
  getCashflowInsightItemsSummaryHandler
};

