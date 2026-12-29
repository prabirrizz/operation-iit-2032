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
  const raw = req.query?.path;
  const route = Array.isArray(raw) ? raw.join("/") : String(raw || "");
  const load = handlers[route];
  if (!load) return res.status(404).json({ error: "API route not found." });
  try {
    const mod = await load();
    return await mod.default(req, res);
  } catch (error) {
    console.error("API dispatcher error:", route, error);
    return res.status(500).json({ error: "Internal server error." });
  }
}