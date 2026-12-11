/**
 * 集成测试 - 端到端测试完整流程
 * 测试场景：
 * 1. 完整的提取流程（从文件到结果）
 * 2. 真实PDF文件处理（如果存在）
 * 3. 多个文件的完整流程
 * 4. 结果数据结构验证
 * 5. 所有功能组合测试
 */

const fs = require('fs');
const path = require('path');

async function testIntegration() {
  console.log('\n🧪 ========== 集成测试 ==========\n');

  // 保存原始环境变量
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const originalMockExtract = process.env.MOCK_EXTRACT;

  try {
    // 测试1: 完整的MOCK模式流程
    console.log('📝 测试1: 完整的MOCK模式流程');
    
    process.env.MOCK_EXTRACT = 'true';
    
    const { extractContract } = require('../services/extract.service');
    
    const testFile = {
      buffer: Buffer.from('fake pdf content'),
      originalname: 'integration-test.pdf',
      mimetype: 'application/pdf'
    };

    const result = await extractContract([testFile], { 
      orgName: 'Integration Test Org' 
    });

    // 验证返回结构
    if (!result.hasOwnProperty('uploaded_files')) {
      throw new Error('缺少 uploaded_files 字段');
    }

    if (!result.hasOwnProperty('extracted')) {
      throw new Error('缺少 extracted 字段');
    }

    // 验证uploaded_files结构
    if (!Array.isArray(result.uploaded_files)) {
      throw new Error('uploaded_files 应该是数组');
    }

    if (result.uploaded_files.length === 0) {
      throw new Error('uploaded_files 不应该为空');
    }

    // 验证extracted结构
    const extracted = result.extracted;
    const expectedFields = [
      'customer_name',
      'organization_name',
      'project_name',
      'payment_policy',
      'contract',
      'payment_terms',
      'description'
    ];

    for (const field of expectedFields) {
      if (!extracted.hasOwnProperty(field)) {
        throw new Error(`extracted 缺少字段: ${field}`);
      }
    }

    // 验证organization_name被正确设置
    if (extracted.organization_name !== 'Integration Test Org') {
      throw new Error(`organization_name 应该是 'Integration Test Org'，实际是 '${extracted.organization_name}'`);
    }

    console.log('✅ 测试1通过: 完整流程执行成功');
    console.log(`   - 上传文件数: ${result.uploaded_files.length}`);
    console.log(`   - organization_name: ${extracted.organization_name}`);
    console.log(`   - customer_name: ${extracted.customer_name}`);

  } catch (err) {
    console.error('❌ 测试1失败:', err.message);
  }

  try {
    // 测试2: 真实PDF文件处理（如果存在）
    console.log('\n📝 测试2: 真实PDF文件处理');
    
    const pdfPath = path.join(__dirname, './samples/contract.pdf');
    
    if (!fs.existsSync(pdfPath)) {
      console.log('⚠️  跳过: samples/contract.pdf 不存在');
      console.log('💡 提示: 创建 backend/test/samples/contract.pdf 来测试真实PDF处理');
    } else {
      process.env.MOCK_EXTRACT = 'true'; // 即使有真实PDF，也使用MOCK模式避免API调用
      
      const { extractContract } = require('../services/extract.service');
      
      const buffer = fs.readFileSync(pdfPath);
      const testFile = {
        buffer,
        originalname: 'contract.pdf',
        mimetype: 'application/pdf'
      };

      const result = await extractContract([testFile], { 
        orgName: 'Real PDF Test Org' 
      });

      if (!result.uploaded_files || result.uploaded_files.length === 0) {
        throw new Error('应该返回上传文件信息');
      }

      if (result.uploaded_files[0].original_name !== 'contract.pdf') {
        throw new Error('文件名不正确');
      }

      console.log('✅ 测试2通过: 真实PDF文件处理成功');
      console.log(`   - 文件大小: ${(buffer.length / 1024).toFixed(2)} KB`);
    }

  } catch (err) {
    console.error('❌ 测试2失败:', err.message);
  }

  try {
    // 测试3: 多个文件的完整流程
    console.log('\n📝 测试3: 多个文件的完整流程');
    
    process.env.MOCK_EXTRACT = 'true';
    
    const { extractContract } = require('../services/extract.service');
    
    const testFiles = [
      {
        buffer: Buffer.from('page1'),
        originalname: 'contract-page1.pdf',
        mimetype: 'application/pdf'
      },
      {
        buffer: Buffer.from('page2'),
        originalname: 'contract-page2.png',
        mimetype: 'image/png'
      },
      {
        buffer: Buffer.from('page3'),
        originalname: 'contract-page3.jpg',
        mimetype: 'image/jpeg'
      }
    ];

    const result = await extractContract(testFiles, { 
      orgName: 'Multi File Test Org' 
    });

    if (result.uploaded_files.length !== 3) {
      throw new Error(`应该返回3个文件，实际: ${result.uploaded_files.length}`);
    }

    // 验证所有文件都被处理
    const fileNames = result.uploaded_files.map(f => f.original_name);
    const expectedNames = ['contract-page1.pdf', 'contract-page2.png', 'contract-page3.jpg'];
    
    for (const expectedName of expectedNames) {
      if (!fileNames.includes(expectedName)) {
        throw new Error(`缺少文件: ${expectedName}`);
      }
    }

    // 验证extracted数据存在
    if (!result.extracted) {
      throw new Error('应该返回extracted数据');
    }

    console.log('✅ 测试3通过: 多个文件完整流程成功');
    console.log(`   - 处理了 ${result.uploaded_files.length} 个文件`);

  } catch (err) {
    console.error('❌ 测试3失败:', err.message);
  }

  try {
    // 测试4: 结果数据结构完整性验证
    console.log('\n📝 测试4: 结果数据结构完整性验证');
    
    process.env.MOCK_EXTRACT = 'true';
    
    const { extractContract } = require('../services/extract.service');
    
    const testFile = {
      buffer: Buffer.from('test'),
      originalname: 'structure-test.pdf',
      mimetype: 'application/pdf'
    };

    const result = await extractContract([testFile], { 
      orgName: 'Structure Test Org' 
    });

    const extracted = result.extracted;

    // 验证payment_policy结构
    if (!extracted.payment_policy || typeof extracted.payment_policy !== 'object') {
      throw new Error('payment_policy 应该是对象');
    }

    const policyFields = ['policy_name', 'policy_type', 'days_value', 'description'];
    for (const field of policyFields) {
      if (!extracted.payment_policy.hasOwnProperty(field)) {
        throw new Error(`payment_policy 缺少字段: ${field}`);
      }
    }

    // 验证contract结构
    if (!extracted.contract || typeof extracted.contract !== 'object') {
      throw new Error('contract 应该是对象');
    }

    const contractFields = [
      'contract_number',
      'title',
      'direction',
      'cashflow_type',
      'total_amount',
      'signed_date'
    ];
    for (const field of contractFields) {
      if (!extracted.contract.hasOwnProperty(field)) {
        throw new Error(`contract 缺少字段: ${field}`);
      }
    }

    // 验证payment_terms结构
    if (!Array.isArray(extracted.payment_terms)) {
      throw new Error('payment_terms 应该是数组');
    }

    // 如果payment_terms不为空，验证其结构
    if (extracted.payment_terms.length > 0) {
      const term = extracted.payment_terms[0];
      const termFields = ['stage_name', 'amount', 'due_date', 'days_after_invoice'];
      for (const field of termFields) {
        if (!term.hasOwnProperty(field)) {
          throw new Error(`payment_terms[0] 缺少字段: ${field}`);
        }
      }
    }

    console.log('✅ 测试4通过: 结果数据结构完整');
    console.log(`   - payment_terms 数量: ${extracted.payment_terms.length}`);

  } catch (err) {
    console.error('❌ 测试4失败:', err.message);
  }

  try {
    // 测试5: 所有功能组合测试
    console.log('\n📝 测试5: 所有功能组合测试');
    
    process.env.MOCK_EXTRACT = 'true';
    
    const { extractContract } = require('../services/extract.service');
    
    // 创建包含各种情况的测试
    const testFiles = [
      {
        buffer: Buffer.from('pdf content'),
        originalname: '主合同.pdf',
        mimetype: 'application/pdf'
      },
      {
        buffer: Buffer.from('image content'),
        originalname: '附件1.png',
        mimetype: 'image/png'
      }
    ];

    const result = await extractContract(testFiles, { 
      orgName: '组合测试公司' 
    });

    // 验证所有功能都正常工作
    const checks = [
      { name: '文件上传', condition: result.uploaded_files.length === 2 },
      { name: '数据提取', condition: !!result.extracted },
      { name: '组织名称设置', condition: result.extracted.organization_name === '组合测试公司' },
      { name: '数据结构', condition: !!result.extracted.contract && !!result.extracted.payment_policy },
    ];

    for (const check of checks) {
      if (!check.condition) {
        throw new Error(`${check.name} 验证失败`);
      }
    }

    console.log('✅ 测试5通过: 所有功能组合测试成功');
    console.log('   - ✓ 文件上传');
    console.log('   - ✓ 数据提取');
    console.log('   - ✓ 组织名称设置');
    console.log('   - ✓ 数据结构验证');

  } catch (err) {
    console.error('❌ 测试5失败:', err.message);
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

  console.log('\n✅ ========== 集成测试完成 ==========\n');
  console.log('💡 提示: 要测试真实的Gemini API调用，需要：');
  console.log('   1. 设置 GEMINI_API_KEY 环境变量');
  console.log('   2. 设置 MOCK_EXTRACT=false 或删除该环境变量');
  console.log('   3. 配置正确的S3凭证\n');
}

// 如果直接运行此文件
if (require.main === module) {
  testIntegration().catch(console.error);
}

module.exports = { testIntegration };
