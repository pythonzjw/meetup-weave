import { money } from "./plan.js";

const schedule = "schedule_solver", diet = "dietary_planner", budget = "budget_auditor";
const specialists = [schedule, diet, budget];
function route(text) {
  if (/^(please )?(save|lock)\b/i.test(text)) return [/\bsave\b/i.test(text) ? "website_save_draft_plan" : "website_lock_event_plan"];
  if (/peer|partner|equipment|borrow|lingo|translat/i.test(text)) return ["peer_concierge"];
  if (/review|all checks|check (my |the )?plan|optimize/i.test(text)) return specialists;
  const matches = [/when|schedul|time|availab|overlap|date/i, /diet|meal|food|menu|portion|vegan|nut|gluten|allerg/i, /budget|split|cost|spend|pay|price/i];
  return specialists.filter((_,i) => matches[i].test(text));
}

function report(tool, receipt) {
  if (receipt.text) return receipt.text;
  if (receipt.status === "cancelled") return "Cancelled. Nothing was saved.";
  const r = receipt.result;
  if (!r || r.ok === false) return r?.reason || receipt.error || "No result. Check the workbench.";
  switch (tool) {
    case "website_compute_schedule_overlap":
      return r.best ? `${r.best.time} works for ${r.best.count} of ${r.headcount} guests.` +
        (r.unanimous ? " Everyone can attend." : " No time works for everyone yet.") : "No guests are available yet.";
    case "website_check_dietary_plan":
      return `${r.menu}: ${r.covered}/${r.headcount} covered with ${r.portions} portions.` +
        (r.incompatible ? " Missing: "+r.unsupported.join(", ")+". " : "") +
        (r.missing ? " Add "+r.missing+" portions." : "") +
        (!r.ok && r.cheapestFit ? ` Lowest-cost fit: ${r.cheapestFit.portions} × ${r.cheapestFit.menu}, ${money(r.cheapestFit.totalCents)} total.` : "");
    case "website_audit_budget_split":
      return `${money(r.totalCents)} total. ${r.headcount-r.remainder} pay ${money(r.perHeadCents)}` +
        (r.remainder ? ` and ${r.remainder} pay ${money(r.perHeadCents+1)}` : " each") +
        (r.withinBudget === null ? ". Set a cap to compare." : r.withinBudget ? ". Within your cap." : ". Over your cap.");
    case "website_list_peer_directory":
      return "Choose a partner to inspect its published network. Nothing is sent before you approve.";
    case "website_inspect_event_brief":
      return `${r.headcount} guests, ${r.portions} portions of ${r.menu.toLowerCase()}. Try “Review my plan”, “Find the best time”, “Check meals”, “Split costs” or “Find a peer”. For open-ended chat, add a key in Model settings.`;
    default:
      return r.status+" · Saved in this browser only.";
  }
}

// Keyless mode only supplies the next tool selection. The published graph, scope,
// schema checks, confirmations, receipts and trace are the real runtime's.
export async function walkthrough({ messages, tools }) {
  const names = tools.map(t => t.function.name);
  const lastUser = messages.findLastIndex(m => m.role === "user");
  const results = messages.slice(lastUser+1).filter(m => m.role === "tool");
  const answer = content => ({ content, toolCalls:[] });
  if (results.length) return answer(results.map(({name, content}) => {
    if (content.startsWith("Error")) return content;
    return report(name, JSON.parse(content));
  }).join("\n\n"));
  const front = names.includes("website_inspect_event_brief");
  const selected = front ? route(messages[lastUser].content) : [];
  if (!selected.length) selected.push(names.find(t => t.startsWith("website_")));
  if (selected.some(name => !name || !names.includes(name))) return answer("The required tool isn’t connected.");
  return {
    content:"",
    toolCalls:selected.map(name => ({
      id:crypto.randomUUID(), type:"function",
      function:{ name, arguments:JSON.stringify(name.startsWith("website_") ? {} : {request:"Check the current plan."}) },
    })),
  };
}
