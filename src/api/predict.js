import { Client, handle_file } from "@gradio/client";

const SPACE_ID = process.env.HF_SPACE_ID || "miecelalicia/resonance-ser";
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB (safely below Vercel's 4.5 MB cap)

// Allow up to 60s in case the T4 Space is waking up
export const maxDuration = 60;

let clientPromise = null;

async function getClient(token) {
  if (!clientPromise) {
    clientPromise = Client.connect(SPACE_ID, { token }).catch((err) => {
      clientPromise = null;
      throw err;
    });
  }
  return clientPromise;
}

export async function POST(request) {
  const token = process.env.HF_TOKEN;
  if (!token) {
    return Response.json(
      { error: "Server misconfigured: HF_TOKEN is not set." },
      { status: 500 }
    );
  }

  try {
    const formData = await request.formData();
    const audioEntry = formData.get("audio");

    if (!audioEntry || typeof audioEntry === "string") {
      return Response.json({ error: "No audio file provided." }, { status: 400 });
    }

    if (audioEntry.size === 0) {
      return Response.json({ error: "Uploaded audio file is empty." }, { status: 400 });
    }

    if (audioEntry.size > MAX_UPLOAD_BYTES) {
      return Response.json(
        { error: "Audio file exceeds the 4 MB upload limit." },
        { status: 413 }
      );
    }

    // Re-wrap into a clean File/Blob with filename + MIME type for Gradio upload
    const arrayBuffer = await audioEntry.arrayBuffer();
    const mimeType = audioEntry.type || "audio/webm";
    const fileName = audioEntry.name || "recording.webm";
    const uploadPayload =
      typeof File !== "undefined"
        ? new File([arrayBuffer], fileName, { type: mimeType })
        : new Blob([arrayBuffer], { type: mimeType });

    const client = await getClient(token);
    const result = await client.predict("/predict", [handle_file(uploadPayload)]);
    const data = result?.data?.[0];

    if (!data) {
      return Response.json(
        { error: "Model returned an empty response." },
        { status: 502 }
      );
    }

    return Response.json(data, { status: 200 });
  } catch (err) {
    // Reset cached client on connection/auth errors so the next request retries cleanly
    clientPromise = null;
    const message = err?.message || "Inference proxy failed.";
    const status = message.includes("503")
      ? 503
      : message.includes("401") || message.includes("403")
      ? 502
      : 500;

    return Response.json({ error: message }, { status });
  }
}