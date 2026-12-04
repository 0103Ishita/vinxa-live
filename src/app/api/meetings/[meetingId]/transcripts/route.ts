
import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";

type RouteContext = {
  params: Promise<{
    meetingId: string;
  }>;
};

export async function POST(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const { meetingId } = await context.params;

    const body = await request.json();

    const {
      ownerToken,
      speakerLabel,
      content,
      startTime,
      endTime,
    } = body;

    if (
      !meetingId ||
      typeof ownerToken !== "string" ||
      typeof speakerLabel !== "string" ||
      typeof content !== "string" ||
      !content.trim() ||
      content.length > 10000 ||
      !/^Speaker \d+$/.test(speakerLabel) ||
      typeof startTime !== "number" ||
      typeof endTime !== "number" ||
      !Number.isFinite(startTime) ||
      !Number.isFinite(endTime) ||
      startTime < 0 ||
      endTime < startTime
    ) {
      return NextResponse.json(
        { error: "Invalid transcript data." },
        { status: 400 }
      );
    }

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

    if (meetingError) {
      console.error("Meeting verification failed:", meetingError);

      return NextResponse.json(
        { error: "Could not verify meeting ownership." },
        { status: 500 }
      );
    }

    if (!meeting || meeting.status !== "recording") {
      return NextResponse.json(
        { error: "Meeting not found or recording is no longer active." },
        { status: 404 }
      );
    }

    const { data: speaker, error: speakerError } =
      await supabaseAdmin
        .from("speakers")
        .upsert(
          {
            meeting_id: meetingId,
            speaker_label: speakerLabel,
            display_name: speakerLabel,
          },
          {
            onConflict: "meeting_id,speaker_label",
          }
        )
        .select("id")
        .single();

    if (speakerError) {
      console.error("Speaker creation failed:", speakerError);

      return NextResponse.json(
        { error: "Could not save speaker." },
        { status: 500 }
      );
    }

    const { data: segment, error: segmentError } =
      await supabaseAdmin
        .from("transcript_segments")
        .insert({
          meeting_id: meetingId,
          speaker_id: speaker.id,
          content: content.trim(),
          start_time: startTime,
          end_time: endTime,
        })
        .select("id, content, start_time, end_time, speaker_id")
        .single();

    if (segmentError) {
      console.error("Transcript saving failed:", segmentError);

      return NextResponse.json(
        { error: "Could not save transcript segment." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      segment,
    });
  } catch (error) {
    console.error("Transcript API error:", error);

    return NextResponse.json(
      { error: "Internal server error." },
      { status: 500 }
    );
  }
}
