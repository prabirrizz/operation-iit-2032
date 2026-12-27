 
import crypto from "crypto";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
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


const accessCode = crypto.randomBytes(8).toString("hex").toUpperCase();

const accessCodeHash = crypto
  .createHash("sha256")
  .update(accessCode)
  .digest("hex");

const existingResponse = await fetch(
  `${process.env.SUPABASE_URL}/rest/v1/students?user_id=eq.${user.id}&select=user_id`,
  {
    headers: {
      "apikey": process.env.SUPABASE_SERVICE_ROLE_KEY,
      "Authorization": `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`
    }
  }
);

const existingStudents = await existingResponse.json();

if (!existingResponse.ok) {
  return res.status(500).json({
    error: "Could not check student registration."
  });
}

let saveResponse;

if (existingStudents.length > 0) {
  saveResponse = await fetch(
    `${process.env.SUPABASE_URL}/rest/v1/students?user_id=eq.${user.id}`,
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "apikey": process.env.SUPABASE_SERVICE_ROLE_KEY,
        "Authorization": `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
        "Prefer": "return=minimal"
      },
      body: JSON.stringify({
        current_class: grade,
        access_code_hash: accessCodeHash
      })
    }
  );
} else {
  saveResponse = await fetch(
    `${process.env.SUPABASE_URL}/rest/v1/students`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": process.env.SUPABASE_SERVICE_ROLE_KEY,
        "Authorization": `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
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
  console.error("STUDENT SAVE FAILED:", saveResponse.status, dbError);

  return res.status(500).json({
    error: "Student record could not be saved. Please contact the administrator."
  });
}

  return res.status(500).json({
    error: "Could not check student registration."
  });
}

if (!existingStudents.length) {

const existingResponse = await fetch(
  `${process.env.SUPABASE_URL}/rest/v1/students?user_id=eq.${user.id}&select=user_id`,
  {
    headers: {
      "apikey": process.env.SUPABASE_SERVICE_ROLE_KEY,
      "Authorization": `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`
    }
  }
);

const existingStudents = await existingResponse.json();

if (!existingResponse.ok) {
  return res.status(500).json({
    error: "Could not check student registration."
  });
}

if (!existingStudents.length) {
  const insertResponse = await fetch(
    `${process.env.SUPABASE_URL}/rest/v1/students`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": process.env.SUPABASE_SERVICE_ROLE_KEY,
        "Authorization": `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
        "Prefer": "return=minimal"
      },
      body: JSON.stringify({
        user_id: user.id,
        current_class: grade,
        access_code_hash: accessCodeHash
      })
    }
  );

  if (!insertResponse.ok) {
    return res.status(500).json({
      error: "Student record creation failed."
    });
  }
}

    return res.status(500).json({
      error: "Student record creation failed."
    });
  }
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
    return res.status(500).json({
      error: "Server error during verification."
    });
  }
}
