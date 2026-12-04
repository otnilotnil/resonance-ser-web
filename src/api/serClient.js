const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB

function inferExtension(mimeType) {
  if (mimeType.includes("wav")) return "wav";
  if (mimeType.includes("mpeg") || mimeType.includes("mp3")) return "mp3";
  if (mimeType.includes("ogg")) return "ogg";
  if (mimeType.includes("mp4") || mimeType.includes("m4a")) return "m4a";
  return "webm";
}

/**
 * Sends an audio File or recorded Blob to the Vercel /api/predict proxy.
 */
export async function analyzeSpeech(input) {
  const rawAudio = input instanceof Blob ? input : input?.audioBlob;

  if (!rawAudio || rawAudio.size === 0) {
    throw new Error("Audio clip is empty. Record or upload a valid file first.");
  }

  if (rawAudio.size > MAX_UPLOAD_BYTES) {
    throw new Error("Audio file is larger than 4 MB. Please use a shorter clip.");
  }

  const mimeType = rawAudio.type || "audio/webm";
  const fileName =
    rawAudio instanceof File && rawAudio.name
      ? rawAudio.name
      : `recording.${inferExtension(mimeType)}`;

  const formData = new FormData();
  formData.append("audio", rawAudio, fileName);

  const response = await fetch("/api/predict", {
    method: "POST",
    body: formData,
  });

  // Guard against non-JSON platform errors (e.g., Vercel 413/504 HTML pages)
  const rawText = await response.text();
  let data = null;
  try {
    data = JSON.parse(rawText);
  } catch {
    data = null;
  }

  if (!response.ok) {
    if (response.status === 503) {
      throw new Error(
        "The model server is waking up or paused. Please wait a moment and try again."
      );
    }
    throw new Error(
      data?.error || `Request failed with status ${response.status}.`
    );
  }

  return {
    topEmotion: data.top_emotion,
    topConfidence: data.confidence,
    scores: data.scores,
    processedAudioUrl: null,
  };
}