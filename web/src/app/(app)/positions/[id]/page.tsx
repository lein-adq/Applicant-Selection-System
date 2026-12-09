import { Suspense } from "react";
import { PositionView } from "./position-view";

export default function PositionPage({ params }: PageProps<"/positions/[id]">) {
  return (
    <Suspense fallback={null}>
      <PositionView params={params} />
    </Suspense>
  );
}
