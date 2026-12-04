
"use client";

import { useRef, useState } from "react";
import {
  Mic,
  Monitor,
  Mic2,
  Square,
  Circle,
  ShieldCheck,
  AlertCircle,
} from "lucide-react";

type RecordingMode = "microphone" | "tab" | "both";

type TranscriptLine = {
  id: string;
  text: string;
  speaker: string;
  timestamp: number;
};

type MeetingCredentials = {
  id: string;
  ownerToken: string;
};

export default function MeetingPage() {
  const [mode, setMode] = useState<RecordingMode>("microphone");
  const [consent, setConsent] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isStopping, setIsStopping] = useState(false);
  const [status, setStatus] = useState("Ready to record");
  const [error, setError] = useState("");
  const [transcript, setTranscript] = useState<TranscriptLine[]>([]);
  const [interimTranscript, setInterimTranscript] = useState("");

  const [meetingSummary, setMeetingSummary] = useState("");
const [meetingDecisions, setMeetingDecisions] = useState<string[]>([]);
const [meetingActionItems, setMeetingActionItems] = useState<
  { task: string; owner: string | null; deadline: string | null }[]
>([]);
const [isSummarizing, setIsSummarizing] = useState(false);
const [savedMeetingCredentials, setSavedMeetingCredentials] =
  useState<MeetingCredentials | null>(null);

  const micStreamRef = useRef<MediaStream | null>(null);
  const tabStreamRef = useRef<MediaStream | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const gainRef = useRef<GainNode | null>(null);

  const meetingRef = useRef<MeetingCredentials | null>(null);
  const transcriptSaveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const saveFailedRef = useRef(false);
  const stoppingRef = useRef(false);

  function releaseAudioCapture() {
    processorRef.current?.disconnect();
    sourceRef.current?.disconnect();
    gainRef.current?.disconnect();

    processorRef.current = null;
    sourceRef.current = null;
    gainRef.current = null;

    if (audioContextRef.current) {
      void audioContextRef.current.close();
      audioContextRef.current = null;
    }

    micStreamRef.current?.getTracks().forEach((track) => track.stop());
    tabStreamRef.current?.getTracks().forEach((track) => track.stop());

    micStreamRef.current = null;
    tabStreamRef.current = null;
  }

  async function createMeeting(): Promise<MeetingCredentials> {
    const response = await fetch("/api/meetings", {
      method: "POST",
    });

    const data = await response.json();

    if (!response.ok || !data.meeting?.id || !data.ownerToken) {
      throw new Error(data.error || "Could not create meeting.");
    }

    return {
      id: data.meeting.id,
      ownerToken: data.ownerToken,
    };
  }

  async function completeMeeting(credentials: MeetingCredentials) {
    const response = await fetch(`/api/meetings/${credentials.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        ownerToken: credentials.ownerToken,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Could not complete meeting.");
    }

    return data;
  }

  function enqueueTranscriptSave(line: TranscriptLine, endTime: number) {
    const credentials = meetingRef.current;

    if (!credentials) {
      saveFailedRef.current = true;
      setError("Meeting credentials are missing. Transcript was not saved.");
      return;
    }

    transcriptSaveQueueRef.current =
      transcriptSaveQueueRef.current.then(async () => {
        const response = await fetch(
          `/api/meetings/${credentials.id}/transcripts`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              ownerToken: credentials.ownerToken,
              speakerLabel: line.speaker,
              content: line.text,
              startTime: line.timestamp,
              endTime,
            }),
          }
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "Transcript segment could not be saved.");
        }
      }).catch((err) => {
        saveFailedRef.current = true;
        console.error("Transcript persistence failed:", err);
        setError(
          err instanceof Error
            ? err.message
            : "A transcript segment could not be saved."
        );
      });
  }

  function processFinalTranscript(data: any) {
    const alternative = data.channel?.alternatives?.[0];
    const words = alternative?.words ?? [];
    const text = alternative?.transcript?.trim();

    if (!text) return;

    if (words.length === 0) {
      const line: TranscriptLine = {
        id: `${Date.now()}-${Math.random()}`,
        text,
        speaker: "Speaker 1",
        timestamp: data.start ?? 0,
      };

      setTranscript((previous) => [...previous, line]);
      enqueueTranscriptSave(
        line,
        (data.start ?? 0) + (data.duration ?? 0)
      );
      setInterimTranscript("");
      return;
    }

    let groupWords: any[] = [];
    let currentSpeaker: number | undefined;

    function saveWordGroup() {
      if (groupWords.length === 0) return;

      const groupText = groupWords
        .map((word) => word.punctuated_word ?? word.word)
        .join(" ")
        .trim();

      if (!groupText) {
        groupWords = [];
        return;
      }

      const firstWord = groupWords[0];
      const lastWord = groupWords[groupWords.length - 1];

      const line: TranscriptLine = {
        id: `${Date.now()}-${Math.random()}`,
        text: groupText,
        speaker:
          currentSpeaker !== undefined
            ? `Speaker ${currentSpeaker + 1}`
            : "Speaker 1",
        timestamp: firstWord.start ?? data.start ?? 0,
      };

      setTranscript((previous) => [...previous, line]);

      enqueueTranscriptSave(
        line,
        lastWord.end ?? firstWord.start ?? 0
      );

      groupWords = [];
    }

    for (const word of words) {
      const speaker =
        typeof word.speaker === "number" ? word.speaker : undefined;

      if (
        groupWords.length > 0 &&
        speaker !== currentSpeaker
      ) {
        saveWordGroup();
      }

      if (groupWords.length === 0) {
        currentSpeaker = speaker;
      }

      groupWords.push(word);
    }

    saveWordGroup();
    setInterimTranscript("");
  }

  async function waitForSocketClose(socket: WebSocket, timeoutMs: number) {
    if (socket.readyState === WebSocket.CLOSED) return;

    await new Promise<void>((resolve) => {
      const timeout = window.setTimeout(() => {
        socket.removeEventListener("close", handleClose);
        resolve();
      }, timeoutMs);

      function handleClose() {
        window.clearTimeout(timeout);
        resolve();
      }

      socket.addEventListener("close", handleClose, { once: true });
    });
  }

 
async function stopRecording() {
  if (stoppingRef.current) return;

  stoppingRef.current = true;
  setIsStopping(true);
  setStatus("Finalizing transcript...");
  setError("");

  const socket = socketRef.current;

  releaseAudioCapture();

  if (socket && socket.readyState === WebSocket.OPEN) {
    try {
      socket.send(JSON.stringify({ type: "CloseStream" }));
      await waitForSocketClose(socket, 2500);
    } catch (err) {
      console.error("Error closing Deepgram stream:", err);
    }

    if (Number(socket.readyState) !== WebSocket.CLOSED) {
      socket.close();
      await waitForSocketClose(socket, 1000);
    }
  } else if (socket && socket.readyState !== WebSocket.CLOSED) {
    socket.close();
    await waitForSocketClose(socket, 1000);
  }

  socketRef.current = null;

  // Wait until all transcript segments have been saved.
  await transcriptSaveQueueRef.current;

  const credentials = meetingRef.current;

  if (credentials) {
  setSavedMeetingCredentials(credentials);
} 

  let meetingCompleted = false;

  if (credentials) {
    try {
      await completeMeeting(credentials);
      meetingCompleted = true;
      setStatus("Meeting saved. Generating AI summary...");
    } catch (err) {
      console.error("Meeting completion failed:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Meeting could not be marked as completed."
      );
      setStatus("Meeting completion failed");
    }
  } else {
    setStatus("Recording stopped");
  }

  // Generate the AI summary only after successful transcript saving
  // and meeting completion.
  if (meetingCompleted && !saveFailedRef.current && credentials) {
    setIsSummarizing(true);

    try {
      const response = await fetch(
        `/api/meetings/${credentials.id}/summary`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ownerToken: credentials.ownerToken,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.error || "AI summary generation failed."
        );
      }

      setMeetingSummary(data.summary.summary || "");
      setMeetingDecisions(data.summary.decisions || []);
      setMeetingActionItems(data.summary.action_items || []);

      setStatus("Meeting saved and AI summary generated!");
    } catch (err) {
      console.error("Gemini summary failed:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Could not generate the AI summary."
      );

      setStatus("Meeting saved, but AI summary failed");
    } finally {
      setIsSummarizing(false);
    }
  } else if (saveFailedRef.current) {
    setStatus("Recording stopped with transcript save errors");
  }

  meetingRef.current = null;
  setIsRecording(false);
  setIsStopping(false);
  stoppingRef.current = false;
}


async function generateSummary() {
  if (!savedMeetingCredentials || isSummarizing) return;

  setIsSummarizing(true);
  setError("");
  setStatus("Generating AI meeting notes...");

  try {
    const response = await fetch(
      `/api/meetings/${savedMeetingCredentials.id}/summary`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ownerToken: savedMeetingCredentials.ownerToken,
        }),
      }
    );

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(
        data.error || "AI summary generation failed."
      );
    }

    setMeetingSummary(data.summary.summary || "");
    setMeetingDecisions(data.summary.decisions || []);
    setMeetingActionItems(data.summary.action_items || []);

    setStatus("AI meeting notes generated successfully!");
  } catch (err) {
    console.error("Gemini summary retry failed:", err);

    setError(
      err instanceof Error
        ? err.message
        : "Could not generate AI meeting notes."
    );

    setStatus("AI summary generation failed");
  } finally {
    setIsSummarizing(false);
  }
}


  function formatTimestamp(seconds: number) {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = Math.floor(seconds % 60);

    return `${String(minutes).padStart(2, "0")}:${String(
      remainingSeconds
    ).padStart(2, "0")}`;
  }

  async function startRecording() {
    if (!consent) {
      setError("Please provide consent before recording.");
      return;
    }

    setError("");
    setTranscript([]);
    setInterimTranscript("");
    setStatus("Requesting audio permissions...");
    saveFailedRef.current = false;
    stoppingRef.current = false;
    transcriptSaveQueueRef.current = Promise.resolve();

    try {
      let micStream: MediaStream | null = null;
      let tabStream: MediaStream | null = null;

      if (mode === "microphone" || mode === "both") {
        micStream = await navigator.mediaDevices.getUserMedia({
          audio: true,
        });

        micStreamRef.current = micStream;
      }

      if (mode === "tab" || mode === "both") {
        tabStream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: true,
        });

        tabStreamRef.current = tabStream;

        if (tabStream.getAudioTracks().length === 0) {
          throw new Error(
            "No tab audio detected. Select a Chrome tab and enable Share tab audio."
          );
        }

        tabStream.getVideoTracks().forEach((track) => {
          track.onended = () => {
            void stopRecording();
          };
        });
      }

      const audioTracks = [
        ...(micStream?.getAudioTracks() ?? []),
        ...(tabStream?.getAudioTracks() ?? []),
      ];

      if (audioTracks.length === 0) {
        throw new Error("No audio source was available.");
      }

      setStatus("Creating meeting...");

      const credentials = await createMeeting();
      meetingRef.current = credentials;

      setStatus("Connecting to Deepgram...");

      const tokenResponse = await fetch("/api/deepgram/token", {
        method: "POST",
      });

      const tokenData = await tokenResponse.json();

      if (!tokenResponse.ok || !tokenData.token) {
        throw new Error(
          tokenData.error || "Unable to obtain a Deepgram access token."
        );
      }

      const params = new URLSearchParams({
        model: "nova-3",
        encoding: "linear16",
        sample_rate: "16000",
        channels: "1",
        language: "en-US",
        interim_results: "true",
        smart_format: "true",
        diarize: "true",
        utterance_end_ms: "1000",
      });

      const socket = new WebSocket(
        `wss://api.deepgram.com/v1/listen?${params.toString()}`,
        ["bearer", tokenData.token]
      );

      socketRef.current = socket;

      let connectionOpened = false;

      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);

          if (data.type === "Results") {
            const alternative = data.channel?.alternatives?.[0];
            const text = alternative?.transcript?.trim();

            if (!text) return;

            if (data.is_final) {
              processFinalTranscript(data);
            } else {
              setInterimTranscript(text);
            }
          }
        } catch (err) {
          console.error("Could not process Deepgram response:", err);
        }
      };

      await new Promise<void>((resolve, reject) => {
        socket.onopen = () => {
          connectionOpened = true;
          resolve();
        };

        socket.onerror = () => {
          if (!connectionOpened) {
            reject(new Error("Could not connect to Deepgram."));
          }
        };

        socket.onclose = () => {
          if (!connectionOpened) {
            reject(new Error("Deepgram connection closed before opening."));
          }

          if (socketRef.current === socket) {
            socketRef.current = null;
          }

          if (!stoppingRef.current) {
            releaseAudioCapture();
            setIsRecording(false);
            setStatus("Deepgram connection closed");
          }
        };
      });

      const combinedStream = new MediaStream(audioTracks);

      const audioContext = new AudioContext({
        sampleRate: 16000,
      });

      audioContextRef.current = audioContext;

      if (audioContext.sampleRate !== 16000) {
        throw new Error(
          `Unsupported audio sample rate: ${audioContext.sampleRate} Hz.`
        );
      }

      await audioContext.resume();

      const source = audioContext.createMediaStreamSource(combinedStream);
      const processor = audioContext.createScriptProcessor(4096, 1, 1);
      const gain = audioContext.createGain();

      gain.gain.value = 0;

      sourceRef.current = source;
      processorRef.current = processor;
      gainRef.current = gain;

      processor.onaudioprocess = (event) => {
        if (socket.readyState !== WebSocket.OPEN) return;

        const input = event.inputBuffer.getChannelData(0);
        const pcm = new Int16Array(input.length);

        for (let i = 0; i < input.length; i++) {
          const sample = Math.max(-1, Math.min(1, input[i]));

          pcm[i] =
            sample < 0 ? sample * 32768 : sample * 32767;
        }

        socket.send(pcm.buffer);
      };

      source.connect(processor);
      processor.connect(gain);
      gain.connect(audioContext.destination);

      setIsRecording(true);
      setStatus("Live transcription in progress");
    } catch (err) {
      releaseAudioCapture();

      if (socketRef.current) {
        socketRef.current.close();
        socketRef.current = null;
      }

      const credentials = meetingRef.current;

      if (credentials) {
        try {
          await completeMeeting(credentials);
        } catch (completionError) {
          console.error(
            "Could not close meeting after startup failure:",
            completionError
          );
        }
      }

      meetingRef.current = null;
      setIsRecording(false);
      setIsStopping(false);
      stoppingRef.current = false;
      setStatus("Ready to record");

      setError(
        err instanceof Error
          ? err.message
          : "Unable to start recording."
      );
    }
  }

  const modes = [
    {
      id: "microphone" as const,
      label: "Microphone",
      description: "Capture your voice",
      icon: Mic,
    },
    {
      id: "tab" as const,
      label: "Browser tab",
      description: "Capture meeting tab audio",
      icon: Monitor,
    },
    {
      id: "both" as const,
      label: "Both",
      description: "Capture microphone and tab",
      icon: Mic2,
    },
  ];

  return (
    <main className="min-h-screen bg-[#0b0b10] px-6 py-10 text-white">
      <div className="mx-auto max-w-3xl">
        <a
          href="/"
          className="text-sm text-violet-400 hover:text-violet-300"
        >
          ← Back to dashboard
        </a>

        <div className="mt-10">
          <p className="text-sm font-medium text-violet-400">
            VINXA LIVE
          </p>

          <h1 className="mt-3 text-3xl font-semibold">
            Start a meeting
          </h1>

          <p className="mt-2 text-gray-400">
            Choose what you want Vinxa to capture.
          </p>
        </div>

        <div className="mt-8 rounded-2xl border border-white/10 bg-[#14141c] p-6">
          <h2 className="text-lg font-medium">Audio source</h2>

          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            {modes.map((item) => {
              const Icon = item.icon;
              const selected = mode === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={isRecording || isStopping}
                  onClick={() => setMode(item.id)}
                  className={`rounded-xl border p-4 text-left transition ${
                    selected
                      ? "border-violet-500 bg-violet-500/10"
                      : "border-white/10 bg-white/[0.02] hover:border-white/30"
                  } disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  <Icon
                    size={22}
                    className={
                      selected ? "text-violet-400" : "text-gray-400"
                    }
                  />

                  <p className="mt-4 font-medium">{item.label}</p>
                  <p className="mt-1 text-xs text-gray-500">
                    {item.description}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="mt-6 rounded-xl bg-white/[0.03] p-4">
            <div className="flex items-start gap-3">
              <ShieldCheck
                size={20}
                className="mt-0.5 shrink-0 text-green-400"
              />

              <div>
                <p className="text-sm font-medium">Recording consent</p>

                <p className="mt-1 text-sm text-gray-400">
                  Make sure everyone in the meeting knows that audio is
                  being recorded and has given the required consent.
                </p>

                <label className="mt-4 flex cursor-pointer items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    checked={consent}
                    disabled={isRecording || isStopping}
                    onChange={(e) => setConsent(e.target.checked)}
                    className="h-4 w-4 accent-violet-500"
                  />
                  I have obtained the necessary consent to record.
                </label>
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-col items-center rounded-xl border border-white/10 bg-black/20 px-5 py-8">
            <div className="flex items-center gap-2">
              {isRecording ? (
                <Circle
                  size={11}
                  fill="#ef4444"
                  className="text-red-500"
                />
              ) : (
                <Circle size={11} className="text-gray-500" />
              )}

              <span className="text-sm text-gray-300">{status}</span>
            </div>

            {isRecording ? (
              <button
                type="button"
                onClick={stopRecording}
                disabled={isStopping}
                className="mt-6 flex items-center gap-2 rounded-xl bg-red-500 px-7 py-3 font-medium hover:bg-red-600 disabled:opacity-50"
              >
                <Square size={16} fill="currentColor" />
                {isStopping ? "Finalizing..." : "Stop recording"}
              </button>
            ) : (
              <button
                type="button"
                onClick={startRecording}
                disabled={!consent || isStopping}
                className="mt-6 flex items-center gap-2 rounded-xl bg-violet-600 px-7 py-3 font-medium hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Mic size={18} />
                Start recording
              </button>
            )}

            {error && (
              <div className="mt-5 flex max-w-lg items-start gap-2 text-sm text-red-400">
                <AlertCircle
                  size={17}
                  className="mt-0.5 shrink-0"
                />
                <span>{error}</span>
              </div>
            )}
          </div>
        </div>

        <div className="mt-8 rounded-2xl border border-white/10 bg-[#14141c] p-6">
          <h2 className="text-lg font-medium">Live transcript</h2>

          {transcript.length === 0 && !interimTranscript ? (
            <p className="mt-4 text-sm text-gray-500">
              Your conversation will appear here as you speak.
            </p>
          ) : (
            <div className="mt-5 space-y-4">
              {transcript.map((line) => (
                <div
                  key={line.id}
                  className="border-b border-white/5 pb-3"
                >
                  <div className="flex items-center gap-3 text-xs text-gray-500">
                    <span>{formatTimestamp(line.timestamp)}</span>
                    <span className="text-violet-400">
                      {line.speaker}
                    </span>
                  </div>

                  <p className="mt-1 text-sm leading-6 text-gray-200">
                    {line.text}
                  </p>
                </div>
              ))}

              {interimTranscript && (
                <p className="text-sm italic leading-6 text-gray-400">
                  {interimTranscript}
                </p>
              )}
            </div>
          )}
        </div>


{/* AI Meeting Summary */}
<div className="mt-8 rounded-2xl border border-violet-500/20 bg-[#14141c] p-6">
  <div className="flex items-center justify-between gap-3">
    
<div className="flex items-center gap-3">
  <h2 className="text-lg font-medium">AI Meeting Summary</h2>

  {savedMeetingCredentials && !isSummarizing && (
    <button
      onClick={generateSummary}
      className="rounded-lg border border-violet-500/30 px-3 py-1.5 text-xs text-violet-300 transition hover:bg-violet-500/10"
    >
      {meetingSummary ? "Regenerate Summary" : "Retry Summary"}
    </button>
  )}
</div>


    {isSummarizing && (
      <span className="text-xs text-violet-400 animate-pulse">
        Generating with Gemini...
      </span>
    )}
  </div>

  {isSummarizing && !meetingSummary ? (
    <p className="mt-4 text-sm text-gray-400">
      Gemini is analyzing your conversation and preparing the meeting
      summary...
    </p>
  ) : meetingSummary ? (
    <div className="mt-5 space-y-6">
      <section>
        <h3 className="text-sm font-semibold text-violet-400">
          Summary
        </h3>
        <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-gray-200">
          {meetingSummary}
        </p>
      </section>

      <section>
        <h3 className="text-sm font-semibold text-violet-400">
          Key Decisions
        </h3>

        {meetingDecisions.length > 0 ? (
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-gray-300">
            {meetingDecisions.map((decision, index) => (
              <li key={index}>{decision}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-gray-500">
            No specific decisions identified.
          </p>
        )}
      </section>

      <section>
        <h3 className="text-sm font-semibold text-violet-400">
          Action Items
        </h3>

        {meetingActionItems.length > 0 ? (
          <div className="mt-3 space-y-3">
            {meetingActionItems.map((item, index) => (
              <div
                key={index}
                className="rounded-xl border border-white/10 bg-white/[0.03] p-4"
              >
                <p className="text-sm text-gray-200">
                  {item.task}
                </p>

                <div className="mt-2 flex flex-wrap gap-4 text-xs text-gray-500">
                  <span>Owner: {item.owner || "Unassigned"}</span>
                  <span>Deadline: {item.deadline || "Not specified"}</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-sm text-gray-500">
            No action items identified.
          </p>
        )}
      </section>
    </div>
  ) : (
    <p className="mt-4 text-sm text-gray-500">
      Your AI-generated summary, key decisions, and action items will
      appear here after you stop a meeting.
    </p>
  )}
</div>


        <p className="mt-5 text-center text-xs text-gray-500">
          Audio is streamed to Deepgram for live transcription. Finalized
          transcript segments are saved to your meeting.
        </p>
      </div>
    </main>
  );
}
