const { uploadBufferToS3 } = require('./s3service');
const { geminiGenerateContent } = require('./ai/geminiText');

const path = require('path');
const fs = require('fs');
require('dotenv').config();

const buildContractPrompt = require('./AIPromptContract');

function normalizeModelJsonText(text) {
  let t = String(text || '');
  t = t.replace(/```json/gi, '').replace(/```/g, '');
  t = t.replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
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

function normName(s) {
  return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

// 移除公司后缀，提取核心公司名
function removeCompanySuffix(name) {
  if (!name) return '';
  const normalized = normName(name);
  
  // 常见的公司后缀（按长度从长到短排序，避免部分匹配问题）
  const suffixes = [
    'limited liability company',
    'public limited company',
    'private limited company',
    'limited liability partnership',
    'professional limited liability',
    'limited liability',
    'corporation',
    'incorporated',
    'company limited',
    'limited',
    'ltd\\.',
    'ltd',
    'llc',
    'inc\\.',
    'inc',
    'corp\\.',
    'corp',
    'co\\.',
    'co',
    'pty\\.?\\s*ltd\\.?',
    'pty',
    'gmbh',
    's\\.?a\\.?',
    'ag',
    'company',
    'companies',
  ];
  
  let cleaned = normalized;
  for (const suffix of suffixes) {
    const regex = new RegExp(`\\s*\\b${suffix}\\b\\.?\\s*$`, 'i');
    cleaned = cleaned.replace(regex, '').trim();
  }
  
  return cleaned;
}

// 精确匹配（原有逻辑）
function isSameCompany(a, b) {
  if (!a || !b) return false;
  return normName(a) === normName(b);
}

// 模糊匹配：支持 "Delphi Analytics Ltd." 匹配 "Delphi Analytics"
function isFuzzyMatchCompany(contractName, registeredName) {
  if (!contractName || !registeredName) return false;
  
  // 1. 先尝试精确匹配
  if (isSameCompany(contractName, registeredName)) {
    return true;
  }
  
  // 2. 移除后缀后比较核心名称
  const contractCore = removeCompanySuffix(contractName);
  const registeredCore = removeCompanySuffix(registeredName);
  
  if (contractCore && registeredCore) {
    // 核心名称完全匹配
    if (contractCore === registeredCore) {
      return true;
    }
    
    // 一个包含另一个（双向检查）
    if (contractCore.includes(registeredCore) || registeredCore.includes(contractCore)) {
      return true;
    }
  }
  
  // 3. 如果核心名称太短（少于3个字符），回退到原始名称的部分匹配
  const normContract = normName(contractName);
  const normRegistered = normName(registeredName);
  
  // 检查是否一个名称包含另一个的核心部分（至少3个字符）
  if (normContract.length >= 3 && normRegistered.length >= 3) {
    if (normContract.includes(normRegistered) || normRegistered.includes(normContract)) {
      return true;
    }
  }
  
  return false;
}

// 从 description 中提取合同双方的实际公司名
function extractPartiesFromDescription(description) {
  if (!description) return [];
  
  const parties = [];
  
  // 匹配 "between X and Y" 或 "between X (role) and Y (role)" 模式
  const betweenMatch = description.match(/between\s+([^(]+?)(?:\s*\([^)]+\))?\s+and\s+([^(]+?)(?:\s*\([^)]+\))?[.,]/i);
  if (betweenMatch) {
    if (betweenMatch[1]) parties.push(betweenMatch[1].trim());
    if (betweenMatch[2]) parties.push(betweenMatch[2].trim());
  }
  
  // 匹配带公司后缀的名称（添加 Corp, Corporation 等常见后缀）
  const companyRegex = /\b([A-Z][A-Za-z0-9&.,'\- ]{2,60}?(?:Limited|Ltd\.?|LLC|INC\.?|Inc\.?|Company|Co\.?,?\s*Ltd\.?|Pty\.?\s*Ltd\.?|GmbH|S\.?A\.?|AG|Corp\.?|Corporation))\b/g;
  let m;
  while ((m = companyRegex.exec(description)) !== null) {
    const name = String(m[1] || '').trim();
    if (name && !parties.some(p => isSameCompany(p, name))) {
      parties.push(name);
    }
  }
  
  return parties;
}

// 检查 ourOrgName 是否在合同实际双方中（使用模糊匹配）
function isOurOrgInContractParties(ourOrgName, description) {
  if (!ourOrgName || !description) return false;
  
  const parties = extractPartiesFromDescription(description);
  console.log(`[extract.service] Parties found in description: ${JSON.stringify(parties)}`);
  
  // 使用模糊匹配检查 ourOrgName 是否匹配任一方
  for (const party of parties) {
    if (isFuzzyMatchCompany(party, ourOrgName)) {
      console.log(`[extract.service] ✅ Fuzzy match: "${party}" matches "${ourOrgName}"`);
      return true;
    }
  }
  
  // 后备检查：如果正则没有提取到公司名（可能因为公司名没有后缀），
  // 直接在 description 文本中搜索 ourOrgName（使用模糊匹配）
  const normalizedDesc = normName(description);
  const normalizedOrg = normName(ourOrgName);
  const orgCore = removeCompanySuffix(ourOrgName);
  
  // 检查完整名称匹配
  if (normalizedDesc.includes(normalizedOrg)) {
    console.log(`[extract.service] ✅ ourOrgName "${ourOrgName}" found directly in description text`);
    return true;
  }
  
  // 检查核心名称匹配（移除后缀后）
  if (orgCore && normalizedDesc.includes(normName(orgCore))) {
    console.log(`[extract.service] ✅ ourOrgName core "${orgCore}" found in description text`);
    return true;
  }
  
  // 检查主要词汇匹配（如 "Delphi" 在 "Delphi Analytics"）
  const orgParts = normalizedOrg.split(' ').filter(p => p.length > 3);
  for (const part of orgParts) {
    if (normalizedDesc.includes(part)) {
      console.log(`[extract.service] ✅ ourOrgName part "${part}" found in description text`);
      return true;
    }
  }
  
  return false;
}

// 检查原始文本中是否提到 ourOrgName（用于没有 description 时的兜底检查，使用模糊匹配）
function isOurOrgMentionedInText(ourOrgName, rawText) {
  if (!ourOrgName || !rawText) return false;
  
  const normalizedOrg = normName(ourOrgName);
  const normalizedText = normName(rawText);
  const orgCore = removeCompanySuffix(ourOrgName);
  
  // 检查完整名称是否在原始文本中出现
  if (normalizedText.includes(normalizedOrg)) {
    console.log(`[extract.service] ✅ ourOrgName "${ourOrgName}" found in raw text`);
    return true;
  }
  
  // 检查核心名称（移除后缀后）是否在文本中
  if (orgCore && normalizedText.includes(normName(orgCore))) {
    console.log(`[extract.service] ✅ ourOrgName core "${orgCore}" found in raw text`);
    return true;
  }
  
  // 检查主要词汇匹配（如 "Delphi" in "Delphi Analytics"）
  const orgParts = normalizedOrg.split(' ').filter(p => p.length > 3);
  for (const part of orgParts) {
    if (normalizedText.includes(part)) {
      console.log(`[extract.service] ✅ ourOrgName part "${part}" found in raw text`);
      return true;
    }
  }
  
  console.log(`[extract.service] ⚠️ ourOrgName "${ourOrgName}" NOT found in raw text`);
  return false;
}

// 从PDF文本里直接找公司名（不依赖 Party A/B/Client 标签）
function extractCounterpartyByRegex(rawText, ourOrgName) {
  const our = normName(ourOrgName);
  if (!rawText) return null;

  const candidates = new Set();

  // 典型公司后缀（包含 Corp, Corporation 等常见后缀）
  const companyRegex = /\b([A-Z][A-Za-z0-9&.,'\- ]{2,80}?(?:Limited|Ltd\.?|LLC|INC\.?|Inc\.?|Company|Co\.?,?\s*Ltd\.?|Pty\.?\s*Ltd\.?|GmbH|S\.?A\.?|AG|Corp\.?|Corporation))\b/g;

  let m;
  while ((m = companyRegex.exec(rawText)) !== null) {
    const name = String(m[1] || '').trim();
    if (!name) continue;
    if (isFuzzyMatchCompany(name, ourOrgName)) continue;
    candidates.add(name);
  }

  // 兜底：如果没匹配到带后缀的公司名，尝试从“Company Name:”抓一段
  if (candidates.size === 0) {
    const labeled = rawText.match(/Company Name\s*:\s*([^\n\r]+)/gi) || [];
    for (const line of labeled) {
      const v = line.split(':').slice(1).join(':').trim();
      if (v && !isFuzzyMatchCompany(v, ourOrgName)) candidates.add(v);
    }
  }

  // 返回一个“最像公司名”的：最长的那个（通常更完整）
  const arr = Array.from(candidates);
  if (arr.length === 0) return null;
  arr.sort((a, b) => b.length - a.length);
  return arr[0];
}





// main function：AI 合同提取
async function extractContract(files, options = {}) {
  console.log('🟦 extract.service.js: extractContract() called.');

  const ourOrgName = options.orgName;          // controller 传入
  const schemaPrompt = buildContractPrompt(ourOrgName);

  // 1. MOCK 模式
  if (!process.env.GEMINI_API_KEY || process.env.MOCK_EXTRACT === 'true') {
    console.log('MOCK mode enabled（return mock-output.json）');

    const mockPath = path.join(__dirname, './mock-output.json');
    if (!fs.existsSync(mockPath)) {
      throw new Error('❌ mock-output.json Does not exist. Please create first!');
    }

    const extracted = JSON.parse(fs.readFileSync(mockPath, 'utf8'));

    const uploaded_files = files.map((file) => ({
      s3_key: `mock/contracts/${Date.now()}-${file.originalname}`,
      original_name: file.originalname,
    }));

    // 交易双方与登录公司不符的提示：检查 description 中的实际合同双方是否包含 ourOrgName
    let partyMismatchWarning = null;
    if (ourOrgName && extracted.description) {
      let ourOrgInContract = isOurOrgInContractParties(ourOrgName, extracted.description);
      if (!ourOrgInContract && extracted.customer_name && !isFuzzyMatchCompany(extracted.customer_name, ourOrgName)) {
        ourOrgInContract = true;
      }
      if (!ourOrgInContract) {
        partyMismatchWarning = 'The contract transaction is not in line with the registered company account. Please check again';
      }
    } else if (ourOrgName) {
      // 如果没有 description，使用模糊匹配检查
      const orgMatches = isFuzzyMatchCompany(extracted.organization_name, ourOrgName);
      const customerMatches = isFuzzyMatchCompany(extracted.customer_name, ourOrgName);
      
      if (!orgMatches && !customerMatches) {
        partyMismatchWarning = 'The contract transaction is not in line with the registered company account. Please check again';
      }
    }

    return { uploaded_files, extracted, party_mismatch_warning: partyMismatchWarning };
  }

  // 2. 构造 Gemini parts（PDF / 图片）
  const parts = [];
  const uploaded_files = [];

  for (const file of files) {
    const { buffer, mimetype, originalname } = file;

    const { s3_key, original_name } = await uploadBufferToS3({
      buffer,
      mimetype,
      originalname,
      keyPrefix: 'contracts',
    });

    console.log(`⬆ 已上传 S3: ${s3_key}`);
    uploaded_files.push({ s3_key, original_name });

    if (mimetype === 'application/pdf') {
      parts.push({
        inlineData: {
          mimeType: 'application/pdf',
          data: buffer.toString('base64'),
        },
      });
    } else if (mimetype.startsWith('image/')) {
      parts.push({
        inlineData: {
          mimeType: mimetype.includes('png') ? 'image/png' : 'image/jpeg',
          data: buffer.toString('base64'),
        },
      });
    }
  }

  // 加入 prompt（最后一个 part）
  parts.push({ text: schemaPrompt });

  console.log('Prepare to send Gemini parts:', parts.length);

  // 3. 调用 Gemini API
  let response;
  try {
    response = await geminiGenerateContent({
      model:
        process.env.GEMINI_VISION_MODEL ||
        process.env.GEMINI_TEXT_MODEL ||
        'gemini-1.5-flash',
      temperature: 0,
      maxTokens: 4096,
      contents: [{ role: 'user', parts }],
    });
  } catch (err) {
    console.error('❌ Gemini request failed:', err);
    throw new Error('Gemini API call failed');
  }

  // 4. 清洗 + parse JSON
  let text =
    response?.candidates?.[0]?.content?.parts?.map((p) => p?.text || '').join('') ||
    '';

  text = normalizeModelJsonText(text);
  console.log('Gemini return:', text);

  // try {
  //   const extracted = tryParseJsonLenient(text);
  //   return { uploaded_files, extracted };
  // } catch (err) {
  //   console.error('❌ JSON.parse failed:', err);
  //   if (err?.preview) console.error('❌ Model output preview:', err.preview);

  //   throw new Error('AI returned content is not legal JSON');
  // }
  try {
    const extracted = tryParseJsonLenient(text);

    console.log(`[extract.service] ourOrgName = "${ourOrgName}"`);
    console.log(`[extract.service] AI extracted customer_name = "${extracted.customer_name}"`);
    console.log(`[extract.service] AI extracted organization_name = "${extracted.organization_name}"`);

    // 交易双方与登录公司不符的提示：
    // 关键：检查 description 中提到的实际合同双方是否包含 ourOrgName
    // 因为 AI 被指示总是设置 organization_name = ourOrgName，所以不能依赖 AI 的 organization_name 来判断
    let partyMismatchWarning = null;
    if (ourOrgName && extracted.description) {
      // 从 description 中检查 ourOrgName 是否是实际的合同方之一
      let ourOrgInContract = isOurOrgInContractParties(ourOrgName, extracted.description);
      console.log(`[extract.service] Is ourOrgName "${ourOrgName}" in contract parties? ${ourOrgInContract}`);

      // 兜底：若 description 未包含双方（如 AI 只写了付款摘要），且 AI 已识别出对方（customer_name）且对方非我方，
      // 说明 AI 从合同中找到了两个不同主体，可合理推断我方为其中之一（如 Delphi Analytics vs Delphi Analytics Ltd）
      if (!ourOrgInContract && extracted.customer_name && !isFuzzyMatchCompany(extracted.customer_name, ourOrgName)) {
        ourOrgInContract = true;
        console.log(`[extract.service] ✅ Fallback: customer_name "${extracted.customer_name}" is distinct from ourOrg, treat as match`);
      }

      if (!ourOrgInContract) {
        // ourOrgName 不在合同双方中，说明这份合同与当前登录账户无关
        partyMismatchWarning = 'The contract transaction is not in line with the registered company account. Please check again';
        console.log(`[extract.service] ⚠️ Party mismatch detected: ourOrgName not found in contract parties`);
      }
    } else if (ourOrgName) {
      // 如果没有 description，检查原始 Gemini 文本中是否提到 ourOrgName
      // 因为 AI 会强制设置 organization_name = ourOrgName，所以不能依赖这个字段
      const ourOrgInText = isOurOrgMentionedInText(ourOrgName, text);
      console.log(`[extract.service] Is ourOrgName "${ourOrgName}" mentioned in raw text? ${ourOrgInText}`);
      
      if (!ourOrgInText) {
        partyMismatchWarning = 'The contract transaction is not in line with the registered company account. Please check again';
        console.log(`[extract.service] ⚠️ Party mismatch detected: ourOrgName not found in raw text`);
      }
    }

    // ✅ 强硬：organization_name 永远用 DB 的
    if (ourOrgName) {
      extracted.organization_name = ourOrgName;
      console.log(`[extract.service] Forced organization_name = "${ourOrgName}"`);
    } else {
      console.warn('[extract.service] ⚠️ ourOrgName is null/undefined, cannot set organization_name');
    }

    // ✅ 强硬：customer_name 绝对不能等于我方（使用模糊匹配）
    if (ourOrgName && isFuzzyMatchCompany(extracted.customer_name, ourOrgName)) {
      console.log(`[extract.service] ⚠️ customer_name "${extracted.customer_name}" matches ourOrgName "${ourOrgName}" (fuzzy match), setting to null`);
      extracted.customer_name = null;
      const guessed = extractCounterpartyByRegex(text, ourOrgName);
      if (guessed) {
        extracted.customer_name = guessed;
        console.log(`[extract.service] ✅ Regex extracted customer_name = "${guessed}"`);
      } else {
        console.log(`[extract.service] ⚠️ Regex extraction failed, customer_name remains null`);
      }
    }

    // ✅ 更硬：如果还是没有 customer_name，用同一份 PDF 再问一次“只要对手方”
    if (!extracted.customer_name && ourOrgName) {
      try {
        const partyFixPrompt = `
Return ONLY valid JSON: {"customer_name": string|null}
Definition:
- OUR_ORG_NAME = "${String(ourOrgName)}"
- customer_name MUST be the OTHER contracting party name (NOT OUR_ORG_NAME).
- Ignore role labels (Client/Customer/Party A/B/Supplier/Service Provider). Just pick the other company name.
If cannot find, return null.
`.trim();

        const partyFixResp = await geminiGenerateContent({
          model: process.env.GEMINI_TEXT_MODEL || 'gemini-1.5-flash',
          temperature: 0,
          maxTokens: 512, // 增加 maxTokens 避免截断
          contents: [{ role: 'user', parts: [...parts, { text: partyFixPrompt }] }],
        });

        let partyFixText =
          partyFixResp?.candidates?.[0]?.content?.parts?.map((p) => p?.text || '').join('') || '';
        partyFixText = normalizeModelJsonText(partyFixText);

        try {
          const partyFixJson = tryParseJsonLenient(partyFixText);
          if (partyFixJson?.customer_name && !isFuzzyMatchCompany(partyFixJson.customer_name, ourOrgName)) {
            extracted.customer_name = partyFixJson.customer_name;
            console.log(`✅ partyFix: extracted customer_name = "${extracted.customer_name}"`);
          }
        } catch (parseErr) {
          // 如果 JSON 解析失败，尝试从文本中直接提取 customer_name
          console.warn('⚠️ partyFix JSON parse failed, trying regex extraction...', parseErr?.preview?.substring(0, 200));
          
          // 尝试从文本中提取 customer_name（即使JSON不完整）
          const customerNameMatch = partyFixText.match(/"customer_name"\s*:\s*"([^"]+)"/);
          if (customerNameMatch && customerNameMatch[1]) {
            const extractedName = customerNameMatch[1].trim();
            if (extractedName && !isFuzzyMatchCompany(extractedName, ourOrgName)) {
              extracted.customer_name = extractedName;
              console.log(`✅ partyFix (regex fallback): extracted customer_name = "${extracted.customer_name}"`);
            }
          }
        }
      } catch (e) {
        console.error('❌ partyFix failed:', e);
        // partyFix 失败时，尝试用正则表达式从原始文本中提取
        if (!extracted.customer_name) {
          const guessed = extractCounterpartyByRegex(text, ourOrgName);
          if (guessed) {
            extracted.customer_name = guessed;
            console.log(`✅ partyFix (regex fallback): extracted customer_name = "${extracted.customer_name}"`);
          }
        }
      }
    }

    return { uploaded_files, extracted, party_mismatch_warning: partyMismatchWarning };
  } catch (err) {
    console.error('❌ JSON.parse failed:', err);
    if (err?.preview) console.error('❌ Model output preview:', err.preview);

    // ✅ 二次修复：让 Gemini 把坏 JSON 修成合法 JSON
    try {
      const fixPrompt = `
You will be given an INVALID JSON snippet that should follow this schema.
Fix it into a VALID JSON object that matches the schema.
Rules:
- Output ONLY the fixed JSON object.
- Do NOT add markdown.
- If a field is missing, set it to null.
INVALID JSON:
${text}
`.trim();

      const fixResp = await geminiGenerateContent({
        model: process.env.GEMINI_TEXT_MODEL || 'gemini-1.5-flash',
        temperature: 0,
        maxTokens: 2048,
        contents: [{ role: 'user', parts: [{ text: fixPrompt }] }],
      });

      let fixedText =
        fixResp?.candidates?.[0]?.content?.parts?.map((p) => p?.text || '').join('') || '';

      fixedText = normalizeModelJsonText(fixedText);

      const extracted = tryParseJsonLenient(fixedText);

      // 交易双方与登录公司不符的提示（与主流程逻辑一致）
      let partyMismatchWarning = null;
      if (ourOrgName && extracted.description) {
        let ourOrgInContract = isOurOrgInContractParties(ourOrgName, extracted.description);
        console.log(`[extract.service] (JSON fix) Is ourOrgName "${ourOrgName}" in contract parties? ${ourOrgInContract}`);
        if (!ourOrgInContract && extracted.customer_name && !isFuzzyMatchCompany(extracted.customer_name, ourOrgName)) {
          ourOrgInContract = true;
          console.log(`[extract.service] (JSON fix) ✅ Fallback: customer_name distinct from ourOrg, treat as match`);
        }
        if (!ourOrgInContract) {
          partyMismatchWarning = 'The contract transaction is not in line with the registered company account. Please check again';
          console.log(`[extract.service] (JSON fix) ⚠️ Party mismatch detected`);
        }
      } else if (ourOrgName) {
        // 检查原始文本（使用 text 变量，它是原始的 Gemini 返回，即使截断了也保留了合同原文的部分信息）
        const ourOrgInText = isOurOrgMentionedInText(ourOrgName, text);
        console.log(`[extract.service] (JSON fix) Is ourOrgName "${ourOrgName}" mentioned in raw text? ${ourOrgInText}`);
        if (!ourOrgInText) {
          partyMismatchWarning = 'The contract transaction is not in line with the registered company account. Please check again';
          console.log(`[extract.service] (JSON fix) ⚠️ Party mismatch detected: ourOrgName not in raw text`);
        }
      }

      if (ourOrgName) extracted.organization_name = ourOrgName;

      if (ourOrgName && isFuzzyMatchCompany(extracted.customer_name, ourOrgName)) {
        extracted.customer_name = null;
        const guessed = extractCounterpartyByRegex(fixedText, ourOrgName);
        if (guessed) extracted.customer_name = guessed;
      }

      return { uploaded_files, extracted, party_mismatch_warning: partyMismatchWarning };
    } catch (fixErr) {
      console.error('❌ JSON fix attempt failed:', fixErr);
    }

    throw new Error('AI returned content is not legal JSON');
  }
}

module.exports = { extractContract };
