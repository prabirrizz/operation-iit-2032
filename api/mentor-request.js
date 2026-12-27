
import crypto from "crypto";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { accessCode, email } = req.body || {};

    const code = String(accessCode || "").trim().toUpperCase();
    const mentorEmail = String(email || "").trim().toLowerCase();

    if (!code || !mentorEmail.includes("@")) {
      return res.status(400).json({
        error: "Enter a valid access code and mentor email."
      });
    }

    const hash = crypto
      .createHash("sha256")
      .update(code)
      .digest("hex");

    const lookup = await fetch(
      `${process.env.SUPABASE_URL}/rest/v1/students?access_code_hash=eq.${hash}&select=user_id`,
      {
        headers: {
          apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`
        }
      }
    );

    const students = await lookup.json();

    if (!lookup.ok || !students.length) {
      return res.status(403).json({
        error: "Invalid student access code."
      });
    }

    const studentId = students[0].user_id;

    const link = await fetch(
      `${process.env.SUPABASE_URL}/rest/v1/mentor_links?student_id=eq.${studentId}&mentor_email=eq.${encodeURIComponent(mentorEmail)}&select=id`,
      {
        headers: {
          apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`
        }
      }
    );

    const links = await link.json();

    if (!link.ok || !links.length) {
      return res.status(403).json({
        error: "This email is not authorised for this student."
      });
    }

    return res.status(200).json({
      success: true,
      message: "Mentor authorised. Email verification is the next step."
    });

  } catch (error) {
    return res.status(500).json({
      error: "Mentor verification request failed."
    });
  }
}
