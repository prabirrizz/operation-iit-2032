export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });

  const authorization = req.headers.authorization || "";
  const accessToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const url = process.env.SUPABASE_URL;
  const anon = process.env.SUPABASE_ANON_KEY;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const body = req.body || {};

  if (!accessToken) return res.status(401).json({ error: "Please sign in again." });
  if (body.confirmation !== "DELETE") return res.status(400).json({ error: "Type DELETE to confirm account deletion." });
  const requestedMode = body.mode === "mentor" ? "mentor" : body.mode === "student" ? "student" : "";
  if (!requestedMode) return res.status(400).json({ error: "Invalid account type." });
  if (!url || !anon || !service) return res.status(500).json({ error: "Server configuration is incomplete." });

  try {
    const authResponse = await fetch(url + "/auth/v1/user", {
      headers: { apikey: anon, Authorization: "Bearer " + accessToken }
    });
    if (!authResponse.ok) return res.status(401).json({ error: "Your session has expired. Please sign in again." });
    const identity = await authResponse.json();
    if (!identity?.id) return res.status(401).json({ error: "Could not verify your account." });

    const actualRole = String(identity.user_metadata?.role || "").toLowerCase();
    if (actualRole !== requestedMode) {
      return res.status(403).json({ error: "The signed-in account does not match the selected access mode." });
    }

    const adminHeaders = {
      apikey: service,
      Authorization: "Bearer " + service,
      "Content-Type": "application/json",
      Prefer: "return=minimal"
    };

    if (requestedMode === "mentor") {
      const linksResponse = await fetch(
        url + "/rest/v1/mentor_links?mentor_user_id=eq." + encodeURIComponent(identity.id),
        { method: "DELETE", headers: adminHeaders }
      );
      if (!linksResponse.ok) {
        console.error("MENTOR ACCOUNT LINK CLEANUP:", linksResponse.status, await linksResponse.text());
        return res.status(500).json({ error: "Could not remove mentor connections. Your account has not been deleted." });
      }
    } else {
      const profileResponse = await fetch(
        url + "/rest/v1/students?user_id=eq." + encodeURIComponent(identity.id) + "&select=id",
        { headers: adminHeaders }
      );
      if (!profileResponse.ok) {
        console.error("STUDENT PROFILE LOOKUP:", profileResponse.status, await profileResponse.text());
        return res.status(500).json({ error: "Could not verify the student profile. Your account has not been deleted." });
      }
      const profiles = await profileResponse.json();
      if (profiles.length !== 1) return res.status(404).json({ error: "Student profile not found. Contact the site administrator before deleting this account." });

      const studentId = profiles[0].id;
      const linksResponse = await fetch(
        url + "/rest/v1/mentor_links?student_id=eq." + encodeURIComponent(studentId),
        { method: "DELETE", headers: adminHeaders }
      );
      if (!linksResponse.ok) {
        console.error("STUDENT ACCOUNT LINK CLEANUP:", linksResponse.status, await linksResponse.text());
        return res.status(500).json({ error: "Could not remove mentor connections. Your account has not been deleted." });
      }

      const deleteProfile = await fetch(
        url + "/rest/v1/students?user_id=eq." + encodeURIComponent(identity.id),
        { method: "DELETE", headers: adminHeaders }
      );
      if (!deleteProfile.ok) {
        console.error("STUDENT PROFILE DELETE:", deleteProfile.status, await deleteProfile.text());
        return res.status(500).json({ error: "Could not remove the student profile. Your account has not been deleted." });
      }
    }

    const deleteAuth = await fetch(
      url + "/auth/v1/admin/users/" + encodeURIComponent(identity.id),
      { method: "DELETE", headers: adminHeaders }
    );
    if (!deleteAuth.ok) {
      console.error("AUTH ACCOUNT DELETE:", deleteAuth.status, await deleteAuth.text());
      return res.status(500).json({ error: "Account cleanup was started, but authentication deletion failed. Please contact the administrator before trying again." });
    }

    return res.status(200).json({ success: true, message: "Account deleted." });
  } catch (error) {
    console.error("DELETE ACCOUNT ERROR:", error);
    return res.status(500).json({ error: "Could not complete account deletion. Please try again or contact the administrator." });
  }
}