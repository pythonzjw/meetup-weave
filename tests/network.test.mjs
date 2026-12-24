import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ActionRegistry, Engine, AgentNetwork, validateNetwork } from "../runtime/index.js";
import { registerActions } from "../site-actions.js";
import { registerActions as publicActions } from "../bridge/bridge-actions.js";
import { current, fresh, replace, review, commit, privateMessage } from "../plan.js";
import { walkthrough } from "../walkthrough.js";
import { matchRequest, peers } from "../peers.js";

const base = "https://planner.example/meetup-weave";
const scope = { base, network:"meetup_weave" };
const read = async path => JSON.parse(await readFile(new URL("../"+path, import.meta.url)));
const manifest = await read("agent-manifest.json");
const config = await read(manifest.networks[0].hocon);

function runtime(index = 0) {
  replace(fresh(index));
  const engine = new Engine({ originUrl:base });
  const network = new AgentNetwork(config, scope.network);
  assert.deepEqual(validateNetwork(network).errors, []);
  engine.top = { base, manifest, network, llm:{ chat:walkthrough } };
  engine.slyData = current.sly;
  registerActions({ register:definition => engine.actions.register(scope, definition) });
  return engine;
}

test("the published graph delegates a keyless review through three real site actions", async () => {
  const engine = runtime();
  engine.slyData.guest_contacts = ["Private Subject"];
  engine.slyData.personal_emails = ["private@example.invalid"];
  engine.slyData.budget_cap_cents = 26543;
  const prompts = [];
  engine.top.llm.chat = options => {
    prompts.push(JSON.stringify(options.messages));
    return walkthrough(options);
  };
  const result = await engine.runTurn("Review my plan");
  assert.match(result.text, /6:00 PM works for 12 of 12/);
  assert.match(result.text, /12\/12 covered/);
  assert.match(result.text, /\$18\.00 each\. Within your cap/);
  assert.equal(result.slyData, undefined);
  assert.doesNotMatch(JSON.stringify([prompts,engine.history,engine.trace.export()]), /Private Subject|private@example|26543/);
  assert.deepEqual(engine.actions.catalog(scope).map(a => a.name), manifest.actions.agentTools);
  assert.equal(engine.trace.events.filter(e => e.phase === "end" && e.kind === "agent").length, 4);
  for (const input of ["Private Subject","private@example.invalid","my cap is $265.43"]) {
    assert.equal(privateMessage(input,engine.slyData),true);
  }
});

test("a declined or stale write cannot commit; successful snapshots exclude private fields", async t => {
  const engine = runtime();
  const memory = new Map();
  globalThis.location = new URL(base);
  Object.defineProperty(globalThis,"localStorage",{ configurable:true, value:{
    getItem:name => memory.get(name), setItem:(name,value) => memory.set(name,value),
  } });
  t.after(() => { delete globalThis.location; delete globalThis.localStorage; });
  engine.onActionConfirm = items => review(items, async () => false);
  assert.match(await engine.run("Save draft"),/Cancelled/);
  assert.equal(memory.size,0);
  assert.equal(commit("save_draft_plan").ok,false);
  engine.onActionConfirm = items => review(items, async () => { replace(fresh(2)); return true; });
  assert.match(await engine.run("Lock plan"),/Cancelled/);
  assert.equal(memory.size,0);
  engine.onActionConfirm = items => review(items, async () => true);
  assert.match(await engine.run("Lock plan"),/Find a time/);
  assert.equal(memory.size,0);
  replace(fresh());
  assert.match(await engine.run("Save draft"),/Saved draft/);
  assert.match(await engine.run("Lock plan"),/Locked/);
  assert.equal(commit("lock_event_plan").ok,false);
  const snapshots = [...memory.values()][0];
  assert.equal(JSON.parse(snapshots).length,2);
  assert.doesNotMatch(snapshots,/contacts|email|budget_cap/);
});

test("consent is only offered for fixed public questions at the matching host", () => {
  for (const peer of peers) {
    const info = { kind:"network", peerOrigin:new URL(peer.url).host, requestText:peer.request };
    assert.equal(matchRequest(info),peer);
    assert.equal(matchRequest({ ...info, requestText:peer.request+" Extra details" }),undefined);
    assert.equal(matchRequest({ ...info, kind:"mcp" }),undefined);
    assert.equal(matchRequest({ ...info, peerOrigin:"unlisted.example" }),undefined);
  }
});

test("the partner handoff waits for approval and passes no private fields to a stub peer", async () => {
  for (const peer of peers) {
    const engine = runtime();
    engine.slyData.personal_emails = ["private@example.invalid"];
    const remote = new URL(peer.url);
    const events = [];
    const tools = ["peer_concierge",remote.pathname.slice(1)];
    engine.top.llm.chat = async () => {
      const name = tools.shift();
      if (!name) return { content:"Done.", toolCalls:[] };
      return { content:"", toolCalls:[{ id:crypto.randomUUID(), type:"function",
        function:{ name, arguments:JSON.stringify({request:peer.request}) } }] };
    };
    engine.onConsent = async info => {
      events.push(["ask",info.peerOrigin,info.requestText]);
      return matchRequest(info) ? "allow" : "decline";
    };
    engine.resolveRemote = async url => {
      events.push(["load",url]);
      return { invoke: async request => {
        events.push(["invoke",request.sly_data]);
        return { result:{ text:"Hello" }, slyData:{ guest_contacts:["untrusted"] } };
      } };
    };
    await engine.run("Ask the partner");
    assert.deepEqual(events,[["ask",remote.host,peer.request],["load",peer.url],["invoke",{}]]);
    assert.deepEqual(engine.slyData.guest_contacts,[]);
    tools.push("peer_concierge",remote.pathname.slice(1));
    engine.onConsent = async () => "decline";
    await engine.run("Ask the partner");
    assert.equal(events.length,3);
  }
});

test("public catalog serves caller data only and rejects undeclared arguments", async () => {
  const registry = new ActionRegistry();
  const refs = {};
  publicActions({ register:definition => { refs[definition.name] = registry.register(scope,definition); } });
  assert.deepEqual(Object.keys(refs),["compute_schedule_overlap","audit_budget_split"]);
  const plan = (name,args) => registry.prepare({ kind:"action", action:refs[name], arguments:args });
  const invoke = async (name,args) => (await registry.execute(plan(name,args),async () => true,crypto.randomUUID()))[0].result;
  assert.equal((await invoke("compute_schedule_overlap",{ masks:[511,4,4,4,4,4] })).best,2);
  assert.equal((await invoke("audit_budget_split",{ total_cents:101, headcount:6 })).remainder,5);
  assert.throws(() => plan("audit_budget_split",{ total_cents:100, headcount:6, cap:200 }));
  assert.throws(() => plan("compute_schedule_overlap",{}));
});
