const express = require('express');
const multer = require('multer');
const { handleExtract } = require('../controllers/extract.controller');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(), // 使用内存存储（大文件请谨慎，建议后续改成磁盘/对象存储直传）
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB per file
    files: 10,
  },
});

// 上传文件并处理提取
router.post('/', upload.array('files'), handleExtract);

module.exports = router;