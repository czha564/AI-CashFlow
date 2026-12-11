/**
 * 运行所有测试的主文件
 * 按顺序执行所有测试模块
 */

const { testMockMode } = require('./test-mock-mode');
const { testJsonParsing } = require('./test-json-parsing');
const { testOrgCustomerValidation } = require('./test-org-customer-validation');
const { testRegexExtraction } = require('./test-regex-extraction');
const { testFileUpload } = require('./test-file-upload');
const { testErrorHandling } = require('./test-error-handling');
const { testIntegration } = require('./test-integration');

async function runAllTests() {
  console.log('\n🚀 ============================================');
  console.log('🚀 开始运行所有合同提取功能测试');
  console.log('🚀 ============================================\n');

  const tests = [
    { name: 'MOCK模式测试', fn: testMockMode },
    { name: 'JSON解析测试', fn: testJsonParsing },
    { name: '组织名称和客户名称验证测试', fn: testOrgCustomerValidation },
    { name: '正则提取测试', fn: testRegexExtraction },
    { name: '文件上传测试', fn: testFileUpload },
    { name: '错误处理测试', fn: testErrorHandling },
    { name: '集成测试', fn: testIntegration },
  ];

  const results = {
    passed: 0,
    failed: 0,
    total: tests.length
  };

  for (let i = 0; i < tests.length; i++) {
    const test = tests[i];
    console.log(`\n[${i + 1}/${tests.length}] 运行: ${test.name}`);
    console.log('─'.repeat(50));
    
    try {
      await test.fn();
      results.passed++;
    } catch (err) {
      console.error(`\n❌ ${test.name} 执行失败:`, err);
      results.failed++;
    }
    
    // 测试之间稍作延迟，避免输出混乱
    await new Promise(resolve => setTimeout(resolve, 500));
  }

  // 输出总结
  console.log('\n' + '='.repeat(50));
  console.log('📊 测试总结');
  console.log('='.repeat(50));
  console.log(`总测试数: ${results.total}`);
  console.log(`✅ 通过: ${results.passed}`);
  console.log(`❌ 失败: ${results.failed}`);
  console.log(`通过率: ${((results.passed / results.total) * 100).toFixed(1)}%`);
  console.log('='.repeat(50) + '\n');

  if (results.failed > 0) {
    process.exit(1);
  }
}

// 如果直接运行此文件
if (require.main === module) {
  runAllTests().catch(err => {
    console.error('\n❌ 运行测试时发生错误:', err);
    process.exit(1);
  });
}

module.exports = { runAllTests };
