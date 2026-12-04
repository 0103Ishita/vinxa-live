
import { NextResponse } from "next/server";
import { randomBytes, createHash } from "crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";

// Retrieve saved meetings and their AI summaries
export async function GET() {
  try {
    const { data: meetings, error: meetingsError } = await supabaseAdmin
      .from("meetings")
      .select(
        "id, title, status, started_at, ended_at, duration_seconds, created_at"
      )
      .order("started_at", { ascending: false });

    if (meetingsError) {
      console.error("Fetching meetings failed:", meetingsError);

      return NextResponse.json(
        { error: "Could not retrieve meetings." },
        { status: 500 }
      );
    }

    const meetingIds = (meetings || []).map((meeting) => meeting.id);

    let summaries: {
      meeting_id: string;
      summary: string;
      decisions: string[];
      action_items: {
        task: string;
        owner: string | null;
        deadline: string | null;
      }[];
    }[] = [];

    if (meetingIds.length > 0) {
      const { data, error: summariesError } = await supabaseAdmin
        .from("meeting_summaries")
        .select("meeting_id, summary, decisions, action_items")
        .in("meeting_id", meetingIds);

      if (summariesError) {
        console.error("Fetching meeting summaries failed:", summariesError);

        return NextResponse.json(
          { error: "Could not retrieve meeting summaries." },
          { status: 500 }
        );
      }

      summaries = data || [];
    }

    const summaryMap = new Map(
      summaries.map((summary) => [summary.meeting_id, summary])
    );

    const meetingsWithSummaries = (meetings || []).map((meeting) => ({
      ...meeting,
      ai_summary: summaryMap.get(meeting.id) || null,
    }));

    return NextResponse.json({
      success: true,
      meetings: meetingsWithSummaries,
    });
  } catch (error) {
    console.error("Meeting retrieval error:", error);

    return NextResponse.json(
      { error: "Internal server error." },
      { status: 500 }
    );
  }
}

// Create a new meeting
export async function POST() {
  try {
    const ownerToken = randomBytes(32).toString("hex");

    const ownerTokenHash = createHash("sha256")
      .update(ownerToken)
      .digest("hex");

    const { data, error } = await supabaseAdmin
      .from("meetings")
      .insert({
        title: "Untitled Meeting",
        status: "recording",
        started_at: new Date().toISOString(),
        owner_token_hash: ownerTokenHash,
      })
      .select("id, title, status, started_at")
      .single();

    if (error) {
      console.error("Meeting creation failed:", error);

      return NextResponse.json(
        { error: "Could not create meeting." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      meeting: data,
      ownerToken,
    });
  } catch (error) {
    console.error("Meeting API error:", error);

    return NextResponse.json(
      { error: "Internal server error." },
      { status: 500 }
    );
  }
}
