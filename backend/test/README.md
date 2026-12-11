# 合同提取功能测试文档

## 📁 测试文件结构

测试文件按功能模块划分，每个文件专注于测试一个特定的功能领域：

### 测试文件列表

1. **test-mock-mode.js** - MOCK模式测试
   - MOCK模式启用/禁用
   - mock-output.json文件处理
   - 多个文件在MOCK模式下的处理

2. **test-json-parsing.js** - JSON解析和修复测试
   - 正常JSON解析
   - 带markdown代码块的JSON
   - 带特殊引号的JSON
   - 带尾随逗号的JSON
   - JSON修复功能

3. **test-org-customer-validation.js** - 组织名称和客户名称验证测试
   - organization_name强制设置
   - customer_name不能等于organization_name
   - 大小写和空格不敏感的比较
   - ourOrgName为null时的处理

4. **test-regex-extraction.js** - 正则提取功能测试
   - 从文本中提取公司名
   - 过滤ourOrgName
   - 各种公司后缀格式
   - 多个候选公司名的选择

5. **test-file-upload.js** - 文件上传和S3功能测试
   - PDF文件上传
   - 图片文件上传（PNG/JPEG）
   - 多个文件上传
   - 特殊字符文件名处理

6. **test-error-handling.js** - 错误处理测试
   - 空文件数组
   - 无效文件格式
   - mock文件不存在
   - 无效JSON格式
   - 边界情况处理

7. **test-integration.js** - 集成测试
   - 完整的端到端流程
   - 真实PDF文件处理
   - 多个文件的完整流程
   - 结果数据结构验证

8. **run-all-tests.js** - 运行所有测试的主文件

## 🚀 运行测试

### 运行单个测试文件

```bash
# 运行MOCK模式测试
node backend/test/test-mock-mode.js

# 运行JSON解析测试
node backend/test/test-json-parsing.js

# 运行组织名称验证测试
node backend/test/test-org-customer-validation.js

# 运行正则提取测试
node backend/test/test-regex-extraction.js

# 运行文件上传测试
node backend/test/test-file-upload.js

# 运行错误处理测试
node backend/test/test-error-handling.js

# 运行集成测试
node backend/test/test-integration.js
```

### 运行所有测试

```bash
node backend/test/run-all-tests.js
```

## 📋 测试覆盖的功能点

### 1. MOCK模式
- ✅ MOCK模式启用（通过环境变量）
- ✅ mock-output.json文件读取
- ✅ 文件不存在时的错误处理
- ✅ 多个文件处理

### 2. JSON处理
- ✅ 正常JSON解析
- ✅ Markdown代码块去除
- ✅ 特殊引号转换
- ✅ 尾随逗号处理
- ✅ JSON前后额外文本处理
- ✅ 无效JSON错误处理

### 3. 组织名称和客户名称验证
- ✅ organization_name强制设置为ourOrgName
- ✅ customer_name不能等于organization_name
- ✅ 大小写和空格不敏感比较
- ✅ ourOrgName为null时的处理
- ✅ 正则提取fallback

### 4. 正则提取
- ✅ 带公司后缀的公司名提取
- ✅ 过滤ourOrgName
- ✅ 从"Company Name:"标签提取
- ✅ 多个候选公司名选择最长
- ✅ 各种公司后缀格式支持

### 5. 文件上传
- ✅ PDF文件上传
- ✅ PNG/JPEG图片上传
- ✅ 多个文件上传
- ✅ 特殊字符文件名
- ✅ 大文件处理
- ✅ 文件信息完整性

### 6. 错误处理
- ✅ 空文件数组
- ✅ 缺少必要字段
- ✅ mock文件不存在
- ✅ 无效JSON格式
- ✅ null/undefined参数
- ✅ 特殊mimetype处理

### 7. 集成测试
- ✅ 完整流程验证
- ✅ 真实PDF文件处理
- ✅ 多个文件完整流程
- ✅ 结果数据结构验证
- ✅ 所有功能组合测试

## ⚙️ 测试环境配置

### MOCK模式（默认）

测试默认在MOCK模式下运行，不需要真实的API密钥：

```bash
# 设置MOCK模式（默认）
export MOCK_EXTRACT=true
# 或者
export GEMINI_API_KEY=""  # 空值也会启用MOCK模式
```

### 真实API测试

要测试真实的Gemini API调用，需要：

```bash
# 设置Gemini API密钥
export GEMINI_API_KEY="your-api-key"

# 禁用MOCK模式
export MOCK_EXTRACT=false


export AWS_REGION="your-region"
export S3_BUCKET_NAME="your-bucket"
export AWS_PROFILE="school"
# First, complete a login on this machine (a browser will open).
aws sso login --profile school

```

## 📝 测试数据

### mock-output.json

MOCK模式需要 `backend/services/mock-output.json` 文件。文件格式：

```json
{
  "customer_name": "客户公司名称",
  "organization_name": "我方公司名称",
  "project_name": "项目名称",
  "payment_policy": {
    "policy_name": "NET 30",
    "policy_type": "NET_DAYS",
    "days_value": 30,
    "description": "30天内付款"
  },
  "contract": {
    "contract_number": "CONTRACT-001",
    "title": "合同标题",
    "direction": "recept",
    "cashflow_type": "收入",
    "total_amount": 100000,
    "signed_date": "2024-01-01"
  },
  "payment_terms": [
    {
      "stage_name": "首付款",
      "amount": 50000,
      "due_date": "2024-02-01",
      "days_after_invoice": null
    }
  ],
  "description": "合同描述"
}
```

### 测试PDF文件（可选）

要测试真实PDF处理，可以在 `backend/test/samples/` 目录下放置测试PDF文件：

```
backend/test/samples/contract.pdf
```

## 🔍 测试输出说明

每个测试文件会输出：
- ✅ 通过的测试（绿色）
- ❌ 失败的测试（红色）
- ⚠️  警告信息（黄色）
- 💡 提示信息（蓝色）

## 📊 测试覆盖率

当前测试覆盖：
- ✅ MOCK模式功能
- ✅ JSON解析和修复
- ✅ 组织名称和客户名称验证
- ✅ 正则提取功能
- ✅ 文件上传功能
- ✅ 错误处理
- ✅ 集成测试

## 🐛 已知限制

1. **真实API测试**：需要配置API密钥和S3凭证
2. **S3上传测试**：在MOCK模式下不会真正上传到S3
3. **Gemini API测试**：需要有效的API密钥和网络连接
4. **JSON修复测试**：某些复杂的JSON修复场景可能需要在真实API调用中测试

## 🔧 故障排除

### 问题：mock-output.json不存在

**解决方案**：创建 `backend/services/mock-output.json` 文件，参考上面的格式。

### 问题：测试失败但功能正常

**可能原因**：
- 环境变量未正确设置
- mock文件格式不正确
- 测试文件路径问题

**解决方案**：
1. 检查环境变量设置
2. 验证mock-output.json格式
3. 检查文件路径是否正确

### 问题：无法测试真实API

**解决方案**：
1. 确保设置了 `GEMINI_API_KEY`
2. 设置 `MOCK_EXTRACT=false`
3. 配置正确的S3凭证
4. 检查网络连接

## 📚 相关文档

- [extract.service.js](../services/extract.service.js) - 主服务文件
- [AIPromptContract.js](../services/AIPromptContract.js) - AI提示词配置
- [s3service.js](../services/s3service.js) - S3服务
