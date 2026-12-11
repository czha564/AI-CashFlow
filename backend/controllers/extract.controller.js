const { extractContract } = require('../services/extract.service');
const { supabase } = require('../config/supabase');

exports.handleExtract = async (req, res) => {
  console.log("[extract.controller] /api/extract called");

  try {
    // 1) 校验文件是否存在
    if (!req.files || req.files.length === 0) {
      console.warn("No files received in request");
      return res.status(400).json({
        error: "No files uploaded. Please upload at least one PDF or image."
      });
    }

    console.log(`Received ${req.files.length} files`);
    req.files.forEach(f => console.log(` - ${f.originalname} (${f.mimetype})`));

    // 2) 获取 orgId 和 orgName（用于 AI 提取识别交易对手，与手机端逻辑一致）
    const { orgId } = req.auth || {};
    let orgName = null;

    if (orgId) {
      try {
        const { data: orgData, error: orgError } = await supabase
          .from('organizations')
          .select('organization_name')
          .eq('id', orgId)
          .single();

        if (!orgError && orgData) {
          orgName = orgData.organization_name;
          console.log(`[extract.controller] Using orgName: ${orgName} for orgId: ${orgId}`);
        } else {
          console.warn(`[extract.controller] Failed to fetch orgName for orgId: ${orgId}`, orgError);
        }
      } catch (orgErr) {
        console.warn('[extract.controller] Error fetching organization name:', orgErr);
      }
    }

    // 3) 调用 Service 层提取（传入 orgName 和 orgId 以便 AI 识别交易对手）
    const result = await extractContract(req.files, {
      orgName: orgName,
      orgId: orgId,
    });

    console.log("AI extraction successful");

    // 4) 返回结果给前端（重点：不要修改 AI 输出）
    return res.status(200).json({
      status: "success",
      data: result
    });

  } catch (err) {
    console.error("Error in extract.controller:", err);

    return res.status(500).json({
      status: "error",
      message: "AI contract extraction failed",
      detail: err.message
    });
  }
};
