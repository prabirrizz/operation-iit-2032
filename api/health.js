
export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed." });

  const checks = {
    supabaseUrl: !!process.env.SUPABASE_URL,
    supabaseAnonKey: !!process.env.SUPABASE_ANON_KEY,
    supabaseServiceKey: !!process.env.SUPABASE_SERVICE_ROLE_KEY,
    resendKey: !!process.env.RESEND_API_KEY,
    approvedMentorEmail: !!process.env.APPROVED_MENTOR_EMAIL,
    academicAIKey: !!process.env.GROQ_API_KEY,
    educationalImageKey: !!process.env.POLLINATIONS_API_KEY
  };

  const ready = Object.values(checks).every(Boolean);

  return res.status(200).json({
    project: "OPERATION IIT 2032",
    backend: "online",
    environmentVariables: checks,
    ready
  });
}
