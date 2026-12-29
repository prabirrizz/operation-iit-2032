import crypto from "crypto";
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });
  try {
    const email = String(req.body?.email || "").trim().toLowerCase(), token = String(req.body?.token || "").trim();
    const code = String(req.body?.student_access_code || "").trim().toUpperCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{8}$/.test(token)) return res.status(400).json({ error: "Enter a valid email and eight-digit OTP." });
    const url = process.env.SUPABASE_URL, anon = process.env.SUPABASE_ANON_KEY, service = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !anon || !service) return res.status(500).json({ error: "Server configuration is incomplete." });
    const auth = await fetch(url + "/auth/v1/verify", { method: "POST", headers: { "Content-Type": "application/json", apikey: anon }, body: JSON.stringify({ email, token, type: "email" }) });
    const verified = await auth.json();
    if (!auth.ok || !verified.user || !verified.access_token || !verified.refresh_token) return res.status(400).json({ error: "Verification failed. Check the OTP and try again." });
    let student = null;
    if (code) {
      if (!/^[A-F0-9]{16}$/.test(code)) return res.status(400).json({ error: "Student Access Code must contain 16 letters/numbers." });
      const hash = crypto.createHash("sha256").update(code).digest("hex");
      const lookup = await fetch(url + "/rest/v1/students?access_code_hash=eq." + hash + "&select=id,current_class", { headers: { apikey: service, Authorization: "Bearer " + service } });
      if (!lookup.ok) return res.status(500).json({ error: "Could not verify the student record." });
      const students = await lookup.json();
      if (students.length !== 1) return res.status(403).json({ error: "Student Access Code is invalid." });
      student = students[0];
      const existing = await fetch(url + "/rest/v1/mentor_links?select=id,mentor_user_id,student_id&student_id=eq." + student.id, { headers: { apikey: service, Authorization: "Bearer " + service } });
      if (!existing.ok) return res.status(500).json({ error: "Could not check existing mentor links." });
      const links = await existing.json();
      if (links.some(x => x.mentor_user_id !== verified.user.id)) return res.status(409).json({ error: "This student is already connected to another mentor. Ask the site administrator to review the connection." });
      if (!links.some(x => x.mentor_user_id === verified.user.id)) {
        const save = await fetch(url + "/rest/v1/mentor_links", { method: "POST", headers: { "Content-Type": "application/json", apikey: service, Authorization: "Bearer " + service, Prefer: "return=minimal" }, body: JSON.stringify({ mentor_user_id: verified.user.id, student_id: student.id }) });
        if (!save.ok) return res.status(500).json({ error: "Could not save the mentor-student link." });
      }
    }
    return res.status(200).json({ success: true, session: { access_token: verified.access_token, refresh_token: verified.refresh_token }, mentorEmail: verified.user.email, student: student ? { id: student.id, currentClass: student.current_class } : null });
  } catch (error) {
    console.error("MENTOR VERIFY ERROR:", error);
    return res.status(500).json({ error: "Server error during mentor verification." });
  }
}