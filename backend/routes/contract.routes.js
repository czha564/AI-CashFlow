
// backend/routes/contract.routes.js
const multer = require('multer');
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB (keep consistent with mobile upload)
});

const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/auth.middleware');
router.use(authMiddleware);

// 从 controller 引入刚刚写的函数
const {
  getAllContracts,
  getContractById,
  getRecentContracts, // ✅ 新增
  createContract,
  updateContract,
  createPaymentTerm,
  updatePaymentTerm,
  recalculateAllStatuses,
  getOriginalContractPreviewUrl,
  getOriginalContractDownloadUrl,
  uploadPaymentInvoice,
  getPaymentInvoicePreviewUrl,
  deletePaymentTerm,
  deleteContract,
} = require('../controllers/contract.controller');

// 如果需要登录校验，可以参考 transaction.routes.js 把中间件加上
// 例如： const { authMiddleware } = require('../middleware/auth');
// 然后 router.get('/', authMiddleware, getAllContracts);

// 列表
// ✅ Recent uploads - MUST be before "/:id"
router.get('/recent', getRecentContracts);

// ✅ Daily status recalculation - MUST be before "/:id"
router.post('/recalculate-statuses', recalculateAllStatuses);


router.get('/', getAllContracts);

router.get('/:id/original/preview-url', getOriginalContractPreviewUrl);
router.get('/:id/original/download-url', getOriginalContractDownloadUrl);

// 详情（一定要放在 '/' 下面也没问题）
// /api/contract/:id
router.get('/:id', getContractById);

// 新建
router.post('/', createContract);

// PUT /api/contract/:id
router.put('/:id', updateContract);

// ✅ 删除合同（DB + S3 + 相关 payment）
router.delete('/:id', deleteContract);

// 为合同新增一条 Payment Term
// POST /api/contract/:id/payment-terms
router.post('/:id/payment-terms', createPaymentTerm);

// 编辑某条 Payment Term
// PUT /api/contract/:id/payment-terms/:termId
router.put('/:id/payment-terms/:termId', updatePaymentTerm);

// ✅ 删除某条 Payment Term
router.delete('/:id/payment-terms/:termId', deletePaymentTerm);

// Daily Status Recalculation - for cron job or manual trigger
// POST /api/contract/recalculate-statuses
// router.post('/recalculate-statuses', recalculateAllStatuses);

// 上传 invoice（编辑 payment term 时）
router.post(
  '/:id/payment-terms/:termId/invoice',
  upload.single('file'),
  uploadPaymentInvoice
);

// 预览 invoice（signed preview url）
router.get(
  '/:id/payment-terms/:termId/invoice/preview-url',
  getPaymentInvoicePreviewUrl
);

module.exports = router;
