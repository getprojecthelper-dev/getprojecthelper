import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";

import { VivaPractice } from "@/components/viva-practice";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspace } from "@/lib/use-workspace";
import { buildVivaQuestions, type VivaStep } from "@/lib/viva";

export const Route = createFileRoute("/_authenticated/projects/$projectId/review")({
  head: () => ({
    meta: [
      { title: "Viva — GetProjectHelper" },
      {
        name: "description",
        content: "Rehearse the questions an examiner could ask about your project.",
      },
      { property: "og:title", content: "Viva — GetProjectHelper" },
      {
        property: "og:description",
        content: "Rehearse the questions an examiner could ask about your project.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ReviewPage,
});

function useVivaSteps(projectId: string) {
  return useQuery({
    queryKey: ["viva-steps", projectId],
    queryFn: async (): Promise<VivaStep[]> => {
      const { data, error } = await supabase
        .from("build_sections")
        .select("id,title,kind,status,question,objective,business_connection,insights")
        .eq("project_id", projectId)
        .order("position");
      if (error) {
        console.error("viva steps failed", error);
        throw new Error("We couldn't load your build steps.");
      }
      return data ?? [];
    },
  });
}

function ReviewPage() {
  const { projectId, data } = useWorkspace();
  const steps = useVivaSteps(projectId);
  const questions = useMemo(
    () => (data && steps.data ? buildVivaQuestions({ ...data, steps: steps.data }) : null),
    [data, steps.data],
  );

  if (!data || !questions) {
    return (
      <div className="mentor-screen viva">
        <div className="viva__inner">
          {steps.isError ? (
            <p className="viva__problem" role="alert">
              Your build steps couldn’t be loaded.
              <button type="button" onClick={() => void steps.refetch()}>
                Try again
              </button>
            </p>
          ) : (
            <p className="viva__problem" role="status">
              Preparing your questions
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <VivaPractice
      key={projectId}
      projectId={projectId}
      projectName={data.project.name}
      questions={questions}
    />
  );
}
