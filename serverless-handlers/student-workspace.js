export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Vary", "Authorization");
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    const url = process.env.SUPABASE_URL;
    const anon = process.env.SUPABASE_ANON_KEY;
    const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !anon || !service) {
      return res.status(500).json({ error: "Server configuration is incomplete." });
    }

    const authHeader = String(req.headers.authorization || "");
    const accessToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!accessToken) return res.status(401).json({ error: "Sign in to sync this workspace." });

    const identityResponse = await fetch(url + "/auth/v1/user", {
      headers: { apikey: anon, Authorization: "Bearer " + accessToken }
    });
    const identity = await identityResponse.json();
    if (!identityResponse.ok || !identity.id) {
      return res.status(401).json({ error: "Your session has expired. Sign in again." });
    }

    const requestedId = String(req.method === "GET" ? req.query?.student_id || "" : req.body?.student_id || "").trim();
    let studentId = "";
    let role = "";

    const ownStudentResponse = await fetch(
      url + "/rest/v1/students?user_id=eq." + encodeURIComponent(identity.id) + "&select=id,current_class",
      { headers: { apikey: service, Authorization: "Bearer " + service } }
    );
    if (!ownStudentResponse.ok) {
      console.error("WORKSPACE OWN STUDENT LOOKUP:", ownStudentResponse.status, await ownStudentResponse.text());
      return res.status(500).json({ error: "Could not identify your student account." });
    }
    const ownStudents = await ownStudentResponse.json();

    if (ownStudents.length === 1 && (!requestedId || requestedId === ownStudents[0].id)) {
      role = "student";
      studentId = ownStudents[0].id;
    } else {
      role = "mentor";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestedId)) {
        return res.status(400).json({ error: "Select a valid connected student first." });
      }
      const linkResponse = await fetch(
        url + "/rest/v1/mentor_links?mentor_user_id=eq." + encodeURIComponent(identity.id) +
          "&student_id=eq." + encodeURIComponent(requestedId) + "&select=id",
        { headers: { apikey: service, Authorization: "Bearer " + service } }
      );
      if (!linkResponse.ok) {
        console.error("WORKSPACE LINK CHECK:", linkResponse.status, await linkResponse.text());
        return res.status(500).json({ error: "Could not verify this mentor connection." });
      }
      const links = await linkResponse.json();
      if (!links.length) return res.status(403).json({ error: "This student is not connected to your mentor account." });
      studentId = requestedId;
    }

    const studentResponse = await fetch(
      url + "/rest/v1/students?id=eq." + encodeURIComponent(studentId) + "&select=id,current_class",
      { headers: { apikey: service, Authorization: "Bearer " + service } }
    );
    if (!studentResponse.ok) {
      console.error("WORKSPACE STUDENT RECORD:", studentResponse.status, await studentResponse.text());
      return res.status(500).json({ error: "Could not load the student record." });
    }
    const studentRows = await studentResponse.json();
    if (studentRows.length !== 1) return res.status(404).json({ error: "Student account was not found." });

    const workspaceUrl = url + "/rest/v1/student_workspaces?student_id=eq." + encodeURIComponent(studentId) + "&select=data,updated_at";
    const currentResponse = await fetch(workspaceUrl, {
      headers: { apikey: service, Authorization: "Bearer " + service }
    });
    if (!currentResponse.ok) {
      console.error("WORKSPACE LOAD:", currentResponse.status, await currentResponse.text());
      return res.status(500).json({ error: "Could not load shared workspace. Apply the database migration first." });
    }
    const currentRows = await currentResponse.json();
    const currentData = currentRows[0]?.data && typeof currentRows[0].data === "object" ? currentRows[0].data : {};

    if (req.method === "GET") {
      return res.status(200).json({
        success: true, role, studentId, currentClass: studentRows[0].current_class,
        data: currentData, updatedAt: currentRows[0]?.updated_at || null
      });
    }

    const incoming = req.body?.data;
    if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
      return res.status(400).json({ error: "Workspace data is missing or invalid." });
    }
    if (JSON.stringify(incoming).length > 3200000) {
      return res.status(413).json({ error: "Workspace is too large. Reduce attached image sizes and try again." });
    }

    const studentKeys = new Set(["notes", "studentAI", "aiChats", "checklist", "attendance", "plannerProgress", "yearPlanSubmissions", "examSchedule"]);
    const mentorKeys = new Set(["notes", "mentorNotes", "resources", "base", "mentorAI", "aiChats", "approval", "yearlyPlan", "yearPlanSubmissions", "examSchedule"]);
    const allowed = role === "student" ? studentKeys : mentorKeys;
    const nextData = { ...currentData };

    for (const [key, value] of Object.entries(incoming)) {
      if (!allowed.has(key)) continue;
      if (key === "notes" || key === "mentorNotes" || key === "resources") {
        if (!Array.isArray(value) || value.length > 100) {
          return res.status(400).json({ error: "A workspace list has an invalid format or too many entries." });
        }
        if (key === "notes") {
          const oldNotes = Array.isArray(currentData.notes) ? currentData.notes : [];
          nextData.notes = value.map((note, index) => {
            if (!note || typeof note !== "object") return null;
            const id = String(note.id || "").slice(0, 100);
            const title = String(note.title || "").slice(0, 180);
            const old = oldNotes.find((item, oldIndex) =>
              (id && item?.id === id) || (!id && oldIndex === index && String(item?.title || "") === title)
            );
            return {
              id: id || (old?.id ? String(old.id) : "legacy-" + index + "-" + title.slice(0, 30)),
              title,
              body: String(note.body || "").slice(0, 50000),
              photo: String(note.photo || "").slice(0, 2800000),
              correction: role === "student" ? String(old?.correction || "") : String(note.correction || "").slice(0, 20000)
            };
          }).filter(Boolean);
        } else {
          nextData[key] = value.slice(0, 100).map(item => ({
            id: String(item?.id || "").slice(0, 100),
            title: String(item?.title || "").slice(0, 180),
            body: String(item?.body || item?.description || "").slice(0, 50000),
            description: String(item?.description || "").slice(0, 20000),
            photo: String(item?.photo || "").slice(0, 2800000)
          }));
        }
      } else if (key === "checklist" || key === "attendance") {
        if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length > 500) {
          return res.status(400).json({ error: "Student progress data has an invalid format." });
        }
        const clean = {};
        for (const [storageKey, storedValue] of Object.entries(value)) {
          const validKey = key === "checklist"
            ? /^oii_(7|8|9|10|11|12)_[A-Za-z ]+_[A-Za-z -]+$/.test(storageKey)
            : /^oii_attendance_\d{4}-\d{2}-\d{2}$/.test(storageKey);
          if (validKey && (storedValue === "1" || storedValue === "0" || storedValue === 1 || storedValue === 0 || storedValue === true || storedValue === false)) {
            clean[storageKey] = String(storedValue) === "1" || storedValue === 1 || storedValue === true ? "1" : "0";
          }
        }
        nextData[key] = clean;
      } else if (key === "plannerProgress" || key === "yearPlanSubmissions") {
        if ((key === "plannerProgress" && role !== "student") || !value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length > 500) {
          return res.status(400).json({ error: "Planner progress or submissions have an invalid format." });
        }
        if (key === "plannerProgress") {
          const clean = {};
          for (const [storageKey, storedValue] of Object.entries(value)) {
            if (/^\d{4}-\d{2}-\d{2}__\d{1,3}$/.test(storageKey)) clean[storageKey] = Boolean(storedValue);
          }
          nextData.plannerProgress = clean;
        } else {
          const clean = {};
          for (const [storageKey, item] of Object.entries(value)) {
            if (!/^\d{4}-\d{2}-\d{2}__\d{1,3}$/.test(storageKey) || !item || typeof item !== "object") continue;
            clean[storageKey] = {
              date: String(item.date || "").slice(0, 10),
              index: Math.max(0, Math.min(999, Number(item.index) || 0)),
              subject: String(item.subject || "").slice(0, 100),
              title: String(item.title || "").slice(0, 300),
              work: String(item.work || "").slice(0, 12000),
              status: ["pending", "approved", "changes"].includes(item.status) ? item.status : "pending",
              submittedAt: String(item.submittedAt || "").slice(0, 50),
              reviewedAt: String(item.reviewedAt || "").slice(0, 50),
              feedback: String(item.feedback || "").slice(0, 3000)
            };
          }
          nextData.yearPlanSubmissions = clean;
        }
      } else if (key === "examSchedule") {
        if (!Array.isArray(value) || value.length > 80) return res.status(400).json({ error: "Exam calendar has an invalid format or too many entries." });
        nextData.examSchedule = value.map(item => ({
          id: String(item?.id || "").slice(0, 100),
          subject: String(item?.subject || "").slice(0, 100),
          date: /^\d{4}-\d{2}-\d{2}$/.test(String(item?.date || "")) ? String(item.date) : "",
          syllabus: String(item?.syllabus || "").slice(0, 500)
        })).filter(item => item.subject && item.date);
      } else if (key === "base") {
        nextData.base = String(value || "").slice(0, 50000);
      } else if (key === "studentAI" || key === "mentorAI") {
        nextData[key] = String(value || "").slice(0, 50000);
      } else if (key === "aiChats") {
        if (!Array.isArray(value) || value.length > 500) return res.status(400).json({ error: "AI chat history has an invalid format." });
        nextData.aiChats = value.map(item => ({
          id: Number(item?.id) || Date.now(),
          chatId: String(item?.chatId || "").slice(0, 100),
          title: String(item?.title || "").slice(0, 100),
          question: String(item?.question || "").slice(0, 4000),
          answer: String(item?.answer || "").slice(0, 20000),
          image: String(item?.image || "").slice(0, 2800000),
          createdAt: String(item?.createdAt || "").slice(0, 50)
        }));
      } else if (key === "approval") {
        nextData.approval = Boolean(value);
      } else if (key === "yearlyPlan") {
        if (!value || typeof value !== "object" || !Array.isArray(value.months) || value.months.length > 12) {
          return res.status(400).json({ error: "The yearly plan has an invalid format." });
        }
        nextData.yearlyPlan = value;
      }
    }

    const saveResponse = await fetch(url + "/rest/v1/student_workspaces?on_conflict=student_id", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: service,
        Authorization: "Bearer " + service,
        Prefer: "resolution=merge-duplicates,return=minimal"
      },
      body: JSON.stringify({
        student_id: studentId,
        data: nextData,
        updated_by: identity.id,
        updated_at: new Date().toISOString()
      })
    });
    if (!saveResponse.ok) {
      console.error("WORKSPACE SAVE:", saveResponse.status, await saveResponse.text());
      return res.status(500).json({ error: "Could not save shared workspace. Check that the database migration has been applied." });
    }

    return res.status(200).json({ success: true, role, studentId, updatedAt: new Date().toISOString() });
  } catch (error) {
    console.error("STUDENT WORKSPACE API ERROR:", error);
    return res.status(500).json({ error: "Workspace sync failed. Please try again." });
  }
}
