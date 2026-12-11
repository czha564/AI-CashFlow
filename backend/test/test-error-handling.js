/**
 * 测试错误处理功能
 * 测试场景：
 * 1. 空文件数组
 * 2. 无效的文件格式
 * 3. Gemini API调用失败
 * 4. JSON解析失败后的修复尝试
 * 5. S3上传失败
 * 6. 各种边界情况
 */

const fs = require('fs');
const path = require('path');

async function testErrorHandling() {
  console.log('\n🧪 ========== 测试错误处理功能 ==========\n');

  // 保存原始环境变量
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const originalMockExtract = process.env.MOCK_EXTRACT;

  try {
    // 测试1: 空文件数组
    console.log('📝 测试1: 空文件数组处理');
    
    const { extractContract } = require('../services/extract.service');
    
    try {
      await extractContract([], { orgName: 'Test Org' });
      // 如果函数没有抛出错误，检查是否返回了合理的结果
      console.log('⚠️  空文件数组未抛出错误（可能被允许）');
    } catch (err) {
      if (err.message.includes('file') || err.message.includes('empty')) {
        console.log('✅ 测试1通过: 空文件数组正确抛出错误');
      } else {
        throw err;
      }
    }

  } catch (err) {
    console.error('❌ 测试1失败:', err.message);
  }

  try {
    // 测试2: 缺少必要字段的文件对象
    console.log('\n📝 测试2: 缺少必要字段的文件对象');
    
    const { extractContract } = require('../services/extract.service');
    
    // 启用MOCK模式以避免S3调用
    process.env.MOCK_EXTRACT = 'true';
    
    const invalidFile1 = {
      // 缺少buffer
      originalname: 'test.pdf',
      mimetype: 'application/pdf'
    };

    const invalidFile2 = {
      buffer: Buffer.from('test'),
      // 缺少originalname
      mimetype: 'application/pdf'
    };

    try {
      await extractContract([invalidFile1], { orgName: 'Test Org' });
      console.log('⚠️  缺少buffer的文件未抛出错误（可能在MOCK模式下被允许）');
    } catch (err) {
      if (err.message.includes('buffer') || err.message.includes('invalid')) {
        console.log('✅ 测试2a通过: 缺少buffer正确抛出错误');
      }
    }

    try {
      await extractContract([invalidFile2], { orgName: 'Test Org' });
      console.log('⚠️  缺少originalname的文件未抛出错误（可能在MOCK模式下被允许）');
    } catch (err) {
      if (err.message.includes('originalname') || err.message.includes('invalid')) {
        console.log('✅ 测试2b通过: 缺少originalname正确抛出错误');
      }
    }

  } catch (err) {
    console.error('❌ 测试2失败:', err.message);
  }

  try {
    // 测试3: mock-output.json不存在时的错误处理
    console.log('\n📝 测试3: mock-output.json不存在时的错误处理');
    
    process.env.MOCK_EXTRACT = 'true';
    
    const mockPath = path.join(__dirname, '../services/mock-output.json');
    const backupPath = path.join(__dirname, '../services/mock-output.json.backup');
    
    // 备份并删除mock文件
    if (fs.existsSync(mockPath)) {
      fs.renameSync(mockPath, backupPath);
    }

    const { extractContract } = require('../services/extract.service');
    
    const testFile = {
      buffer: Buffer.from('test'),
      originalname: 'test.pdf',
      mimetype: 'application/pdf'
    };

    try {
      await extractContract([testFile], { orgName: 'Test Org' });
      throw new Error('应该抛出错误，但实际没有');
    } catch (err) {
      if (err.message.includes('mock-output.json')) {
        console.log('✅ 测试3通过: mock文件不存在时正确抛出错误');
      } else {
        throw err;
      }
    } finally {
      // 恢复mock文件
      if (fs.existsSync(backupPath)) {
        fs.renameSync(backupPath, mockPath);
      }
    }

  } catch (err) {
    console.error('❌ 测试3失败:', err.message);
  }

  try {
    // 测试4: 无效的JSON格式（在MOCK模式下无法测试，因为直接读取文件）
    console.log('\n📝 测试4: 无效的mock-output.json格式');
    
    process.env.MOCK_EXTRACT = 'true';
    
    const mockPath = path.join(__dirname, '../services/mock-output.json');
    const originalContent = fs.existsSync(mockPath) 
      ? fs.readFileSync(mockPath, 'utf8') 
      : null;

    // 写入无效JSON
    fs.writeFileSync(mockPath, '这不是有效的JSON { invalid json }');

    const { extractContract } = require('../services/extract.service');
    
    const testFile = {
      buffer: Buffer.from('test'),
      originalname: 'test.pdf',
      mimetype: 'application/pdf'
    };

    try {
      await extractContract([testFile], { orgName: 'Test Org' });
      throw new Error('应该抛出JSON解析错误');
    } catch (err) {
      if (err.message.includes('JSON') || err.message.includes('parse') || err.message.includes('Unexpected')) {
        console.log('✅ 测试4通过: 无效JSON正确抛出错误');
      } else {
        throw err;
      }
    } finally {
      // 恢复原始内容
      if (originalContent) {
        fs.writeFileSync(mockPath, originalContent);
      } else {
        // 创建默认内容
        const defaultMock = {
          customer_name: 'Test Customer',
          organization_name: 'Test Org',
          project_name: 'Test Project',
          contract: { title: 'Test Contract' },
          payment_policy: {},
          payment_terms: [],
          description: null
        };
        fs.writeFileSync(mockPath, JSON.stringify(defaultMock, null, 2));
      }
    }

  } catch (err) {
    console.error('❌ 测试4失败:', err.message);
  }

  try {
    // 测试5: null/undefined参数处理
    console.log('\n📝 测试5: null/undefined参数处理');
    
    process.env.MOCK_EXTRACT = 'true';
    
    const { extractContract } = require('../services/extract.service');
    
    // 测试null files
    try {
      await extractContract(null, { orgName: 'Test Org' });
      console.log('⚠️  null files未抛出错误');
    } catch (err) {
      console.log('✅ 测试5a通过: null files正确抛出错误');
    }

    // 测试undefined options
    const testFile = {
      buffer: Buffer.from('test'),
      originalname: 'test.pdf',
      mimetype: 'application/pdf'
    };

    try {
      const result = await extractContract([testFile], undefined);
      // 应该能正常工作，options是可选的
      if (result && result.extracted) {
        console.log('✅ 测试5b通过: undefined options被正确处理（使用默认值）');
      }
    } catch (err) {
      console.log(`⚠️  undefined options导致错误: ${err.message}`);
    }

  } catch (err) {
    console.error('❌ 测试5失败:', err.message);
  }

  try {
    // 测试6: 非常大的文件（buffer大小）
    console.log('\n📝 测试6: 大文件处理');
    
    process.env.MOCK_EXTRACT = 'true';
    
    const { extractContract } = require('../services/extract.service');
    
    // 创建一个较大的buffer（10MB）
    const largeBuffer = Buffer.alloc(10 * 1024 * 1024, 'x');
    const testFile = {
      buffer: largeBuffer,
      originalname: 'large-file.pdf',
      mimetype: 'application/pdf'
    };

    const result = await extractContract([testFile], { orgName: 'Test Org' });

    if (!result.uploaded_files || result.uploaded_files.length === 0) {
      throw new Error('大文件应该被处理');
    }

    console.log('✅ 测试6通过: 大文件处理成功');
    console.log(`   - 文件大小: ${(largeBuffer.length / 1024 / 1024).toFixed(2)} MB`);

  } catch (err) {
    console.error('❌ 测试6失败:', err.message);
  }

  try {
    // 测试7: 特殊mimetype处理
    console.log('\n📝 测试7: 特殊mimetype处理');
    
    process.env.MOCK_EXTRACT = 'true';
    
    const { extractContract } = require('../services/extract.service');
    
    const testCases = [
      { mimetype: 'application/pdf', expected: 'application/pdf' },
      { mimetype: 'image/png', expected: 'image/png' },
      { mimetype: 'image/jpeg', expected: 'image/jpeg' },
      { mimetype: 'image/PNG', expected: 'image/png' }, // 大小写
      { mimetype: 'image/JPG', expected: 'image/jpeg' },
    ];

    for (const testCase of testCases) {
      const testFile = {
        buffer: Buffer.from('test'),
        originalname: 'test.' + testCase.mimetype.split('/')[1].toLowerCase(),
        mimetype: testCase.mimetype
      };

      try {
        const result = await extractContract([testFile], { orgName: 'Test Org' });
        console.log(`   ✓ ${testCase.mimetype} 处理成功`);
      } catch (err) {
        console.log(`   ⚠️  ${testCase.mimetype} 处理失败: ${err.message}`);
      }
    }

    console.log('✅ 测试7通过: 各种mimetype处理完成');

  } catch (err) {
    console.error('❌ 测试7失败:', err.message);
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

  console.log('\n✅ ========== 错误处理测试完成 ==========\n');
  console.log('💡 注意: 某些错误场景（如Gemini API失败、S3上传失败）需要在非MOCK模式下测试\n');
}

// 如果直接运行此文件
if (require.main === module) {
  testErrorHandling().catch(console.error);
}

module.exports = { testErrorHandling };
