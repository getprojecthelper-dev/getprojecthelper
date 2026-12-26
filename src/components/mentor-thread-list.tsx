/**
 * Saved AI Mentor conversations for a project: start a new chat or reopen
 * an older one. Each conversation has its own URL.
 */

import "@/components/mentor.css";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import {
  createMentorThread,
  deleteMentorThread,
  listMentorThreads,
  type MentorThread,
} from "@/lib/mentor.functions";
import { cn } from "@/lib/utils";

export const mentorThreadsKey = (projectId: string) => ["mentor-threads", projectId] as const;

export function useMentorThreads(projectId: string) {
  const list = useServerFn(listMentorThreads);
  return useQuery({
    queryKey: mentorThreadsKey(projectId),
    queryFn: (): Promise<MentorThread[]> => list({ data: { projectId } }),
  });
}

export function MentorThreadList({
  projectId,
  strip = false,
  className,
}: {
  projectId: string;
  /** Lay the conversations out in one sideways-scrolling row, for phones. */
  strip?: boolean;
  className?: string;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const threads = useMentorThreads(projectId);
  const create = useServerFn(createMentorThread);
  const remove = useServerFn(deleteMentorThread);

  const params = useParams({ strict: false }) as { threadId?: string };
  const activeId = params.threadId;

  const newChat = useMutation({
    mutationFn: () => create({ data: { projectId } }),
    onSuccess: async (thread) => {
      await queryClient.invalidateQueries({ queryKey: mentorThreadsKey(projectId) });
      void navigate({
        to: "/projects/$projectId/mentor/$threadId",
        params: { projectId, threadId: thread.id },
      });
    },
    onError: () => toast.error("We couldn't start a new conversation."),
  });

  const drop = useMutation({
    mutationFn: (threadId: string) => remove({ data: { threadId } }),
    onSuccess: async (_result, threadId) => {
      await queryClient.invalidateQueries({ queryKey: mentorThreadsKey(projectId) });
      toast.success("Conversation deleted.");
      if (threadId === activeId) {
        void navigate({ to: "/projects/$projectId/mentor", params: { projectId } });
      }
    },
    onError: () => toast.error("We couldn't delete that conversation."),
  });

  return (
    <aside
      aria-label="Conversations"
      className={cn("mentor-threads", strip && "mentor-threads--strip", className)}
    >
      <button
        type="button"
        className="mentor-threads__new"
        onClick={() => newChat.mutate()}
        disabled={newChat.isPending}
      >
        <Plus aria-hidden="true" />
        New chat
      </button>

      <p className="mentor-threads__label">Conversations</p>

      <div className="mentor-threads__list">
        {(threads.data ?? []).map((thread) => (
          <div
            key={thread.id}
            className={cn("mentor-thread", thread.id === activeId && "is-active")}
          >
            <Link
              to="/projects/$projectId/mentor/$threadId"
              params={{ projectId, threadId: thread.id }}
              title={thread.title}
              aria-current={thread.id === activeId ? "page" : undefined}
            >
              {thread.title}
            </Link>
            <button
              type="button"
              aria-label={`Delete ${thread.title}`}
              onClick={() => drop.mutate(thread.id)}
            >
              <Trash2 aria-hidden="true" />
            </button>
          </div>
        ))}

        {threads.data && threads.data.length === 0 ? (
          <p className="mentor-threads__empty">No saved conversations yet</p>
        ) : null}
      </div>
    </aside>
  );
}
