import crypto from "crypto";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });

  try {
    const code = String(req.body?.student_access_code || "").trim().toUpperCase();
    const email = String(req.body?.email || "").trim().toLowerCase();
    const token = String(req.body?.token || "").trim();

    if (!/^[A-F0-9]{16}$/.test(code) || !email || !/^\d{8}$/.test(token)) {
      return res.status(400).json({ error: "Enter the Student Access Code, mentor email and eight-digit OTP." });
    }

    const approvedMentorEmail = String(process.env.APPROVED_MENTOR_EMAIL || "").trim().toLowerCase();
    if (!approvedMentorEmail) return res.status(503).json({ error: "Mentor access is not configured yet. The site owner must approve a mentor email in Vercel." });
    if (email !== approvedMentorEmail) return res.status(403).json({ error: "This email is not approved for mentor access." });

    const url = process.env.SUPABASE_URL;
    const anon = process.env.SUPABASE_ANON_KEY;
    const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !anon || !service) {
      return res.status(500).json({ error: "Server configuration is incomplete." });
    }

    const auth = await fetch(`${url}/auth/v1/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: anon },
      body: JSON.stringify({ email, token, type: "email" })
    });
    const verified = await auth.json();
    if (!auth.ok || !verified.user || !verified.access_token || !verified.refresh_token) {
      return res.status(400).json({ error: "Mentor verification failed. Check the OTP and try again." });
    }

    if (String(verified.user.email || "").trim().toLowerCase() !== approvedMentorEmail) {
      return res.status(403).json({ error: "The verified account is not approved for mentor access." });
    }

    const hash = crypto.createHash("sha256").update(code).digest("hex");
    const studentLookup = await fetch(
      `${url}/rest/v1/students?access_code_hash=eq.${hash}&select=id,current_class,user_id`,
      { headers: { apikey: service, Authorization: `Bearer ${service}` } }
    );
    if (!studentLookup.ok) {
      console.error("MENTOR STUDENT LOOKUP:", studentLookup.status, await studentLookup.text());
      return res.status(500).json({ error: "Could not verify the student record." });
    }
    const students = await studentLookup.json();
    if (students.length !== 1) return res.status(403).json({ error: "Student Access Code is invalid." });
    const student = students[0];

    const mentorId = verified.user.id;
    const existing = await fetch(
      `${url}/rest/v1/mentor_links?select=id,mentor_user_id,student_id&or=(student_id.eq.${student.id},mentor_user_id.eq.${mentorId})`,
      { headers: { apikey: service, Authorization: `Bearer ${service}` } }
    );
    if (!existing.ok) {
      console.error("MENTOR LINK LOOKUP:", existing.status, await existing.text());
      return res.status(500).json({ error: "Could not check existing mentor links. Check database permissions." });
    }
    const links = await existing.json();
    const exact = links.find(x => x.student_id === student.id && x.mentor_user_id === mentorId);
    const conflict = links.some(x => x.student_id !== student.id || x.mentor_user_id !== mentorId);
    if (conflict) {
      return res.status(409).json({ error: "This student or mentor account is already linked to another account. Contact the site administrator." });
    }

    if (!exact) {
      const save = await fetch(`${url}/rest/v1/mentor_links`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: service,
          Authorization: `Bearer ${service}`,
          Prefer: "return=minimal"
        },
        body: JSON.stringify({ mentor_user_id: mentorId, student_id: student.id })
      });
      if (!save.ok) {
        console.error("MENTOR LINK SAVE:", save.status, await save.text());
        return res.status(500).json({ error: "Could not save the mentor–student link. Check database permissions." });
      }
    }

    return res.status(200).json({
      success: true,
      session: { access_token: verified.access_token, refresh_token: verified.refresh_token },
      mentorEmail: verified.user.email,
      student: { id: student.id, currentClass: student.current_class }
    });
  } catch (error) {
    console.error("MENTOR VERIFY ERROR:", error);
    return res.status(500).json({ error: "Server error during mentor verification." });
  }
}