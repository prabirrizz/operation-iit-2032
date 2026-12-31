const OUT_OF_SCOPE =
  "This image tool only creates school-related educational illustrations.";

function isAcademicImagePrompt(prompt) {
  const text = String(prompt || "").toLowerCase();
  const terms = [
    "science", "biology", "physics", "chemistry", "math", "mathematics",
    "geometry", "algebra", "graph", "diagram", "labelled", "labeled",
    "illustration", "educational", "school", "textbook", "photosynthesis",
    "cell", "plant", "animal", "human body", "heart", "brain", "atom",
    "molecule", "electricity", "circuit", "force", "motion", "energy",
    "water cycle", "solar system", "planet", "earth", "geography", "map",
    "history", "timeline", "english", "grammar", "language", "anatomy",
    "ecosystem", "food chain", "food web", "fraction", "triangle",
    "circle", "coordinate", "theorem", "class 7", "class 8", "class 9",
    "class 10", "class 11", "class 12", "revision", "lesson"
  ];
  return terms.some((term) => text.includes(term));
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (!process.env.POLLINATIONS_API_KEY) {
    return res.status(503).json({
      error: "The temporary image provider is not configured yet. The site owner must add POLLINATIONS_API_KEY in Vercel."
    });
  }

  const authorization = req.headers.authorization || "";
  const accessToken = authorization.startsWith("Bearer ")
    ? authorization.slice(7)
    : "";

  if (!accessToken || !process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) {
    return res.status(401).json({ error: "Please sign in again to use the image creator." });
  }

  try {
    const authCheck = await fetch(`${process.env.SUPABASE_URL}/auth/v1/user`, {
      headers: {
        apikey: process.env.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${accessToken}`
      }
    });

    if (!authCheck.ok) {
      return res.status(401).json({ error: "Your session has expired. Please sign in again." });
    }

    const body = req.body || {};
    const prompt = String(body.prompt || "").trim();
    const grade = Number(body.grade);
    const mode = body.mode === "mentor" ? "mentor" : "student";

    if (prompt.length < 8) {
      return res.status(400).json({ error: "Please describe the educational image you need." });
    }
    if (prompt.length > 1200) {
      return res.status(413).json({ error: "Keep the image description under 1,200 characters." });
    }
    if (!Number.isInteger(grade) || grade < 7 || grade > 12) {
      return res.status(400).json({ error: "Select a class between 7 and 12." });
    }
    if (!isAcademicImagePrompt(prompt)) {
      return res.status(200).json({ success: false, blocked: true, error: OUT_OF_SCOPE });
    }

    const educationalPrompt =
      `Create one precise, age-appropriate educational visual for a Class ${grade} learner. ` +
      `Learning brief: ${prompt}. Show the actual objects, stages, relationships or real-world situation needed to understand this exact topic; do not substitute a generic science illustration. ` +
      `Use a clean textbook/editorial illustration style, clear visual hierarchy, a plain uncluttered background and a composition that makes the concept easy to inspect. ` +
      `Do not render words, captions, labels, letters, numbers, pseudo-text, logos or watermarks; the website will provide the written explanation separately. ` +
      `Avoid decorative filler, unrelated objects, invented apparatus, inaccurate anatomy, impossible geometry and misleading scientific details. ` +
      `When the topic is abstract, use a simple visual analogy grounded in the supplied learning brief. This is a supporting illustration, not an authoritative labelled diagram.`;

    const imageUrl = new URL(
      "https://gen.pollinations.ai/image/" + encodeURIComponent(educationalPrompt)
    );
    imageUrl.searchParams.set("model", "flux");
    imageUrl.searchParams.set("width", "1024");
    imageUrl.searchParams.set("height", "1024");
    imageUrl.searchParams.set("nologo", "true");

    const imageResponse = await fetch(imageUrl.toString(), {
      method: "GET",
      headers: {
        Authorization: `Bearer ${process.env.POLLINATIONS_API_KEY}`,
        Accept: "image/*"
      }
    });

    if (!imageResponse.ok) {
      const providerText = await imageResponse.text().catch(() => "");
      console.error("Image provider error:", imageResponse.status, providerText.slice(0, 500));
      if (imageResponse.status === 429) {
        return res.status(429).json({ error: "The image provider is busy. Please wait and try again." });
      }
      if (imageResponse.status === 402) {
        return res.status(402).json({ error: "The image provider has no available generation balance for this request." });
      }
      return res.status(502).json({ error: "The temporary image provider could not generate this image." });
    }

    const contentType = imageResponse.headers.get("content-type") || "";
    if (!contentType.startsWith("image/")) {
      return res.status(502).json({ error: "The image provider returned an unsupported response." });
    }

    const bytes = Buffer.from(await imageResponse.arrayBuffer());
    if (!bytes.length || bytes.length > 8 * 1024 * 1024) {
      return res.status(502).json({ error: "The generated image was empty or too large. Please try again." });
    }

    const base64 = bytes.toString("base64");
    return res.status(200).json({
      success: true,
      image: `data:${contentType};base64,${base64}`,
      grade,
      mode,
      note: "AI-generated illustrations may contain inaccurate labels or details. Verify them against trusted learning material."
    });
  } catch (error) {
    console.error("Educational image error:", error);
    return res.status(500).json({ error: "A server error occurred while generating the educational image." });
  }
}
