/**
 * 测试 MOCK 模式功能
 * 测试场景：
 * 1. MOCK模式启用时的基本功能
 * 2. mock-output.json文件不存在时的错误处理
 * 3. MOCK模式下的文件上传模拟
 */

const fs = require('fs');
const path = require('path');
const { extractContract } = require('../services/extract.service');

async function testMockMode() {
  console.log('\n🧪 ========== 测试 MOCK 模式 ==========\n');

  // 保存原始环境变量
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const originalMockExtract = process.env.MOCK_EXTRACT;

  try {
    // 测试1: 启用MOCK模式（通过MOCK_EXTRACT环境变量）
    console.log('📝 测试1: 通过 MOCK_EXTRACT=true 启用MOCK模式');
    process.env.MOCK_EXTRACT = 'true';
    process.env.GEMINI_API_KEY = 'test-key'; // 即使有key，MOCK_EXTRACT优先

    const mockPath = path.join(__dirname, '../services/mock-output.json');
    if (!fs.existsSync(mockPath)) {
      console.error('❌ mock-output.json 不存在，跳过MOCK模式测试');
      console.log('💡 提示: 请先创建 backend/services/mock-output.json 文件');
      return;
    }

    const testFile = {
      buffer: Buffer.from('fake pdf content'),
      originalname: 'test-contract.pdf',
      mimetype: 'application/pdf'
    };

    const result = await extractContract([testFile], { orgName: 'Test Org' });

    // 验证结果结构
    if (!result.uploaded_files || !Array.isArray(result.uploaded_files)) {
      throw new Error('❌ uploaded_files 应该是数组');
    }

    if (!result.extracted) {
      throw new Error('❌ extracted 字段缺失');
    }

    // 验证uploaded_files格式
    const uploaded = result.uploaded_files[0];
    if (!uploaded.s3_key || !uploaded.original_name) {
      throw new Error('❌ uploaded_files 缺少必要字段');
    }

    if (!uploaded.s3_key.startsWith('mock/contracts/')) {
      throw new Error('❌ MOCK模式的s3_key应该以 mock/contracts/ 开头');
    }

    console.log('✅ 测试1通过: MOCK模式正常工作');
    console.log(`   - 返回了 ${result.uploaded_files.length} 个上传文件`);
    console.log(`   - extracted 包含 ${Object.keys(result.extracted).length} 个字段`);

  } catch (err) {
    console.error('❌ 测试1失败:', err.message);
  }

  try {
    // 测试2: 通过缺少GEMINI_API_KEY启用MOCK模式
    console.log('\n📝 测试2: 通过缺少 GEMINI_API_KEY 启用MOCK模式');
    delete process.env.GEMINI_API_KEY;
    process.env.MOCK_EXTRACT = undefined;

    const testFile = {
      buffer: Buffer.from('fake pdf content'),
      originalname: 'test-contract-2.pdf',
      mimetype: 'application/pdf'
    };

    const result = await extractContract([testFile], { orgName: 'Test Org 2' });

    if (!result.uploaded_files || !result.extracted) {
      throw new Error('❌ MOCK模式应该返回完整结果');
    }

    console.log('✅ 测试2通过: 缺少API KEY时自动启用MOCK模式');

  } catch (err) {
    console.error('❌ 测试2失败:', err.message);
  }

  try {
    // 测试3: mock-output.json不存在时的错误处理
    console.log('\n📝 测试3: mock-output.json不存在时的错误处理');
    process.env.MOCK_EXTRACT = 'true';

    // 临时重命名mock文件
    const mockPath = path.join(__dirname, '../services/mock-output.json');
    const backupPath = path.join(__dirname, '../services/mock-output.json.backup');
    
    if (fs.existsSync(mockPath)) {
      fs.renameSync(mockPath, backupPath);
    }

    const testFile = {
      buffer: Buffer.from('fake pdf content'),
      originalname: 'test-contract-3.pdf',
      mimetype: 'application/pdf'
    };

    try {
      await extractContract([testFile], { orgName: 'Test Org' });
      throw new Error('❌ 应该抛出错误，但实际没有');
    } catch (err) {
      if (err.message.includes('mock-output.json')) {
        console.log('✅ 测试3通过: 正确抛出错误');
      } else {
        throw err;
      }
    } finally {
      // 恢复文件
      if (fs.existsSync(backupPath)) {
        fs.renameSync(backupPath, mockPath);
      }
    }

  } catch (err) {
    console.error('❌ 测试3失败:', err.message);
  }

  try {
    // 测试4: 多个文件在MOCK模式下的处理
    console.log('\n📝 测试4: 多个文件在MOCK模式下的处理');
    process.env.MOCK_EXTRACT = 'true';

    const testFiles = [
      {
        buffer: Buffer.from('pdf1'),
        originalname: 'contract1.pdf',
        mimetype: 'application/pdf'
      },
      {
        buffer: Buffer.from('pdf2'),
        originalname: 'contract2.pdf',
        mimetype: 'application/pdf'
      }
    ];

    const result = await extractContract(testFiles, { orgName: 'Test Org' });

    if (result.uploaded_files.length !== 2) {
      throw new Error(`❌ 应该返回2个文件，实际返回${result.uploaded_files.length}个`);
    }

    console.log('✅ 测试4通过: 多个文件正确处理');

  } catch (err) {
    console.error('❌ 测试4失败:', err.message);
  }

  // 恢复环境变量
  if (originalGeminiKey !== undefined) {
    process.env.GEMINI_API_KEY = originalGeminiKey;
  } else {
    delete process.env.GEMINI_API_KEY;
  }
  if (originalMockExtract !== undefined) {
    process.env.MOCK_EXTRACT = originalMockExtract;
  } else {
    delete process.env.MOCK_EXTRACT;
  }

  console.log('\n✅ ========== MOCK模式测试完成 ==========\n');
}

// 如果直接运行此文件
if (require.main === module) {
  testMockMode().catch(console.error);
}

module.exports = { testMockMode };
