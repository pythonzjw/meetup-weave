import { times, menus, cheapestFit } from "./solver.js";
import { current, fresh, changes, replace, evaluate, day, slot, money, savedPlans, review, commit, writes, refusal } from "./plan.js";

export const $ = selector => document.querySelector(selector);
export const icon = name => `<svg aria-hidden="true"><use href="icons.svg#${name}"/></svg>`;
let noticeTimer;
export function notice(message) {
  $("#notice").textContent = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => $("#notice").textContent = "", 4200);
}

const panel = $("#panel");
const safe = value => String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
const labels = { vegan: "Vegan", "gluten-free": "Gluten-free", "nut-free": "Nut-free" };
const field = (label, name, type, value, attrs = "") => `<label>${label}<input name="${name}" type="${type}" value="${safe(value)}" ${attrs}></label>`;
const costField = (label, name, cents) => field(label, name, "number", cents === null ? "" : (cents / 100).toFixed(2),
  'required min="0" max="999999" step="0.01"');
const check = (name, selected, label) => `<input type="checkbox" name="${name}" aria-label="${label}" ${selected ? "checked" : ""}>`;
const guestLabel = index => safe(current.sly.guest_contacts[index] || "Guest "+(index+1));

// Escape and Cancel discard all edits. Only an explicit form submit replaces state.
function editor(title, body, submit, action = "Apply changes") {
  panel.innerHTML = `<form method="dialog">
    <div class="row"><h2 id="dialog-title">${title}</h2>
      <button type="button" class="icon" aria-label="Close">${icon("close")}</button></div>
    <div class="fields">${body}</div>
    ${submit ? `<div class="commands"><button type="button">Cancel</button><button class="primary">${action}</button></div>` : ""}
  </form>`;
  for (const button of panel.querySelectorAll("button[type=button]")) button.onclick = () => panel.close();
  panel.querySelector("form").onsubmit = e => {
    e.preventDefault();
    if (submit) submit(new FormData(e.target));
    panel.close();
  };
  if (!panel.open) panel.showModal();
}
let edited = false;

function update(event, sly = current.sly) {
  edited = true;
  replace({ event, sly, status: "Draft" });
}

function basics() {
  const { title, guests, date } = current.event;
  editor("Edit event", field("Event name", "title", "text", title, 'autofocus required maxlength="42" pattern=".*\\S.*"') +
    field("First of three candidate dates", "date", "date", date, 'required min="1900-01-01" max="9999-12-29"') +
    field("Guests (6–30)", "size", "number", guests.length, 'required min="6" max="30"') +
    "<p>New guests start with no availability. Reducing the count removes guests from the end of the list.</p>", data => {
    const size = Number(data.get("size"));
    const list = Array.from({ length:size }, (_, i) => guests[i] ?? { mask:0, diets:[] });
    update({ ...current.event, title:data.get("title").trim(), date:data.get("date"), guests:list },
      { ...current.sly, guest_contacts:current.sly.guest_contacts.slice(0, size), personal_emails:current.sly.personal_emails.slice(0, size) });
  });
}

function roster(selected) {
  const { guests, date } = current.event;
  const slots = Array.from({ length:9 }, (_, i) => i);
  const focused = i => selected === i ? ' class="selected"' : "";
  const row = (guest, g) => `<tr><th scope="row">${guestLabel(g)}</th>${slots.map(i =>
    `<td${focused(i)}>${check(g+"-"+i, guest.mask & (1 << i), guestLabel(g)+" "+slot(date,i))}</td>`).join("")}</tr>`;
  editor("Guest availability", `<p>Check every time each guest can attend. All times are local.</p>
    <div class="scroll"><table class="matrix"><thead><tr><th scope="col">Guest</th>
    ${[0,1,2].map(d => `<th scope="colgroup" colspan="3">${day(date,d)}</th>`).join("")}</tr>
    <tr><th></th>${slots.map(i => `<th scope="col"${focused(i)}>${times[i%3].replace(":00 ","")}</th>`).join("")}</tr></thead>
    <tbody>${guests.map(row).join("")}</tbody></table></div>`, data => {
    const list = guests.map((guest, g) => ({ ...guest,
      mask:slots.reduce((bits,i) => data.has(g+"-"+i) ? bits | (1 << i) : bits, 0) }));
    update({ ...current.event, guests:list });
  });
}

function diet() {
  const { guests, menu, portions } = current.event;
  const fit = cheapestFit(current.event);
  const diets = Object.keys(labels);
  editor("Dietary plan", `<label>Menu per guest<select name="menu">${menus.map(item =>
    `<option value="${item.id}" ${item.id === menu ? "selected" : ""}>${item.name} · ${money(item.priceCents)}</option>`).join("")}</select></label>
    <p id="menu-description"></p>
    ${fit ? `<p>Lowest-cost fit for current needs: ${fit.portions} × ${fit.menu} · ${money(fit.totalCents)} including other costs.</p>` : ""}
    ${field("Portions", "portions", "number", portions, 'required min="0" max="100"')}
    <p>Check all needs that apply. Menu labels don’t guarantee allergen separation.</p>
    <div class="scroll"><table><thead><tr><th>Guest</th>${diets.map(d => `<th scope="col">${labels[d]}</th>`).join("")}</tr></thead>
    <tbody>${guests.map((guest,g) => `<tr><th scope="row">${guestLabel(g)}</th>
      ${diets.map(d => `<td>${check(g+d, guest.diets.includes(d), guestLabel(g)+" "+labels[d])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`, data => {
    update({ ...current.event, menu:data.get("menu"), portions:Number(data.get("portions")),
      guests:guests.map((guest,g) => ({ ...guest, diets:diets.filter(d => data.has(g+d)) })) });
  });
  const select = $("#panel select");
  select.onchange = () => {
    const item = menus.find(m => m.id === select.value);
    $("#menu-description").textContent = "Suitable for: " + (item.diets.map(d => labels[d]).join(", ") || "unrestricted diets only");
  };
  select.onchange();
}

function costs() {
  const { costs, menu } = evaluate(current);
  const { extraCents, portions, guests } = current.event;
  const { remainder, perHeadCents } = costs;
  editor("Budget split", `<p>${menu.name} · ${portions} × ${money(menu.priceCents)} = ${money(costs.foodCents)}. Change the menu or portions under Dietary plan.</p>
    <p>Current split: ${guests.length-remainder} × ${money(perHeadCents)}${remainder ? " + "+remainder+" × "+money(perHeadCents+1) : ""} = ${money(costs.totalCents)}</p>
    ${costField("Other costs ($)", "extra", extraCents)}
    ${costField("Private budget cap ($)", "limit", current.sly.budget_cap_cents)}
    <p>The exact limit stays in private memory. Only the comparison result is available to your agents.</p>`, data =>
    update({ ...current.event, extraCents:Math.round(Number(data.get("extra"))*100) },
      { ...current.sly, budget_cap_cents:Math.round(Number(data.get("limit"))*100) }));
}

function contacts() {
  const { guest_contacts, personal_emails } = current.sly;
  const guests = current.event.guests;
  editor("Private contacts", `<p>Optional labels for this session only. Not saved with a plan, sent to a provider or shared with a peer.</p>
    <div class="scroll">${guests.map((_,g) => `<div class="contact">
      ${field("Guest "+(g+1), "name"+g, "text", guest_contacts[g] ?? "", 'maxlength="64" placeholder="Name"')}
      ${field("Email "+(g+1), "email"+g, "email", personal_emails[g] ?? "", 'maxlength="180"')}</div>`).join("")}</div>`, data => {
    const values = key => guests.map((_,g) => data.get(key+g).trim());
    replace({ ...current, sly:{ ...current.sly, guest_contacts:values("name"), personal_emails:values("email") } });
  });
}

function changePlan(plan) {
  function apply() {
    edited = false;
    replace(plan);
    $("#ns-newchat")?.click();
  }
  if (edited || current.sly.guest_contacts.some(Boolean) || current.sly.personal_emails.some(Boolean)) {
    editor("Switch plans?", "<p>Unsaved changes, chat and private fields for this plan will be cleared. Previously saved snapshots stay on this browser.</p>", apply, "Switch plans");
  } else apply();
}

function library() {
  let list;
  try { list = savedPlans(); }
  catch { return notice("Saved plans are unavailable in this browser."); }
  editor("Saved plans", list.length ? `<p>Open an editable copy. Contacts and private caps are not saved.</p>` +
    list.map(({event,status,time}, i) => `<button type="button" class="choice" data-plan="${i}">${safe(event.title)}
      <small>${safe(status)} · ${safe(event.guests.length)} guests · ${new Date(time).toLocaleString()}</small></button>`).join("")
    : "<p>No plans saved on this browser yet. Use Save draft to keep a snapshot.</p>");
  for (const button of panel.querySelectorAll("[data-plan]")) button.onclick = () => {
    const event = list[button.dataset.plan].event;
    const plan = { event, status:"Draft", sly:{guest_contacts:[], personal_emails:[], budget_cap_cents:null} };
    try { evaluate(plan); }
    catch { return notice("This snapshot is invalid."); }
    panel.close();
    changePlan(plan);
  };
}

export function ask(title, message, details, accept, cancel = "Cancel") {
  const dialog = $("#approval");
  if (dialog.open) return Promise.resolve(false);
  dialog.innerHTML = `<form method="dialog"><h2 id="review-title"></h2><p></p><div class="review"></div>
    <div class="commands"><button value="no" autofocus></button><button class="primary" value="yes"></button></div></form>`;
  dialog.querySelector("h2").textContent = title;
  dialog.querySelector("p").textContent = message;
  dialog.querySelector(".review").textContent = details;
  dialog.querySelector("[value=no]").textContent = cancel;
  dialog.querySelector("[value=yes]").textContent = accept;
  return new Promise(resolve => {
    dialog.onclose = () => {
      resolve(dialog.returnValue === "yes");
      dialog.returnValue = "";
    };
    dialog.showModal();
  });
}

export function confirmPlan(items) {
  return review(items, ({ action, origin, arguments:args }, plan) => {
    const { event } = plan;
    const { timing, menu, costs } = evaluate(plan);
    return ask(writes[action]+"?", "Store a snapshot in this browser’s localStorage. No contacts or private cap are stored. No messages, bookings or payments.",
      [event.title, event.guests.length+" guests · "+(timing.counts[timing.best] ? slot(event.date,timing.best)+" (best overlap)" : "No availability"),
        event.portions+" × "+menu.name+" · "+money(costs.totalCents)+" total", origin, action+" "+JSON.stringify(args)].join("\n"), writes[action]);
  });
}

async function save(action) {
  const reason = refusal(action);
  if (reason) return notice(reason);
  if (await confirmPlan([{ action, origin:location.origin, arguments:{} }])) {
    const receipt = commit(action);
    notice(receipt.ok ? receipt.status+" · Saved on this browser" : receipt.reason);
  }
}

function render() {
  const { event, status, sly } = current;
  const { timing, meals, menu, costs, withinBudget, blockers } = evaluate(current);
  const { guests, date } = event;
  const n = guests.length;
  const locked = status === "Locked";
  if (status !== "Draft") edited = false;
  $("#status").textContent = status;
  $("#title").textContent = event.title;
  $("#guests").textContent = n+" guests";
  const range = new Intl.DateTimeFormat("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"});
  $("#dates").textContent = range.formatRange(new Date(date), new Date(Date.parse(date)+2*86400000));
  $("#event").innerHTML = icon("edit")+(locked ? "Edit a copy" : "Edit event");
  for (const id of ["roster","budget","diet","lock","save"]) $("#"+id).disabled = locked;

  const cell = i => {
    const count = timing.counts[i], best = count > 0 && i === timing.best;
    const tone = best ? "winner" : "t"+Math.min(3,Math.floor(4*count/n));
    return `<td><button data-slot="${i}" class="${tone}" aria-label="${slot(date,i)}: ${count} of ${n} guests${best ? ", best time" : ""}"
      ${locked ? "disabled" : ""}>${count}<span>/${n}</span>${best ? icon("check") : ""}</button></td>`;
  };
  $("#slots").innerHTML = `<thead><tr><th></th>${[0,1,2].map(d => `<th scope="col">${day(date,d)}</th>`).join("")}</tr></thead>
    <tbody>${times.map((time,i) => `<tr><th scope="row">${time}</th>${[0,3,6].map(offset => cell(i+offset)).join("")}</tr>`).join("")}</tbody>`;
  const count = timing.counts[timing.best];
  $("#best").innerHTML = icon(timing.unanimous ? "ok" : "clock")+(count ?
    "Best time: "+slot(date,timing.best)+" · "+count+"/"+n+" available" : "No availability yet");
  $("#coverage").innerHTML = `<b>${meals.covered}/${n}</b> guests covered`;
  $("#needs").innerHTML = Object.entries(labels).map(([diet,label]) =>
    `<span>${guests.filter(g => g.diets.includes(diet)).length} ${label}</span>`).join("");
  $("#menu").textContent = meals.ok ? menu.name+" · "+event.portions+" portions" :
    [meals.incompatible && meals.incompatible+" incompatible",meals.missing && meals.missing+" portions short"].filter(Boolean).join(" · ");
  $("#split").innerHTML = `<b>${money(costs.perHeadCents)}</b> / guest${costs.remainder ? " + 1¢ for "+costs.remainder : ""}`;
  $("#cost").textContent = money(costs.totalCents)+" total";
  $("#fill").style.width = (sly.budget_cap_cents === null ? 0 : Math.min(100,100*costs.totalCents/Math.max(1,sly.budget_cap_cents)))+"%";
  $("#cap").innerHTML = icon("lock")+(withinBudget === null ? "Set cap" : withinBudget ? "Within cap" : "Over cap");
  $("#ready").innerHTML = icon(blockers.length ? "edit" : "ok")+(locked ? "Plan locked" : blockers.length ?
    blockers.length+" check"+(blockers.length===1?"":"s")+" to resolve" : "All checks passed");
  for (const [id,ok] of Object.entries({ best:timing.unanimous, menu:meals.ok, cap:withinBudget, ready:!blockers.length })) {
    $("#"+id).classList.toggle("warning", !ok);
  }
  $("#guard-summary").textContent = "Contacts, emails and budget cap stay private.";
  $("#allowed").textContent = n+" guests · "+meals.covered+" meals covered · "+money(costs.totalCents)+" quoted · "+count+" available at best time";
  $("#denied").innerHTML = [["Guest contacts",sly.guest_contacts.filter(Boolean).length],["Personal emails",sly.personal_emails.filter(Boolean).length],
    ["Exact budget cap",sly.budget_cap_cents === null ? "unset" : "set"],["Individual availability & diets", n]]
    .map(([key,value]) => `<dt>${key} (${value})</dt><dd>Blocked</dd>`).join("");
}

$("#library").onclick = library;
$("#event").onclick = () => current.status === "Locked" ? update(current.event) : basics();
$("#roster").onclick = () => roster();
$("#slots").onclick = e => {
  const cell = e.target.closest("[data-slot]");
  if (cell && !cell.disabled) roster(Number(cell.dataset.slot));
};
$("#budget").onclick = costs;
$("#diet").onclick = diet;
$("#contacts").onclick = contacts;
$("#save").onclick = () => save("save_draft_plan");
$("#lock").onclick = () => save("lock_event_plan");

function toggleSamples(open) {
  $("#samples").hidden = !open;
  $("#scenarios").setAttribute("aria-expanded", open);
}
$("#samples").innerHTML = ["Full overlap","Meal conflicts","Schedule conflict"].map((reason,i) =>
  `<button data-index="${i}">${fresh(i).event.title}<small>${fresh(i).event.guests.length} guests · ${reason}</small></button>`).join("");
$("#scenarios").onclick = () => toggleSamples($("#samples").hidden);
$("#samples").onclick = e => {
  const item = e.target.closest("button");
  if (!item) return;
  toggleSamples(false);
  $("#scenarios").focus();
  changePlan(fresh(Number(item.dataset.index)));
};
document.addEventListener("click", e => { if (!e.target.closest(".picker")) toggleSamples(false); });
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && !$("#samples").hidden) { toggleSamples(false); $("#scenarios").focus(); }
});
changes.addEventListener("change", render);
render();
