const { asyncHandler } = require('../utils/errorHandler');
const { successResponse, errorResponse } = require('../utils/response');
const {
    getNotificationData,
    getCalendarData,
    getPaymentsByDate
} = require('../services/home.service');

// @desc    Get notifications and financial summary
// @route   GET /api/home/notifications
// @access  Private
const getNotification = asyncHandler(async (req, res) => {
    // Get organization_id from authenticated user (via middleware) or query params
    const organizationId = req.auth?.orgId || req.query.organization_id;

    if (!organizationId) {
        return errorResponse(res, 400, 'Organization ID is required');
    }

    const notificationData = await getNotificationData(organizationId);

    return successResponse(
        res,
        200,
        'Notification data retrieved successfully',
        notificationData
    );
});

// @desc    Get calendar data with payment terms
// @route   GET /api/home/calendar
// @access  Private
const getCalendar = asyncHandler(async (req, res) => {
    // Get organization_id from authenticated user (via middleware) or query params
    const organizationId = req.auth?.orgId || req.query.organization_id;
    const { start_date, end_date } = req.query;

    if (!organizationId) {
        return errorResponse(res, 400, 'Organization ID is required');
    }

    const calendarData = await getCalendarData(
        organizationId,
        start_date,
        end_date
    );

    return successResponse(
        res,
        200,
        'Calendar data retrieved successfully',
        calendarData
    );
});

// @desc    Get payment details for a specific date
// @route   GET /api/home/calendar/:date
// @access  Private
const getDateDetails = asyncHandler(async (req, res) => {
    const { date } = req.params;
    // Get organization_id from authenticated user (via middleware) or query params
    const organizationId = req.auth?.orgId || req.query.organization_id;

    if (!organizationId) {
        return errorResponse(res, 400, 'Organization ID is required');
    }

    if (!date) {
        return errorResponse(res, 400, 'Date parameter is required');
    }

    // Validate date format (YYYY-MM-DD)
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(date)) {
        return errorResponse(res, 400, 'Invalid date format. Use YYYY-MM-DD');
    }

    const payments = await getPaymentsByDate(organizationId, date);

    return successResponse(
        res,
        200,
        `Payment details for ${date} retrieved successfully`,
        {
            date,
            payments,
            count: payments.length
        }
    );
});

module.exports = {
    getNotification,
    getCalendar,
    getDateDetails
};
