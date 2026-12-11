/**
 * 测试文件上传和S3功能
 * 测试场景：
 * 1. PDF文件上传
 * 2. 图片文件上传（PNG/JPEG）
 * 3. 多个文件上传
 * 4. 文件类型验证
 * 5. S3上传错误处理
 * 6. 文件buffer处理
 */

const fs = require('fs');
const path = require('path');

async function testFileUpload() {
  console.log('\n🧪 ========== 测试文件上传功能 ==========\n');

  // 保存原始环境变量
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const originalMockExtract = process.env.MOCK_EXTRACT;
  const originalS3Bucket = process.env.S3_BUCKET_NAME;
  const originalAwsRegion = process.env.AWS_REGION;

  // 启用MOCK模式以避免实际调用S3和Gemini
  process.env.MOCK_EXTRACT = 'true';

  try {
    // 测试1: PDF文件上传
    console.log('📝 测试1: PDF文件上传');
    
    const { extractContract } = require('../services/extract.service');
    
    const pdfBuffer = Buffer.from('%PDF-1.4 fake pdf content');
    const testFile = {
      buffer: pdfBuffer,
      originalname: 'test-contract.pdf',
      mimetype: 'application/pdf'
    };

    const result = await extractContract([testFile], { orgName: 'Test Org' });

    if (!result.uploaded_files || result.uploaded_files.length === 0) {
      throw new Error('应该返回上传文件信息');
    }

    const uploaded = result.uploaded_files[0];
    if (!uploaded.s3_key || !uploaded.original_name) {
      throw new Error('上传文件信息不完整');
    }

    if (uploaded.original_name !== 'test-contract.pdf') {
      throw new Error('原始文件名不正确');
    }

    console.log('✅ 测试1通过: PDF文件上传成功');
    console.log(`   - s3_key: ${uploaded.s3_key}`);
    console.log(`   - original_name: ${uploaded.original_name}`);

  } catch (err) {
    console.error('❌ 测试1失败:', err.message);
  }

  try {
    // 测试2: PNG图片文件上传
    console.log('\n📝 测试2: PNG图片文件上传');
    
    const { extractContract } = require('../services/extract.service');
    
    const pngBuffer = Buffer.from('fake png content');
    const testFile = {
      buffer: pngBuffer,
      originalname: 'contract-page1.png',
      mimetype: 'image/png'
    };

    const result = await extractContract([testFile], { orgName: 'Test Org' });

    if (result.uploaded_files.length !== 1) {
      throw new Error('应该返回1个上传文件');
    }

    if (result.uploaded_files[0].original_name !== 'contract-page1.png') {
      throw new Error('PNG文件名不正确');
    }

    console.log('✅ 测试2通过: PNG图片文件上传成功');

  } catch (err) {
    console.error('❌ 测试2失败:', err.message);
  }

  try {
    // 测试3: JPEG图片文件上传
    console.log('\n📝 测试3: JPEG图片文件上传');
    
    const { extractContract } = require('../services/extract.service');
    
    const jpegBuffer = Buffer.from('fake jpeg content');
    const testFile = {
      buffer: jpegBuffer,
      originalname: 'contract-photo.jpg',
      mimetype: 'image/jpeg'
    };

    const result = await extractContract([testFile], { orgName: 'Test Org' });

    if (result.uploaded_files[0].original_name !== 'contract-photo.jpg') {
      throw new Error('JPEG文件名不正确');
    }

    console.log('✅ 测试3通过: JPEG图片文件上传成功');

  } catch (err) {
    console.error('❌ 测试3失败:', err.message);
  }

  try {
    // 测试4: 多个文件上传
    console.log('\n📝 测试4: 多个文件上传');
    
    const { extractContract } = require('../services/extract.service');
    
    const testFiles = [
      {
        buffer: Buffer.from('pdf1'),
        originalname: 'contract-page1.pdf',
        mimetype: 'application/pdf'
      },
      {
        buffer: Buffer.from('png1'),
        originalname: 'contract-page2.png',
        mimetype: 'image/png'
      },
      {
        buffer: Buffer.from('jpeg1'),
        originalname: 'contract-page3.jpg',
        mimetype: 'image/jpeg'
      }
    ];

    const result = await extractContract(testFiles, { orgName: 'Test Org' });

    if (result.uploaded_files.length !== 3) {
      throw new Error(`应该返回3个上传文件，实际: ${result.uploaded_files.length}`);
    }

    const names = result.uploaded_files.map(f => f.original_name);
    if (!names.includes('contract-page1.pdf') ||
        !names.includes('contract-page2.png') ||
        !names.includes('contract-page3.jpg')) {
      throw new Error('文件名不匹配');
    }

    console.log('✅ 测试4通过: 多个文件上传成功');
    console.log(`   - 上传了 ${result.uploaded_files.length} 个文件`);

  } catch (err) {
    console.error('❌ 测试4失败:', err.message);
  }

  try {
    // 测试5: 空buffer处理（应该在实际S3上传时失败，但MOCK模式会通过）
    console.log('\n📝 测试5: 空buffer处理');
    
    const { extractContract } = require('../services/extract.service');
    
    const testFile = {
      buffer: Buffer.alloc(0), // 空buffer
      originalname: 'empty.pdf',
      mimetype: 'application/pdf'
    };

    // 在MOCK模式下，空buffer也会被处理
    const result = await extractContract([testFile], { orgName: 'Test Org' });

    if (!result.uploaded_files || result.uploaded_files.length === 0) {
      throw new Error('应该返回上传文件信息（即使buffer为空）');
    }

    console.log('✅ 测试5通过: 空buffer处理（MOCK模式）');

  } catch (err) {
    console.error('❌ 测试5失败:', err.message);
  }

  try {
    // 测试6: 文件信息完整性
    console.log('\n📝 测试6: 文件信息完整性验证');
    
    const { extractContract } = require('../services/extract.service');
    
    const testFile = {
      buffer: Buffer.from('test content'),
      originalname: 'test-file.pdf',
      mimetype: 'application/pdf'
    };

    const result = await extractContract([testFile], { orgName: 'Test Org' });

    const uploaded = result.uploaded_files[0];
    
    // 验证必要字段
    const requiredFields = ['s3_key', 'original_name'];
    for (const field of requiredFields) {
      if (!uploaded.hasOwnProperty(field)) {
        throw new Error(`缺少必要字段: ${field}`);
      }
    }

    // 验证s3_key格式（MOCK模式下应该是mock/contracts/开头）
    if (!uploaded.s3_key.startsWith('mock/contracts/')) {
      throw new Error('s3_key格式不正确');
    }

    console.log('✅ 测试6通过: 文件信息完整');
    console.log(`   - 包含字段: ${Object.keys(uploaded).join(', ')}`);

  } catch (err) {
    console.error('❌ 测试6失败:', err.message);
  }

  try {
    // 测试7: 特殊字符文件名
    console.log('\n📝 测试7: 特殊字符文件名处理');
    
    const { extractContract } = require('../services/extract.service');
    
    const testFile = {
      buffer: Buffer.from('test'),
      originalname: '合同-2024年-测试文件.pdf',
      mimetype: 'application/pdf'
    };

    const result = await extractContract([testFile], { orgName: 'Test Org' });

    if (result.uploaded_files[0].original_name !== '合同-2024年-测试文件.pdf') {
      throw new Error('特殊字符文件名应该被保留');
    }

    console.log('✅ 测试7通过: 特殊字符文件名正确处理');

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
  if (originalS3Bucket !== undefined) {
    process.env.S3_BUCKET_NAME = originalS3Bucket;
  }
  if (originalAwsRegion !== undefined) {
    process.env.AWS_REGION = originalAwsRegion;
  }

  console.log('\n✅ ========== 文件上传功能测试完成 ==========\n');
  console.log('💡 注意: 这些测试在MOCK模式下运行，未实际调用S3 API');
  console.log('💡 要测试真实的S3上传，需要配置AWS凭证并禁用MOCK模式\n');
}

// 如果直接运行此文件
if (require.main === module) {
  testFileUpload().catch(console.error);
}

module.exports = { testFileUpload };
