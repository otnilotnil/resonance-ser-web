import { useEffect, useRef, useState } from "react";
import {
  Mic,
  Square,
  Upload,
  Sparkles,
  ArrowUpRight,
  ArrowRight,
  FlaskConical,
  Info,
  ShieldCheck,
  Headphones,
  BarChart2,
  AudioLines,
  HelpCircle,
  X,
  Loader2,
  AlertCircle,
  Trash2,
  Volume2,
  Check,
} from "lucide-react";
import { analyzeSpeech } from "./api/serClient";

const MAX_RECORD_MS = 4500;

const DEMO_RESULT = {
  isDemo: true,
  topEmotion: "Happy",
  topConfidence: 0.784,
  scores: [
    { label: "Happy", confidence: 0.784 },
    { label: "Neutral", confidence: 0.142 },
    { label: "Angry", confidence: 0.048 },
    { label: "Sad", confidence: 0.026 },
  ],
  processedAudioUrl: null,
};

const EMOTION_DESCRIPTIONS = {
  Happy: "Elevated pitch variation and brighter vocal energy detected.",
  Angry: "High vocal intensity, sharper energy bursts, and tense prosody.",
  Sad: "Lower vocal energy, slower cadence, and subdued pitch contour.",
  Neutral: "Balanced prosody with steady pitch and moderate vocal energy.",
};

function BrandLogo({ size = "md" }) {
  const box = size === "sm" ? "w-5 h-5 rounded-md" : "w-8 h-8 rounded-lg";
  const icon = size === "sm" ? "w-3 h-3" : "w-4 h-4";
  return (
    <span
      className={`inline-flex items-center justify-center bg-[#1F4B3C] text-white ${box}`}
    >
      <AudioLines className={icon} />
    </span>
  );
}

export default function App() {
  // Navigation & Modals
  const [activeModal, setActiveModal] = useState(null); // null | "guide" | "research"

  // Input Tab & Audio State
  const [inputTab, setInputTab] = useState("record"); // "upload" | "record"
  const [audioBlob, setAudioBlob] = useState(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState(null);
  const [audioName, setAudioName] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [recordMs, setRecordMs] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  // Prediction State
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const autoStopRef = useRef(null);
  const fileInputRef = useRef(null);

  // Clean up object URL on unmount/change
  useEffect(() => {
    return () => {
      if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    };
  }, [audioPreviewUrl]);

  // Clean up recording timers if component unmounts
  useEffect(() => {
    return () => {
      clearInterval(timerRef.current);
      clearTimeout(autoStopRef.current);
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state === "recording"
      ) {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  // Close modals on Escape key
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") setActiveModal(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Step indicator: 1 = Add audio, 2 = Run analysis, 3 = Explore results
  const currentStep = result ? 3 : audioBlob ? 2 : 1;

  const setNewAudio = (blob, name) => {
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    setAudioBlob(blob);
    setAudioPreviewUrl(URL.createObjectURL(blob));
    setAudioName(name);
    setResult(null);
    setError("");
  };

  const clearAudio = () => {
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    setAudioBlob(null);
    setAudioPreviewUrl(null);
    setAudioName("");
    setResult(null);
    setError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleFileSelected = (file) => {
    if (!file) return;
    setNewAudio(file, file.name);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith("audio/")) {
      setInputTab("upload");
      handleFileSelected(file);
    } else if (file) {
      setError("Please upload a valid audio file (.wav, .mp3, .m4a, or .webm).");
    }
  };

  const stopRecording = () => {
    clearInterval(timerRef.current);
    clearTimeout(autoStopRef.current);
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state === "recording") {
      recorder.stop();
    }
    setIsRecording(false);
  };

  const startRecording = async () => {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        clearInterval(timerRef.current);
        clearTimeout(autoStopRef.current);
        const mimeType = recorder.mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: mimeType });
        const ext = mimeType.includes("ogg") ? "ogg" : "webm";
        setNewAudio(blob, `voice-recording.${ext}`);
        stream.getTracks().forEach((t) => t.stop());
        setIsRecording(false);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordMs(0);

      const startedAt = Date.now();
      timerRef.current = setInterval(() => {
        const elapsed = Math.min(MAX_RECORD_MS, Date.now() - startedAt);
        setRecordMs(elapsed);
      }, 50);

      // Automatically cut off recording at exactly 4.5 seconds
      autoStopRef.current = setTimeout(() => {
        setRecordMs(MAX_RECORD_MS);
        stopRecording();
      }, MAX_RECORD_MS);
    } catch {
      setError(
        "Microphone access was denied. Enable browser permissions or switch to Upload audio."
      );
    }
  };

  const handleAnalyze = async () => {
    if (!audioBlob) return;
    setIsLoading(true);
    setError("");

    try {
      const res = await analyzeSpeech(audioBlob);
      setResult({ ...res, isDemo: false });
    } catch (err) {
      const msg = err?.message || String(err);
      if (msg.toLowerCase().includes("quota")) {
        setError(
          " GPU quota reached. Try again later or switch networks."
        );
      } else {
        setError(`Inference failed: ${msg}`);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleTryDemo = () => {
    setError("");
    setResult(DEMO_RESULT);
  };

  const recordSecondsDisplay = (recordMs / 1000).toFixed(1);
  const recordProgressPct = Math.min(100, (recordMs / MAX_RECORD_MS) * 100);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9F5] text-[#1D2722]">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 bg-[#FAFBF8]/90 backdrop-blur-md border-b border-[#E7EBE2]">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between">
          {/* Brand */}
          <a href="#" className="flex items-center gap-2.5 group">
            <BrandLogo />
            <span className="text-[17px] font-bold tracking-tight text-[#1A2520]">
              resonance.
            </span>
          </a>

          {/* Center Nav */}
          <nav className="hidden sm:flex items-center gap-7 h-full text-sm">
            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="h-full inline-flex items-center font-medium text-[#1F4B3C] border-b-2 border-[#1F4B3C] cursor-pointer"
            >
              Workspace
            </button>
            <button
              type="button"
              onClick={() => setActiveModal("guide")}
              className="h-full inline-flex items-center text-[#5D6B63] hover:text-[#1D2722] transition cursor-pointer"
            >
              Quick guide
            </button>
            <button
              type="button"
              onClick={() => setActiveModal("research")}
              className="h-full inline-flex items-center gap-1 text-[#5D6B63] hover:text-[#1D2722] transition cursor-pointer"
            >
              The research
              <ArrowUpRight className="w-3.5 h-3.5 opacity-70" />
            </button>
          </nav>

          {/* Right Pill */}
          <button
            type="button"
            onClick={() => setActiveModal("research")}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#EFF3EA] border border-[#DFE6D8] text-xs font-medium text-[#3B5447] hover:bg-[#E7EDE0] transition cursor-pointer"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#3A7D5C]" />
            Research prototype
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-5 sm:px-8 pt-9 pb-14 space-y-6">
        {/* Hero */}
        <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-[11px] font-semibold tracking-[0.14em] uppercase text-[#4B6B5B]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#3F7A5B]" />
              Speech Emotion Recognition
            </div>
            <h1 className="text-4xl sm:text-[42px] leading-[1.08] tracking-tight font-semibold text-[#1D2722]">
              Explore emotion{" "}
              <span className="font-serif italic font-normal text-[#1F4B3C] text-[46px] sm:text-[50px]">
                in speech.
              </span>
            </h1>
            <p className="text-sm text-[#66736C] max-w-xl">
              A voice carries more than words. Upload or record audio to explore
              four emotion classes.
            </p>
          </div>

          <button
            type="button"
            onClick={handleTryDemo}
            className="self-start sm:self-center inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-[#DFE4DA] text-xs font-medium text-[#2A3730] shadow-xs hover:bg-[#F4F6F1] transition cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#3A6B56]" />
            Try a demo
            <ArrowUpRight className="w-3.5 h-3.5 text-[#7B8881]" />
          </button>
        </section>

        {/* Info Banner */}
        <section className="flex items-center justify-between gap-4 px-4 py-3 rounded-xl bg-[#EEF2E9] border border-[#E1E7DA] text-xs text-[#4B5B53]">
          <div className="flex items-center gap-2.5">
            <FlaskConical className="w-4 h-4 text-[#2B5947] shrink-0" />
            <p>
              <span className="font-semibold text-[#23322B]">
                Live HuggingFace Spaces Powered model.
              </span>{" "}
              Powered by Wav2Vec2 XLS-R 300M + BiLSTM + Attention on Hugging
              Face Spaces. First request may take a few seconds to wake.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveModal("research")}
            aria-label="About this model"
            className="text-[#697870] hover:text-[#1F4B3C] transition shrink-0 cursor-pointer"
          >
            <Info className="w-4 h-4" />
          </button>
        </section>

        {/* 3-Step Progress Stepper */}
        <section className="flex items-center gap-3 pt-1 text-xs">
          {[
            { num: "01", step: 1, label: "Add your audio" },
            { num: "02", step: 2, label: "Run the analysis" },
            { num: "03", step: 3, label: "Explore the results" },
          ].map((item, idx) => {
            const isActive = currentStep === item.step;
            const isDone = currentStep > item.step;
            return (
              <div
                key={item.num}
                className={`flex items-center gap-2.5 ${idx < 2 ? "flex-1" : ""}`}
              >
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`w-6 h-6 rounded-full inline-flex items-center justify-center text-[10px] font-semibold transition ${
                      isDone
                        ? "bg-[#1F4B3C] text-white"
                        : isActive
                        ? "bg-[#DDE8D6] text-[#1F4B3C]"
                        : "bg-white border border-[#DCE1D7] text-[#8A968F]"
                    }`}
                  >
                    {isDone ? <Check className="w-3 h-3" /> : item.num}
                  </span>
                  <span
                    className={`hidden sm:inline font-medium ${
                      isActive || isDone ? "text-[#26352E]" : "text-[#8A968F]"
                    }`}
                  >
                    {item.label}
                  </span>
                </div>
                {idx < 2 && <div className="h-px flex-1 bg-[#E4E8DF]" />}
              </div>
            );
          })}
        </section>

        {/* Main 2-Column Workspace */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          {/* LEFT CARD: INPUT */}
          <div className="bg-white border border-[#E4E8DF] rounded-2xl p-6 shadow-[0_1px_2px_rgba(20,35,28,0.03)] flex flex-col justify-between space-y-5">
            <div className="space-y-5">
              {/* Card Header */}
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[10px] font-semibold tracking-[0.14em] uppercase text-[#7A8780]">
                    Input
                  </p>
                  <h2 className="text-base font-semibold text-[#1D2722] mt-0.5">
                    Your audio
                  </h2>
                </div>
                <span className="text-[11px] font-medium text-[#8B9790]">
                  Step 01
                </span>
              </div>

              {/* Segmented Tabs */}
              <div className="grid grid-cols-2 p-1 rounded-xl bg-[#F0F3EC] border border-[#E7ECE2]">
                <button
                  type="button"
                  onClick={() => setInputTab("upload")}
                  disabled={isRecording}
                  className={`flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-medium transition cursor-pointer ${
                    inputTab === "upload"
                      ? "bg-white text-[#1D2722] shadow-xs border border-[#E4E8DF]"
                      : "text-[#68756E] hover:text-[#1D2722]"
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload audio
                </button>
                <button
                  type="button"
                  onClick={() => setInputTab("record")}
                  disabled={isRecording}
                  className={`flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-medium transition cursor-pointer ${
                    inputTab === "record"
                      ? "bg-white text-[#1D2722] shadow-xs border border-[#E4E8DF]"
                      : "text-[#68756E] hover:text-[#1D2722]"
                  }`}
                >
                  <Mic className="w-3.5 h-3.5" />
                  Record voice
                </button>
              </div>

              {/* Dropzone / Recorder Box */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`rounded-xl border border-dashed px-6 py-9 text-center transition ${
                  isDragging
                    ? "border-[#1F4B3C] bg-[#EFF5EC]"
                    : "border-[#D7DED1] bg-[#FCFDFB]"
                }`}
              >
                {inputTab === "record" ? (
                  <div className="flex flex-col items-center space-y-3">
                    <div
                      className={`w-11 h-11 rounded-full flex items-center justify-center transition ${
                        isRecording
                          ? "bg-rose-100 text-rose-600 animate-pulse"
                          : "bg-[#E4EDE0] text-[#285946]"
                      }`}
                    >
                      <Mic className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-[#1D2722] tabular-nums">
                        {isRecording
                          ? `Recording · ${recordSecondsDisplay}s / 4.5s`
                          : "A moment. A voice. An emotion."}
                      </p>
                      <p className="text-xs text-[#6E7B74]">
                        {isRecording
                          ? "Recording automatically stops at 4.5 seconds."
                          : "Record a short clip (up to 4.5 seconds) using your microphone."}
                      </p>
                    </div>

                    {isRecording && (
                      <div className="w-full max-w-[220px] h-1.5 rounded-full bg-[#E8EDE4] overflow-hidden">
                        <div
                          className="h-full bg-rose-500 transition-all duration-75"
                          style={{ width: `${recordProgressPct}%` }}
                        />
                      </div>
                    )}

                    {!isRecording ? (
                      <button
                        type="button"
                        onClick={startRecording}
                        className="mt-1 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-[#24342C] text-xs font-semibold text-[#1D2722] hover:bg-[#F3F6F0] transition cursor-pointer shadow-2xs"
                      >
                        <Mic className="w-3.5 h-3.5" />
                        Start recording
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={stopRecording}
                        className="mt-1 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition cursor-pointer tabular-nums"
                      >
                        <Square className="w-3 h-3 fill-current" />
                        Stop early ({recordSecondsDisplay}s)
                      </button>
                    )}

                    <p className="text-[11px] text-[#8A968F] max-w-xs leading-relaxed pt-1">
                      Microphone permission is requested when you start.
                      Recordings stop automatically at 4.5 seconds.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col items-center space-y-3">
                    <div className="w-11 h-11 rounded-full bg-[#E4EDE0] text-[#285946] flex items-center justify-center">
                      <Upload className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-[#1D2722]">
                        Drop an audio file here.
                      </p>
                      <p className="text-xs text-[#6E7B74]">
                        Supports WAV, MP3, M4A, OGG, or WebM clips.
                      </p>
                    </div>
                    <label className="mt-1 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-[#24342C] text-xs font-semibold text-[#1D2722] hover:bg-[#F3F6F0] transition cursor-pointer shadow-2xs">
                      <Upload className="w-3.5 h-3.5" />
                      Choose audio file
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="audio/*"
                        onChange={(e) => handleFileSelected(e.target.files?.[0])}
                        className="hidden"
                      />
                    </label>
                    <p className="text-[11px] text-[#8A968F] max-w-xs leading-relaxed pt-1">
                      Clips longer than 4.5 seconds are automatically
                      center-cropped to match the model&apos;s training window.
                    </p>
                  </div>
                )}
              </div>

              {/* Audio Preview Bar */}
              {audioPreviewUrl && (
                <div className="rounded-xl bg-[#F5F7F2] border border-[#E3E8DD] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-[#2E6B52] shrink-0" />
                      <span className="text-xs font-medium text-[#22312A] truncate">
                        {audioName}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={clearAudio}
                      className="inline-flex items-center gap-1 text-[11px] text-[#7A8780] hover:text-rose-600 transition cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  </div>
                  <audio
                    controls
                    src={audioPreviewUrl}
                    className="w-full h-8"
                  />
                </div>
              )}

              {/* Error Banner */}
              {error && (
                <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}
            </div>

            {/* Bottom Actions */}
            <div className="space-y-3 pt-1">
              <div className="text-center text-xs text-[#7E8B84]">
                Just exploring?{" "}
                <button
                  type="button"
                  onClick={handleTryDemo}
                  className="inline-flex items-center gap-1 font-semibold text-[#23322B] hover:text-[#1F4B3C] transition cursor-pointer"
                >
                  Use an example
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleAnalyze}
                disabled={!audioBlob || isLoading || isRecording}
                className={`w-full relative flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs font-semibold transition ${
                  audioBlob && !isRecording
                    ? "bg-[#1F4B3C] hover:bg-[#183C30] text-white cursor-pointer shadow-xs"
                    : "bg-[#E4E9DF] text-[#7D8B83] cursor-not-allowed"
                }`}
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Analyzing on GPU...</span>
                  </>
                ) : (
                  <>
                    <AudioLines className="w-4 h-4" />
                    <span>Analyze emotion</span>
                    <ArrowRight className="w-3.5 h-3.5 absolute right-4 opacity-80" />
                  </>
                )}
              </button>

              <p className="flex items-center justify-center gap-1.5 text-[11px] text-[#839089]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#587969]" />
                Audio is processed directly via Hugging Face Spaces.
              </p>
            </div>
          </div>

          {/* RIGHT CARD: OUTPUT */}
          <div className="bg-white border border-[#E4E8DF] rounded-2xl shadow-[0_1px_2px_rgba(20,35,28,0.03)] flex flex-col justify-between overflow-hidden">
            <div className="p-6 flex-1 flex flex-col">
              {/* Card Header */}
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[10px] font-semibold tracking-[0.14em] uppercase text-[#7A8780]">
                    Output
                  </p>
                  <h2 className="text-base font-semibold text-[#1D2722] mt-0.5">
                    Emotion insights
                  </h2>
                </div>

                {result?.isDemo ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#F9F4E8] border border-[#EDE2C6] text-[11px] font-medium text-[#8A6D3B]">
                    <FlaskConical className="w-3 h-3" />
                    Demo example
                  </span>
                ) : result ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#EDF4EA] border border-[#D8E6D2] text-[11px] font-medium text-[#245340]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#2E7D5B]" />
                    Live
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#F3F5F0] border border-[#E3E7DE] text-[11px] font-medium text-[#6B7971]">
                    <FlaskConical className="w-3 h-3" />
                    XLS-R 300M
                  </span>
                )}
              </div>

              {/* Empty / Loading / Result Body */}
              {isLoading ? (
                <div className="flex-1 flex flex-col items-center justify-center py-14 text-center space-y-4">
                  <div className="relative flex items-center justify-center w-24 h-24">
                    <div className="absolute inset-0 rounded-full border border-[#DCE6D6] animate-ping opacity-40" />
                    <div className="w-16 h-16 rounded-full bg-[#EFF4EB] flex items-center justify-center text-[#1F4B3C]">
                      <Loader2 className="w-7 h-7 animate-spin" />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-serif text-2xl text-[#1D2722]">
                      Listening closely...
                    </h3>
                    <p className="text-xs text-[#727F78] max-w-xs">
                      Extracting 25-layer XLS-R representations and BiLSTM
                      attention weights.
                    </p>
                  </div>
                </div>
              ) : !result ? (
                <div className="flex-1 flex flex-col items-center justify-center py-14 text-center space-y-5">
                  {/* Concentric Decorative Rings + Waveform */}
                  <div className="relative flex items-center justify-center w-32 h-24">
                    <div className="absolute w-32 h-20 rounded-full border border-[#E8EDE4] rotate-[-12deg]" />
                    <div className="absolute w-28 h-20 rounded-full border border-[#EDF1E9] rotate-[14deg]" />
                    <div className="relative flex items-center gap-1.5">
                      <span className="w-1.5 h-4 rounded-full bg-[#C6D5BE]" />
                      <span className="w-1.5 h-7 rounded-full bg-[#A2BC98]" />
                      <span className="w-1.5 h-11 rounded-full bg-[#779B71]" />
                      <span className="w-1.5 h-6 rounded-full bg-[#A2BC98]" />
                      <span className="w-1.5 h-3.5 rounded-full bg-[#C6D5BE]" />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="font-serif text-[28px] leading-tight text-[#1D2722]">
                      A little insight starts here.
                    </h3>
                    <p className="text-xs text-[#727F78] max-w-[260px] mx-auto leading-relaxed">
                      Add a recording, then run the analysis. Your emotion
                      scores will appear here.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    {["Neutral", "Happy", "Sad", "Angry"].map((cls) => (
                      <span
                        key={cls}
                        className="px-3 py-1 rounded-lg bg-[#FAFBF8] border border-[#E6EAE1] text-[11px] font-medium text-[#6B7871]"
                      >
                        {cls}
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex flex-col justify-between pt-6 space-y-6">
                  {/* Primary Prediction */}
                  <div className="rounded-xl bg-[#F6F8F3] border border-[#E6ECE0] p-5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5B7266]">
                        Dominant class
                      </span>
                      <span className="text-[11px] text-[#77857E]">
                        {result.isDemo ? "Illustrative sample" : "4.5s window"}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="font-serif text-4xl text-[#1F4B3C]">
                        {result.topEmotion}
                      </h3>
                      <span className="text-xl font-semibold tabular-nums text-[#1D2722]">
                        {(result.topConfidence * 100).toFixed(1)}%
                      </span>
                    </div>
                    <p className="text-xs text-[#64726B]">
                      {EMOTION_DESCRIPTIONS[result.topEmotion] ||
                        "Predicted class based on highest posterior probability."}
                    </p>
                  </div>

                  {/* All 4 Emotion Scores */}
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between text-[11px] font-medium text-[#7B8881]">
                      <span>Class distribution</span>
                      <span>Confidence</span>
                    </div>
                    {result.scores.map(({ label, confidence }, idx) => {
                      const pct = Math.max(0, Math.min(100, confidence * 100));
                      const isTop = idx === 0;
                      return (
                        <div key={label} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span
                              className={
                                isTop
                                  ? "font-semibold text-[#1D2722]"
                                  : "font-medium text-[#5A6861]"
                              }
                            >
                              {label}
                            </span>
                            <span
                              className={`tabular-nums ${
                                isTop
                                  ? "font-semibold text-[#1F4B3C]"
                                  : "text-[#7A8780]"
                              }`}
                            >
                              {pct.toFixed(1)}%
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-[#EEF1EA] overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${
                                isTop ? "bg-[#1F4B3C]" : "bg-[#9BB5A2]"
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Processed Audio Playback (if returned by Space) */}
                  {result.processedAudioUrl && (
                    <div className="pt-3 border-t border-[#ECEFE8] space-y-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#6B7871]">
                        <Volume2 className="w-3.5 h-3.5 text-[#3B6B57]" />
                        Processed audio sent to model
                      </div>
                      <audio
                        controls
                        src={result.processedAudioUrl}
                        className="w-full h-8"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Output Card Footer Strip */}
            <div className="px-6 py-3.5 border-t border-[#ECEFE8] bg-[#FCFDFB] flex items-center justify-between text-[11px] text-[#7D8A83]">
              <span className="inline-flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#3A7D5C]" />
                Four classes. One clear overview.
              </span>
              <BarChart2 className="w-3.5 h-3.5 opacity-70" />
            </div>
          </div>
        </section>

        {/* Bottom Info Section: A few things to know */}
        <section className="pt-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-[#23322B]">
              A few things to know
            </h2>
            <button
              type="button"
              onClick={() => setActiveModal("guide")}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#4F6158] hover:text-[#1F4B3C] transition cursor-pointer"
            >
              Read the quick guide
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-[#EFF3EA] border border-[#E2E8DB] flex items-center justify-center text-[#3A6351] shrink-0">
                <Headphones className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <h3 className="text-xs font-semibold text-[#23322B]">
                  Start with a clear recording
                </h3>
                <p className="text-xs text-[#707D76] leading-relaxed">
                  A short clip up to 4.5 seconds with one speaker makes a useful
                  starting point for analysis.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-[#EFF3EA] border border-[#E2E8DB] flex items-center justify-center text-[#3A6351] shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <h3 className="text-xs font-semibold text-[#23322B]">
                  Direct audio. Your control.
                </h3>
                <p className="text-xs text-[#707D76] leading-relaxed">
                  Recordings go straight from your browser to HuggingFace Spaces inference.
                  Replace or remove your clip anytime.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-[#EFF3EA] border border-[#E2E8DB] flex items-center justify-center text-[#3A6351] shrink-0">
                <FlaskConical className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <h3 className="text-xs font-semibold text-[#23322B]">
                  Built for a research question
                </h3>
                <p className="text-xs text-[#707D76] leading-relaxed">
                  Explore four Indonesian speech emotion classes in a focused
                  research interface.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#E6EAE1] bg-[#F8F9F5]">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#7B8881]">
          <div className="flex items-center gap-2.5">
            <AudioLines className="w-3.5 h-3.5 text-[#587466]" />
            <span className="font-medium text-[#4F5D56]">Resonance</span>
            <span className="text-[#CBD2C6]">|</span>
            <span>A speech emotion research prototype</span>
          </div>
          <button
            type="button"
            onClick={() => setActiveModal("research")}
            className="inline-flex items-center gap-1.5 hover:text-[#1F4B3C] transition cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            About this prototype
          </button>
        </div>
      </footer>

      {/* MODAL 1: QUICK GUIDE */}
      {activeModal === "guide" && (
        <div
          onClick={() => setActiveModal(null)}
          className="fixed inset-0 z-50 bg-[#1B2A22]/45 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white rounded-2xl border border-[#E2E7DC] shadow-2xl p-7 space-y-6"
          >
            <div className="flex items-start justify-between">
              <div className="space-y-2">
                <p className="text-[10px] font-semibold tracking-[0.14em] uppercase text-[#6D7C74]">
                  Resonance / Quick Guide
                </p>
                <h2 className="font-serif text-[34px] leading-none text-[#1D2722]">
                  A voice, a few simple steps.
                </h2>
                <p className="text-xs text-[#6B7871]">
                  Explore the interface with your own recording or a workflow
                  example.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                aria-label="Close modal"
                className="p-1 text-[#7D8A83] hover:text-[#1D2722] transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-5">
              <div className="flex items-start gap-3.5">
                <Upload className="w-4 h-4 text-[#4B6B5B] mt-0.5 shrink-0" />
                <div className="space-y-1">
                  <h3 className="text-xs font-semibold text-[#1D2722]">
                    1. Add your audio
                  </h3>
                  <p className="text-xs text-[#6C7972] leading-relaxed">
                    Upload a readable audio file or choose Record voice.
                    Microphone recordings automatically stop at 4.5 seconds to
                    match the model&apos;s training window.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <Headphones className="w-4 h-4 text-[#4B6B5B] mt-0.5 shrink-0" />
                <div className="space-y-1">
                  <h3 className="text-xs font-semibold text-[#1D2722]">
                    2. Listen before analyzing
                  </h3>
                  <p className="text-xs text-[#6C7972] leading-relaxed">
                    Preview your audio, replace the file, or record again before
                    submitting it to the model.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <BarChart2 className="w-4 h-4 text-[#4B6B5B] mt-0.5 shrink-0" />
                <div className="space-y-1">
                  <h3 className="text-xs font-semibold text-[#1D2722]">
                    3. Explore the scores
                  </h3>
                  <p className="text-xs text-[#6C7972] leading-relaxed">
                    Select Analyze emotion to run live inference on Hugging Face
                    Spaces and inspect the probability distribution across four
                    emotion classes.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3 p-3.5 rounded-xl bg-[#F2F5EE] border border-[#E4EAE0] text-xs text-[#54645C] leading-relaxed">
              <AudioLines className="w-4 h-4 text-[#2C5B49] shrink-0 mt-0.5" />
              <p>
                <span className="font-semibold text-[#23322B]">
                  Your session stays lightweight.
                </span>{" "}
                Uploaded files and recordings are held in memory for playback
                and sent directly to the inference Space. Refreshing the page
                clears the session.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="w-full py-3 rounded-xl bg-[#1F4B3C] hover:bg-[#173A2E] text-white text-xs font-semibold transition cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {/* MODAL 2: THE RESEARCH */}
      {activeModal === "research" && (
        <div
          onClick={() => setActiveModal(null)}
          className="fixed inset-0 z-50 bg-[#1B2A22]/45 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white rounded-2xl border border-[#E2E7DC] shadow-2xl p-7 space-y-5"
          >
            <div className="flex items-start justify-between">
              <div className="space-y-2">
                <p className="text-[10px] font-semibold tracking-[0.14em] uppercase text-[#6D7C74]">
                  Resonance / Research
                </p>
                <h2 className="font-serif text-[34px] leading-none text-[#1D2722]">
                  An interface for research.
                </h2>
                <p className="text-xs text-[#6B7871] leading-relaxed">
                  Resonance is a web interface for an undergraduate Data Science
                  thesis on Indonesian speech emotion recognition.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                aria-label="Close modal"
                className="p-1 text-[#7D8A83] hover:text-[#1D2722] transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Spec Table */}
            <div className="divide-y divide-[#ECEFE8] border-y border-[#ECEFE8] text-xs">
              {[
                ["Task", "Speech emotion classification"],
                ["Classes", "Neutral · Happy · Sad · Angry"],
                ["Input window", "4.5 seconds (16 kHz mono, 225 frames)"],
                ["Architecture", "Wav2Vec2 XLS-R 300M + BiLSTM + Attention"],
                ["Analysis backend", "Hugging Face Spaces (Gradio API)"],
              ].map(([key, val]) => (
                <div
                  key={key}
                  className="py-2.5 flex items-center justify-between gap-4"
                >
                  <span className="text-[#7B8881]">{key}</span>
                  <span className="font-medium text-[#1D2722] text-right">
                    {val}
                  </span>
                </div>
              ))}
            </div>

            {/* Callout */}
            <div className="flex items-start gap-3 p-3.5 rounded-xl bg-[#F2F5EE] border border-[#E4EAE0] text-xs text-[#54645C] leading-relaxed">
              <FlaskConical className="w-4 h-4 text-[#2C5B49] shrink-0 mt-0.5" />
              <p>
                <span className="font-semibold text-[#23322B]">
                  Scores are model outputs.
                </span>{" "}
                Predictions reflect learned acoustic probabilities across four
                classes, not a diagnosis or measurement of your feelings.
              </p>
            </div>

            {/* Reading Results */}
            <div className="space-y-1.5">
              <h3 className="text-xs font-semibold text-[#1D2722]">
                How to read the results
              </h3>
              <p className="text-xs text-[#6B7871] leading-relaxed">
                The highest score determines the displayed class. A score
                describes the model&apos;s posterior probability for a given
                audio clip; it does not establish a speaker&apos;s internal
                emotional state.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="w-full py-3 rounded-xl bg-[#1F4B3C] hover:bg-[#173A2E] text-white text-xs font-semibold transition cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
}