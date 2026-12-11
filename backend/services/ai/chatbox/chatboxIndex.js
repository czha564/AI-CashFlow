const { buildSystemPrompt } = require('./promptBuilder');
const { geminiChat } = require('../geminiText');
const { getFinancialContext } = require('./financialDataService');

async function handleFinancialChat(orgId, userMessage, history = []) {
 // ===== 处理可能的余额或安全余额更新请求 =====
    try {
    const balanceMatch = userMessage.match(/(?:余额|balance)\s*(?:is|[:：])?\s*(\d+(?:\.\d+)?)/i);
    const safeMatch = userMessage.match(/(?:安全|safe|threshold)\s*(?:is|[:：])?\s*(\d+(?:\.\d+)?)/i);
    
    if (balanceMatch || safeMatch) {
      const {  currentOrg, error: fetchError } = await supabase
        .from('organizations')
        .select('base_cash_balance, min_safe_balance')
        .eq('id', orgId)
        .single();

      if (fetchError) {
        console.warn("cannot get current organization data:", fetchError.message);
      } else {
        const currentBal = parseFloat(currentOrg.base_cash_balance || 0);
        const currentSafe = parseFloat(currentOrg.min_safe_balance || 0);
        
        // 仅当用户明确提供新值时才覆盖，否则保留当前值
        const newBal = balanceMatch ? parseFloat(balanceMatch[1]) : currentBal;
        const newSafe = safeMatch ? parseFloat(safeMatch[1]) : currentSafe;

        // 仅当值实际变化时才更新（避免冗余RPC调用）
        if (Math.abs(newBal - currentBal) > 0.01 || Math.abs(newSafe - currentSafe) > 0.01) {
          const { error: updateError } = await supabase.rpc('update_org_balance', {
            target_org_id: orgId,
            new_balance: newBal,
            new_safe_limit: newSafe 
          });

          if (updateError) {
            console.error("balance update failed:", updateError);
          } else {
            console.log(`✅ Org ${orgId} balance updated: balance=$${newBal}, safe=$${newSafe}`);
          }
        }
      }
    }
  } catch (error) {
    console.error("⚠️ balance update process error:", error.message);
  }

// ===== 获取财务上下文 =====
  const fullContext = await getFinancialContext(orgId, true);
     // 🔑 验证 fullContext 完整性
        console.log(`🔍 fullContext keys: ${Object.keys(fullContext).join(', ')}`);
        console.log(`🔍 recent_cashflow exists: ${!!fullContext.recent_cashflow}`);
// ===== 构建 System Prompt =====
  const systemPrompt = buildSystemPrompt(fullContext, userMessage);
    console.log("System Prompt:", systemPrompt);
// ===== 构建消息历史 =====
  const formattedHistory = history.slice(-6).map(msg => ({
    role: msg.role === 'user' ? 'user' : 'model',
    parts: [{ text: String(msg.content || "") }]
  }));
    const messages = [
    { role: "user", parts: [{ text: userMessage }] }
  ];
// ===== 调用 Gemini Chat API =====
  try {
    const response = await geminiChat(
      [...formattedHistory, ...messages], 
      systemPrompt 
    );
    return response;
  } catch (error) {
    console.error("🔥 ACTUAL ERROR:", error);
  } 
}

module.exports = { handleFinancialChat };