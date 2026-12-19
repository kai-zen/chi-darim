"use client";

import { useState } from "react";
import { kinds, type Item, type Kind } from "@/lib/shared/meals";
import { Button } from "./ui";
import { jalali } from "@/lib/shared/date";
import { slots, type Slot } from "@/lib/shared/plan";
import { Editor, MapField, optional, Results, useList, type Actions } from "./meal-ui";

function Picker({ home, choose }: { home: boolean; choose: (item: Item) => void }) {
  const [q, search] = useState("");
  const list = useList<Item>(home ? "foods" : "restaurants", { q });
  return <div className="lookup">
    <input aria-label="جستجو در بانک" placeholder="جستجو در بانک…" maxLength={120}
      value={q} onChange={event => search(event.target.value)} />
    <Results list={list} empty="موردی پیدا نشد.">
      {list.rows.map(item => <Button className="option" key={item.id} onClick={() => choose(item)}>{item.name}</Button>)}
    </Results>
  </div>;
}

export function ProposalForm({ initial, item, meal, ...actions }: Actions & {
  initial: Kind; item?: Item; meal?: { date: string; slot: Slot };
}) {
  const [kind, setKind] = useState(initial);
  const [selected, select] = useState(item);
  const [title, setTitle] = useState(item?.name ?? "");
  const [search, setSearch] = useState(false);
  const [date, setDate] = useState(meal?.date ?? "");
  const home = kind === "home";
  function choose(entry?: Item) {
    select(entry);
    setTitle(entry?.name ?? "");
    setSearch(false);
  }

  return <Editor {...actions} resource="proposals" title="پیشنهاد غذا" submit="ثبت پیشنهاد"
    fields={form => ({
      kind, title, [home ? "foodId" : "restaurantId"]: selected?.id,
      note: optional(form,"note"), locationUrl: optional(form,"locationUrl"),
      proposedDate: date || null, proposedSlot: meal?.slot ?? optional(form,"slot"), proposedTime: optional(form,"time"),
    })}>
    <div className="tabs">
      {(Object.keys(kinds) as Kind[]).map(value => <Button key={value} aria-pressed={kind === value}
        onClick={() => { if ((value === "home") !== home) choose(); setKind(value); }}>{kinds[value]}</Button>)}
    </div>
    {selected ? <div className="line"><strong>{selected.name}</strong>
      <Button className="text-action" onClick={() => choose()}>حذف انتخاب</Button></div> :
      <Button className="outline" aria-expanded={search} onClick={() => setSearch(!search)}>
        {search ? "بستن جستجو" : home ? "انتخاب از بانک غذا" : "انتخاب از رستوران‌ها"}
      </Button>}
    {search && <Picker home={home} choose={choose} />}
    <label>عنوان پیشنهاد
      <input required maxLength={120} value={title} onChange={event => setTitle(event.target.value)}
        placeholder={home ? "مثلاً لوبیاپلو" : "نام غذا یا رستوران"} />
    </label>
    {!home && <MapField key={selected?.id} url={selected?.locationUrl} />}
    {meal ? <strong>{slots[meal.slot]} · {jalali(date)}</strong> : <label>تاریخ پیشنهادی (اختیاری)
      <input type="date" dir="ltr" value={date} onChange={event => setDate(event.target.value)} />
    </label>}
    {date && <div className="pair">
      {!meal && <label>وعده<select name="slot" required defaultValue=""><option value="">انتخاب کنید</option>
        <option value="lunch">ناهار</option><option value="dinner">شام</option></select></label>}
      <label>ساعت (اختیاری)<input type="time" name="time" dir="ltr" /></label>
    </div>}
    <label>یادداشت (اختیاری)<textarea name="note" maxLength={500} rows={2} /></label>
  </Editor>;
}
