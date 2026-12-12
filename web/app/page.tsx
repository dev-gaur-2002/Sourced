"use client";

import { upload } from "@vercel/blob/client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api, authHeaders, supabase } from "./supabase";

type Status = "queued" | "processing" | "ready" | "ready_with_warnings" | "failed";
type Doc = {
  id: string;
  name: string;
  version: number;
  uploadedAt: string;
  pageCount: number | null;
  status: Status;
  progress: number;
  error: string | null;
  warnings: string[];
};
type Upload = { key: string; name: string; state: "uploading" | "added" | "rejected"; message?: string };

const MAX_BYTES = 50 * 1024 * 1024; // the API enforces this too; checking here avoids uploading 200 MB just to be told no

export default function Library() {
  const router = useRouter();
  const [user, setUser] = useState<{ id: string; email: string }>();
  const [docs, setDocs] = useState<Doc[]>();
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [query, setQuery] = useState("");
  const [dragging, setDragging] = useState(false);
  const [offline, setOffline] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api("/api/documents");
      if (res.status === 401) return router.replace("/login");
      if (!res.ok) throw new Error();
      setDocs(await res.json());
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, [router]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) return router.replace("/login");
      setUser({ id: session.user.id, email: session.user.email ?? "" });
      load();
    });
  }, [load, router]);

  // Poll while anything is still being processed.
  const busy = docs?.some((d) => d.status === "queued" || d.status === "processing");
  useEffect(() => {
    if (!busy) return;
    const t = setTimeout(load, 2000);
    return () => clearTimeout(t);
  }, [busy, docs, load]);

  function uploadFiles(files: File[]) {
    if (!files.length || !user) return;
    const batch = files.map((file, i) => ({ key: `${Date.now()}-${i}`, file }));
    const update = (key: string, patch: Partial<Upload>) =>
      setUploads((all) => all.map((u) => (u.key === key ? { ...u, ...patch } : u)));

    setUploads(
      batch.map(({ key, file }) =>
        file.size > MAX_BYTES
          ? { key, name: file.name, state: "rejected", message: "This file is larger than 50 MB." }
          : { key, name: file.name, state: "uploading" },
      ),
    );
    // One upload per file, in parallel: a rejected file never blocks the others. Each file goes straight
    // to private storage, then the API checks it and adds it to the library (or deletes it).
    for (const { key, file } of batch) {
      if (file.size > MAX_BYTES) continue;
      authHeaders()
        .then((headers) =>
          upload(`files/${user.id}/${crypto.randomUUID()}`, file, { access: "private", handleUploadUrl: "/api/uploads", headers }),
        )
        .then((blob) =>
          api("/api/documents", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ pathname: blob.pathname, name: file.name }),
          }),
        )
        .then(async (res) => {
          if (res.status === 401) return router.replace("/login");
          const data = await res.json().catch(() => ({}));
          update(key, res.ok ? { state: "added" } : { state: "rejected", message: data.error ?? "Upload failed. Try again." });
          if (res.ok) load();
        })
        .catch(() => update(key, { state: "rejected", message: "Upload failed. Check your connection and try again." }));
    }
  }

  async function retry(id: string) {
    await api(`/api/documents/${id}/retry`, { method: "POST" });
    load();
  }

  async function logout() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  if (!user) return offline ? <Offline /> : null;

  const shown = docs?.filter((d) => d.name.toLowerCase().includes(query.trim().toLowerCase())) ?? [];

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold tracking-tight">Sourced</h1>
        <div className="flex items-center gap-4 text-sm">
          <span className="text-stone-600">{user.email}</span>
          <button onClick={logout} className="font-medium underline underline-offset-2 hover:text-stone-600">
            Log out
          </button>
        </div>
      </header>

      {offline && <Offline />}

      <label
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          uploadFiles([...e.dataTransfer.files]);
        }}
        className={`mt-8 flex cursor-pointer flex-col items-center rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors focus-within:ring-2 focus-within:ring-stone-900 ${
          dragging ? "border-stone-900 bg-stone-100" : "border-stone-300 bg-white hover:border-stone-500"
        }`}
      >
        <input
          type="file"
          multiple
          accept=".pdf,.docx,.txt,.md,.markdown"
          className="sr-only"
          onChange={(e) => {
            uploadFiles([...(e.target.files ?? [])]);
            e.target.value = ""; // allow choosing the same file again
          }}
        />
        <span className="font-medium">
          Drop files here or <span className="underline underline-offset-2">choose files</span>
        </span>
        <span className="mt-1 text-sm text-stone-500">PDF, DOCX, TXT or Markdown · up to 50 MB and 500 pages each</span>
      </label>

      {uploads.length > 0 && (
        <ul aria-live="polite" className="mt-4 divide-y divide-stone-200 rounded-lg border border-stone-200 bg-white text-sm">
          {uploads.map((u) => (
            <li key={u.key} className="flex items-baseline justify-between gap-4 px-4 py-2">
              <span className="truncate font-medium">{u.name}</span>
              {u.state === "uploading" && <span className="shrink-0 text-stone-500">Uploading…</span>}
              {u.state === "added" && <span className="shrink-0 text-green-700">Added</span>}
              {u.state === "rejected" && <span className="text-right text-red-700">{u.message}</span>}
            </li>
          ))}
        </ul>
      )}

      <section className="mt-10">
        <div className="flex items-end justify-between gap-4">
          <h2 className="text-lg font-medium">
            Documents {docs && <span className="text-stone-500">({docs.length})</span>}
          </h2>
          {!!docs?.length && (
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name"
              aria-label="Search documents by name"
              className="w-64 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm focus:border-stone-900 focus:outline-none"
            />
          )}
        </div>

        {docs?.length === 0 && (
          <p className="mt-6 text-stone-600">No documents yet. Upload your first document to get started.</p>
        )}
        {!!docs?.length && shown.length === 0 && (
          <p className="mt-6 text-stone-600">No documents match “{query}”.</p>
        )}
        {shown.length > 0 && (
          <div className="mt-4 overflow-x-auto rounded-lg border border-stone-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-stone-200 text-stone-500">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">Name</th>
                  <th scope="col" className="px-4 py-2 font-medium">Version</th>
                  <th scope="col" className="px-4 py-2 font-medium">Uploaded</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">Pages</th>
                  <th scope="col" className="px-4 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {shown.map((d) => (
                  <tr key={d.id} className="align-top">
                    <td className="max-w-xs break-words px-4 py-3 font-medium">{d.name}</td>
                    <td className="px-4 py-3 text-stone-600">v{d.version}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-stone-600">
                      {new Date(d.uploadedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-stone-600">{d.pageCount ?? "—"}</td>
                    <td className="px-4 py-3">
                      <StatusCell doc={d} onRetry={() => retry(d.id)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function StatusCell({ doc, onRetry }: { doc: Doc; onRetry: () => void }) {
  switch (doc.status) {
    case "queued":
      return <Badge className="bg-stone-100 text-stone-700">Queued</Badge>;
    case "processing":
      return (
        <div className="w-36">
          <Badge className="bg-blue-50 text-blue-800">Processing {doc.progress}%</Badge>
          <div className="mt-2 h-1 rounded bg-stone-100" role="progressbar" aria-valuenow={doc.progress} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-1 rounded bg-blue-600 transition-all" style={{ width: `${doc.progress}%` }} />
          </div>
        </div>
      );
    case "ready":
      return <Badge className="bg-green-50 text-green-800">Ready</Badge>;
    case "ready_with_warnings":
      return (
        <div>
          <Badge className="bg-amber-50 text-amber-800">Ready with warnings</Badge>
          <ul className="mt-1 text-xs text-amber-800">
            {doc.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      );
    case "failed":
      return (
        <div className="max-w-xs">
          <Badge className="bg-red-50 text-red-800">Failed</Badge>
          <p className="mt-1 text-xs text-red-800">{doc.error}</p>
          <button onClick={onRetry} className="mt-1 text-xs font-medium underline underline-offset-2">
            Retry
          </button>
        </div>
      );
  }
}

function Badge({ className, children }: { className: string; children: React.ReactNode }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${className}`}>{children}</span>;
}

function Offline() {
  return (
    <p role="alert" className="mt-6 rounded-md bg-red-50 px-4 py-2 text-sm text-red-800">
      Can't reach the server. Retrying when you reload the page.
    </p>
  );
}
