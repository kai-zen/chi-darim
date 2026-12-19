"use client";

import { useState } from "react";
import { Plus, Search } from "lucide-react";
import { Button } from "@/components/ui";
import {
  Editor,
  MapField,
  MapLink,
  optional,
  Results,
  useFeedback,
  useList,
} from "@/components/meal-ui";
import { ProposalForm } from "@/components/proposal-form";
import type { Catalog, Item } from "@/lib/shared/meals";

type Modal =
  | { action: "edit"; item?: Item }
  | { action: "archive" | "suggest"; item: Item };

export default function Bank() {
  const [tab, setTab] = useState<Catalog>("foods");
  const [q, search] = useState("");
  const [all, showAll] = useState(false);
  const [modal, open] = useState<Modal>();
  const { toast, setMessage } = useFeedback();
  const list = useList<Item>(tab, { q, includeArchived: String(all) });
  const food = tab === "foods";
  const label = food ? "غذا" : "رستوران";
  const close = () => open(undefined);
  const actions = {
    close,
    done(message: string) {
      close();
      setMessage(message);
    },
  };
  const entry = modal?.item;

  return (
    <section className="meals bank">
      <div className="line">
        <h1>بانک غذا</h1>
        <Button onClick={() => open({ action: "edit" })}>
          <Plus size={18} />
          افزودن {label}
        </Button>
      </div>
      <div className="tabs">
        <Button
          aria-pressed={food}
          onClick={() => {
            setTab("foods");
            search("");
          }}
        >
          غذاهای خونگی
        </Button>
        <Button
          aria-pressed={!food}
          onClick={() => {
            setTab("restaurants");
            search("");
          }}
        >
          رستوران‌ها
        </Button>
      </div>
      <div className="line">
        <label className="search">
          <Search size={18} />
          <input
            type="search"
            aria-label="جستجو"
            maxLength={120}
            value={q}
            onChange={(e) => search(e.target.value)}
            placeholder="جستجو…"
          />
        </label>
        <label className="archive">
          <input
            type="checkbox"
            checked={all}
            onChange={(e) => showAll(e.target.checked)}
          />
          نمایش بایگانی
        </label>
      </div>
      <Results
        list={list}
        empty={
          q
            ? "نتیجه‌ای پیدا نشد."
            : "هنوز موردی ثبت نشده است. اولین " + label + " را اضافه کنید."
        }
      >
        <div className="entries">
          {list.rows.map((item) => (
            <article key={item.id}>
              <div className="line">
                <h2>
                  {food ? "🍲" : "🍽️"} {item.name}
                </h2>
                {item.archived && <span className="badge">بایگانی</span>}
              </div>
              <p>افزودهٔ {item.creatorName}</p>
              {item.description && <p>{item.description}</p>}
              <MapLink url={item.locationUrl} />
              <footer>
                {!item.archived && (
                  <Button onClick={() => open({ action: "suggest", item })}>
                    پیشنهاد
                  </Button>
                )}
                <Button onClick={() => open({ action: "edit", item })}>
                  ویرایش
                </Button>
                {!item.archived && (
                  <Button onClick={() => open({ action: "archive", item })}>
                    بایگانی
                  </Button>
                )}
              </footer>
            </article>
          ))}
        </div>
      </Results>
      {modal?.action === "suggest" && (
        <ProposalForm
          {...actions}
          initial={food ? "home" : "out"}
          item={modal.item}
        />
      )}
      {modal?.action === "archive" && (
        <Editor
          {...actions}
          resource={tab}
          id={modal.item.id}
          title="بایگانی"
          submit="تأیید بایگانی"
          fields={() => ({ archived: true })}
        >
          <p>«{modal.item.name}» بایگانی شود؟ پیشنهادهای قبلی باقی می‌مانند.</p>
        </Editor>
      )}
      {modal?.action === "edit" && (
        <Editor
          {...actions}
          resource={tab}
          id={entry?.id}
          title={(entry ? "ویرایش " : "افزودن ") + label}
          submit="ذخیره"
          fields={(form) => ({
            name: form.get("name"),
            description: optional(form, "description"),
            ...(!food && { locationUrl: optional(form, "locationUrl") }),
          })}
        >
          <label>
            نام {label}
            <input
              required
              maxLength={120}
              name="name"
              defaultValue={entry?.name}
            />
          </label>
          {!food && <MapField url={entry?.locationUrl} />}
          <label>
            توضیحات (اختیاری)
            <textarea
              name="description"
              rows={3}
              maxLength={500}
              defaultValue={entry?.description ?? ""}
            />
          </label>
        </Editor>
      )}
      {toast}
    </section>
  );
}
