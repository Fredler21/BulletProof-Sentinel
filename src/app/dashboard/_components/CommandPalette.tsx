"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/app/dashboard/_components/Icon";
import type { NavGroup } from "@/app/dashboard/_nav";
import type { AlertItem } from "@/lib/types";
import {
  alertCommands,
  ipCommands,
  matchCommands,
  pageCommands,
  type Command,
} from "@/lib/palette";

const GROUP_ORDER: Command["group"][] = ["Actions", "Pages", "Alerts"];

function Option({
  command,
  active,
  index,
  onPick,
  onHover,
}: {
  command: Command;
  active: boolean;
  index: number;
  onPick: (c: Command) => void;
  onHover: (i: number) => void;
}): React.ReactElement {
  return (
    <div
      id={"palette-opt-" + index}
      role="option"
      aria-selected={active}
      onMouseMove={() => onHover(index)}
      onClick={() => onPick(command)}
      className={
        "flex cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2 text-sm " +
        (active ? "bg-sentinel-panelHover text-sentinel-fg" : "text-sentinel-muted")
      }
    >
      <span className="truncate">{command.label}</span>
      {command.hint ? (
        <span className="shrink-0 text-xs capitalize text-sentinel-faint">{command.hint}</span>
      ) : null}
    </div>
  );
}

export function CommandPalette({
  groups,
  canBlock,
}: {
  groups: NavGroup[];
  canBlock: boolean;
}): React.ReactElement {
  const router = useRouter();
  const [open, setOpen] = useState<boolean>(false);
  const [query, setQuery] = useState<string>("");
  const [active, setActive] = useState<number>(0);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const close = useCallback((): void => {
    setOpen(false);
    triggerRef.current?.focus();
  }, []);

  // Ctrl K opens the palette, and closes it again through close() so focus
  // goes back to the trigger.
  useEffect(() => {
    function onKey(e: KeyboardEvent): void {
      if (e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        if (open) close();
        else setOpen(true);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  // Reset and fetch the newest alerts once per open.
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActive(0);
    inputRef.current?.focus();
    let cancelled = false;
    fetch("/api/alerts", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { alerts: [] }))
      .then((d: { alerts?: AlertItem[] }) => {
        if (!cancelled) setAlerts((d.alerts ?? []).slice(0, 10));
      })
      .catch(() => {
        if (!cancelled) setAlerts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const pages = useMemo(() => pageCommands(groups), [groups]);
  const alertCmds = useMemo(() => alertCommands(alerts), [alerts]);

  const results = useMemo<Command[]>(() => {
    const matched = [
      ...ipCommands(query, canBlock),
      ...matchCommands(query, [...pages, ...alertCmds]),
    ];
    return GROUP_ORDER.flatMap((g) => matched.filter((c) => c.group === g));
  }, [query, canBlock, pages, alertCmds]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  // Keep the active option in view while the arrow keys walk the list.
  useEffect(() => {
    if (!open) return;
    document.getElementById("palette-opt-" + active)?.scrollIntoView({ block: "nearest" });
  }, [open, active, results]);

  function pick(c: Command): void {
    setOpen(false);
    router.push(c.href);
  }

  function onInputKey(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (results.length > 0) setActive((i) => (i + 1) % results.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (results.length > 0) setActive((i) => (i - 1 + results.length) % results.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const c = results[active];
      if (c) pick(c);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Tab") {
      // The input is the dialog's only control: keep focus inside the modal.
      e.preventDefault();
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label="Search the console"
        className="input relative flex h-9 w-full items-center pl-9 pr-16 text-left text-sentinel-faint"
      >
        <Icon
          name="search"
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sentinel-faint"
        />
        <span className="truncate">Search, jump or ask...</span>
        <kbd className="kbd pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 sm:inline-flex">
          Ctrl K
        </kbd>
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-[12vh]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
            className="w-full max-w-xl overflow-hidden rounded-lg border border-sentinel-border bg-sentinel-panel shadow-raised"
          >
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onInputKey}
              role="combobox"
              aria-expanded={results.length > 0}
              aria-controls="palette-list"
              aria-activedescendant={results.length > 0 ? "palette-opt-" + active : undefined}
              aria-autocomplete="list"
              aria-label="Search pages, addresses and alerts"
              placeholder="Type a page, an IP address or an alert"
              autoComplete="off"
              spellCheck={false}
              className="h-12 w-full border-b border-sentinel-border bg-transparent px-4 text-sm text-sentinel-fg outline-none placeholder:text-sentinel-faint"
            />
            <div id="palette-list" role="listbox" aria-label="Results" className="max-h-80 overflow-y-auto p-2">
              {results.length === 0 ? (
                <div className="px-3 py-6 text-center text-sm text-sentinel-faint">No matches</div>
              ) : (
                results.map((c, i) => (
                  <div key={c.id}>
                    {i === 0 || results[i - 1].group !== c.group ? (
                      <div
                        role="presentation"
                        className="px-3 pb-1 pt-2 text-xs font-medium uppercase tracking-wide text-sentinel-faint"
                      >
                        {c.group}
                      </div>
                    ) : null}
                    <Option command={c} active={i === active} index={i} onPick={pick} onHover={setActive} />
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
