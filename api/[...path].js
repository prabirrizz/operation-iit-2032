import verify from "../serverless-handlers/verify.js";
import refresh from "../serverless-handlers/refresh.js";
import register from "../serverless-handlers/register.js";
import mentorStart from "../serverless-handlers/mentor-start.js";
import mentorVerify from "../serverless-handlers/mentor-verify.js";
import deleteAccount from "../serverless-handlers/delete-account.js";
import mentorStudents from "../serverless-handlers/mentor-students.js";
import educationalImage from "../serverless-handlers/educational-image.js";
import mentorAddStudent from "../serverless-handlers/mentor-add-student.js";
import studentLoginStart from "../serverless-handlers/student-login-start.js";
import studentLoginVerify from "../serverless-handlers/student-login-verify.js";
import studentWorkspace from "../serverless-handlers/student-workspace.js";
import studyAi from "../serverless-handlers/study-ai.js";

const handlers = {
  verify,
  refresh,
  register,
  "mentor-start": mentorStart,
  "mentor-verify": mentorVerify,
  "delete-account": deleteAccount,
  "mentor-students": mentorStudents,
  "educational-image": educationalImage,
  "mentor-add-student": mentorAddStudent,
  "student-login-start": studentLoginStart,
  "student-login-verify": studentLoginVerify,
  "student-workspace": studentWorkspace,
  "study-ai": studyAi
};

export default async function handler(req, res) {
  const raw = req.query?.path;
  let route = Array.isArray(raw) ? raw.join("/") : String(raw || "");
  if (!route) {
    const pathname = String(req.url || "").split("?")[0];
    const marker = pathname.indexOf("/api/");
    if (marker !== -1) route = pathname.slice(marker + 5);
  }

  try {
    route = decodeURIComponent(route).split("/").filter(Boolean).join("/");
  } catch (_) {
    return res.status(400).json({ error: "Invalid API route." });
  }

  const endpoint = handlers[route];
  if (!endpoint) return res.status(404).json({ error: "API route not found.", route });
  try {
    return await endpoint(req, res);
  } catch (error) {
    console.error("API handler error:", route, error);
    return res.status(500).json({ error: "Internal server error." });
  }
}
