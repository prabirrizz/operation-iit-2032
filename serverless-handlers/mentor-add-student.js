import crypto from "crypto";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });

  try {
    const code = String(req.body?.student_access_code || "").trim().toUpperCase();
    const authHeader = String(req.headers.authorization || "");
    const accessToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

    if (!/^[A-F0-9]{16}$/.test(code)) {
      return res.status(400).json({ error: "Enter a valid 16-character Student Access Code." });
    }
    if (!accessToken) return res.status(401).json({ error: "Mentor sign-in is required." });

    const url = process.env.SUPABASE_URL;
    const anon = process.env.SUPABASE_ANON_KEY;
    const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !anon || !service) {
      return res.status(500).json({ error: "Server configuration is incomplete." });
    }

    const identity = await fetch(url + "/auth/v1/user", {
      headers: { apikey: anon, Authorization: "Bearer " + accessToken }
    });
    const mentor = await identity.json();
    if (!identity.ok || !mentor.id || !mentor.email) {
      return res.status(401).json({ error: "Mentor session is invalid or expired. Sign in again." });
    }

    const hash = crypto.createHash("sha256").update(code).digest("hex");
    const lookup = await fetch(
      url + "/rest/v1/students?access_code_hash=eq." + hash + "&select=id,current_class",
      { headers: { apikey: service, Authorization: "Bearer " + service } }
    );
    if (!lookup.ok) {
      console.error("ADD STUDENT LOOKUP:", lookup.status, await lookup.text());
      return res.status(500).json({ error: "Could not verify the Student Access Code." });
    }
    const students = await lookup.json();
    if (students.length !== 1) return res.status(403).json({ error: "Student Access Code is invalid." });
    const student = students[0];

    const existing = await fetch(
      url + "/rest/v1/mentor_links?select=id,mentor_user_id,student_id&student_id=eq." + student.id,
      { headers: { apikey: service, Authorization: "Bearer " + service } }
    );
    if (!existing.ok) {
      console.error("ADD STUDENT LINK LOOKUP:", existing.status, await existing.text());
      return res.status(500).json({ error: "Could not check the student's mentor connection." });
    }
    const links = await existing.json();
    if (links.some(link => link.mentor_user_id !== mentor.id)) {
      return res.status(409).json({ error: "This student is already connected to another mentor." });
    }
    if (links.some(link => link.mentor_user_id === mentor.id)) {
      return res.status(200).json({
        success: true,
        alreadyLinked: true,
        student: { id: student.id, currentClass: student.current_class }
      });
    }

    const save = await fetch(url + "/rest/v1/mentor_links", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: service,
        Authorization: "Bearer " + service,
        Prefer: "return=minimal"
      },
      body: JSON.stringify({ mentor_user_id: mentor.id, student_id: student.id })
    });
    if (!save.ok) {
      console.error("ADD STUDENT LINK SAVE:", save.status, await save.text());
      return res.status(500).json({ error: "Could not save this student connection." });
    }

    return res.status(200).json({
      success: true,
      alreadyLinked: false,
      student: { id: student.id, currentClass: student.current_class }
    });
  } catch (error) {
    console.error("MENTOR ADD STUDENT ERROR:", error);
    return res.status(500).json({ error: "Could not add this student." });
  }
}
