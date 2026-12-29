async function findAuthUserByEmail(url, serviceKey, email) {
  for (let page = 1; page <= 50; page++) {
    const response = await fetch(url + "/auth/v1/admin/users?page=" + page + "&per_page=1000", { headers: { apikey: serviceKey, Authorization: "Bearer " + serviceKey } });
    if (!response.ok) throw new Error("Could not safely check whether this email already has an account.");
    const data = await response.json(), users = Array.isArray(data.users) ? data.users : [];
    const match = users.find(user => String(user.email || "").trim().toLowerCase() === email);
    if (match) return match;
    if (users.length < 1000) return null;
  }
  throw new Error("Account lookup reached its safety limit.");
}
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });
  try {
    const email = String(req.body?.email || "").trim().toLowerCase(), login = req.body?.login === true;
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Enter a valid email address." });
    const url = process.env.SUPABASE_URL, anon = process.env.SUPABASE_ANON_KEY, service = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !anon || !service) return res.status(500).json({ error: "Server configuration is incomplete." });
    const existingUser = await findAuthUserByEmail(url, service, email);
    if (login && !existingUser) return res.status(404).json({ error: "No mentor account was found for this email. Choose Create Mentor Access to register." });
    if (!login && existingUser) return res.status(409).json({ error: "A mentor account already exists for this email. Sign in instead. We've switched you to Mentor Sign In." });
    const sent = await fetch(url + "/auth/v1/otp", {
      method: "POST", headers: { "Content-Type": "application/json", apikey: anon, Authorization: "Bearer " + anon },
      body: JSON.stringify({ email, create_user: !existingUser, data: { ...(existingUser?.user_metadata || {}), role: "mentor" } })
    });
    const result = await sent.json();
    if (!sent.ok) return res.status(sent.status).json({ error: result.msg || result.message || "Could not send verification code." });
    return res.status(200).json({ success: true, message: login ? "Sign-in code sent. Check your email." : "Verification code sent. Check your email." });
  } catch (error) {
    console.error("MENTOR START ERROR:", error);
    return res.status(500).json({ error: error.message || "Could not start mentor verification." });
  }
}