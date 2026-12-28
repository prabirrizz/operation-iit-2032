
export default function handler(req, res) {
  const checks = {
    supabaseUrl: !!process.env.SUPABASE_URL,
    supabaseAnonKey: !!process.env.SUPABASE_ANON_KEY,
    supabaseServiceKey: !!process.env.SUPABASE_SERVICE_ROLE_KEY,
    resendKey: !!process.env.RESEND_API_KEY,
    approvedMentorEmail: !!process.env.APPROVED_MENTOR_EMAIL
  };

  const ready = Object.values(checks).every(Boolean);

  return res.status(200).json({
    project: "OPERATION IIT 2032",
    backend: "online",
    environmentVariables: checks,
    ready
  });
}
