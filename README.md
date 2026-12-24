# MeetupWeave

A browser-native meetup planner for 6–30 people. Find a shared time, check a menu against overlapping requirements, and split the bill down to the last cent. No account, backend, analytics, npm install or build step.

## A one-minute demo

1. Open the hosted page and choose **Review my plan**. For Community Dinner, all 12 can make Saturday at 6 PM. Twelve harvest bowls plus other costs come to $216, or $18 each. Open **Runtime trace** to see which agents and tools ran.
2. **Sample scenarios → Hackathon Lunch** has two missing portions and a gluten-free conflict. Edit Dietary plan: choose 18 black bean tacos. The $240 total fits the local cap. In **Study Group**, give Guest 6 Saturday at 3 PM under **Edit guests** to get full overlap.
3. Expand **Privacy & sly_data firewall**. Add private contacts, then inspect the allowed aggregates and denied fields. **Find a peer** → choose a partner → **Decline**. No partner request should appear in the browser network panel.
4. Try **Save draft** or **Lock plan**. Review the snapshot before confirming. Lock requires full attendance, meal coverage and a passing private cap check. **Saved plans** opens editable copies without private contacts or a cap. Nothing is booked, paid or emailed.

## Run and verify

Serve the folder over HTTP(S), not `file://`. With the [official spec repository](https://github.com/cognizant-ai-labs/agentic-web) next to this folder as `spec-repo`, use Node 22+ and Chrome:

```sh
# From this directory
node --test 'tests/*.test.mjs'
node ../spec-repo/skills/agentify-website/scripts/build_network.mjs meetup_weave.hocon --manifest agent-manifest.json --check
node ../spec-repo/skills/agentify-website/scripts/serve_site.mjs . --host 127.0.0.1 --port 8173
```

Open <http://127.0.0.1:8173/>. In a second terminal, from this directory:

```sh
cd ../spec-repo
node conformance/check_site.mjs http://127.0.0.1:8173/ --local-site --scripted-only
```

The checker always warns about loopback HTTP (S2). Recheck the **published HTTPS folder** without `--local-site` to verify hosting, including CORS. Scripted checks do not validate a live model or contact peers.

## Two paths through one network

**Keyless** uses a deterministic tool selector (`walkthrough.js`) instead of inference. The reference engine still runs the published graph, action registry, approvals and trace. Use the graph nodes, prompts or short requests about schedules, meals, costs, peers, saving or locking. Unknown questions yield a brief, not invented answers.

**BYOK** uses the standard **Model settings** panel. Choose Otari, OpenRouter or an OpenAI-compatible provider with browser CORS and tool calling. Advanced settings accepts a model and provider base URL. Saving reloads the tab. The runtime stores the setup in the browser; delete it in Advanced settings and close the tab to end use. On loopback the reference runtime may also share key cookies across ports on the same hostname. Use a dedicated origin and avoid shared browsers for private setups.

| Agent | Local site actions |
| --- | --- |
| `meetup_coordinator` | `inspect_event_brief`, `save_draft_plan`, `lock_event_plan` |
| `schedule_solver` | `compute_schedule_overlap` — nine local-time slots; earliest maximum wins |
| `dietary_planner` | `check_dietary_plan` — one serving per guest; lowest-cost compatible menu |
| `budget_auditor` | `audit_budget_split` — integer cents; remainder guests pay one cent more |
| `peer_concierge` | `list_peer_directory` — two approved public questions |

The runtime prefixes action names with `website_`. Both writes are marked irreversible and require separate, one-use approvals. The other five actions only read. Meal labels are illustrative, not a guarantee against allergen cross-contact.

## Data boundary and peers

- Guest labels, emails and exact reserve live in in-memory `sly_data`. Only the local budget check reads the cap; only its comparison leaves that check. The saved localStorage snapshot contains event settings and anonymous guest constraints, not those private fields. Reload clears them.
- BYOK sends **typed messages** and aggregate tool results to the selected router. Do not type private details into chat. The input guard rejects recognizable contact and cap values, not every possible paraphrase.
- [Harborlight Library of Things](https://harborlight-2nu.pages.dev/harborlight) handles a generic equipment inquiry. [Lingo Bridge](https://lingo-bridge-271272218381.us-central1.run.app/lingo_bridge) translates a sample welcome. Keyless discovery reads only a public manifest after approval. In BYOK, a one-time consent card gates the exact preset request. The caller runs the partner network locally on its own model budget. No private context passes either way. Partner availability and CORS depend on those sites.
- Another agent site can target `<site-folder>/meetup_weave`. The public action bridge exposes **only** two stateless reads. Example arguments: `compute_schedule_overlap({"masks":[511,4,4,4,4,4]})` → best index 2. Bits 0–8 encode noon, 3 PM and 6 PM for each of three days, in order. `audit_budget_split({"headcount":6,"total_cents":101})` → base 16 cents, five guests pay 17. No caller can query an organizer’s plan through this bridge.

## Publish

Publish this directory at the root of a GitHub Pages project. Keep `.nojekyll`, `.well-known/`, `runtime/` and `bridge/`. Asset and discovery paths are relative, including when served under `/meetup-weave/`. The network URL is the site folder plus `meetup_weave`, not the JSON filename.

Public GETs of `agent-manifest.json`, `meetup_weave.network.json`, `links.json`, `agent-mcp.json` and both discovery files require `Access-Control-Allow-Origin: *`. Allow framing of `bridge/action-bridge.html`. There is no server-side MCP facade. No coded tools are required.

Edit `meetup_weave.hocon` and `agent-manifest.json` as sources, then rerun the build command without `--check` to regenerate the network, discovery and bridge metadata. Keep `peers.js` aligned with the network’s peer URLs.

MIT for original code. The unmodified [reference runtime](runtime/README.md) retains its [Apache 2.0 license](runtime/LICENSE.txt). Local Nunito is distributed under the [SIL OFL](fonts/Nunito-OFL.txt).

<details>
<summary>Illustration credit</summary>

`supper.webp` — generated with the built-in image generation tool, then encoded as WebP. Prompt:

> Panoramic 2.45:1 editorial spot illustration for a beautifully art-directed indie community event planner. A lively intimate outdoor community supper in a garden. Side-view from slightly above. A single long table with a terracotta and cream checked gingham tablecloth covered with bread, salad and glasses, five diverse adult friends sitting around it and sharing food, good conversation, one person passing a platter. Graphic hand-painted people with tiny simple facial features, inky dark hairstyles, shirts in burnt orange, ochre, cream stripes and deep teal. Silhouettes of sage olive bushes and dark forest green branches at right frame the people. A single low arcing strand of bistro string lights overhead. A small flat round apricot sun and tiny stylized flying birds in the sky. Grounded, warm editorial screenprint, midcentury folk gouache illustration in opaque layered cut-paper shapes and subtle risograph grain, strong bold negative space, ink line accents, cheerful and very stylish. Limited palette: warm cream paper background (#FCF7EB), terracotta, apricot, mustard and muted sage, almost black pine green. The vignette is composed across the full wide frame, people quite large, pale empty cream sky, some loose little grass and leaf details on the very left. No hard vertical edge at left; art tapers off there onto blank cream paper. NO text, NO letters, no border, no mockup, no interface, no logo, not a photograph, no gradients, no 3D.

</details>
