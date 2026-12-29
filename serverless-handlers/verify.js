
import crypto from "crypto";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Method not allowed"
    });
  }

  try {
    const { email, token } = req.body || {};

    const userEmail = String(email || "").trim().toLowerCase();
    const otp = String(token || "").trim();

    if (!userEmail || !/^\d{8}$/.test(otp)) {
      return res.status(400).json({
        error: "Enter your email and eight-digit verification code."
      });
    }

    const required = [
      "SUPABASE_URL",
      "SUPABASE_ANON_KEY",
      "SUPABASE_SERVICE_ROLE_KEY"
    ];

    for (const key of required) {
      if (!process.env[key]) {
        console.error("Missing environment variable:", key);
        return res.status(500).json({
          error: "Server configuration is incomplete."
        });
      }
    }

    // Verify email OTP
    const verifyResponse = await fetch(
      `${process.env.SUPABASE_URL}/auth/v1/verify`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": process.env.SUPABASE_ANON_KEY
        },
        body: JSON.stringify({
          email: userEmail,
          token: otp,
          type: "email"
        })
      }
    );

    const verified = await verifyResponse.json();

    if (!verifyResponse.ok || !verified.user) {
      return res.status(400).json({
        error: "Verification failed. Check your code and try again."
      });
    }

    const user = verified.user;
    const metadata = user.user_metadata || {};
    const grade = Number(metadata.current_class);
    const name = String(metadata.full_name || "").trim();

    if (!name || !Number.isInteger(grade) || grade < 7 || grade > 12) {
      return res.status(400).json({
        error: "Student registration details are incomplete."
      });
    }

    // Generate student access code
    const accessCode = crypto
      .randomBytes(8)
      .toString("hex")
      .toUpperCase();

    const accessCodeHash = crypto
      .createHash("sha256")
      .update(accessCode)
      .digest("hex");

    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    // Check whether student record already exists
    const existingResponse = await fetch(
      `${process.env.SUPABASE_URL}/rest/v1/students?user_id=eq.${encodeURIComponent(user.id)}&select=user_id`,
      {
        headers: {
          "apikey": serviceKey,
          "Authorization": `Bearer ${serviceKey}`
        }
      }
    );

    if (!existingResponse.ok) {
      const errorText = await existingResponse.text();
      console.error("STUDENT LOOKUP FAILED:", existingResponse.status, errorText);

      return res.status(500).json({
        error: "Could not check student registration."
      });
    }

    const existingStudents = await existingResponse.json();

    let saveResponse;

    if (existingStudents.length > 0) {
      // Update existing student
      saveResponse = await fetch(
        `${process.env.SUPABASE_URL}/rest/v1/students?user_id=eq.${encodeURIComponent(user.id)}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "apikey": serviceKey,
            "Authorization": `Bearer ${serviceKey}`,
            "Prefer": "return=minimal"
          },
          body: JSON.stringify({
            current_class: grade,
            access_code_hash: accessCodeHash
          })
        }
      );
    } else {
      // Create new student
      saveResponse = await fetch(
        `${process.env.SUPABASE_URL}/rest/v1/students`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "apikey": serviceKey,
            "Authorization": `Bearer ${serviceKey}`,
            "Prefer": "return=minimal"
          },
          body: JSON.stringify({
            user_id: user.id,
            current_class: grade,
            access_code_hash: accessCodeHash
          })
        }
      );
    }

    if (!saveResponse.ok) {
      const dbError = await saveResponse.text();

      console.error(
        "STUDENT SAVE FAILED:",
        saveResponse.status,
        dbError
      );

      return res.status(500).json({
        error: "Student record could not be saved. Please contact the administrator."
      });
    }

    return res.status(200).json({
      success: true,
      message: "Student registration complete.",
      studentAccessCode: accessCode,
      session: {
        access_token: verified.access_token,
        refresh_token: verified.refresh_token
      }
    });

  } catch (error) {
    console.error("VERIFICATION SERVER ERROR:", error);

    return res.status(500).json({
      error: "Server error during verification."
    });
  }
}
