
import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";

type RouteContext = {
  params: Promise<{
    meetingId: string;
  }>;
};

export async function PATCH(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const { meetingId } = await context.params;
    const body = await request.json();
    const { ownerToken } = body;

    if (
      typeof ownerToken !== "string" ||
      ownerToken.length !== 64
    ) {
      return NextResponse.json(
        { error: "Invalid ownership credentials." },
        { status: 401 }
      );
    }

    const ownerTokenHash = createHash("sha256")
      .update(ownerToken)
      .digest("hex");

    const { data: meeting, error: fetchError } =
      await supabaseAdmin
        .from("meetings")
        .select("id, status, started_at")
        .eq("id", meetingId)
        .eq("owner_token_hash", ownerTokenHash)
        .maybeSingle();

    if (fetchError) {
      throw fetchError;
    }

    if (!meeting) {
      return NextResponse.json(
        { error: "Meeting not found." },
        { status: 404 }
      );
    }

    if (meeting.status !== "recording") {
      return NextResponse.json(
        { error: "Meeting is already completed." },
        { status: 409 }
      );
    }

    const endedAt = new Date();
    const startedAt = new Date(meeting.started_at);

    const durationSeconds = Math.max(
      0,
      Math.floor(
        (endedAt.getTime() - startedAt.getTime()) / 1000
      )
    );

    const { data: updatedMeeting, error: updateError } =
      await supabaseAdmin
        .from("meetings")
        .update({
          status: "completed",
          ended_at: endedAt.toISOString(),
          duration_seconds: durationSeconds,
        })
        .eq("id", meetingId)
        .eq("status", "recording")
        .select("id, status, started_at, ended_at, duration_seconds")
        .single();

    if (updateError) {
      throw updateError;
    }

    return NextResponse.json({
      success: true,
      meeting: updatedMeeting,
    });
  } catch (error) {
    console.error("Meeting completion failed:", error);

    return NextResponse.json(
      { error: "Could not complete meeting." },
      { status: 500 }
    );
  }
}
