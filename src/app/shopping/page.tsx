"use client";

import { useContext, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, History, Plus, ShoppingBasket, Undo2 } from "lucide-react";
import { Actor } from "@/components/family-shell";
import { Button, Dialog } from "@/components/ui";
import { Editor, optional, Results, useFeedback, useList } from "@/components/meal-ui";
import { api } from "@/lib/client/api";
import type { ShoppingItem } from "@/lib/shared/shopping";
import "./shopping.css";

type Change = { action: "buy" | "unbuy" | "remove"; item: ShoppingItem }
  | { action: "add"; body: ReturnType<typeof values> };

function values(data: FormData) {
  return { name: optional(data, "name"), quantity: optional(data, "quantity"), note: optional(data, "note") };
}

function Fields({ item, onName }: { item?: ShoppingItem; onName?: (value: string) => void }) {
  return <>
    <div className="grocery-fields">
      <label>نام کالا<input name="name" required maxLength={120} placeholder="مثلاً نان" defaultValue={item?.name}
        onChange={event => onName?.(event.target.value)} /></label>
      <label>مقدار (اختیاری)<input name="quantity" maxLength={60} placeholder="۲ عدد" defaultValue={item?.quantity ?? ""} /></label>
    </div>
    <label>یادداشت (اختیاری)<input name="note" maxLength={500} defaultValue={item?.note ?? ""} /></label>
  </>;
}

const timestamp = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  dateStyle: "medium", timeStyle: "short",
});

function normalize(name: string) {
  return name.trim().replaceAll("ي","ی").replaceAll("ك","ک").toLowerCase();
}

export default function Shopping() {
  const actor = useContext(Actor)!;
  const client = useQueryClient();
  const { toast, setMessage } = useFeedback();
  const [history, showHistory] = useState(false);
  const [expanded, expand] = useState(false);
  const [name, setName] = useState("");
  const [editing, edit] = useState<ShoppingItem>();
  const [removing, remove] = useState<ShoppingItem>();
  const pending = useList<ShoppingItem>("shopping", { state: "pending" }, !history);
  const bought = useList<ShoppingItem>("shopping", { state: "bought" }, !history && expanded);
  const removed = useList<ShoppingItem>("shopping", { state: "removed" }, history);
  const duplicate = pending.rows.find(row => normalize(row.name) === normalize(name));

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
        expand(true);
      }
      await Promise.all(["shopping","home"].map(key => client.invalidateQueries({ queryKey: [key] })));
      if (item) {
        remove(undefined);
        setMessage({ add: "به لیست اضافه شد.", buy: "خرید ثبت شد.", unbuy: "به لیست خرید برگشت.", remove: "از لیست حذف شد." }[change.action]);
      }
    },
  });
  const busy = save.isPending;
  const error = save.error && <p role="alert">{"code" in save.error ? save.error.message :
    "نتیجه مشخص نیست. پیش از تلاش دوباره، لیست را بررسی کنید."}</p>;

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (busy) return;
    save.mutate({ action: "add", body: values(new FormData(form)) }, {
      onSuccess: () => { form.reset(); setName(""); },
    });
  }

  function card(item: ShoppingItem) {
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
              <Button disabled={busy} onClick={() => { save.reset(); edit(item); }}>ویرایش</Button>
            </>}
          <Button disabled={busy} onClick={() => { save.reset(); remove(item); }}>حذف</Button>
        </footer>}
    </article>;
  }

  return <section className="meals groceries">
    <div className="line">
      <h1>لیست خرید</h1>
      <Button className="text-action" disabled={busy} aria-pressed={history}
        onClick={() => { save.reset(); setName(""); showHistory(!history); }}>
        {history ? <ShoppingBasket size={18}/> : <History size={18}/>}
        {history ? "بازگشت به لیست" : "حذف‌شده‌ها"}
      </Button>
    </div>
    {history ? <Results list={removed} empty="هنوز کالایی حذف نشده است.">
      <div className="entries">{removed.rows.map(card)}</div>
    </Results> : <>
      <form className="grocery-add" onSubmit={add}>
        <fieldset disabled={busy}>
          <Fields onName={setName} />
          {duplicate && <a className="text-action" href={"#item-" + duplicate.id}>
            «{duplicate.name}» در لیست هست. مشاهدهٔ مورد قبلی
          </a>}
          <Button type="submit"><Plus size={18}/>افزودن به خرید</Button>
        </fieldset>
      </form>
      {!removing && error}
      <h2>برای خرید</h2>
      <Results list={pending} empty="چیزی برای خرید نمانده است.">
        <div className="entries">{pending.rows.map(card)}</div>
      </Results>
      <Button className="outline" aria-expanded={expanded} onClick={() => expand(!expanded)}>
        خریداری‌شده‌ها <ChevronDown size={18}/>
      </Button>
      {expanded && <Results list={bought} empty="هنوز خریدی ثبت نشده است.">
        <div className="entries">{bought.rows.map(card)}</div>
      </Results>}
    </>}
    {editing && <Editor resource="shopping" id={editing.id} title="ویرایش کالا" submit="ذخیره" fields={values}
      close={() => edit(undefined)} done={message => { edit(undefined); setMessage(message); }}>
      <Fields item={editing} />
    </Editor>}
    {removing && <Dialog title="حذف کالا" busy={busy} dismiss={() => { save.reset(); remove(undefined); }}>
      <p>«{removing.name}» از لیست خرید حذف شود؟ سابقهٔ آن باقی می‌ماند.</p>
      {error}
      <Button disabled={busy} onClick={() => save.mutate({ action: "remove", item: removing })}>تأیید حذف</Button>
    </Dialog>}
    {toast}
  </section>;
}
