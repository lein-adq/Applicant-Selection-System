import { Suspense } from "react";
import { ApplicantView } from "./applicant-view";

export default function ApplicantPage({ params }: PageProps<"/applicants/[id]">) {
  return (
    <Suspense fallback={null}>
      <ApplicantView params={params} />
    </Suspense>
  );
}
