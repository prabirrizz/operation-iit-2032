const handlers = {
  "verify": () => import("../serverless-handlers/verify.js"),
  "refresh": () => import("../serverless-handlers/refresh.js"),
  "register": () => import("../serverless-handlers/register.js"),
  "mentor-start": () => import("../serverless-handlers/mentor-start.js"),
  "mentor-verify": () => import("../serverless-handlers/mentor-verify.js"),
  "delete-account": () => import("../serverless-handlers/delete-account.js"),
  "mentor-students": () => import("../serverless-handlers/mentor-students.js"),
  "educational-image": () => import("../serverless-handlers/educational-image.js"),
  "mentor-add-student": () => import("../serverless-handlers/mentor-add-student.js"),
  "student-login-start": () => import("../serverless-handlers/student-login-start.js"),
  "student-login-verify": () => import("../serverless-handlers/student-login-verify.js"),
  "student-workspace": () => import("../serverless-handlers/student-workspace.js"),
  "study-ai": () => import("../serverless-handlers/study-ai.js")
};

export default async function handler(req, res) {
  // Vercel normally supplies catch-all params in req.query.path.
  // Fall back to the request URL so routing still works if the platform
  // supplies the original path without the dynamic parameter.
  const raw = req.query?.path;
  let route = Array.isArray(raw) ? raw.join("/") : String(raw || "");
  if (!route) {
    const pathname = String(req.url || "").split("?")[0];
    const marker = pathname.indexOf("/api/");
    if (marker !== -1) route = pathname.slice(marker + 5);
  }
  try { route = decodeURIComponent(route).replace(/^\\/+|\\/+$/g, ""); }
  catch (_) { return res.status(400).json({ error: "Invalid API route." }); }

  const load = handlers[route];
  if (!load) return res.status(404).json({ error: "API route not found.", route });
  try {
    const mod = await load();
    return await mod.default(req, res);
  } catch (error) {
    console.error("API dispatcher error:", route, error);
    return res.status(500).json({ error: "Internal server error." });
  }
}