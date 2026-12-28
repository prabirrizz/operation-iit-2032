async function findAuthUserByEmail(url, serviceKey, email) {
  for (let page = 1; page <= 50; page++) {
    const response = await fetch(url + "/auth/v1/admin/users?page=" + page + "&per_page=1000", {
      headers: { apikey: serviceKey, Authorization: "Bearer " + serviceKey }
    });
    if (!response.ok) {
      console.error("AUTH ACCOUNT LOOKUP:", response.status, await response.text());
      throw new Error("Could not safely check whether this email already has an account.");
    }
    const data = await response.json();
    const users = Array.isArray(data.users) ? data.users : [];
    const match = users.find(user => String(user.email || "").trim().toLowerCase() === email);
    if (match) return match;
    if (users.length < 1000) return null;
  }
  throw new Error("Account lookup reached its safety limit. Please contact the administrator.");
}

import crypto from "crypto";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });

  try {
    const code = String(req.body?.student_access_code || "").trim().toUpperCase();
    const email = String(req.body?.email || "").trim().toLowerCase();

    if (!/^[A-F0-9]{16}$/.test(code) || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: "Enter a valid Student Access Code and mentor email." });
    }


    const url = process.env.SUPABASE_URL;
    const anon = process.env.SUPABASE_ANON_KEY;
    const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !anon || !service) {
      return res.status(500).json({ error: "Server configuration is incomplete." });
    }

    const hash = crypto.createHash("sha256").update(code).digest("hex");
    const lookup = await fetch(
      `${url}/rest/v1/students?access_code_hash=eq.${hash}&select=id`,
      { headers: { apikey: service, Authorization: `Bearer ${service}` } }
    );
    if (!lookup.ok) {
      console.error("MENTOR STUDENT LOOKUP:", lookup.status, await lookup.text());
      return res.status(500).json({ error: "Could not verify the Student Access Code." });
    }
    const students = await lookup.json();
    if (students.length !== 1) return res.status(403).json({ error: "Student Access Code is invalid." });

    const existingUser = await findAuthUserByEmail(url, service, email);
    const isLogin = req.body?.login === true;
    if (isLogin && !existingUser) return res.status(404).json({ error: "No mentor account was found for this email. Switch to mentor registration first." });
    if (isLogin && String(existingUser.user_metadata?.role || "").toLowerCase() !== "mentor") return res.status(409).json({ error: "This email belongs to a different account type. Use the matching sign-in page." });
    if (!isLogin && existingUser) return res.status(409).json({ error: "This email already has an account. Please switch to Mentor Sign In instead of registering again." });

    const sent = await fetch(`${url}/auth/v1/otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: anon, Authorization: `Bearer ${anon}` },
      body: JSON.stringify({
        email,
        create_user: !isLogin,
        data: { role: "mentor" }
      })
    });
    const result = await sent.json();
    if (!sent.ok) {
      console.error("MENTOR OTP SEND:", sent.status, result);
      return res.status(sent.status).json({ error: result.msg || result.message || "Could not send mentor verification code." });
    }

    return res.status(200).json({ success: true, message: isLogin ? "Mentor sign-in code sent. Check your email." : "Mentor verification code sent. Check your email." });
  } catch (error) {
    console.error("MENTOR START ERROR:", error);
    return res.status(500).json({ error: "Could not start mentor verification." });
  }
}