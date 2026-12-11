const crypto = require('crypto');
const { extractContract } = require('../services/extract.service');
const { getS3Url } = require('../services/s3service');
const { supabase } = require('../config/supabase');

// ===== 内存版存储（开发/演示可用，上线建议换 Redis） =====
/**
 * sessions: sessionId -> {
 *   createdAt, expiresAt,
 *   status:
  'WAITING'
| 'RECEIVING'
| 'STORING'
| 'SUBMITTING'
| 'EXTRACTING'
| 'DONE'
| 'FAILED'
| 'EXPIRED'
,
 *   lastUpload: { originalname, mimetype, size } | null,
 *   result: any | null,
 *   error: string | null
 * }
 */
const sessions = new Map();

/**
 * tokens: token -> { sessionId, expiresAt, used }
 * 30秒过期 + 一次性使用
 */
const tokens = new Map();

// ===== 可调参数 =====
const SESSION_TTL_MS = 30 * 60 * 1000;  // 会话 30 分钟（开发环境避免频繁 404）
const TOKEN_TTL_MS = 2 * 60 * 1000;  // token  2分钟

function now() {
  return Date.now();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomId(prefix) {
  return `${prefix}_${crypto.randomBytes(16).toString('hex')}`;
}

function createTokenForSession(sessionId) {
  const token = randomId('tok');
  const expiresAt = now() + TOKEN_TTL_MS;

  tokens.set(token, {
    sessionId,
    expiresAt,
    used: false,
  });

  return { token, expiresAt };
}

function isExpired(ts) {
  return typeof ts === 'number' && ts <= now();
}

function cleanupExpired() {
  // sessions cleanup
  for (const [sid, s] of sessions.entries()) {
    if (isExpired(s.expiresAt)) {
      sessions.delete(sid);
    }
  }
  // tokens cleanup
  for (const [t, meta] of tokens.entries()) {
    if (meta.used || isExpired(meta.expiresAt)) {
      tokens.delete(t);
    }
  }
}

function requireSession(sessionId) {
  cleanupExpired();
  const session = sessions.get(sessionId);
  if (!session) return null;
  if (isExpired(session.expiresAt)) {
    sessions.delete(sessionId);
    return null;
  }
  return session;
}

function readBearerToken(req) {
  const auth = req.headers.authorization || '';
  // "Bearer xxx"
  const parts = auth.split(' ');
  if (parts.length === 2 && parts[0].toLowerCase() === 'bearer') return parts[1];
  return '';
}

// ===== Controllers =====

/**
 * POST /api/mobile-upload/sessions
 * PC端：创建会话，返回 sessionId + 30秒token
 */
exports.createSession = async (req, res) => {
  console.log('[mobileUpload.controller] createSession called');

  try {
    cleanupExpired();

    const sessionId = randomId('ms');
    const createdAt = now();
    const expiresAt = createdAt + SESSION_TTL_MS;
    const { orgId, userId } = req.auth || {};

    // 获取 orgName（用于 AI 提取识别交易对手）
    let orgName = null;
    if (orgId) {
      try {
        const { data: orgData, error: orgError } = await supabase
          .from('organizations')
          .select('organization_name')
          .eq('id', orgId)
          .single();

        if (!orgError && orgData) {
          orgName = orgData.organization_name;
          console.log(`[mobileUpload.controller] Using orgName: ${orgName} for orgId: ${orgId}`);
        } else {
          console.warn(`[mobileUpload.controller] Failed to fetch orgName for orgId: ${orgId}`, orgError);
        }
      } catch (orgErr) {
        console.warn('[mobileUpload.controller] Error fetching organization name:', orgErr);
      }
    }

    sessions.set(sessionId, {
      createdAt,
      expiresAt,
      status: 'WAITING',
      lastUpload: null,
      result: null,
      error: null,
      orgId: orgId || null,
      orgName: orgName || null,
      userId: userId || null,
    });

    const { token, expiresAt: tokenExpiresAt } = createTokenForSession(sessionId);

    return res.status(200).json({
      status: 'success',
      data: {
        sessionId,
        token,
        tokenExpiresInSec: Math.floor((tokenExpiresAt - now()) / 1000),
        sessionExpiresInSec: Math.floor((expiresAt - now()) / 1000),
      },
    });
  } catch (err) {
    console.error('Error in createSession:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Failed to create mobile upload session',
      detail: err.message,
    });
  }
};

/**
 * POST /api/mobile-upload/sessions/:sessionId/refresh-token
 * PC端：每30秒刷新二维码token
 */
exports.refreshToken = async (req, res) => {
  const { sessionId } = req.params;
  console.log('[mobileUpload.controller] refreshToken called:', sessionId);

  try {
    const session = requireSession(sessionId);
    if (!session) {
      return res.status(404).json({
        status: 'error',
        message: 'Session not found or expired',
      });
    }

    // 如果已经完成/失败，你也可以选择不再刷新token
    if (session.status === 'DONE' || session.status === 'FAILED') {
      return res.status(400).json({
        status: 'error',
        message: `Session already ${session.status}, token refresh not allowed`,
      });
    }

    const { token, expiresAt } = createTokenForSession(sessionId);

    return res.status(200).json({
      status: 'success',
      data: {
        sessionId,
        token,
        tokenExpiresInSec: Math.floor((expiresAt - now()) / 1000),
      },
    });
  } catch (err) {
    console.error('Error in refreshToken:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Failed to refresh token',
      detail: err.message,
    });
  }
};

/**
 * POST /api/mobile-upload/sessions/:sessionId/upload
 * 手机端：上传拍照图片
 * 依赖 route 使用 multer.single('file') => req.file
 * Header: Authorization: Bearer <token>
 */
exports.uploadFromMobile = async (req, res) => {
  const { sessionId } = req.params;
  console.log('[mobileUpload.controller] uploadFromMobile called:', sessionId);

  try {
    const session = requireSession(sessionId);
    if (!session) {
      return res.status(404).json({
        status: 'error',
        message: 'Session not found or expired',
      });
    }

    // 1) 校验 token
    const token = readBearerToken(req);
    if (!token) {
      return res.status(401).json({
        status: 'error',
        message: 'Missing Bearer token',
      });
    }

    cleanupExpired();
    const tokenMeta = tokens.get(token);
    if (!tokenMeta) {
      return res.status(401).json({
        status: 'error',
        message: 'Invalid or expired token',
      });
    }
    if (tokenMeta.used) {
      return res.status(401).json({
        status: 'error',
        message: 'Token has been used',
      });
    }
    if (tokenMeta.sessionId !== sessionId) {
      return res.status(403).json({
        status: 'error',
        message: 'Token does not match this session',
      });
    }

    // 标记一次性 token 已使用
    // tokenMeta.used = true;
    // tokens.set(token, tokenMeta);

    // 2) 校验文件
    // if (!req.file) {
    //   console.warn('No file received in request');
    //   return res.status(400).json({
    //     status: 'error',
    //     message: 'No file uploaded. Please upload an image captured from camera.',
    //   });
    // }

    // 2) 校验文件（先确认真的收到了文件）
    if (!req.file) {
      return res.status(400).json({
        status: 'error',
        message: 'No file uploaded. Please upload an image captured from camera.',
      });
    }
    // ✅ 收到文件（Receiving image...)
    session.status = 'RECEIVING';
    session.lastUpload = {
      originalname: req.file.originalname,
      mimetype: req.file.mimetype,
      size: req.file.size,
    };
    session.error = null;
    session.result = null;
    sessions.set(sessionId, session);


    // ✅ 最后再标记一次性 token 已使用（避免失败导致无法重试）
    tokenMeta.used = true;
    tokens.set(token, tokenMeta);


    console.log(`Received file: ${req.file.originalname} (${req.file.mimetype}), size=${req.file.size}`);

    // 3) 更新 session 状态为已上传
    // session.status = 'UPLOADED';
    // session.lastUpload = {
    //   originalname: req.file.originalname,
    //   mimetype: req.file.mimetype,
    //   size: req.file.size,
    // };
    // session.error = null;
    // session.result = null;
    // sessions.set(sessionId, session);

    // 4) 立刻返回给手机：上传成功（不阻塞手机等待 AI）
    res.status(200).json({
      status: 'success',
      message: 'Upload received. AI extraction will start automatically.',
    });

    // 5) 异步触发 AI 提取（不 await，不阻塞响应）
    (async () => {
      try {
        const current = requireSession(sessionId);
        if (!current) return;

        current.status = 'STORING';
        sessions.set(sessionId, current);
        await sleep(800);

        current.status = 'SUBMITTING';
        sessions.set(sessionId, current);
        console.log(`[mobileUpload.controller] starting extraction for session=${sessionId}`);
        await sleep(800);

        current.status = 'EXTRACTING';
        sessions.set(sessionId, current);

        // 关键：extractContract 需要 req.files 数组
        const filesForExtract = [req.file];
        // 传 org 信息给 AI，便于填充 organization_name / 识别对手方
        const result = await extractContract(filesForExtract, {
          orgName: current.orgName,
          orgId: current.orgId,
        });

        const done = requireSession(sessionId);
        if (!done) return;

        done.status = 'DONE';
        done.result = result;  // 原样保存 AI 输出
        done.s3Key = result.uploaded_files?.[0]?.s3_key;  // 保存 S3 key
        done.error = null;
        sessions.set(sessionId, done);

        console.log(`[mobileUpload.controller] extraction DONE for session=${sessionId}`);
      } catch (e) {
        const failed = requireSession(sessionId);
        if (!failed) return;

        failed.status = 'FAILED';
        failed.error = e?.message || String(e);
        sessions.set(sessionId, failed);

        console.error(`[mobileUpload.controller] extraction FAILED for session=${sessionId}`, e);
      }
    })();

  } catch (err) {
    console.error('Error in uploadFromMobile:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Mobile upload failed',
      detail: err.message,
    });
  }
};

/**
 * GET /api/mobile-upload/sessions/:sessionId/status
 * PC端：轮询状态，拿到结果
 */
exports.getSessionStatus = async (req, res) => {
  const { sessionId } = req.params;

  try {
    const session = requireSession(sessionId);
    if (!session) {
      return res.status(404).json({
        status: 'error',
        message: 'Session not found or expired',
      });
    }

    return res.status(200).json({
      status: 'success',
      data: {
        sessionId,
        status: session.status,
        sessionExpiresInSec: Math.floor((session.expiresAt - now()) / 1000),
        lastUpload: session.lastUpload,
        extracted: session.result?.extracted || null,
        result: session.result || null,
        error: session.error,
        fileUrl: session.s3Key ? await getS3Url(session.s3Key) : null,
        s3Key: session.s3Key || session.result?.uploaded_files?.[0]?.s3_key || null,
        organizationId: session.orgId || null,
      },
    });
  } catch (err) {
    console.error('Error in getSessionStatus:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Failed to get session status',
      detail: err.message,
    });
  }
};
