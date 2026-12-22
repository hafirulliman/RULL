import { isRouteErrorResponse, useRouteError } from "react-router";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/EmptyState";

export function RouteError() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : "Something went wrong while showing this page.";
  if (import.meta.env.DEV) console.error(error);
  return (
    <div className="mx-auto max-w-md space-y-4 p-6 pt-24">
      <ErrorState message={message} />
      <Button variant="secondary" onClick={() => window.location.assign("/")}>
        Reload RULL
      </Button>
    </div>
  );
}
