
import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";

type RouteContext = {
  params: Promise<{
    meetingId: string;
  }>;
};

type ActionItem = {
  task: string;
  owner: string | null;
  deadline: string | null;
};

type MeetingSummary = {
  summary: string;
  decisions: string[];
  action_items: ActionItem[];
};

type GeminiResponse = {
  candidates?: {
    content?: {
      parts?: {
        text?: string;
      }[];
    };
  }[];
  error?: {
    message?: string;
  };
};

export async function POST(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const { meetingId } = await context.params;
    const { ownerToken } = await request.json();

    if (
      typeof ownerToken !== "string" ||
      ownerToken.length !== 64
    ) {
      return NextResponse.json(
        { error: "Invalid ownership credentials." },
        { status: 401 }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: "Gemini API key is not configured." },
        { status: 500 }
      );
    }

    // Verify meeting ownership.
    const ownerTokenHash = createHash("sha256")
      .update(ownerToken)
      .digest("hex");

    const { data: meeting, error: meetingError } =
      await supabaseAdmin
        .from("meetings")
        .select("id, status")
        .eq("id", meetingId)
        .eq("owner_token_hash", ownerTokenHash)
        .maybeSingle();

    if (meetingError) throw meetingError;

    if (!meeting) {
      return NextResponse.json(
        { error: "Meeting not found." },
        { status: 404 }
      );
    }

    if (meeting.status !== "completed") {
      return NextResponse.json(
        {
          error:
            "Meeting must be completed before summarising.",
        },
        { status: 409 }
      );
    }

    // Retrieve saved transcript.
    const { data: segments, error: transcriptError } =
      await supabaseAdmin
        .from("transcript_segments")
        .select("content, start_time, end_time, speaker_id")
        .eq("meeting_id", meetingId)
        .order("start_time", { ascending: true });

    if (transcriptError) throw transcriptError;

    if (!segments || segments.length === 0) {
      return NextResponse.json(
        {
          error: "No transcript is available to summarise.",
        },
        { status: 400 }
      );
    }

    // Retrieve speaker labels.
    const { data: speakers, error: speakersError } =
      await supabaseAdmin
        .from("speakers")
        .select("id, speaker_label")
        .eq("meeting_id", meetingId);

    if (speakersError) throw speakersError;

    const speakerMap = new Map(
      (speakers ?? []).map((speaker) => [
        speaker.id,
        speaker.speaker_label,
      ])
    );

    // Build timestamped transcript.
    const transcript = segments
      .map((segment) => {
        const speaker =
          speakerMap.get(segment.speaker_id) ??
          "Unknown speaker";

        const timestamp = Number(
          segment.start_time ?? 0
        );

        const minutes = Math.floor(timestamp / 60);
        const seconds = Math.floor(timestamp % 60);

        const formattedTime =
          `${String(minutes).padStart(2, "0")}:` +
          `${String(seconds).padStart(2, "0")}`;

        return `[${formattedTime}] ${speaker}: ${segment.content}`;
      })
      .join("\n");

    // Gemini prompt.
    const prompt = `
You are an expert meeting assistant.

Analyse the following meeting transcript and return accurate,
useful meeting notes.

Requirements:
1. Write a concise but informative meeting summary.
2. Extract explicit decisions made during the meeting.
3. Extract actionable tasks discussed or assigned.
4. Do not invent facts, decisions, owners, or deadlines.
5. If an action item's owner is unknown, use null.
6. If its deadline is unknown, use null.
7. If there are no decisions or action items, return empty arrays.
8. Distinguish actual decisions from suggestions or discussions.

Return ONLY valid JSON in exactly this structure:

{
  "summary": "Meeting summary",
  "decisions": ["Decision 1"],
  "action_items": [
    {
      "task": "Action description",
      "owner": "Person responsible or null",
      "deadline": "Deadline or null"
    }
  ]
}

MEETING TRANSCRIPT:

${transcript}
`;

    // Try the primary model, then the fallback model.
    const models = [
      "gemini-flash-latest",
      "gemini-flash-lite-latest",
    ];

    let geminiData: GeminiResponse | null = null;
    let generationSucceeded = false;

    for (const model of models) {
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          console.log(
            `Trying Gemini model: ${model}, attempt: ${attempt}`
          );

          const response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": apiKey,
              },
              body: JSON.stringify({
                contents: [
                  {
                    parts: [{ text: prompt }],
                  },
                ],
                generationConfig: {
                  temperature: 0.2,
                  responseMimeType: "application/json",
                },
              }),
            }
          );

          const responseData =
            (await response.json()) as GeminiResponse;

          if (response.ok) {
            geminiData = responseData;
            generationSucceeded = true;

            console.log(
              `Gemini succeeded using ${model}`
            );

            break;
          }

          console.error(
            `Gemini ${model} error:`,
            responseData
          );

          const temporaryErrorStatuses = [
            429, 500, 502, 503, 504,
          ];

          if (
            temporaryErrorStatuses.includes(
              response.status
            )
          ) {
            if (attempt < 2) {
              await new Promise((resolve) =>
                setTimeout(resolve, 1500)
              );
              continue;
            }

            break;
          }

          return NextResponse.json(
            {
              error:
                responseData.error?.message ||
                "Gemini request failed.",
            },
            { status: 502 }
          );
        } catch (error) {
          console.error(
            `Gemini request failed for ${model}:`,
            error
          );

          if (attempt === 2) {
            break;
          }

          await new Promise((resolve) =>
            setTimeout(resolve, 1500)
          );
        }
      }

      if (generationSucceeded) break;
    }

    if (!generationSucceeded || !geminiData) {
      return NextResponse.json(
        {
          error:
            "Gemini is temporarily unavailable. Please try generating the summary again.",
        },
        { status: 503 }
      );
    }

    // Extract generated text.
    const generatedText =
      geminiData.candidates?.[0]?.content?.parts
        ?.map((part) => part.text ?? "")
        .join("")
        .trim();

    if (!generatedText) {
      throw new Error(
        "Gemini returned an empty response."
      );
    }

    // Parse and validate generated JSON.
    const parsed = JSON.parse(generatedText);

    if (
      typeof parsed.summary !== "string" ||
      !Array.isArray(parsed.decisions) ||
      !Array.isArray(parsed.action_items)
    ) {
      throw new Error(
        "Gemini returned an invalid summary structure."
      );
    }

    const summary: MeetingSummary = {
      summary: parsed.summary,

      decisions: parsed.decisions.filter(
        (item: unknown): item is string =>
          typeof item === "string"
      ),

      action_items: parsed.action_items
        .filter(
          (item: unknown) =>
            typeof item === "object" &&
            item !== null &&
            "task" in item &&
            typeof item.task === "string"
        )
        .map((item: {
          task: string;
          owner?: unknown;
          deadline?: unknown;
        }) => ({
          task: item.task,
          owner:
            typeof item.owner === "string"
              ? item.owner
              : null,
          deadline:
            typeof item.deadline === "string"
              ? item.deadline
              : null,
        })),
    };

    // Save generated notes in Supabase.
    const { error: saveError } = await supabaseAdmin
      .from("meeting_summaries")
      .upsert(
        {
          meeting_id: meetingId,
          summary: summary.summary,
          decisions: summary.decisions,
          action_items: summary.action_items,
          updated_at: new Date().toISOString(),
        },
        {
          onConflict: "meeting_id",
        }
      );

    if (saveError) throw saveError;

    return NextResponse.json({
      success: true,
      summary,
    });
  } catch (error) {
    console.error(
      "Meeting summarisation failed:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not generate meeting notes.",
      },
      { status: 500 }
    );
  }
}
