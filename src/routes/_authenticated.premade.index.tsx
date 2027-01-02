import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, Search, X } from "lucide-react";
import { useState } from "react";

import { StoreCarousel } from "@/components/store-carousel";
import { StoreThumb } from "@/components/store-art";
import { useIsAdmin } from "@/hooks/use-is-admin";
import {
  categoryLabel,
  featuredListings,
  searchListings,
  STORE_CATEGORIES,
  techList,
  type StoreCategory,
} from "@/lib/premade-filter";
import { listLiveListings, type PremadeListing } from "@/lib/premade-listings.functions";
import { listProjectPurchases } from "@/lib/premade.functions";

type StoreSearch = { q?: string; category?: StoreCategory };

export const Route = createFileRoute("/_authenticated/premade/")({
  // Kept in the address so Back from a project returns to the same results.
  validateSearch: (search: Record<string, unknown>): StoreSearch => {
    const q = ["string", "number"].includes(typeof search["q"])
      ? String(search["q"]).slice(0, 80)
      : "";
    const category = STORE_CATEGORIES.find((c) => c.value === search["category"])?.value;
    return { ...(q ? { q } : {}), ...(category ? { category } : {}) };
  },
  head: () => ({
    meta: [
      { title: "Buy Student Projects — GetProjectHelper" },
      {
        name: "description",
        content: "Explore guided student projects available as one-time purchases.",
      },
      { property: "og:title", content: "Buy Student Projects — GetProjectHelper" },
      {
        property: "og:description",
        content: "Explore guided student projects available as one-time purchases.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: PremadePage,
});

const rupees = (minor: number) => `₹${(minor / 100).toLocaleString("en-IN")}`;

type EntryProps = { entry: PremadeListing; projectId: string | null | undefined };

/** An owned project opens the student's copy; any other opens its details. */
const entryLink = ({ entry, projectId }: EntryProps) =>
  ({
    to: projectId ? "/projects/$projectId" : "/premade/$projectId",
    params: { projectId: projectId ?? entry.id },
  }) as const;

function FeaturedProject(props: EntryProps) {
  const { entry, projectId } = props;
  return (
    <article className={`store-featured is-${entry.domain}`}>
      <div className="store-featured__text">
        <p className="store-featured__category">{categoryLabel(entry.domain)}</p>
        <h3>{entry.title}</h3>
        <p className="store-featured__detail">{entry.description}</p>
        <div className="store-featured__buy">
          <span className="store-price">{rupees(entry.priceMinor)}</span>
          <Link {...entryLink(props)} className="store-button">
            {projectId ? "Open project" : "View project"} <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      </div>
      <StoreThumb domain={entry.domain} imageUrl={entry.imageUrl} />
    </article>
  );
}

function ProjectCard(props: EntryProps) {
  const { entry, projectId } = props;
  const tools = techList(entry.techStack);
  return (
    <li>
      <Link {...entryLink(props)} className="store-card">
        <span className="store-card__picture">
          <StoreThumb domain={entry.domain} imageUrl={entry.imageUrl} />
          {projectId ? (
            <span className="store-badge is-owned">
              <CheckCircle2 aria-hidden="true" /> Owned
            </span>
          ) : !entry.isAvailable ? (
            <span className="store-badge">Not available</span>
          ) : null}
        </span>
        <span className="store-card__text">
          <span className="store-card__category">{categoryLabel(entry.domain)}</span>
          <span className="store-card__title">{entry.title}</span>
          <span className="store-card__detail">{entry.description}</span>
          <span className="store-card__tools">
            {tools.slice(0, 3).map((tool) => (
              <span key={tool}>{tool}</span>
            ))}
            {tools.length > 3 ? <span>+{tools.length - 3} more</span> : null}
          </span>
          <span className="store-card__foot">
            <span className="store-price">{rupees(entry.priceMinor)}</span>
            <span className="store-card__action">
              {projectId ? "Open project" : "View project"} <ArrowRight aria-hidden="true" />
            </span>
          </span>
        </span>
      </Link>
    </li>
  );
}

/** Nothing for sale yet: show what is coming and a way to start today. */
function EmptyStore() {
  const { isAdmin } = useIsAdmin();
  return (
    <section className="store-empty">
      <div className="store-empty__art" aria-hidden="true">
        {STORE_CATEGORIES.map(({ value }) => (
          <StoreThumb key={value} domain={value} imageUrl={null} />
        ))}
      </div>
      <h2>No projects are for sale yet</h2>
      <p>
        {isAdmin
          ? "Add a project with a title, picture and price, then make it live. It will appear here."
          : "Ready-made projects will appear here soon. You can build your own right now."}
      </p>
      {isAdmin ? (
        <Link to="/getuseradmin" search={{ tab: "premade" }} className="store-button">
          List a project <ArrowRight aria-hidden="true" />
        </Link>
      ) : (
        <Link to="/new-project" className="store-button">
          Build your own <ArrowRight aria-hidden="true" />
        </Link>
      )}
    </section>
  );
}

function PremadePage() {
  const { q = "", category } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [query, setQuery] = useState(q);
  const {
    data: listings = [],
    isPending,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["premade-listings"],
    queryFn: () => listLiveListings(),
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });
  const { data: purchases = [] } = useQuery({
    queryKey: ["project-purchases"],
    queryFn: () => listProjectPurchases(),
  });
  const owned = new Map(
    purchases.map((purchase) => [purchase.catalog_project_id, purchase.project_id]),
  );

  const show = (next: { q: string; category: StoreCategory | undefined }) => {
    setQuery(next.q);
    void navigate({
      search: {
        ...(next.q ? { q: next.q } : {}),
        ...(next.category ? { category: next.category } : {}),
      },
      replace: true,
      resetScroll: false,
    });
  };

  const found = searchListings(listings, query);
  const shown = category ? found.filter((entry) => entry.domain === category) : found;
  const filtering = Boolean(query.trim() || category);
  const featured = featuredListings(listings);
  const filters = [
    { value: undefined, label: "All projects", count: found.length },
    ...STORE_CATEGORIES.map(({ value, label }) => ({
      value,
      label,
      count: found.filter((entry) => entry.domain === value).length,
    })),
  ];

  return (
    <main className="project-store">
      <header className="project-store__header">
        <h1>Buy projects</h1>
        <p>Pay once, then build, document and prepare your viva in your workspace.</p>
      </header>

      {isPending ? (
        <div className="store-grid" role="status" aria-label="Loading projects">
          {[0, 1, 2].map((item) => (
            <span key={item} className="store-card is-loading" />
          ))}
        </div>
      ) : isError && !listings.length ? (
        <div className="store-message" role="alert">
          <p>The projects couldn’t be loaded.</p>
          <button type="button" className="store-button" onClick={() => void refetch()}>
            Try again
          </button>
        </div>
      ) : !listings.length ? (
        <EmptyStore />
      ) : (
        <>
          {!filtering && featured.length ? (
            <StoreCarousel label="Featured projects">
              {featured.map((entry) => (
                <FeaturedProject key={entry.id} entry={entry} projectId={owned.get(entry.id)} />
              ))}
            </StoreCarousel>
          ) : null}

          <section aria-label="All projects" className="project-store__browse">
            <div className="store-tools">
              <div className="store-search">
                <Search aria-hidden="true" />
                <input
                  type="search"
                  value={query}
                  maxLength={80}
                  aria-label="Search projects"
                  placeholder="Search projects or tools"
                  onChange={(event) => show({ q: event.target.value, category })}
                />
                {query ? (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => show({ q: "", category })}
                  >
                    <X aria-hidden="true" />
                  </button>
                ) : null}
              </div>
              <div className="store-filters" role="group" aria-label="Filter by category">
                {filters.map(({ value, label, count }) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={category === value}
                    onClick={() => show({ q: query, category: value })}
                  >
                    {label} <span>{count}</span>
                  </button>
                ))}
              </div>
            </div>
            <p className="store-count" role="status">
              {shown.length === 1 ? "1 project" : `${shown.length} projects`}
            </p>
            {shown.length ? (
              <ul className="store-grid">
                {shown.map((entry) => (
                  <ProjectCard key={entry.id} entry={entry} projectId={owned.get(entry.id)} />
                ))}
              </ul>
            ) : (
              <div className="store-message">
                <p>No projects match. Try another word or category.</p>
                <button
                  type="button"
                  className="store-button"
                  onClick={() => show({ q: "", category: undefined })}
                >
                  Show all projects
                </button>
              </div>
            )}
          </section>
        </>
      )}

      <footer className="project-store__terms">
        <p>
          <strong>Personal and academic use only.</strong> These guided projects are for your own
          learning, coursework or portfolio. They may not be resold, repackaged, or used to run a
          business or commercial service.
        </p>
        <p>
          Prices are billed in INR. Building with AI after purchase uses your normal AI credits.
        </p>
      </footer>
    </main>
  );
}
