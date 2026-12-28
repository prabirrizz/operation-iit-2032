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


export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return res.status(500).json({ error: "Server configuration is incomplete." });
    }
    const { name, email, currentClass } = req.body || {};

    const fullName = String(name || "").trim();
    const userEmail = String(email || "").trim().toLowerCase();
    const grade = Number(currentClass);

    if (!fullName || !userEmail || !userEmail.includes("@")) {
      return res.status(400).json({ error: "Enter a valid name and email." });
    }

    if (!Number.isInteger(grade)) {
      return res.status(400).json({ error: "Select your current class." });
    }

    if (grade < 7) {
      return res.status(403).json({
        error: "Sorry, you are too young for this website. Come back when you're in Class 8."
      });
    }

    if (grade > 12) {
      return res.status(400).json({
        error: "Please select a class between 7 and 12."
      });
    }

    const existingUser = await findAuthUserByEmail(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, userEmail);
    if (existingUser) {
      const role = String(existingUser.user_metadata?.role || "").toLowerCase();
      return res.status(409).json({
        error: role === "mentor"
          ? "This email already has a mentor account. Please go to Mentor Sign In."
          : "This email already has an account. Please go to Student Login."
      });
    }

    const response = await fetch(
      `${process.env.SUPABASE_URL}/auth/v1/otp`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": process.env.SUPABASE_ANON_KEY,
          "Authorization": `Bearer ${process.env.SUPABASE_ANON_KEY}`
        },
        body: JSON.stringify({
          email: userEmail,
          create_user: true,
          data: {
            full_name: fullName,
            current_class: grade,
            role: "student"
          }
        })
      }
    );

    const result = await response.json();

    if (!response.ok) {
      return res.status(response.status).json({
        error: result.msg || result.message || "Could not send verification code."
      });
    }

    return res.status(200).json({
      success: true,
      message: "Registration started. Check your email for the OTP."
    });

  } catch (error) {
    return res.status(500).json({
      error: "Server error while starting registration."
    });
  }
}
