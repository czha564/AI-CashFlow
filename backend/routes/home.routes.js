const express = require('express');
const { getNotification, getCalendar, getDateDetails} = require('../controllers/home.controller');

const router = express.Router();

router.get('/notifications', getNotification);
router.get('/calendar', getCalendar);
router.get('/calendar/:date', getDateDetails);

module.exports = router;