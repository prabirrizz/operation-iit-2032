
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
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
