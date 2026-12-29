import crypto from "crypto";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const token = String(req.body?.token || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{8}$/.test(token)) {
      return res.status(400).json({ error: "Enter your email and eight-digit sign-in code." });
    }
    const url = process.env.SUPABASE_URL;
    const anon = process.env.SUPABASE_ANON_KEY;
    const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !anon || !service) return res.status(500).json({ error: "Server configuration is incomplete." });

    const auth = await fetch(url + "/auth/v1/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: anon },
      body: JSON.stringify({ email, token, type: "email" })
    });
    const verified = await auth.json();
    if (!auth.ok || !verified.user || !verified.access_token || !verified.refresh_token) {
      return res.status(400).json({ error: "Sign-in failed. Check the code and try again." });
    }

    const lookup = await fetch(
      url + "/rest/v1/students?user_id=eq." + encodeURIComponent(verified.user.id) + "&select=id,current_class",
      { headers: { apikey: service, Authorization: "Bearer " + service } }
    );
    if (!lookup.ok) {
      console.error("STUDENT LOGIN LOOKUP:", lookup.status, await lookup.text());
      return res.status(500).json({ error: "Could not load your student account." });
    }
    const students = await lookup.json();
    if (students.length > 1) return res.status(409).json({ error: "More than one student profile is linked to this account. Contact support." });
    if (students.length === 0) {
      const grade = Number(req.body?.currentClass);
      if (!Number.isInteger(grade) || grade < 7 || grade > 12) return res.status(400).json({ error: "Choose your current class to activate Student Mode." });
      const createCode = crypto.randomBytes(8).toString("hex").toUpperCase();
      const createHash = crypto.createHash("sha256").update(createCode).digest("hex");
      const create = await fetch(url + "/rest/v1/students", {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: service, Authorization: "Bearer " + service, Prefer: "return=representation" },
        body: JSON.stringify({ user_id: verified.user.id, current_class: grade, access_code_hash: createHash })
      });
      if (!create.ok) { console.error("STUDENT PROFILE CREATE:", create.status, await create.text()); return res.status(500).json({ error: "Could not activate Student Mode for this account." }); }
      const created = await create.json();
      if (!created.length) return res.status(500).json({ error: "Student profile was not returned after creation." });
      students.push({ id: created[0].id, current_class: grade });
    }

    const accessCode = crypto.randomBytes(8).toString("hex").toUpperCase();
    const accessCodeHash = crypto.createHash("sha256").update(accessCode).digest("hex");
    const update = await fetch(
      url + "/rest/v1/students?id=eq." + encodeURIComponent(students[0].id),
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          apikey: service,
          Authorization: "Bearer " + service,
          Prefer: "return=minimal"
        },
        body: JSON.stringify({ access_code_hash: accessCodeHash })
      }
    );
    if (!update.ok) {
      console.error("STUDENT LOGIN CODE ROTATION:", update.status, await update.text());
      return res.status(500).json({ error: "Could not refresh your Student Access Code." });
    }

    const metadata = verified.user.user_metadata || {};
    return res.status(200).json({
      success: true,
      studentAccessCode: accessCode,
      name: String(metadata.full_name || "Student"),
      currentClass: students[0].current_class,
      email: verified.user.email,
      session: { access_token: verified.access_token, refresh_token: verified.refresh_token }
    });
  } catch (error) {
    console.error("STUDENT LOGIN VERIFY:", error);
    return res.status(500).json({ error: "Student sign-in could not be completed." });
  }
}
