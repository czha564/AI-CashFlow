# 合同提取功能测试角度分析

## 📋 测试角度总览

根据对 `extract.service.js` 的深入分析，我们从以下角度设计了全面的测试：

## 1. 🎭 MOCK模式测试 (test-mock-mode.js)

### 测试目的
验证MOCK模式下的功能是否正常工作，确保在开发和测试环境中可以无需真实API调用。

### 测试角度
- ✅ **MOCK模式启用机制**
  - 通过 `MOCK_EXTRACT=true` 环境变量启用
  - 通过缺少 `GEMINI_API_KEY` 自动启用
  - 两种方式的优先级验证

- ✅ **mock-output.json文件处理**
  - 文件存在时的正常读取
  - 文件不存在时的错误处理
  - JSON格式验证

- ✅ **MOCK模式下的文件上传模拟**
  - 单个文件处理
  - 多个文件处理
  - s3_key生成格式验证

## 2. 📄 JSON解析测试 (test-json-parsing.js)

### 测试目的
验证AI返回的JSON文本能够被正确解析，包括各种异常格式的处理。

### 测试角度
- ✅ **正常JSON解析**
  - 标准JSON格式
  - 复杂嵌套结构

- ✅ **Markdown代码块处理**
  - 去除 ```json 标记
  - 去除 ``` 标记
  - 大小写不敏感

- ✅ **特殊字符处理**
  - 中文引号转换（"" → "）
  - 单引号转换（'' → '）
  - Unicode字符处理

- ✅ **格式修复**
  - 尾随逗号处理
  - JSON前后额外文本提取
  - 括号匹配验证

- ✅ **错误处理**
  - 无效JSON抛出错误
  - 错误信息包含预览
  - 空字符串处理

## 3. 🏢 组织名称和客户名称验证 (test-org-customer-validation.js)

### 测试目的
验证核心业务逻辑：确保organization_name和customer_name的正确性。

### 测试角度
- ✅ **organization_name强制设置**
  - 无论AI返回什么，都强制设置为ourOrgName
  - ourOrgName为null时的处理
  - 大小写和空格处理

- ✅ **customer_name验证**
  - customer_name不能等于organization_name
  - 相等时自动设置为null
  - 触发正则提取fallback

- ✅ **公司名比较逻辑**
  - 大小写不敏感
  - 空格不敏感
  - 规范化处理

- ✅ **边界情况**
  - ourOrgName为null/undefined
  - customer_name为null
  - 两个名称都相同的情况

## 4. 🔍 正则提取功能 (test-regex-extraction.js)

### 测试目的
验证当AI无法正确提取customer_name时，正则表达式fallback机制。

### 测试角度
- ✅ **公司名提取**
  - 带后缀的公司名（Ltd, Limited, LLC, Inc等）
  - 各种公司后缀格式支持
  - 大小写处理

- ✅ **过滤逻辑**
  - 过滤掉与ourOrgName相同的公司名
  - 大小写不敏感过滤
  - 空格不敏感过滤

- ✅ **标签提取**
  - 从"Company Name:"标签提取
  - 多个标签的处理
  - 标签格式变体

- ✅ **候选选择**
  - 多个候选公司名时选择最长的
  - 空结果返回null
  - 优先级逻辑

## 5. 📤 文件上传测试 (test-file-upload.js)

### 测试目的
验证文件上传到S3的功能，以及不同文件类型的处理。

### 测试角度
- ✅ **文件类型支持**
  - PDF文件上传
  - PNG图片上传
  - JPEG图片上传
  - mimetype验证

- ✅ **多文件处理**
  - 单个文件上传
  - 多个文件上传
  - 混合文件类型

- ✅ **文件信息**
  - s3_key生成格式
  - original_name保留
  - 文件信息完整性

- ✅ **特殊场景**
  - 特殊字符文件名
  - 空buffer处理
  - 大文件处理

## 6. ⚠️ 错误处理测试 (test-error-handling.js)

### 测试目的
验证各种异常情况和边界条件的错误处理。

### 测试角度
- ✅ **输入验证**
  - 空文件数组
  - 缺少必要字段（buffer, originalname）
  - null/undefined参数

- ✅ **文件处理错误**
  - mock-output.json不存在
  - 无效JSON格式
  - 文件读取失败

- ✅ **边界情况**
  - 空buffer
  - 非常大的文件
  - 特殊mimetype

- ✅ **环境错误**
  - 缺少环境变量
  - 无效配置
  - API调用失败（需要在非MOCK模式下测试）

## 7. 🔗 集成测试 (test-integration.js)

### 测试目的
验证完整的端到端流程，确保所有功能模块协同工作。

### 测试角度
- ✅ **完整流程**
  - 从文件输入到结果输出
  - 所有步骤顺序执行
  - 数据流转验证

- ✅ **数据结构验证**
  - 返回结果结构完整性
  - 所有必需字段存在
  - 嵌套结构正确性

- ✅ **真实文件处理**
  - 真实PDF文件（如果提供）
  - 文件大小验证
  - 文件内容处理

- ✅ **功能组合**
  - 多个文件 + 组织名称验证
  - 文件上传 + JSON解析 + 数据验证
  - 所有功能模块协同工作

## 🎯 测试覆盖的关键业务逻辑

### 1. 组织名称强制设置
```javascript
// 无论AI返回什么，organization_name都必须是ourOrgName
if (ourOrgName) {
  extracted.organization_name = ourOrgName;
}
```

### 2. 客户名称不能等于组织名称
```javascript
// 如果customer_name等于ourOrgName，设置为null并尝试正则提取
if (ourOrgName && isSameCompany(extracted.customer_name, ourOrgName)) {
  extracted.customer_name = null;
  // 尝试正则提取...
}
```

### 3. JSON解析容错
```javascript
// 处理各种JSON格式问题
- 去除markdown标记
- 转换特殊引号
- 修复尾随逗号
- 提取JSON对象（即使前后有文本）
```

### 4. 正则提取Fallback
```javascript
// 当AI无法提取customer_name时，使用正则表达式
const guessed = extractCounterpartyByRegex(text, ourOrgName);
```

### 5. JSON修复机制
```javascript
// 当JSON解析失败时，让Gemini修复JSON
const fixPrompt = "Fix it into a VALID JSON object...";
```

## 📊 测试统计

- **测试文件数**: 7个
- **测试场景数**: 50+个
- **覆盖功能点**: 
  - ✅ MOCK模式
  - ✅ JSON解析和修复
  - ✅ 组织名称验证
  - ✅ 客户名称验证
  - ✅ 正则提取
  - ✅ 文件上传
  - ✅ 错误处理
  - ✅ 集成流程

## 🔄 测试执行流程

```
1. MOCK模式测试
   ↓
2. JSON解析测试
   ↓
3. 组织名称和客户名称验证测试
   ↓
4. 正则提取测试
   ↓
5. 文件上传测试
   ↓
6. 错误处理测试
   ↓
7. 集成测试
```

## 💡 测试最佳实践

1. **隔离测试**: 每个测试文件专注于一个功能模块
2. **MOCK优先**: 默认使用MOCK模式，避免API调用成本
3. **真实测试**: 提供真实PDF文件测试完整流程
4. **错误覆盖**: 测试各种异常情况和边界条件
5. **数据验证**: 验证返回数据的结构和内容

## 🚀 后续扩展建议

1. **性能测试**: 测试大文件处理性能
2. **并发测试**: 测试多个并发请求
3. **压力测试**: 测试系统负载能力
4. **API测试**: 测试真实的Gemini API调用
5. **S3集成测试**: 测试真实的S3上传功能
