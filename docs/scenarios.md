# Podcap Revenue Scenarios & Market Model

*Companion to [strategy.md](strategy.md). Research refreshed December 13, 2026. All forward-looking numbers are models built on cited benchmarks and labeled judgment weights — not forecasts. Where a figure is founder-reported or unaudited, it says so.*

**Load-bearing assumption:** everything below rests on the claim that *professionals will pay $15–50/mo for personalized podcast monitoring*. No one has paid anything yet. Evidence that would confirm it: pilot clients renewing at real prices. Evidence that would break it: fewer than 2 of 10 pilot users converting. The cheap way to check before committing money: the 15-conversation + concierge-pilot sequence in strategy.md Part 3, total cost under $1,000. The model tells you what each outcome is worth; only the pilot tells you which outcome you are in.

## 1. What the December 13 research changed

Four updates to the December 12 strategy doc, all material:

1. **Podscan was acquired (November 2026).** An audio-advertising company bought the category leader[^ps1][^ps2]. Two readings, both live: a new owner with ad-tech distribution could expand downward and crowd the entry tier (it already gives free brand monitoring to verified domains), or it could neglect the indie/self-serve segment and leave room beneath its $100/mo floor. Either way, "Podscan's pricing" is now a snapshot of a company in transition, not a stable anchor.
2. **Catalog coverage costs more than the doc said.** The doc budgeted Listen Notes at "~$200/mo." The published pricing is a $200 base fee *plus usage*: 5,000 requests included, then $1.60 per additional 1,000 up to 1M requests/mo[^ln]. At realistic monitoring scale that is ~$352/mo at 100k requests and ~$1,792/mo at 1M requests — 2–9× the doc's line before transcription ($0.01/min after 3,000 included minutes[^ln]). This changes which B2B client counts are profitable (§5).
3. **Snipd's revenue figures did not survive verification.** The doc's "~$60k/mo, break-even, 4 staff" line traces to unaudited third-party estimates; the fresh search found no reliable 2025–2026 revenue, user, or subscriber figure for Snipd, Podsnacks, Recast, Dot, or TL;DL[^comp]. Treat "the category's best case is Snipd at roughly break-even" as directionally supported but numerically unverified.
4. **The "you follow 40 podcasts" persona is the tail, not the median.** US monthly listeners average ~3.5 regularly-listened titles (Sounds Profitable/Signal Hill, June 2024, n=5,071)[^sp]; UK weekly listeners average ~5 shows/week and subscribe to ~6.1 series (Ofcom, April 2024)[^ofcom]; ~20% of US monthly listeners regularly listen to 5+ shows[^sp]. No survey reports a 10+ share, and no professional-FOMO statistic exists. The wedge therefore targets the ~20% heavy tail — the occupational breadth-followers — not the average listener. This tightens the TAM honestly (§3) and sharpens the positioning: sell to the person whose *job* requires breadth, because they are the only ones who already follow 20–40 shows.

## 2. Market size, with the arithmetic shown

| Layer | Size | Derivation and source |
|---|---|---|
| US monthly podcast listeners | 167M (58% of 12+), 2026 | Edison Infinite Dial 2026, all-time high[^edi] |
| US weekly listeners | 130M (45%), 2026 | Same[^edi] |
| Global monthly listeners | 619.2M projected, 2026 | eMarketer via DemandSage; modeled estimate[^gl] |
| US podcast ad revenue | $2.9B (2025), ~$3.0B (2026) | IAB/PwC; eMarketer's $3.4B uses a different methodology[^iab] |
| Heavy listeners (5+ shows) | ~20% of monthly listeners ≈ 33M US | Sounds Profitable/Signal Hill 2024 distribution[^sp] |
| **Wedge TAM** (heavy × breadth-occupation) | **~2–4M US** (assumption-driven) | Overlap of the 33M heavy tail with breadth occupations (investors, PMs, consultants, comms, analysts); the occupation share is a labeled assumption, no survey found |
| Realistic serviceable market for a solo founder | ~10k–100k | Reachable via community participation + 50–200 SEO pages in 1–2 niches within ~18 months |
| 12-month obtainable | 30–800 paying customers | Consistent with the scenario models in §5 |

Media-monitoring context for the B2B path: the global market is $5.4–6.3B (2025) growing 10.5–17% CAGR across the four major estimates[^mm], of which software platforms are roughly a third (~$1.86B, IMARC-reported 32.7% share)[^mm]. Buyer budget benchmarks: self-serve monitoring $1k–15k/yr, team/agency $15k–75k/yr, enterprise $75k–300k+/yr — procurement benchmarks, not audited spend data[^mm].

## 3. The funnel, benchmarked

Every scenario in §5 is built from these rates. Sources and dates inline; the two weak ones are flagged.

| Step | Bear | Base | Bull | Anchor |
|---|---|---|---|---|
| Visitor → signup | 2% | 3% | 5% | 2–5% typical, 7.1% low-friction, 2.2% with card (1Capture, Aug 2025)[^fun] |
| Signup → activated (first summary viewed) | 25% | 40% | 55% | Podcap's own gate (≥40%) from strategy.md; no external benchmark found |
| Activated → paid | 2% | 5% | 8% | Freemium conversion; paid-newsletter median is 0.62% of free readers (beehiiv, Jun 2026)[^nl], Substack typical 1–3%[^nl]; the strategy doc's gate is 3–10% |
| Monthly churn (paid) | 10% | 7% | 4% | Consumer subscription apps 5–10%/mo is a planning range with weak sourcing; SMB B2B 3–5%/mo (2025 benchmarks)[^fun] — a prosumer tool sits between |

Steady-state paid subscribers ≈ (new paid per month) ÷ (monthly churn). Traffic is the model's softest input: founder-led community participation plus SEO compounding, modeled at 1,500 / 5,000 / 15,000 visitors-per-month by month 6 for bear/base/bull. No reliable benchmark exists for community-post conversion — founder reports are anecdotal[^fun] — so traffic is where the model is most likely to be wrong, and §7 says what to measure first.

One mechanism for closing that softness has evidence behind it (researched December 13, 2026): public programmatic pages built from data the pipeline already generates — episode-summary pages for the episode-utility query cluster and editorial "best podcasts for [profession]" pages for the discovery cluster — shipped in disciplined cohorts and gated on keyword-volume validation, since no reliable monthly volumes exist for these queries yet (full playbook and sources: strategy.md Part 4). SEO compounds in months from a new domain, so it does not change the 12-month tables below; it is the year-two amplifier of the bull case, conditional on that validation.

## 4. Willingness to pay, verified

Published prices, October–December 2026: Stratechery Plus $15/mo[^wtp]; AI executive briefings $12–49/mo tiers[^wtp]; NewsFlick $9–30/mo promotional ($30–64 list)[^wtp]; Executive Intelligence Brief CHF60/mo weekly, CHF120 daily, CHF450 team[^wtp]; Debriefing competitor monitoring $80–320/mo[^wtp]. B2B anchors: Podscan $100–200/mo self-serve tiers (and $5,000–10,000/mo enterprise; a secondary page shows $2,500/$5,000 — a version inconsistency on their own site)[^ps3]; Rephonic $99–299/mo[^comp]; Podchaser Pro ~$5,000/yr for three users (reported, quote-based)[^comp].

The bands that matter: **$10–25/mo** for individual professional curation, **$25–75/mo** for serious executive monitoring, **$80–320/mo** for specialist analyst/investor intelligence[^wtp]. Podcap's wedge price of $15/mo sits at the bottom of the first band — defensible, but it means the consumer wedge must win on *unlimited feeds + personalization*, not on price alone, because $15/mo buys a lot of curation in this market. The B2B ladder ($150–350/mo team tier) sits in the documented gap between Rephonic's $99 and Podscan's $100+ per-seat floors.

Modeling note (December 13): the tables in §5 price the wedge at $15/mo — the bottom of the first band. $19 is defensible on these comparables and would lift every consumer figure ~27% at the same conversion and churn; the tables keep $15 as the conservative case.

## 5. Scenario models

### 5a. Consumer wedge — Podcap personal monitoring at $15/mo

| | Bear | Base | Bull |
|---|---|---|---|
| Visitors/mo (month 6+) | 1,500 | 5,000 | 15,000 |
| Signups/mo | 30 | 150 | 750 |
| Activated/mo | 7.5 | 60 | 412 |
| New paid/mo | 0.15 | 3 | 33 |
| Steady-state paid subs | ~1 | ~43 | ~825 |
| MRR | ~$15 | ~$645 | ~$12,375 |
| AI + infra cost/mo | ~$15 | ~$122 | ~$2,112 |
| **Net MRR** | **~$0** | **~$525** | **~$10,275** |
| **Net annual** | **~$0** | **~$6,300** | **~$123,000** |
| Probability weight | 55% | 35% | 10% |

AI cost per paying user assumed at $2.50/mo (transcripts mostly free from feeds; summaries + matching at 20–30% of revenue per the strategy gate — and now measurable per user via `npm run metrics`). Probability weights are judgment anchored to base rates: the median earning indie SaaS makes ~$145 MRR, 23.6% of earning indie startups reach $1k MRR, and 6.1% reach $10k MRR (dataset of 3,787, grade-B source, Jul 2026)[^indie] — which is why the bull weight (10%) is *above* the 6.1% base rate only because Podcap enters with a working product, and the bear weight (55%) reflects that "effectively no revenue" is the modal indie outcome.

**Expected value: ~$14,500/yr net.** The distribution is what matters: most likely outcome is roughly nothing, with a 10% tail worth ~$123k/yr.

### 5b. B2B Option A — Vertical podcast intelligence ("[Industry] Signal"), ~$4k/yr per client

| | Bear | Base | Bull |
|---|---|---|---|
| Clients at month 12 | 0 | 10 | 30 |
| Average ACV | — | $4,000 | $5,000 |
| Revenue/yr | $0 | $40,000 | $150,000 |
| Data + LLM COGS/mo | ~$200 (idle) | ~$2,000 | ~$3,500 |
| **Net/yr** | **−$2,400** | **~$16,000** | **~$108,000** |
| Probability weight | 50% | 35% | 15% |

COGS uses the corrected Listen Notes math (§1): one vertical's catalog monitoring at 100k–500k requests/mo plus transcription plus catalog-scale LLM matching runs ~$1,000–2,500/mo at base scale[^ln]. The bear case still burns ~$200/mo idle API base fees — the pilot's ~$200/mo is a permanent floor once catalog monitoring starts. Weights reflect that B2B demand is *easier to verify* (budgets exist, buyers are findable) but require sales effort a solo founder must supply: hence a fatter bull than consumer (15% vs 10%) and a slightly thinner bear (50%).

**Expected value: ~$20,600/yr net.** Same shape as the consumer path — coin-flip on zero, six-figure tail — but the tail is more defensible: Podscan's 100+ customers at $100–200/mo prove the budget exists[^ps2], and Podscan's own story (≈$10k MRR April 2025 → ≈$6k June 2025 after one large customer left, against ~$10k/mo costs)[^ps2] is the cautionary tale about concentration and COGS that the model's bear case already prices in.

### 5c. Options B, C, D — briefly, because they were explored

**Option B (self-serve under Podscan's floor, $29–49/mo):** the fresh evidence strengthens the doc's skepticism. Podscan's blended revenue per account is under $60/mo across 100+ customers[^ps2] — even the leader struggles to hold pricing above that band — and its new owner already gives free brand monitoring away[^ps3]. Modeled EV ~$8k/yr (weights 60/30/10, ceiling ~$60k/yr). Weakest of the four; skip.

**Option C (digest/alerting API infrastructure):** near-term EV ~$5k/yr (long sales cycles, small market), but near-zero competitive risk and it reuses the pipeline as-is. Not a business you'd start on purpose in 2027; a real option if a pilot client asks to embed the pipeline. Keep, don't build.

**Option D (concierge pilot, 3–5 clients at $200–500/mo):** $600–2,500 MRR against ~$200/mo API cost plus founder hours. Its value is not the revenue — it is that four weeks of real clients converts every assumption in §3 into measured numbers. It is the highest information-per-dollar move available, which is why it is the recommendation, not a business model.

## 6. Weighted outcomes, side by side

| Path | P(~$0) | E[net/yr] | Bull tail (net/yr) | Time to know |
|---|---|---|---|---|
| Consumer wedge ($15/mo) | 55% | ~$14,500 | ~$123,000 | 6–12 mo (traffic + conversion) |
| B2B Option A (vertical signal) | 50% | ~$20,600 | ~$108,000 | 6 weeks (pilot) + 12 mo |
| Option B (undercut Podscan) | 60% | ~$8,000 | ~$60,000 | 3–6 mo |
| Option C (API) | 70% | ~$5,000 | ~$40,000 | 12+ mo |
| Do nothing (personal tool + portfolio) | — | $0 cash, real portfolio value | — | — |

Read this table as: **both main paths are worth ~$15–21k/yr in expectation, half of the probability mass is at zero, and the six-figure outcomes live in a 10–15% tail.** That is the quantified version of the strategy doc's "$0–500k/yr in expectation, not a venture outcome" — and it is the number that should discipline any instinct to spend heavily on either path before the pilot reports.

## 7. Sensitivity — what flips the conclusion

- **Consumer path becomes interesting** if activated→paid holds ≥8% *and* churn ≤5%/mo: base case then sustains ~120 subs ≈ $1,800 MRR on the same traffic. It becomes dead if conversion lands at the newsletter median (0.62%): steady-state is ~5 subs. The entire consumer bet lives between those two numbers, and only the pilot measures them.
- **B2B Option A becomes unattractive** if catalog monitoring needs >1M requests/mo before ~20 clients (COGS ~$1,800/mo[^ln] eats the margin at 10 clients) or if Podscan's new owner cuts entry pricing below ~$50/mo. It becomes compelling if one vertical's monitoring fits under ~300k requests/mo — a testable engineering question that costs almost nothing to check before selling.
- **The single most leveraged real-world variable is the pilot's conversion count**, because it replaces three modeled rates (activation, conversion, churn) with measured ones. Everything else in the model is second-order.
- **Acquisition evidence (added December 13) does not move the year-one numbers but conditions the bull case.** AI-referred traffic converts at 1.18–5× organic but at ~2.6% of organic volume[^seo] — a trickle; programmatic episode pages are the plausible path to the 15,000-visitors/mo bull input, but only if keyword tools confirm real query volume and early pages index. If either fails, keep the traffic assumptions and the 55/35/10 weights — nothing else in this model depends on SEO.

## 8. Conclusions

1. **The strategy doc's direction survives contact with harder numbers.** Fresh research strengthened two of its three pillars: the B2B budget ladder is real and now better anchored (media-monitoring software ~$1.9B of a $5.4–6.3B market[^mm]; verified $80–320/mo specialist-intel pricing[^wtp]), and the consumer category's fragility is confirmed — with the correction that its supposed best case (Snipd) has no verifiable numbers at all.
2. **Neither path justifies full-effort building on expectation.** E[net] of ~$15–21k/yr with a ~50% chance of zero is side-project math, not quit-your-job math. The doc's own kill criteria were right; they now have a price tag attached.
3. **The rational next spend is ~$200/mo and six weeks, not code.** Run the Option D concierge pilot in one vertical. It is the only move that converts the model's three softest assumptions into measurements, and its cost is ~1% of what a wrong full build would waste. Ship the pilot on the product as it exists — OPML import, alerts, digests, and the metrics CLI were built for exactly this.
4. **If the pilot converts (≥2 of 3 renew, or ≥5 of 15 conversations surface budgeted need):** go B2B Option A, price at $150–350/mo team tier, and expect ~$16k/yr net at 10 clients with a $108k tail — while watching COGS against the corrected Listen Notes math. **If it misses:** stop, keep Podcap as the personal tool and portfolio piece, and the total cost of finding out was under $1,000.
5. **One strategic watch-item:** Podscan's acquisition cuts both ways. Re-check its pricing and free tier quarterly; if the new owner squeezes the $100–200 band, the wedge's price umbrella narrows and the consumer path weakens further.

## Sources

[^edi]: Edison Research/SSRS, *The Infinite Dial 2026* / *The Podcast Consumer 2026* (Nov 2026): 167M US monthly (58% of 12+), 130M weekly (45%).
[^gl]: eMarketer via DemandSage: 619.2M global monthly listeners projected 2026 (modeled).
[^iab]: IAB/PwC: $2.9B US podcast ad revenue 2025; ~$3.0B 2026; eMarketer $3.4B (different methodology). PPC Land/VAB (Sep 2026) for podcast share of digital audio.
[^sp]: Sounds Profitable × Signal Hill, *The Podcast Landscape 2024* (fielded Jun 2024, n=5,071): 3.5 titles regularly; 20% listen to 5+; Cumulus/Signal Hill *Podcast Download* Fall 2024 (4.9 shows/wk) and Spring 2025.
[^ofcom]: Ofcom Podcast Survey 2024 (Apr 2024): ~5 shows/wk, ~6.1 series subscribed, UK weekly listeners.
[^ps1]: product.ferryman.app (Nov 24, 2026): audio advertising company acquired Podscan.
[^ps2]: bizgut.com and kaeda.co founder-profile compilations (2026): Podscan ≈$10k MRR Apr 2025, ≈$6k MRR Jun 2025, 100+ customers, ~$10k/mo costs; founder-reported, unaudited.
[^ps3]: podscan.fm/pricing and /brand-monitoring (accessed Dec 2026): $100/$200/$5,000/$10k+ tiers; secondary page shows $2,500/$5,000 (site inconsistency); free brand monitoring for verified domains.
[^comp]: Rephonic pricing pages and Podchaser Pro pricing coverage (rephonic.com blog, podpitch.com, millionpodcasts.com, 2026): Rephonic $99/$149/$299/mo; Podchaser Pro ~$5k/yr for 3 users (reported). No verifiable 2025–26 revenue/user figures for Snipd, Podsnacks, Recast, Dot, TL;DL.
[^fun]: 1Capture SaaS benchmark (Aug 2025) via Build Up Labs: visitor→signup 2–5% (7.1% low-friction, 2.2% card-required); trial→paid 14–25% (median 18.5%); SMB B2B logo churn 3–5%/mo. Consumer-app churn 5–10%/mo is a planning range with weak sourcing. Indie base rates: dataset of 3,787 earning startups (Jul 2026, grade B) via receiptsearn.com: 23.6% ≥$1k MRR, 6.1% ≥$10k MRR, median ~$145 MRR.
[^nl]: beehiiv first-party data via destinicopp.com (Jun 2026): paid-newsletter free→paid median 0.62%; Substack community analyses (Aug 2025): 1–3% typical, 5–10% upper benchmark.
[^mm]: Media monitoring market: Research and Markets/Mordor $5.40B (2025) → $5.99B (2026), 10.99% CAGR; Fortune Business Insights $6.30B → $7.34B, 12.3% CAGR; Business Research Company $5.63B → $6.57B, 16.9% CAGR; IMARC via OpenPR $5.70B with 32.7% software share. Buyer budgets and ACVs are procurement benchmarks from the same coverage, not audited data.
[^ln]: listennotes.com/api/pricing (accessed Dec 2026): Free 150 req/mo; Pro $200 base fee in any month with usage, 5,000 requests included, $1.60/1k to 1M, $1.30/1k from 1–5M; transcription $0.01/min after 3,000 included. Worked examples: 100k req/mo ≈ $352; 1M req/mo ≈ $1,792.
[^wtp]: Published pricing, Oct–Dec 2026: stratechery.com ($15/mo); execintelbrief.com (CHF60/120/450); newsflick.ai ($9–64); debriefing.io ($80–320); inklessdaily.com ($12–49). Bands are synthesis of these comparables.
[^indie]: see [^fun].
[^seo]: AEO/SEO evidence: [SEO Works 95-property benchmark (Sep 2025–Aug 2026)](https://zenodo.org/records/23040388/files/ai-referral-traffic-2026-benchmark-paper.pdf?download=1) — AI sessions 2.6% of organic, 1.18× conversion; [kozec.ai cross-study 4–5× premium (Jun 2026)](https://kozec.ai/ai-sourced-traffic-conversion-rates-vs-organic-search/); [searchenginejournal.com (Nov 2026)](https://www.searchenginejournal.com/ai-visibility-isnt-a-sham-most-ways-of-measuring-it-are/594405/) — ChatGPT ≈0.62% of Google organic. Programmatic playbook and remaining sources: strategy.md Part 4 (added December 13, 2026).
