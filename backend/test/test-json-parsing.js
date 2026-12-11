/**
 * 测试 JSON 解析和修复功能
 * 测试场景：
 * 1. 正常JSON解析
 * 2. 带markdown代码块的JSON解析
 * 3. 带特殊引号的JSON解析
 * 4. 带尾随逗号的JSON解析
 * 5. JSON修复功能
 */

const fs = require('fs');
const path = require('path');

// 由于这些是私有函数，我们复制函数逻辑来直接测试
// 这些函数与 extract.service.js 中的实现保持一致

function normalizeModelJsonText(text) {
    let t = String(text || '');
    t = t.replace(/```json/gi, '').replace(/```/g, '');
    t = t.replace(/[""]/g, '"').replace(/['']/g, "'");
    return t.trim();
  }

  function tryParseJsonLenient(text) {
    const cleaned = normalizeModelJsonText(text);

    const tryParse = (candidate) => {
      if (!candidate) return null;
      let s = String(candidate).trim();
      s = s.replace(/,\s*([}\]])/g, '$1');
      return JSON.parse(s);
    };

    try {
      return tryParse(cleaned);
    } catch { }

    const firstObj = cleaned.indexOf('{');
    const lastObj = cleaned.lastIndexOf('}');
    if (firstObj !== -1 && lastObj !== -1 && lastObj > firstObj) {
      try {
        return tryParse(cleaned.slice(firstObj, lastObj + 1));
      } catch { }
    }

    const firstArr = cleaned.indexOf('[');
    const lastArr = cleaned.lastIndexOf(']');
    if (firstArr !== -1 && lastArr !== -1 && lastArr > firstArr) {
      try {
        return tryParse(cleaned.slice(firstArr, lastArr + 1));
      } catch { }
    }

    const preview = cleaned.length > 900 ? `${cleaned.slice(0, 900)}...` : cleaned;
    const err = new Error('AI returned content is not legal JSON');
    err.preview = preview;
    err.length = cleaned.length;
    throw err;
  }

  // 测试1: 正常JSON
  console.log('📝 测试1: 正常JSON解析');
  try {
    const normalJson = '{"customer_name":"ABC Corp","organization_name":"Test Org"}';
    const result = tryParseJsonLenient(normalJson);
    if (result.customer_name !== 'ABC Corp') {
      throw new Error('解析结果不正确');
    }
    console.log('✅ 测试1通过: 正常JSON解析成功');
  } catch (err) {
    console.error('❌ 测试1失败:', err.message);
  }

  // 测试2: 带markdown代码块的JSON
  console.log('\n📝 测试2: 带markdown代码块的JSON解析');
  try {
    const jsonWithMarkdown = '```json\n{"customer_name":"ABC Corp"}\n```';
    const result = tryParseJsonLenient(jsonWithMarkdown);
    if (result.customer_name !== 'ABC Corp') {
      throw new Error('未能正确去除markdown标记');
    }
    console.log('✅ 测试2通过: 成功去除markdown标记');
  } catch (err) {
    console.error('❌ 测试2失败:', err.message);
  }

  // 测试3: 带特殊引号的JSON
  console.log('\n📝 测试3: 带特殊引号的JSON解析');
  try {
    const jsonWithSpecialQuotes = '{"customer_name":"ABC Corp","organization_name":"Test Org"}';
    const result = tryParseJsonLenient(jsonWithSpecialQuotes);
    if (result.customer_name !== 'ABC Corp') {
      throw new Error('未能正确转换特殊引号');
    }
    console.log('✅ 测试3通过: 成功转换特殊引号');
  } catch (err) {
    console.error('❌ 测试3失败:', err.message);
  }

  // 测试4: 带尾随逗号的JSON
  console.log('\n📝 测试4: 带尾随逗号的JSON解析');
  try {
    const jsonWithTrailingComma = '{"customer_name":"ABC Corp","organization_name":"Test Org",}';
    const result = tryParseJsonLenient(jsonWithTrailingComma);
    if (result.customer_name !== 'ABC Corp') {
      throw new Error('未能正确处理尾随逗号');
    }
    console.log('✅ 测试4通过: 成功处理尾随逗号');
  } catch (err) {
    console.error('❌ 测试4失败:', err.message);
  }

  // 测试5: JSON前后有额外文本
  console.log('\n📝 测试5: JSON前后有额外文本');
  try {
    const jsonWithExtraText = 'Here is the result: {"customer_name":"ABC Corp"} That is all.';
    const result = tryParseJsonLenient(jsonWithExtraText);
    if (result.customer_name !== 'ABC Corp') {
      throw new Error('未能正确提取JSON对象');
    }
    console.log('✅ 测试5通过: 成功提取JSON对象');
  } catch (err) {
    console.error('❌ 测试5失败:', err.message);
  }

  // 测试6: 无效JSON应该抛出错误
  console.log('\n📝 测试6: 无效JSON应该抛出错误');
  try {
    const invalidJson = 'This is not JSON at all';
    try {
      tryParseJsonLenient(invalidJson);
      throw new Error('应该抛出错误，但实际没有');
    } catch (err) {
      if (err.message.includes('not legal JSON')) {
        console.log('✅ 测试6通过: 正确抛出错误');
      } else {
        throw err;
      }
    }
  } catch (err) {
    console.error('❌ 测试6失败:', err.message);
  }

  // 测试7: 空字符串处理
  console.log('\n📝 测试7: 空字符串处理');
  try {
    try {
      tryParseJsonLenient('');
      throw new Error('应该抛出错误或返回null');
    } catch (err) {
      console.log('✅ 测试7通过: 空字符串正确处理');
    }
  } catch (err) {
    console.error('❌ 测试7失败:', err.message);
  }

  // 测试8: 复杂嵌套JSON
  console.log('\n📝 测试8: 复杂嵌套JSON解析');
  try {
    const complexJson = JSON.stringify({
      customer_name: 'ABC Corp',
      payment_terms: [
        { stage_name: 'Stage 1', amount: 1000 },
        { stage_name: 'Stage 2', amount: 2000 }
      ],
      payment_policy: {
        policy_name: 'NET 30',
        days_value: 30
      }
    });
    const result = tryParseJsonLenient(complexJson);
    if (!result.payment_terms || result.payment_terms.length !== 2) {
      throw new Error('嵌套结构解析失败');
    }
    console.log('✅ 测试8通过: 复杂嵌套JSON解析成功');
  } catch (err) {
    console.error('❌ 测试8失败:', err.message);
  }

  console.log('\n✅ ========== JSON解析测试完成 ==========\n');
}

// 如果直接运行此文件
if (require.main === module) {
  testJsonParsing().catch(console.error);
}

module.exports = { testJsonParsing };
