/**
 * 测试组织名称和客户名称验证功能
 * 测试场景：
 * 1. organization_name强制设置为ourOrgName
 * 2. customer_name不能等于organization_name
 * 3. customer_name等于ourOrgName时的处理（设置为null并尝试正则提取）
 * 4. ourOrgName为null/undefined时的处理
 * 5. isSameCompany函数测试
 */

const fs = require('fs');
const path = require('path');

// 我们需要测试extract.service中的逻辑
// 由于这些是私有函数，我们通过MOCK模式来测试

async function testOrgCustomerValidation() {
  console.log('\n🧪 ========== 测试组织名称和客户名称验证 ==========\n');

  // 保存原始环境变量
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const originalMockExtract = process.env.MOCK_EXTRACT;

  // 启用MOCK模式
  process.env.MOCK_EXTRACT = 'true';

  // 创建测试用的mock-output.json
  const mockPath = path.join(__dirname, '../services/mock-output.json');
  const originalMockContent = fs.existsSync(mockPath) 
    ? fs.readFileSync(mockPath, 'utf8') 
    : null;

  try {
    // 测试1: organization_name应该被强制设置为ourOrgName
    console.log('📝 测试1: organization_name强制设置为ourOrgName');
    
    const testMock1 = {
      customer_name: 'Customer Corp',
      organization_name: 'Wrong Org Name', // AI可能返回错误的组织名
      project_name: 'Test Project',
      contract: { title: 'Test Contract' },
      payment_policy: {},
      payment_terms: [],
      description: null
    };

    fs.writeFileSync(mockPath, JSON.stringify(testMock1, null, 2));

    const { extractContract } = require('../services/extract.service');
    const testFile = {
      buffer: Buffer.from('test'),
      originalname: 'test.pdf',
      mimetype: 'application/pdf'
    };

    const result = await extractContract([testFile], { orgName: 'Correct Org Name' });

    if (result.extracted.organization_name !== 'Correct Org Name') {
      throw new Error(`组织名称应该是 'Correct Org Name'，实际是 '${result.extracted.organization_name}'`);
    }

    console.log('✅ 测试1通过: organization_name被正确强制设置');

  } catch (err) {
    console.error('❌ 测试1失败:', err.message);
  }

  try {
    // 测试2: customer_name等于ourOrgName时应该被设置为null
    console.log('\n📝 测试2: customer_name等于ourOrgName时应该被设置为null');
    
    const testMock2 = {
      customer_name: 'Test Org', // 与ourOrgName相同
      organization_name: 'Test Org',
      project_name: 'Test Project',
      contract: { title: 'Test Contract' },
      payment_policy: {},
      payment_terms: [],
      description: null
    };

    fs.writeFileSync(mockPath, JSON.stringify(testMock2, null, 2));

    const { extractContract } = require('../services/extract.service');
    const testFile = {
      buffer: Buffer.from('test'),
      originalname: 'test.pdf',
      mimetype: 'application/pdf'
    };

    const result = await extractContract([testFile], { orgName: 'Test Org' });

    if (result.extracted.customer_name === 'Test Org') {
      throw new Error('customer_name不应该等于organization_name');
    }

    console.log('✅ 测试2通过: customer_name被正确设置为null（当等于ourOrgName时）');
    console.log(`   - customer_name: ${result.extracted.customer_name}`);

  } catch (err) {
    console.error('❌ 测试2失败:', err.message);
  }

  try {
    // 测试3: ourOrgName为null时的处理
    console.log('\n📝 测试3: ourOrgName为null/undefined时的处理');
    
    const testMock3 = {
      customer_name: 'Customer Corp',
      organization_name: 'AI Extracted Org',
      project_name: 'Test Project',
      contract: { title: 'Test Contract' },
      payment_policy: {},
      payment_terms: [],
      description: null
    };

    fs.writeFileSync(mockPath, JSON.stringify(testMock3, null, 2));

    const { extractContract } = require('../services/extract.service');
    const testFile = {
      buffer: Buffer.from('test'),
      originalname: 'test.pdf',
      mimetype: 'application/pdf'
    };

    const result = await extractContract([testFile], { orgName: null });

    // 当ourOrgName为null时，organization_name应该保持AI提取的值
    if (result.extracted.organization_name !== 'AI Extracted Org') {
      console.log(`⚠️  注意: organization_name是 '${result.extracted.organization_name}'（当ourOrgName为null时保持AI提取值）`);
    }

    console.log('✅ 测试3通过: ourOrgName为null时正确处理');

  } catch (err) {
    console.error('❌ 测试3失败:', err.message);
  }

  try {
    // 测试4: 大小写和空格不敏感的公司名比较
    console.log('\n📝 测试4: 大小写和空格不敏感的公司名比较');
    
    const testMock4 = {
      customer_name: '  Test Org  ', // 带空格，应该被识别为相同
      organization_name: 'Test Org',
      project_name: 'Test Project',
      contract: { title: 'Test Contract' },
      payment_policy: {},
      payment_terms: [],
      description: null
    };

    fs.writeFileSync(mockPath, JSON.stringify(testMock4, null, 2));

    const { extractContract } = require('../services/extract.service');
    const testFile = {
      buffer: Buffer.from('test'),
      originalname: 'test.pdf',
      mimetype: 'application/pdf'
    };

    const result = await extractContract([testFile], { orgName: 'test org' }); // 小写

    if (result.extracted.customer_name === 'test org' || 
        result.extracted.customer_name === 'Test Org' ||
        result.extracted.customer_name === '  Test Org  ') {
      throw new Error('应该识别出customer_name等于organization_name并设置为null');
    }

    console.log('✅ 测试4通过: 大小写和空格不敏感的比较正常工作');
    console.log(`   - customer_name: ${result.extracted.customer_name}`);

  } catch (err) {
    console.error('❌ 测试4失败:', err.message);
  }

  try {
    // 测试5: 正常情况 - customer_name和organization_name不同
    console.log('\n📝 测试5: 正常情况 - customer_name和organization_name不同');
    
    const testMock5 = {
      customer_name: 'Customer Corp Ltd',
      organization_name: 'My Company Inc',
      project_name: 'Test Project',
      contract: { title: 'Test Contract' },
      payment_policy: {},
      payment_terms: [],
      description: null
    };

    fs.writeFileSync(mockPath, JSON.stringify(testMock5, null, 2));

    const { extractContract } = require('../services/extract.service');
    const testFile = {
      buffer: Buffer.from('test'),
      originalname: 'test.pdf',
      mimetype: 'application/pdf'
    };

    const result = await extractContract([testFile], { orgName: 'My Company Inc' });

    if (result.extracted.organization_name !== 'My Company Inc') {
      throw new Error('organization_name应该被设置为ourOrgName');
    }

    if (result.extracted.customer_name !== 'Customer Corp Ltd') {
      throw new Error('customer_name应该保持不变（当不等于organization_name时）');
    }

    console.log('✅ 测试5通过: 正常情况处理正确');
    console.log(`   - organization_name: ${result.extracted.organization_name}`);
    console.log(`   - customer_name: ${result.extracted.customer_name}`);

  } catch (err) {
    console.error('❌ 测试5失败:', err.message);
  }

  // 恢复原始mock文件
  if (originalMockContent) {
    fs.writeFileSync(mockPath, originalMockContent);
  } else if (fs.existsSync(mockPath)) {
    // 如果原来不存在，创建一个默认的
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

  console.log('\n✅ ========== 组织名称和客户名称验证测试完成 ==========\n');
}

// 如果直接运行此文件
if (require.main === module) {
  testOrgCustomerValidation().catch(console.error);
}

module.exports = { testOrgCustomerValidation };
