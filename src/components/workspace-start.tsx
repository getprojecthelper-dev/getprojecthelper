import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";

import { useIsAdmin } from "@/hooks/use-is-admin";
import { usePremadeAvailability } from "@/hooks/use-site-availability";
import { canOpenPremade } from "@/lib/site-availability";
import { STARTER_TOPICS, TOPIC_FIELDS, type StarterTopic } from "@/lib/starter-topics";

/** Matches the limit of the idea box in project setup, which receives this text. */
const IDEA_MAX = 600;

/** Starts a project from the home page: the idea typed here opens already filled in. */
export function StartProject({ first }: { first: boolean }) {
  const navigate = useNavigate();
  const [idea, setIdea] = useState("");
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const availability = usePremadeAvailability();
  const { isAdmin } = useIsAdmin();
  const buyOpen = canOpenPremade(availability.data === true, isAdmin);
  const Heading = first ? "h1" : "h2";

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = idea.trim();
    if (!text) {
      boxRef.current?.focus();
      return;
    }
    void navigate({ to: "/new-project", search: { idea: text } });
  };

  return (
    <section className={`workspace-start ${first ? "is-first" : ""}`}>
      <form onSubmit={submit}>
        <Heading>
          <label htmlFor="start-idea">
            {first ? "What do you want to build?" : "Start another project"}
          </label>
        </Heading>
        <div className="workspace-start__line">
          <textarea
            id="start-idea"
            ref={boxRef}
            value={idea}
            maxLength={IDEA_MAX}
            rows={1}
            placeholder="An app that…"
            onChange={(event) => setIdea(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                submit(event);
              }
            }}
          />
          <button type="submit" className="workspace-home__action">
            Continue
          </button>
        </div>
      </form>
      <p className="workspace-start__ways">
        No idea yet?{" "}
        <Link to="/new-project" search={{ start: "suggest" }}>
          Get suggestions
        </Link>{" "}
        or{" "}
        <Link to="/new-project" search={{ start: "job" }}>
          start from a job description
        </Link>
        .{" "}
        {buyOpen ? (
          <>
            You can also <Link to="/premade">buy a ready-made project</Link>.
          </>
        ) : (
          "Ready-made projects aren’t open yet."
        )}
      </p>
    </section>
  );
}

/** Topics to start from. Picking one skips straight to finding research for it. */
export function TopicList() {
  const [field, setField] = useState<StarterTopic["domain"] | "all">("all");
  const topics = STARTER_TOPICS.filter((topic) => field === "all" || topic.domain === field);

  return (
    <section className="workspace-topics" aria-labelledby="topics-title">
      <div className="workspace-topics__head">
        <h2 id="topics-title">Or take a topic from the list</h2>
        <div role="group" aria-label="Filter topics by field">
          {[{ value: "all" as const, label: "All" }, ...TOPIC_FIELDS].map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={field === option.value}
              onClick={() => setField(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
      <ul>
        {topics.map((topic) => (
          <li key={topic.title}>
            <Link to="/new-project" search={{ pick: JSON.stringify(topic) }}>
              <span className="workspace-topics__title">{topic.title}</span>
              <span className="workspace-topics__summary">{topic.summary}</span>
              <span className="workspace-topics__meta">
                <span>{topic.level}</span>
                <span>{topic.stack}</span>
              </span>
              <ArrowRight aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
