"use client";

import { useContext } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Undo2 } from "lucide-react";
import { Actor } from "./family-shell";
import { Button } from "./ui";
import { optional } from "./meal-ui";
import { api } from "@/lib/client/api";
import type { ShoppingItem } from "@/lib/shared/shopping";
import "./shopping.css";

type Change = { action: "buy" | "unbuy" | "remove"; item: ShoppingItem }
  | { action: "add"; body: ReturnType<typeof shoppingValues> };

export function shoppingValues(data: FormData) {
  return { name: optional(data, "name"), quantity: optional(data, "quantity"), note: optional(data, "note") };
}

const timestamp = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  dateStyle: "medium", timeStyle: "short",
});

export function useShoppingWrite(options: {
  expandBought?: () => void;
  done?: (message: string) => void;
} = {}) {
  const actor = useContext(Actor)!;
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: (change: Change) => {
      if (change.action === "add") {
        return api<ShoppingItem>("/api/shopping", { method: "POST", actorId: actor.id, body: change.body });
      }
      const { action, item } = change;
      const path = action === "remove" ? "" : "/" + action;
      return api<ShoppingItem>(`/api/shopping/${item.id}${path}`, {
        method: action === "remove" ? "DELETE" : "POST", actorId: actor.id,
      });
    },
    retry: false,
    onSettled: async (item, error, change) => {
      if (change.action === "buy" && (item || (error && "code" in error && error.code === "ALREADY_BOUGHT"))) {
        options.expandBought?.();
      }
      await Promise.all(["shopping","home"].map(key => client.invalidateQueries({ queryKey: [key] })));
      if (item) {
        options.done?.({ add: "به لیست اضافه شد.", buy: "خرید ثبت شد.", unbuy: "به لیست خرید برگشت.", remove: "از لیست حذف شد." }[change.action]);
      }
    },
  });
  const busy = save.isPending;
  const error = save.error && <p role="alert">{"code" in save.error ? save.error.message :
    "نتیجه مشخص نیست. پیش از تلاش دوباره، لیست را بررسی کنید."}</p>;

  return { save, busy, error };
}

export function ShoppingCard({ item, write, edit, remove }: {
  item: ShoppingItem;
  write: ReturnType<typeof useShoppingWrite>;
  edit?: (item: ShoppingItem) => void;
  remove?: (item: ShoppingItem) => void;
}) {
  const { save, busy } = write;
  return <article key={item.id} id={"item-" + item.id}>
    <div className="line">
      <h2>{item.name}</h2>
      {item.quantity && <span className="badge">{item.quantity}</span>}
    </div>
    {item.note && <p>{item.note}</p>}
    <p>اضافه کرده: {item.creatorName}</p>
    {item.boughtAt && <p className="buyer">خریده: {item.buyerName} · <time dateTime={item.boughtAt}>{timestamp.format(new Date(item.boughtAt))}</time></p>}
    {item.removedAt ? <p>حذف کرده: {item.removerName} · <time dateTime={item.removedAt}>{timestamp.format(new Date(item.removedAt))}</time></p> :
      <footer>
        {item.boughtAt ?
          <Button disabled={busy} onClick={() => save.mutate({ action: "unbuy", item })}><Undo2 size={16}/>لغو خرید</Button> :
          <>
            <label className="purchase"><input type="checkbox" checked={false} disabled={busy}
              onChange={() => save.mutate({ action: "buy", item })}/>خریدم</label>
            {edit && <Button disabled={busy} onClick={() => { save.reset(); edit(item); }}>ویرایش</Button>}
          </>}
        {remove && <Button className="button danger" disabled={busy} onClick={() => { save.reset(); remove(item); }}>حذف</Button>}
      </footer>}
  </article>;
}
