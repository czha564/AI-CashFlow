const { handleFinancialChat } = require('../services/ai/chatbox/chatboxIndex');

// POST /api/cashflow/chat
async function chatController(req, res) {
  try {
    const { orgId } = req.auth;
    const { message, history } = req.body;
    
    if (!message) return res.status(400).json({ error: 'Message is required' });
    if (!orgId) return res.status(400).json({ error: 'Organization ID is missing' });

    const result = await handleFinancialChat(orgId, message, history);

    res.json({
      text: result,
      role: 'assistant'
    });

  } catch (error) {
    console.error('Chat API Error:', error);
    res.status(500).json({ 
      error: 'AI is not able to respond right now.',
      details: error.message 
    });
  }
}

module.exports = { chatController };