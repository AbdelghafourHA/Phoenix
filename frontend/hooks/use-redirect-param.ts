import { useEffect, useState } from "react";
import { getSafeRedirect } from "@/lib/redirect";

// The ?redirect= value of the current URL (read in the browser only, so it
// never breaks the server render). null when there is none or it is unsafe.
export function useRedirectParam(): string | null {
  const [redirect, setRedirect] = useState<string | null>(null);

  useEffect(() => {
    setRedirect(
      getSafeRedirect(
        new URLSearchParams(window.location.search).get("redirect")
      )
    );
  }, []);

  return redirect;
}
