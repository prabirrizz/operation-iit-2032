export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed." });
  try {
    const url = process.env.SUPABASE_URL;
    const anon = process.env.SUPABASE_ANON_KEY;
    const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !anon || !service) return res.status(500).json({ error: "Server configuration is incomplete." });
    const header = String(req.headers.authorization || "");
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!token) return res.status(401).json({ error: "Mentor sign-in is required." });

    const identityResponse = await fetch(url + "/auth/v1/user", {
      headers: { apikey: anon, Authorization: "Bearer " + token }
    });
    const identity = await identityResponse.json();
    if (!identityResponse.ok || !identity.id) return res.status(401).json({ error: "Mentor session expired. Sign in again." });

    const linksResponse = await fetch(
      url + "/rest/v1/mentor_links?mentor_user_id=eq." + encodeURIComponent(identity.id) + "&select=student_id",
      { headers: { apikey: service, Authorization: "Bearer " + service } }
    );
    if (!linksResponse.ok) {
      console.error("MENTOR STUDENTS LINKS:", linksResponse.status, await linksResponse.text());
      return res.status(500).json({ error: "Could not load connected students." });
    }
    const links = await linksResponse.json();
    const ids = [...new Set(links.map(link => link.student_id).filter(Boolean))];
    if (!ids.length) return res.status(200).json({ success: true, students: [] });

    const filter = "in.(" + ids.map(id => encodeURIComponent(id)).join(",") + ")";
    const studentsResponse = await fetch(
      url + "/rest/v1/students?id=" + filter + "&select=id,current_class",
      { headers: { apikey: service, Authorization: "Bearer " + service } }
    );
    if (!studentsResponse.ok) {
      console.error("MENTOR STUDENTS RECORDS:", studentsResponse.status, await studentsResponse.text());
      return res.status(500).json({ error: "Could not load connected student profiles." });
    }
    const students = await studentsResponse.json();
    return res.status(200).json({
      success: true,
      students: students.map(student => ({ id: student.id, currentClass: student.current_class }))
    });
  } catch (error) {
    console.error("MENTOR STUDENTS ERROR:", error);
    return res.status(500).json({ error: "Could not load connected students." });
  }
}
