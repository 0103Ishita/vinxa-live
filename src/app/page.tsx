
"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AudioLines,
  Search,
  Plus,
  Settings,
  CircleHelp,
  CalendarDays,
  Clock3,
  FileText,
  ChevronRight,
  Mic,
  Sparkles,
  MoreHorizontal,
  RefreshCw,
} from "lucide-react";

type Meeting = {
  id: string;
  title: string;
  status: "created" | "recording" | "completed";
  started_at: string;
  ended_at: string | null;
  duration_seconds: number | null;
  created_at: string;
  ai_summary: {
    meeting_id: string;
    summary: string;
    decisions: string[];
    action_items: {
      task: string;
      owner: string | null;
      deadline: string | null;
    }[];
  } | null;
};

export default function Home() {
  const router = useRouter();

  const [activeTab, setActiveTab] = useState("All meetings");
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const tabs = ["All meetings", "My meetings"];

  function startNewMeeting() {
    router.push("/meeting");
  }

  async function fetchMeetings() {
    setIsLoading(true);
    setError("");

    try {
      const response = await fetch("/api/meetings", {
        cache: "no-store",
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Could not load meetings.");
      }

      setMeetings(data.meetings || []);
    } catch (err) {
      console.error("Dashboard meetings error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while loading meetings."
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    fetchMeetings();
  }, []);

  const filteredMeetings = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    if (!query) return meetings;

    return meetings.filter((meeting) => {
      const title = meeting.title?.toLowerCase() || "";
      const summary = meeting.ai_summary?.summary?.toLowerCase() || "";

      return title.includes(query) || summary.includes(query);
    });
  }, [meetings, searchQuery]);

  const totalMeetings = meetings.length;

  const totalDuration = meetings.reduce(
    (total, meeting) =>
      total + (meeting.duration_seconds || 0),
    0
  );

  const totalHours = (totalDuration / 3600).toFixed(1);

  const meetingsWithAI = meetings.filter(
    (meeting) => meeting.ai_summary !== null
  ).length;

  function formatDate(dateString: string) {
    return new Date(dateString).toLocaleString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  }

  function formatDuration(seconds: number | null) {
    if (!seconds || seconds <= 0) return "Not available";

    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;

    if (minutes === 0) return `${remainingSeconds}s`;

    return `${minutes}m ${remainingSeconds}s`;
  }

  function getStatusStyle(status: Meeting["status"]) {
    if (status === "completed") {
      return "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
    }

    if (status === "recording") {
      return "bg-red-500/10 text-red-400 border-red-500/20";
    }

    return "bg-white/5 text-gray-400 border-white/10";
  }

  return (
    <main className="min-h-screen bg-[#0b0d12] text-white">
      <div className="flex min-h-screen">
        <aside className="hidden w-64 shrink-0 border-r border-white/10 bg-[#0e1016] p-5 md:flex md:flex-col">
          <div className="mb-10 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-600">
              <AudioLines size={23} />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">vinxa</h1>
              <p className="text-xs text-gray-500">LIVE WORKSPACE</p>
            </div>
          </div>

          <button
            onClick={startNewMeeting}
            className="mb-8 flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-3 font-medium transition hover:bg-violet-500"
          >
            <Plus size={18} />
            New meeting
          </button>

          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-gray-500">
            Workspace
          </p>

          <nav className="space-y-2">
            {tabs.map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm transition ${
                  activeTab === tab
                    ? "bg-white/10 text-white"
                    : "text-gray-400 hover:bg-white/5 hover:text-white"
                }`}
              >
                {tab === "All meetings" ? (
                  <FileText size={18} />
                ) : (
                  <CalendarDays size={18} />
                )}
                {tab}
              </button>
            ))}
          </nav>

          <div className="mt-auto space-y-2 border-t border-white/10 pt-5">
            <button
              onClick={() =>
                window.alert("Help and support will be available soon.")
              }
              className="flex w-full items-center gap-3 px-3 py-2 text-sm text-gray-400 hover:text-white"
            >
              <CircleHelp size={18} />
              Help & support
            </button>

            <button
              onClick={() =>
                window.alert("Workspace settings will be available soon.")
              }
              className="flex w-full items-center gap-3 px-3 py-2 text-sm text-gray-400 hover:text-white"
            >
              <Settings size={18} />
              Settings
            </button>

            <div className="mt-4 flex items-center gap-3 rounded-xl bg-white/5 p-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-violet-500/20 text-sm font-semibold text-violet-300">
                V
              </div>
              <div>
                <p className="text-sm font-medium">My workspace</p>
                <p className="text-xs text-gray-500">Free workspace</p>
              </div>
            </div>
          </div>
        </aside>

        <section className="min-w-0 flex-1">
          <header className="flex h-16 items-center justify-between border-b border-white/10 px-5 md:px-10">
            <div className="flex items-center gap-2 text-sm text-gray-400">
              <span className="text-white">Workspace</span>
              <ChevronRight size={15} />
              <span>Meetings</span>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={() =>
                  document.getElementById("meetings-section")?.scrollIntoView({
                    behavior: "smooth",
                  })
                }
                className="rounded-lg p-2 text-gray-400 hover:bg-white/5 hover:text-white"
                title="Find meetings"
              >
                <Search size={19} />
              </button>

              <div className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-violet-500/20 text-sm font-semibold text-violet-300">
                V
              </div>
            </div>
          </header>

          <div className="mx-auto max-w-6xl px-5 py-10 md:px-10">
            <div className="mb-10 flex flex-col justify-between gap-5 md:flex-row md:items-center">
              <div>
                <p className="mb-2 text-sm text-violet-400">
                  YOUR MEETING HUB
                </p>

                <h2 className="text-3xl font-semibold tracking-tight md:text-4xl">
                  Good afternoon.
                </h2>

                <p className="mt-2 text-sm text-gray-400">
                  Every conversation, captured and understood.
                </p>
              </div>

              <button
                onClick={startNewMeeting}
                className="flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-3 font-medium shadow-lg shadow-violet-950/30 transition hover:bg-violet-500"
              >
                <Mic size={18} />
                Start recording
              </button>
            </div>

            <div className="mb-10 grid gap-4 md:grid-cols-3">
              <div className="rounded-2xl border border-white/10 bg-[#12151d] p-5">
                <div className="mb-4 flex items-center justify-between">
                  <span className="text-sm text-gray-400">
                    Total meetings
                  </span>
                  <FileText className="text-violet-400" size={19} />
                </div>
                <p className="text-3xl font-semibold">{totalMeetings}</p>
                <p className="mt-2 text-xs text-gray-500">
                  Saved conversations
                </p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#12151d] p-5">
                <div className="mb-4 flex items-center justify-between">
                  <span className="text-sm text-gray-400">
                    Hours recorded
                  </span>
                  <Clock3 className="text-blue-400" size={19} />
                </div>
                <p className="text-3xl font-semibold">{totalHours}h</p>
                <p className="mt-2 text-xs text-gray-500">
                  Total recorded time
                </p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#12151d] p-5">
                <div className="mb-4 flex items-center justify-between">
                  <span className="text-sm text-gray-400">AI insights</span>
                  <Sparkles className="text-amber-400" size={19} />
                </div>
                <p className="text-3xl font-semibold">{meetingsWithAI}</p>
                <p className="mt-2 text-xs text-gray-500">
                  Meetings with AI summaries
                </p>
              </div>
            </div>

            <div
              id="meetings-section"
              className="mb-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-center"
            >
              <div>
                <h3 className="text-xl font-semibold">Your meetings</h3>
                <p className="mt-1 text-sm text-gray-500">
                  Access and revisit your conversations.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {tabs.map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setActiveTab(tab)}
                    className={`rounded-lg px-3 py-2 text-xs transition ${
                      activeTab === tab
                        ? "bg-white/10 text-white"
                        : "text-gray-500 hover:bg-white/5 hover:text-white"
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>

            <div className="mb-5 flex items-center gap-3 rounded-xl border border-white/10 bg-[#12151d] px-4">
              <Search size={18} className="shrink-0 text-gray-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search meetings or AI summaries..."
                className="w-full bg-transparent py-3 text-sm text-white outline-none placeholder:text-gray-600"
              />
              <button
                onClick={fetchMeetings}
                disabled={isLoading}
                title="Refresh meetings"
                className="shrink-0 rounded-lg p-2 text-gray-400 transition hover:bg-white/5 hover:text-white disabled:opacity-40"
              >
                <RefreshCw
                  size={16}
                  className={isLoading ? "animate-spin" : ""}
                />
              </button>
            </div>

            {isLoading ? (
              <div className="flex min-h-64 flex-col items-center justify-center rounded-2xl border border-white/10 bg-[#10131a]">
                <RefreshCw size={26} className="mb-4 animate-spin text-violet-400" />
                <p className="text-sm text-gray-400">
                  Loading your saved meetings...
                </p>
              </div>
            ) : error ? (
              <div className="flex min-h-64 flex-col items-center justify-center rounded-2xl border border-red-500/20 bg-[#10131a] px-5 text-center">
                <p className="text-sm text-red-400">{error}</p>
                <button
                  onClick={fetchMeetings}
                  className="mt-4 rounded-lg border border-white/10 px-4 py-2 text-sm text-gray-300 hover:bg-white/5"
                >
                  Try again
                </button>
              </div>
            ) : filteredMeetings.length === 0 ? (
              <div className="flex min-h-72 flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-[#10131a] px-5 text-center">
                <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-500/10 text-violet-400">
                  <AudioLines size={26} />
                </div>

                <h4 className="text-lg font-medium">
                  {searchQuery
                    ? "No matching meetings"
                    : "Your conversations start here"}
                </h4>

                <p className="mt-2 max-w-sm text-sm leading-6 text-gray-500">
                  {searchQuery
                    ? "Try searching with a different title or keyword."
                    : "Start your first meeting and let Vinxa capture every word, identify speakers, and turn conversations into clear notes."}
                </p>

                {!searchQuery && (
                  <button
                    onClick={startNewMeeting}
                    className="mt-6 flex items-center gap-2 rounded-lg border border-white/10 px-4 py-2 text-sm text-gray-300 transition hover:bg-white/5"
                  >
                    <Plus size={16} />
                    Create your first meeting
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredMeetings.map((meeting) => (
                  <div
                    key={meeting.id}
                    className="rounded-2xl border border-white/10 bg-[#12151d] p-5 transition hover:border-violet-500/30"
                  >
                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                      <div className="min-w-0 flex-1">
                        <div className="mb-3 flex flex-wrap items-center gap-3">
                          <h4 className="font-semibold text-white">
                            {meeting.title === "Untitled Meeting"
                              ? `Meeting · ${formatDate(meeting.started_at)}`
                              : meeting.title}
                          </h4>

                          <span
                            className={`rounded-full border px-2.5 py-1 text-[11px] font-medium capitalize ${getStatusStyle(
                              meeting.status
                            )}`}
                          >
                            {meeting.status}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-gray-500">
                          <span className="flex items-center gap-1.5">
                            <CalendarDays size={14} />
                            {formatDate(meeting.started_at)}
                          </span>

                          <span className="flex items-center gap-1.5">
                            <Clock3 size={14} />
                            {formatDuration(meeting.duration_seconds)}
                          </span>

                          {meeting.ai_summary && (
                            <span className="flex items-center gap-1.5 text-violet-400">
                              <Sparkles size={14} />
                              AI summary available
                            </span>
                          )}
                        </div>

                        {meeting.ai_summary?.summary ? (
                          <p className="mt-4 line-clamp-2 text-sm leading-6 text-gray-400">
                            {meeting.ai_summary.summary}
                          </p>
                        ) : (
                          <p className="mt-4 text-sm text-gray-600">
                            {meeting.status === "recording"
                              ? "This meeting is still marked as recording."
                              : "No AI summary available for this meeting yet."}
                          </p>
                        )}

                        {meeting.ai_summary && (
                          <div className="mt-4 flex flex-wrap gap-4 text-xs text-gray-500">
                            <span>
                              {meeting.ai_summary.decisions?.length || 0} decisions
                            </span>
                            <span>
                              {meeting.ai_summary.action_items?.length || 0} action items
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-2 text-gray-500">
                        <FileText size={20} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <footer className="mt-8 flex items-center justify-between text-xs text-gray-600">
              <span>Vinxa Live · AI meeting intelligence</span>
              <MoreHorizontal size={18} />
            </footer>
          </div>
        </section>
      </div>
    </main>
  );
}
