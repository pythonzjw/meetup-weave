import { $, icon, notice, ask, confirmPlan } from "./workbench.js";
import { changes, current, privateMessage } from "./plan.js";
import { matchRequest, peers } from "./peers.js";
import { walkthrough } from "./walkthrough.js";
import { EnterKey } from "./runtime/enter-key.js";

const log = $("#log");
function record(label, state) {
  const row = document.createElement("li");
  const time = document.createElement("time");
  time.textContent = new Date().toTimeString().slice(0,8);
  const status = document.createElement("b");
  status.textContent = state;
  row.append(time, label, status);
  log.prepend(row);
  if (log.children.length > 80) log.lastElementChild.remove();
}

function graph({ kind, phase, status, agent, tool, network, resultPreview }) {
  if (kind === "agent" && network === "meetup_weave") {
    const nodes = Array.from(document.querySelectorAll(".specialists button"));
    const node = [$(".hub"), ...nodes].find(b => b.dataset.agent === agent);
    if (node) {
      const wire = document.querySelectorAll(".wires path")[nodes.indexOf(node)];
      node.classList.toggle("lit", phase === "start");
      wire?.classList.toggle("lit", phase === "start");
      if (phase === "end" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        (node.querySelector("span") || node).animate([{boxShadow:"0 0 0 5px #d88b5866"},{boxShadow:"none"}], 1000);
      }
    }
  }
  if (kind === "run") {
    $("#active").textContent = phase === "start" ? "Working…" : "5 agents ready";
    $("#clear").disabled = phase === "start";
  }
  if (["agent","tool","remote_fetch","remote_call","run","model_call"].includes(kind) && phase !== "update") {
    const cancelled = kind === "tool" && resultPreview?.includes('"status":"cancelled"');
    record(tool || agent || kind, cancelled ? "declined" : phase === "start" ? "start" : status);
  }
}

function tab(trace) {
  $("#trace").hidden = !trace;
  $("#conversation").hidden = trace;
  $("#chat-tab").setAttribute("aria-pressed", !trace);
  $("#trace-tab").setAttribute("aria-pressed", trace);
}
$("#chat-tab").onclick = () => tab(false);
$("#trace-tab").onclick = () => tab(true);

function bubble(text, type = "bot") {
  const msg = document.createElement("div");
  msg.className = "ns-msg "+type;
  msg.textContent = text;
  const msgs = $("#ns-msgs");
  msgs.append(msg);
  msgs.scrollTop = msgs.scrollHeight;
  return msg;
}

function boundary(label, decision) {
  $("#last-contact").textContent = label+" · "+decision;
  record(label, decision);
}

async function consent(peer, discovery) {
  const destination = new URL(peer.url);
  const message = discovery ?
    "Read this site’s public agent manifest to check its capabilities. No event details, chat or keys are sent." :
    "Load this partner’s network and run the public request on your selected model. This uses your API credit. No private fields are shared.";
  const approved = await ask("Visitor consent · "+peer.name, message,
    discovery ? "GET "+new URL("agent-manifest.json", destination) : peer.url+"\n\n"+peer.request,
    "Allow once", "Decline");
  boundary(peer.name, approved ? "Allowed once" : "Declined");
  return approved;
}

async function discover(peer) {
  if (!await consent(peer, true)) return bubble("Declined. No request was made.");
  const message = bubble("Checking "+peer.name+"…");
  try {
    const url = new URL(peer.url);
    const response = await fetch(new URL("agent-manifest.json", url), {
      credentials:"omit", redirect:"error", signal:AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error("HTTP "+response.status);
    const manifest = await response.json();
    const entry = manifest.networks?.find(n => n.name === url.pathname.split("/").pop());
    if (!entry?.hocon || !entry.front_man) throw new Error("No matching network");
    message.textContent = peer.name+" publishes "+entry.name+" · "+entry.front_man+". Add a model key to delegate a request.";
    record(peer.name, "discovered");
  } catch {
    message.textContent = "Could not verify "+peer.name+". Check connectivity or the partner’s CORS settings. Your plan is unchanged.";
    record(peer.name, "unavailable");
  }
}

function offerPeers(keyless, send) {
  for (const peer of peers) {
    const button = document.createElement("button");
    button.className = "choice";
    button.textContent = peer.name;
    const description = document.createElement("small");
    description.textContent = keyless ? "Check network · "+peer.description : peer.description;
    button.append(description);
    button.onclick = () => keyless ? discover(peer) : send("Ask "+peer.name+" to use its exact public directory request.");
    $("#ns-msgs").append(button);
  }
  $("#ns-msgs").scrollTop = $("#ns-msgs").scrollHeight;
}

function connect({ engine, trace }) {
  const input = $("#ns-input"), submit = $("#ns-send"), msgs = $("#ns-msgs");
  const keyless = !engine.byokKey || engine.byokKey === "demo";
  if (keyless) engine.top.llm.chat = walkthrough;
  else $("#mode").textContent = "BYOK mode";
  const syncPrivate = () => { engine.slyData = current.sly; };
  syncPrivate();
  changes.addEventListener("change", syncPrivate);
  engine.onActionConfirm = confirmPlan;
  engine.onConsent = async info => {
    const peer = matchRequest(info);
    if (!peer) {
      boundary("Unlisted destination or request", "Blocked");
      return "decline";
    }
    return await consent(peer, false) ? "allow" : "decline";
  };
  trace.addEventListener("event", e => graph(e.detail));
  record("meetup_weave", "loaded");
  $("#catalog").append($(".ns-action-status"));
  $("#settings").onclick = () => {
    $(".ns-settings").open = true;
    $("#model-panel").showModal();
    $("#ns-key").focus();
  };
  for (const id of ["key","input","send","apply"]) $("#ns-"+id).dataset.agentCheck = id === "apply" ? "key-save" : id;
  msgs.setAttribute("role","log");
  input.setAttribute("aria-label","Ask the coordinator");
  input.placeholder = "Ask the coordinator…";
  const greeting = msgs.firstElementChild;
  greeting.innerHTML = '<span class="avatar"><img width="21" height="21" src="mark.svg" alt=""></span><div class="intro"><strong>Meetup coordinator</strong><p></p></div>';
  function greet() {
    greeting.querySelector("p").textContent = keyless ?
      "I can check all "+current.event.guests.length+" guests’ schedules, dietary needs and costs right here in your browser. Where should we start?" :
      "Your model is connected to this workbench. Ask about timing, meals or costs. Messages go to your provider.";
  }
  greet();
  changes.addEventListener("change", greet);
  $("#ns-newchat").addEventListener("click", syncPrivate);
  $("#clear").onclick = () => { $("#ns-newchat").click(); tab(false); input.focus(); };

  const send = text => {
    tab(false);
    if (submit.disabled || $("#clear").disabled) return;
    if (matchMedia("(max-width: 900px)").matches) $("#conversation").scrollIntoView({ block:"nearest" });
    input.value = text;
    submit.click();
  };
  const prompts = document.createElement("div");
  prompts.className = "prompts";
  for (const [symbol,label] of [["spark","Review my plan"],["clock","Find best time"],["globe","Find a peer"]]) {
    const button = document.createElement("button");
    button.dataset.query = label;
    button.innerHTML = icon(symbol)+label;
    prompts.append(button);
  }
  $(".ns-inputbar").before(prompts);
  for (const button of document.querySelectorAll("[data-query]")) button.onclick = () => {
    if (!keyless && button.dataset.query === "Find a peer") {
      tab(false);
      bubble("Choose a public partner. You’ll review its request before contact.");
      offerPeers(false, send);
    } else send(button.dataset.query);
  };

  function blocked(text) {
    if (!privateMessage(text, current.sly, engine.byokKey)) return false;
    boundary("Private chat content", "Blocked");
    notice("Not sent. Keep contacts, keys and the exact cap out of chat.");
    return true;
  }
  msgs.addEventListener("submit", e => {
    // CRUSE text inputs have data-field, not name; FormData omits them.
    const fields = e.target.querySelectorAll("input:not([type=radio],[type=checkbox]),input:checked,textarea,select");
    if (Array.from(fields).some(field => blocked(field.value))) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);

  async function intercept(e) {
    if (e.type === "keydown" && !EnterKey.sendsMessage(e)) return;
    const text = input.value.trim();
    if (!text) return;
    if (blocked(text)) {
      e.stopImmediatePropagation();
      e.preventDefault();
      return;
    }
    if (!keyless) return; // The mounted reference UI handles model traffic and steering.
    e.stopImmediatePropagation();
    e.preventDefault();
    if (submit.disabled) return;
    input.value = "";
    submit.disabled = true;
    bubble(text,"user");
    try {
      const result = await engine.runTurn(text);
      bubble(result.text);
      if (/peer|partner|equipment|borrow|lingo|translat/i.test(text)) offerPeers(true, send);
    } catch (error) {
      bubble("Check stopped: "+error.message);
    } finally { submit.disabled = false; }
  }
  submit.addEventListener("click",intercept,true);
  input.addEventListener("keydown",intercept,true);
}

try {
  const { boot } = await import("./runtime/index.js");
  connect(await boot("#agent-app", {
    originUrl:new URL("./",import.meta.url).href,
    sandboxWorkerUrl:new URL("./runtime/sandbox-worker.js",import.meta.url).href,
  }));
} catch (error) {
  $("#active").textContent = "Runtime unavailable";
  $("#conversation").textContent = "The agent runtime could not load. Serve the complete directory over HTTP or HTTPS. The workbench can still run locally.";
  console.error("MeetupWeave startup",error);
}
