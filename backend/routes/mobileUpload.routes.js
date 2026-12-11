const express = require('express');
const router = express.Router();

const {
  createSession,
  refreshToken,
  getSessionStatus,
} = require('../controllers/mobileUpload.controller');

// 创建会话（PC端调用）
router.post('/sessions', createSession);

// 30秒刷新 token（PC端调用）
router.post('/sessions/:sessionId/refresh-token', refreshToken);

// PC端查询状态（轮询用）
router.get('/sessions/:sessionId/status', getSessionStatus);

module.exports = router;
