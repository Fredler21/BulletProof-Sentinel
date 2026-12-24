"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "firebase/auth";
import { firebaseAuth } from "@/lib/firebase/client";
import { Icon } from "@/app/dashboard/_components/Icon";

export function LogoutButton({
  variant = "default",
}: {
  variant?: "default" | "band";
}): React.ReactElement {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function onClick(): Promise<void> {
    setBusy(true);
    try {
      // Revoke on the server first (needs the cookie), then clear the client.
      await fetch("/api/auth/session", { method: "DELETE" });
      await signOut(firebaseAuth).catch(() => undefined);
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }
  const onBand = variant === "band";
  return (
    <button
      onClick={onClick}
      disabled={busy}
      aria-label="Sign out"
      title="Sign out"
      className={onBand ? "btn-band" : "btn-ghost text-[12px]"}
    >
      <Icon name="logout" className="h-3.5 w-3.5" />
      <span className={onBand ? "hidden sm:inline" : undefined}>
        {busy ? "Signing out…" : "Sign out"}
      </span>
    </button>
  );
}
