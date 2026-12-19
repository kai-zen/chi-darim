"use client";

import { useContext, useEffect, useState, type ReactNode } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { MapPin } from "lucide-react";
import { api, apiPage } from "@/lib/client/api";
import type { Catalog } from "@/lib/shared/meals";
import { Actor } from "./family-shell";
import { Button, Dialog } from "./ui";

type Resource = Catalog | "proposals" | "shopping";

export function useList<T>(
  resource: Resource,
  params: Record<string, string>,
  enabled = true,
) {
  const result = useInfiniteQuery({
    enabled,
    queryKey: [resource, params],
    initialPageParam: null as number | null,
    queryFn: ({ pageParam }) => {
      const query = new URLSearchParams(params);
      if (pageParam) query.set("beforeId", String(pageParam));
      return apiPage<T>(`/api/${resource}?${query}`);
    },
    getNextPageParam: (last) =>
      last.page.hasMore ? last.page.nextCursor : null,
    retry: false,
  });
  return {
    ...result,
    rows: result.data?.pages.flatMap((page) => page.data) ?? [],
  };
}

export function Results<T>({
  list,
  children,
  empty,
  preview,
  previewRows,
}: {
  previewRows?: T[];
  list: ReturnType<typeof useList<T>>;
  children: ReactNode;
  empty: ReactNode;
  preview?: boolean;
}) {
  if (preview && previewRows)
    return previewRows.length ? children : <div className="empty">{empty}</div>;
  if (list.isPending)
    return (
      <div className="loading" role="status">
        در حال دریافت…
      </div>
    );
  return (
    <>
      {list.isError && (
        <p role="alert">
          اتصال برقرار نیست{" "}
          <Button onClick={() => list.refetch()}>تلاش دوباره</Button>
        </p>
      )}
      {list.rows.length
        ? children
        : !list.isError && <div className="empty">{empty}</div>}
      {!preview && list.hasNextPage && (
        <Button disabled={list.isFetching} onClick={() => list.fetchNextPage()}>
          نمایش بیشتر
        </Button>
      )}
    </>
  );
}

export type Actions = { close: () => void; done: (message: string) => void };

export function useFeedback() {
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 3000);
    return () => clearTimeout(timer);
  }, [message]);

  return {
    setMessage,
    toast: message && (
      <div className="notice" role="status">
        {message}
      </div>
    ),
  };
}

export function Editor({
  resource,
  id,
  title,
  submit,
  fields,
  children,
  close,
  done,
}: Actions & {
  resource: Resource;
  id?: number;
  title: string;
  submit: string;
  fields: (data: FormData) => unknown;
  children: ReactNode;
}) {
  const actor = useContext(Actor)!;
  const client = useQueryClient();
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: [resource] });
    if (resource === "proposals" || resource === "shopping")
      await client.invalidateQueries({ queryKey: ["home"] });
  };
  const save = useMutation({
    mutationFn: (body: unknown) =>
      api(`/api/${resource}${id ? "/" + id : ""}`, {
        method: id ? "PATCH" : "POST",
        actorId: actor.id,
        body,
      }),
    retry: false,
    onSuccess: async () => {
      await refresh();
      done("تغییرات ذخیره شد.");
    },
    onError: refresh,
  });
  return (
    <Dialog title={title} dismiss={close} busy={save.isPending}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!save.isPending)
            save.mutate(fields(new FormData(event.currentTarget)));
        }}
      >
        <fieldset disabled={save.isPending}>
          {children}
          {save.error && (
            <p role="alert">
              {"code" in save.error
                ? save.error.message
                : "نتیجه مشخص نیست. پیش از تلاش دوباره، فهرست را بررسی کنید."}
            </p>
          )}
          <Button type="submit">
            {save.isPending ? "در حال ذخیره…" : submit}
          </Button>
        </fieldset>
      </form>
    </Dialog>
  );
}

export function MapField({ url }: { url?: string | null }) {
  return (
    <label>
      پیوند نقشه (اختیاری)
      <input
        type="url"
        name="locationUrl"
        dir="ltr"
        defaultValue={url ?? ""}
        placeholder="https://"
        maxLength={2048}
      />
    </label>
  );
}

export function MapLink({ url }: { url: string | null }) {
  return url && /^https?:\/\//i.test(url) ? (
    <a className="map" href={url} target="_blank" rel="noopener noreferrer">
      <MapPin size={16} />
      مشاهدهٔ نقشه
    </a>
  ) : null;
}

export function optional(form: FormData, key: string) {
  return String(form.get(key) ?? "").trim() || null;
}
