const { supabase } = require('../config/supabase');

/**
 * Real Authentication Middleware
 * Validates JWT tokens from Supabase Auth and extracts user info
 */
const authMiddleware = async (req, res, next) => {
  try {
    // 1. Extract token from Authorization header
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      // No token provided - reject request
      console.warn(`[Auth] No token provided for ${req.method} ${req.path}`);
      return res.status(401).json({
        success: false,
        error: 'Unauthorized',
        message: 'Authentication token required'
      });
    }

    const token = authHeader.replace('Bearer ', '');

    // 2. Verify token with Supabase
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);

    if (authError || !user) {
      console.error(`[Auth] Token validation failed:`, authError?.message || 'No user found');
      return res.status(401).json({
        success: false,
        error: 'Unauthorized',
        message: 'Invalid or expired token'
      });
    }

    // 3. Get user's organization_id from public.users table
    // The organization_id is stored in public.users, NOT in auth.users
    // We need to look it up by matching the auth.users.id with public.users.id

    let organizationId = null;

    // First, try to find user in public.users table by matching auth.users.id
    const { data: userProfile, error: profileError } = await supabase
      .from('users')
      .select('id, organization_id, email')
      .eq('id', user.id)
      .single();

    if (profileError || !userProfile) {
      // User profile doesn't exist in public.users yet
      // Try to find by email as fallback (in case IDs don't match)
      console.warn(`[Auth] User profile not found for ID ${user.id}, trying email lookup...`);
      const { data: userByEmail, error: emailError } = await supabase
        .from('users')
        .select('id, organization_id, email')
        .eq('email', user.email)
        .single();

      if (userByEmail && !emailError) {
        organizationId = userByEmail.organization_id;
        console.log(`[Auth] Found user by email: ${user.email} | Org: ${organizationId || 'N/A'}`);
      } else {
        // User doesn't exist in public.users table yet
        console.warn(`[Auth] ⚠️ User ${user.email} (${user.id}) not found in public.users table. Organization ID will be null.`);
        console.warn(`[Auth] 💡 Tip: Create a user profile in public.users with id=${user.id} and set organization_id`);
      }
    } else {
      // Found user profile, get organization_id
      organizationId = userProfile.organization_id;
    }

    // 4. Attach user info to request
    req.auth = {
      userId: user.id,
      email: user.email,
      orgId: organizationId
    };

    console.log(`[Auth] ✅ Authenticated user: ${user.email} (${user.id}) | Org: ${organizationId || 'N/A'}`);

    next();
  } catch (error) {
    console.error('[Auth] Middleware error:', error);
    return res.status(500).json({
      success: false,
      error: 'Internal server error',
      message: 'Authentication failed'
    });
  }
};

module.exports = authMiddleware;