import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import "@/components/header-idea-search.css";
import { TurnstileWidget } from "@/components/turnstile-widget";
import { suggestIdeasForSearch, type IdeaSuggestion } from "@/lib/idea-search.functions";

const DEBOUNCE_MS = 650;

/** Header search: as the visitor types, AI suggests project ideas they can start. */
export function HeaderIdeaSearch({ signedIn }: { signedIn: boolean }) {
  const suggest = useServerFn(suggestIdeasForSearch);
  const navigate = useNavigate();
  const listId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [ideas, setIdeas] = useState<IdeaSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [active, setActive] = useState(-1);
  const requestId = useRef(0);
  const shown = useRef<string[]>([]);
  // The search is open to everyone, so the server asks for a human check
  // before its first AI call. The check only loads once it is asked for.
  const [needsCheck, setNeedsCheck] = useState(false);
  const [checkReset, setCheckReset] = useState(0);
  const [checkTick, setCheckTick] = useState(0);
  const checkToken = useRef<string | null>(null);
  const failedChecks = useRef(0);

  useEffect(() => {
    const q = query.trim();
    const id = ++requestId.current;
    setActive(-1);
    if (q.length < 3) {
      setIdeas([]);
      setNotice("");
      setLoading(false);
      return;
    }
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const token = checkToken.current;
        checkToken.current = null;
        const result = await suggest({
          data: { query: q, exclude: shown.current, ...(token ? { token } : {}) },
        });
        if (result.needsCheck) {
          // A token that was sent and refused is spent, so ask for a new one.
          if (token) {
            failedChecks.current += 1;
            if (failedChecks.current < 3) setCheckReset((n) => n + 1);
          }
          setNeedsCheck(true);
          if (id !== requestId.current) return;
          setIdeas([]);
          setNotice(
            failedChecks.current >= 3
              ? "We couldn't confirm you're human. Please reload the page and try again."
              : "Checking you're human…",
          );
          return;
        }
        failedChecks.current = 0;
        setNeedsCheck(false);
        if (id !== requestId.current) return;
        shown.current = [...new Set([...shown.current, ...result.ideas.map((idea) => idea.title)])].slice(-200);
        setIdeas(result.ideas);
        setNotice(
          result.limited
            ? "You've searched a lot just now. Try again in a few minutes."
            : result.ideas.length
              ? ""
              : "Sorry, we couldn't find ideas for that. Try different words.",
        );
      } catch {
        if (id === requestId.current) {
          setIdeas([]);
          setNotice("Sorry, we couldn't search ideas right now. Please try again.");
        }
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      ++requestId.current;
    };
  }, [query, suggest, checkTick]);

  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);

  // A picked idea is already a concrete project, so it goes straight to the
  // research step of project setup instead of asking for an idea again.
  const choose = (idea: IdeaSuggestion) => {
    setOpen(false);
    const pick = JSON.stringify({
      title: idea.title,
      summary: idea.summary,
      stack: idea.stack,
      level: idea.level,
      domain: idea.domain,
    });
    if (signedIn) void navigate({ to: "/new-project", search: { pick } });
    else {
      try {
        window.sessionStorage.setItem("gph:pending-pick", pick);
      } catch {
        /* storage unavailable */
      }
      void navigate({ to: "/auth", search: { mode: "signup" } });
    }
  };

  const showPanel = open && query.trim().length >= 3;

  return (
    <div className="idea-search" ref={boxRef}>
      <Search className="idea-search__icon" aria-hidden="true" />
      <input
        type="search"
        className="idea-search__input"
        placeholder="Search project ideas…"
        aria-label="Search project ideas"
        role="combobox"
        aria-expanded={showPanel}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        value={query}
        maxLength={80}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
          else if (e.key === "ArrowDown" && ideas.length) {
            e.preventDefault();
            setOpen(true);
            setActive((a) => (a + 1) % ideas.length);
          } else if (e.key === "ArrowUp" && ideas.length) {
            e.preventDefault();
            setActive((a) => (a <= 0 ? ideas.length - 1 : a - 1));
          } else if (e.key === "Enter" && active >= 0 && ideas[active]) {
            e.preventDefault();
            choose(ideas[active]);
          }
        }}
      />
      {query ? (
        <button
          type="button"
          className="idea-search__clear"
          aria-label="Clear search"
          onClick={() => {
            setQuery("");
            setIdeas([]);
          }}
        >
          <X aria-hidden="true" />
        </button>
      ) : null}

      {showPanel ? (
        <div className="idea-search__panel">
          <ul id={listId} role="listbox" aria-label="Suggested project ideas">
            {loading && !ideas.length
              ? [0, 1, 2].map((i) => (
                  <li key={i} className="idea-search__skeleton" aria-hidden="true" />
                ))
              : ideas.map((idea, i) => (
                  <li
                    key={idea.title}
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={active === i}
                    className={`idea-search__item${active === i ? " is-active" : ""}`}
                    onPointerEnter={() => setActive(i)}
                    onClick={() => choose(idea)}
                  >
                    <span className="idea-search__title">
                      {idea.title}
                      <span
                        className={`idea-search__level idea-search__level--${idea.level.toLowerCase()}`}
                      >
                        {idea.level}
                      </span>
                    </span>
                    <span className="idea-search__summary">{idea.summary}</span>
                    <span className="idea-search__stack">{idea.stack}</span>
                  </li>
                ))}
          </ul>
          {notice ? <p className="idea-search__notice">{notice}</p> : null}
          {needsCheck ? (
            <TurnstileWidget
              action="search"
              quiet
              resetKey={checkReset}
              onToken={(token) => {
                checkToken.current = token;
                if (token) setCheckTick((n) => n + 1);
              }}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
