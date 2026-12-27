
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Method not allowed."
    });
  }

  try {
    const refreshToken = String(
      req.body?.refresh_token || ""
    ).trim();

    if (!refreshToken) {
      return res.status(400).json({
        error: "Missing refresh token."
      });
    }

    const supabaseUrl = process.env.SUPABASE_URL;
    const anonKey = process.env.SUPABASE_ANON_KEY;

    if (!supabaseUrl || !anonKey) {
      return res.status(500).json({
        error: "Server configuration is incomplete."
      });
    }

    const response = await fetch(
      `${supabaseUrl}/auth/v1/token?grant_type=refresh_token`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": anonKey
        },
        body: JSON.stringify({
          refresh_token: refreshToken
        })
      }
    );

    const data = await response.json();

    if (!response.ok || !data.access_token || !data.refresh_token) {
      return res.status(401).json({
        error: "Your session expired. Please verify your email again."
      });
    }

    return res.status(200).json({
      success: true,
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      user: data.user
    });

  } catch (error) {
    console.error("SESSION REFRESH ERROR:", error);

    return res.status(500).json({
      error: "Could not restore your session."
    });
  }
}
