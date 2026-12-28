export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: "Enter a valid email address." });
    }
    const url = process.env.SUPABASE_URL;
    const anon = process.env.SUPABASE_ANON_KEY;
    if (!url || !anon) return res.status(500).json({ error: "Server configuration is incomplete." });
    const sent = await fetch(url + "/auth/v1/otp", {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: anon, Authorization: "Bearer " + anon },
      body: JSON.stringify({ email, create_user: false })
    });
    if (!sent.ok) {
      const detail = await sent.json().catch(() => ({}));
      console.error("STUDENT LOGIN OTP:", sent.status, detail);
      // Keep the response generic so account existence is not disclosed.
    }
    return res.status(200).json({ success: true, message: "If this email belongs to a student account, a sign-in code has been sent." });
  } catch (error) {
    console.error("STUDENT LOGIN START:", error);
    return res.status(500).json({ error: "Could not start sign-in. Try again." });
  }
}
