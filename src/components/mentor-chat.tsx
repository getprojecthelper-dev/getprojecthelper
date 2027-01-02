/**
 * AI Mentor chat — one ongoing conversation per project, persisted in the
 * backend and grounded in the project's real plan, requirements and results.
 */

import "@/components/mentor.css";
import { useChat } from "@ai-sdk/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { DefaultChatTransport, type UIMessage } from "ai";
import { ArrowRight, Check, Eraser, FolderInput, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { toast } from "sonner";

import mentorMark from "@/assets/mentor-mark.webp";
import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
} from "@/components/ai-elements/prompt-input";
import { creditMeter } from "@/components/credit-meter";
import { MAX_TRACK_STEPS, StepTrack } from "@/components/step-track";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useProjects, useProjectsOverview, type ProjectOverview } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { clearMentorChat, getMentorHistory, type MentorMessage } from "@/lib/mentor.functions";
import { workspaceKey } from "@/lib/project-workspace";
import { cn } from "@/lib/utils";

const STARTERS = [
  "What should I work on next?",
  "Review my requirements and tell me what's weak",
  "Are my test results actually convincing?",
  "Ask me three viva questions about this project",
];

function toUIMessages(rows: MentorMessage[]): UIMessage[] {
  return rows.map((row) => ({
    id: row.id,
    role: row.role,
    parts: [{ type: "text" as const, text: row.content }],
  }));
}

/** An empty chat opens on the project the mentor has read, then what to ask about it. */
function OpenProject({
  name,
  overview,
  onAsk,
}: {
  name: string | undefined;
  overview: ProjectOverview | undefined;
  onAsk: (question: string) => void;
}) {
  const total = overview?.buildTotal ?? 0;
  const done = overview?.buildConfirmed ?? 0;
  return (
    <div className="mentor-open">
      <div>
        <img
          src={mentorMark}
          alt=""
          loading="lazy"
          width={512}
          height={512}
          className="mentor-open__mark"
        />
        <h2>{name ?? "Your project mentor"}</h2>
        <p className="mentor-open__intro">
          I can already see this project&apos;s plan, requirements, tests and results. Ask me
          anything about it.
        </p>
      </div>
      {total ? (
        <div className="mentor-open__plan">
          <div className="mentor-open__plan-text">
            <span>
              {overview?.resumeSection ? (
                <>
                  Next step: <strong>{overview.resumeSection.title}</strong>
                </>
              ) : (
                <strong>Every step is done</strong>
              )}
            </span>
            <span>
              {done} of {total} steps done
            </span>
          </div>
          {total <= MAX_TRACK_STEPS ? <StepTrack done={done} total={total} /> : null}
        </div>
      ) : null}
      <div className="mentor-open__questions">
        {STARTERS.map((starter, index) => (
          <button
            key={starter}
            type="button"
            onClick={() => onAsk(starter)}
            style={{ "--question": index } as CSSProperties}
          >
            {starter}
            <ArrowRight aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  );
}

export function MentorChat({
  projectId,
  threadId,
  className,
}: {
  projectId: string;
  /** The saved conversation this chat reads from and writes to. */
  threadId: string;
  className?: string;
}) {
  const queryClient = useQueryClient();
  const fetchHistory = useServerFn(getMentorHistory);
  const clearChat = useServerFn(clearMentorChat);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [importedIds, setImportedIds] = useState<string[]>([]);
  const [importOpen, setImportOpen] = useState(false);
  const projects = useProjects();
  const overviews = useProjectsOverview();
  const overview = overviews.data?.find((item) => item.project.id === projectId);
  const projectName =
    overview?.project.name ?? projects.data?.find((item) => item.id === projectId)?.name;
  // The open project is always read, so only the others can be added to it.
  const otherProjects = projects.data?.filter((item) => item.id !== projectId);

  const history = useQuery({
    queryKey: ["mentor-history", threadId],
    queryFn: () => fetchHistory({ data: { threadId } }),
    staleTime: 60_000,
  });

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        body: { projectId, threadId, importedProjectIds: importedIds },
        headers: async () => {
          const { data } = await supabase.auth.getSession();
          const token = data.session?.access_token;
          return token ? { Authorization: `Bearer ${token}` } : {};
        },
      }),
    [projectId, threadId, importedIds],
  );

  /** This question's run on the credit meter, and what it was charged. */
  const run = useRef(0);
  const charged = useRef(0);

  const { messages, sendMessage, status, stop, setMessages } = useChat({
    id: threadId,
    transport,
    onData: (part) => {
      if (part.type === "data-credits")
        charged.current = (part.data as { charged: number }).charged;
    },
    onError: (error) => {
      creditMeter.cancel(run.current);
      toast.error(error.message || "The mentor could not answer right now.");
    },
    onFinish: ({ message, isAbort, isError }) => {
      if (isAbort || isError) creditMeter.cancel(run.current);
      else creditMeter.finish(run.current, charged.current);
      void queryClient.invalidateQueries({ queryKey: ["credits"] });
      void queryClient.invalidateQueries({ queryKey: ["mentor-history", threadId] });
      void queryClient.invalidateQueries({ queryKey: ["mentor-threads", projectId] });
      if (message.parts.some((part) => part.type === "tool-applyWorkspaceChanges")) {
        void queryClient.invalidateQueries({ queryKey: workspaceKey(projectId) });
      }
    },
  });

  // Seed the conversation from saved history once it arrives.
  const seeded = useRef<string | null>(null);
  useEffect(() => {
    if (!history.data || seeded.current === threadId) return;
    seeded.current = threadId;
    if (history.data.length) setMessages(toUIMessages(history.data));
  }, [history.data, threadId, setMessages]);

  // Saved messages are on their way: hold the empty state back so it never flashes first.
  const opening =
    messages.length === 0 &&
    (history.isPending || (seeded.current !== threadId && Boolean(history.data?.length)));

  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    if (!busy) textareaRef.current?.focus();
  }, [busy, threadId]);

  const ask = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    charged.current = 0;
    run.current = creditMeter.start("mentor_chat");
    void sendMessage({ text: trimmed });
  };

  const reset = useMutation({
    mutationFn: () => clearChat({ data: { threadId } }),
    onSuccess: () => {
      setMessages([]);
      void queryClient.invalidateQueries({ queryKey: ["mentor-history", threadId] });
      toast.success("Conversation cleared.");
    },
    onError: () => toast.error("We couldn't clear the conversation."),
  });

  return (
    <div className={cn("mentor-chat", className)}>
      {messages.length === 0 ? (
        <div className="mentor-chat__start">
          {opening ? (
            <p className="mentor-chat__status" role="status">
              Opening conversation
            </p>
          ) : (
            <OpenProject name={projectName} overview={overview} onAsk={ask} />
          )}
        </div>
      ) : (
        <Conversation className="min-h-0 flex-1">
          <ConversationContent className="mentor-chat__column gap-6 px-5 py-6">
            {messages.map((message) => (
              <Message key={message.id} from={message.role}>
                <MessageContent className="mentor-chat__message">
                  {message.parts.map((part, index) =>
                    part.type === "text" ? (
                      <MessageResponse key={index}>{part.text}</MessageResponse>
                    ) : null,
                  )}
                </MessageContent>
              </Message>
            ))}

            {status === "submitted" ? (
              <p className="mentor-chat__status" role="status">
                <img src={mentorMark} alt="" width={512} height={512} />
                Thinking it through
                <span className="mentor-chat__dots" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
              </p>
            ) : null}
          </ConversationContent>
          <ConversationScrollButton />
        </Conversation>
      )}

      <div className="mentor-composer">
        <div className="mentor-chat__column">
          <div className="mentor-composer__reading">
            <span>Reading</span>
            <span className="mentor-composer__project">
              <span title={projectName}>{projectName ?? "This project"}</span>
            </span>

            {importedIds.map((id) => {
              const project = (projects.data ?? []).find((item) => item.id === id);
              return (
                <span key={id} className="mentor-composer__project">
                  <span>{project?.name ?? "Project"}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${project?.name ?? "project"}`}
                    onClick={() => setImportedIds((current) => current.filter((x) => x !== id))}
                  >
                    <X aria-hidden="true" />
                  </button>
                </span>
              );
            })}

            <Dialog open={importOpen} onOpenChange={setImportOpen}>
              <DialogTrigger asChild>
                <button type="button" className="mentor-composer__tool">
                  <FolderInput aria-hidden="true" />
                  Import project
                </button>
              </DialogTrigger>
              <DialogContent className="mentor-screen bg-card">
                <DialogHeader>
                  <DialogTitle>Import a project</DialogTitle>
                  <DialogDescription>
                    Pick up to 3 projects you&apos;ve worked on. The mentor will read their plan,
                    requirements, tests and results so you can ask questions about them.
                  </DialogDescription>
                </DialogHeader>
                <ScrollArea className="max-h-80 pr-2">
                  <div className="space-y-2">
                    {(otherProjects ?? []).map((project) => {
                      const selected = importedIds.includes(project.id);
                      const full = importedIds.length >= 3 && !selected;
                      return (
                        <button
                          key={project.id}
                          type="button"
                          disabled={full}
                          onClick={() =>
                            setImportedIds((current) =>
                              selected
                                ? current.filter((id) => id !== project.id)
                                : [...current, project.id],
                            )
                          }
                          className={cn(
                            "flex w-full items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2 text-left text-sm transition-colors hover:border-[#a8c7fa] hover:bg-[#f3f7fe]",
                            selected && "border-primary bg-accent",
                            full && "opacity-50",
                          )}
                        >
                          <span className="min-w-0">
                            <span className="block truncate font-medium">{project.name}</span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {project.domain} · {project.current_stage}
                            </span>
                          </span>
                          {selected ? <Check className="h-4 w-4 shrink-0 text-primary" /> : null}
                        </button>
                      );
                    })}
                    {otherProjects && otherProjects.length === 0 ? (
                      <p className="py-6 text-center text-sm text-muted-foreground">
                        You don&apos;t have any other projects yet.
                      </p>
                    ) : null}
                  </div>
                </ScrollArea>
              </DialogContent>
            </Dialog>

            {messages.length > 0 ? (
              <button
                type="button"
                onClick={() => reset.mutate()}
                disabled={reset.isPending || busy}
                className="mentor-composer__tool mentor-composer__tool--quiet"
              >
                <Eraser aria-hidden="true" />
                Clear conversation
              </button>
            ) : null}
          </div>

          <PromptInput
            onSubmit={(message, event) => {
              event.preventDefault();
              const text = message.text ?? "";
              if (!text.trim()) return;
              ask(text);
              event.currentTarget.reset();
            }}
          >
            <PromptInputTextarea
              ref={textareaRef}
              autoFocus
              rows={1}
              className="max-h-48 min-h-[52px] px-4 py-3.5"
              aria-label="Ask your mentor about this project"
              placeholder="Ask about this project"
            />
            <PromptInputFooter className="justify-between">
              <span className="mentor-composer__keys">
                <kbd>Enter</kbd> to send, <kbd>Shift</kbd> <kbd>Enter</kbd> for a new line
              </span>
              <PromptInputSubmit
                status={status}
                onStop={stop}
                className="mentor-composer__send ml-auto hover:translate-y-0"
              />
            </PromptInputFooter>
          </PromptInput>
        </div>
      </div>
    </div>
  );
}
