# Slambook

### Get paid for what you wrote in your books

*Whitepaper · December 2026 · Algorand testnet edition*

---

## 1. Abstract

Slambook pays people for the handwriting they leave in books: margin notes, underlines, doodles, and the inscriptions people write in gifts. A reader photographs an annotated page, and slambook scores it on a published rubric. A human reviewer confirms the score, and the slambook treasury pays the reader in USDC through **x402**, the open HTTP payment protocol. Settlement is on Algorand, and every payout is a real on-chain transaction that anyone can check.

The rating is deliberately small and explainable. There is no large AI model, no GPU and no paid API. Slambook measures what can be seen in the photo: ink, margins, colours, age and photo quality. A person judges what pixels cannot: whether the note actually *says* something. Every approval becomes training data, so the scorer learns the reviewers' taste over time.

This paper covers three things:
- why slambook exists and how it works end to end;
- how its technologies fit together;
- how the system changed from its first version, and what is still unfinished.

---

## 2. Why slambook exists

Books carry two texts: the one that was printed, and the one readers add. The second text is personal. It holds arguments with the author, a student's late-night insight, a grandparent's dedication, a date and a place. It is also the part of a book that nobody pays for.

Meanwhile, books have become raw material for AI. Court filings in *Bartz v. Anthropic* describe an AI lab buying physical books, removing their bindings and scanning the pages to train language models. Whatever one thinks of the legal outcome, the picture is clear: the value of books is being extracted at industrial scale, and the people whose books carry the most human layer get nothing.

Slambook turns that around. Instead of stripping books down to text for a model, it pays readers for the part only they could have written. The book stays on the reader's shelf. The reader keeps the page and gets paid for the marks on it.

---

## 3. How it works, end to end

```
 reader                     slambook                          Algorand
 ──────                     ────────                          ────────
 connect wallet ──────────▶ sign-in challenge
 sign once      ──────────▶ session token (12 h)
 enable USDC    ─────────────────────────────────────────────▶ asset opt-in (one time)
 upload photo   ──────────▶ store image · score instantly
                            status: In Review
                            reviewer: approve / adjust / reject
                            treasury pays via x402 ───────────▶ USDC transfer
 sees "Paid" + receipt ◀──  tx id stored ◀─────────────────── settled
```

1. **Connect a wallet.** The reader connects Pera, Defly, Lute or another Algorand wallet on testnet. Slambook never sees a private key.
2. **Sign in once.** The wallet signs a one-time challenge, and slambook issues a short-lived session token. The reader isn't asked to sign again for every upload.
3. **Enable USDC (once).** On Algorand, an account must *opt in* to an asset before it can receive it. The dashboard asks for this with one tap.
4. **Upload a photo.** The reader picks what the page is (a whole page, margin notes or an inscription), optionally adds the book's title, and sends the photo. The browser compresses it below 4 MB first.
5. **Instant score.** The photo is measured on arrival. The page shows an estimate straight away and moves to *In review*.
6. **Human review.** A reviewer sees the photo, the measured marks and any warning flags. They can nudge the score, add a meaning adjustment, approve or reject.
7. **Payout.** Approval triggers an x402 payment from the treasury to the reader's wallet. The amount is `score × 0.01 USDC × type multiplier`.
8. **Receipt.** The page turns *Paid* and links to the transaction on the Lora block explorer.

---

## 4. Code doc: architecture

### 4.1 The pieces

| Layer | Technology | Role |
|---|---|---|
| Client | React 19, Vite, Tailwind CSS v4, framer-motion | Landing, dashboard, review desk and the "how it pays" page. Mobile-first, because people photograph books with phones. |
| Wallets | Algorand wallet adapters (Pera, Defly, Lute, browser extensions) | Sign-in signatures and the USDC opt-in transaction. |
| API | Express 5, running as a Vercel serverless function | Uploads, scoring, the review queue, payouts and the x402 reward resource. |
| Database | Postgres on Neon | Users, contributions, stored images, review audits, settlements and training examples. |
| Payments | x402 v2 SDK (`@x402/core`, `@x402/express`, `@x402/fetch`, `@x402/avm`), GoPlausible facilitator | Real, signed, facilitator-settled USDC transfers. |
| Chain | Algorand testnet, USDC (asset 10458941) | Settlement and public receipts. |

### 4.2 The life of a contribution

Every upload follows one state machine:

```
Scoring ──▶ In Review ──▶ Approved ──▶ Paying ──▶ Paid
   │            │                        │
   └────────────┴──▶ Rejected            └──▶ PayoutFailed ──(retry)──▶ Paying
```

- **Scoring:** the photo is stored and being measured. With the measured classifier, this normally lasts only for the duration of the upload request.
- **In Review:** a score exists and waits for a person.
- **Approved → Paying:** the reviewer has fixed the final score. The payout job locks the row before any money moves.
- **Paid:** the facilitator settled the transfer, and the transaction id is stored.
- **PayoutFailed:** something went wrong, for example the wallet hasn't opted in or the network had a problem. The reviewer gets a Retry button.
- **Rejected:** the reviewer declined the page and gave a reason, which the reader can see.

### 4.3 Identity and sessions

A reader proves wallet ownership by signing a challenge. The server checks the signature and issues an HMAC-signed session token valid for 12 hours. The token is tied to the wallet address, so an upload is always attributed to the wallet that signed, never to an address typed into a form.

### 4.4 Images

Photos are stored in Postgres next to the contribution, along with a SHA-256 hash. An identical file uploaded twice is refused straight away. Only the uploader and the reviewer can fetch an image; images are never public.

### 4.5 Paying exactly once

Moving money twice is the worst bug a rewards system can have. Slambook guards against it in layers:

1. **A database lock.** A payout first moves the row from `Approved` (or `PayoutFailed`) to `Paying` inside a transaction. Two simultaneous clicks cannot both win.
2. **A unique settlement index.** The settlements ledger allows at most one settlement per contribution, and recording a settlement is idempotent.
3. **A strict reward resource.** The x402 endpoint only releases a reward while the row is `Paying`, only to the stored recipient, only for the exact stored amount, and only when the treasury itself signed the payment.
4. **Stuck-job recovery.** A `Paying` row older than five minutes can be picked up again, after first checking whether a settlement already exists.

### 4.6 Built to change chains

Payout sits behind a small interface:

```ts
interface PayoutProvider {
  network: string;
  pay({ contributionId, payTo, amountBaseUnits }): Promise<{ txId, network, payer, amountBaseUnits }>;
}
```

Algorand x402 is the first implementation. An Ethereum or Base implementation can be added beside it without touching the review flow or the database model.

---

## 5. How x402 works here

### 5.1 HTTP 402, finally used

HTTP has had a status code reserved for payments since the 1990s: **402 Payment Required**. It went unused for decades. x402 gives it a standard meaning:

1. A client asks for a resource.
2. The server answers **402** with a `PAYMENT-REQUIRED` header describing what to pay: the amount, the asset, the network and who gets paid (`payTo`).
3. The client builds a payment that matches, signs it, and repeats the request with a `PAYMENT-SIGNATURE` header.
4. The server hands that signed payment to a **facilitator**, a service that *verifies* it is valid and *settles* it on-chain.
5. The server answers **200** with a `PAYMENT-RESPONSE` header that carries the settled transaction id.

Network identifiers use the CAIP-2 standard. Algorand testnet is `algorand:SGO1GKSzyE7IEPItTxCByw9x8FmnrCDe`.

### 5.2 Turning a payment protocol into a payout

x402 is built for a *client paying a server*. Slambook needs the opposite: the platform paying a person. It solves this without bending the protocol, by making **the treasury the client**:

```
 treasury ── GET /api/x402/rewards/:id ──────────────────▶ 402  PAYMENT-REQUIRED
                                                            payTo = the reader's wallet
                                                            amount = the approved reward
 treasury ── GET … + PAYMENT-SIGNATURE (signed USDC) ───▶ facilitator: verify
                                                          facilitator: settle on Algorand
 treasury ◀── 200 + PAYMENT-RESPONSE (tx id) ─────────────
```

Each approved contribution has its own *reward resource*. Its price is the reward, and its `payTo` is the contributor. When the treasury "buys" that resource, the purchase *is* the payout: USDC moves from the treasury to the reader, settled by the facilitator. Both sides of the exchange are the official x402 SDK, so the headers, payload formats and signatures are standard and nothing is imitated.

The treasury client also has tight spend limits. It will only sign a payment that exactly matches the approved amount and recipient, and only up to that amount.

### 5.3 The facilitator

Slambook uses the **GoPlausible** facilitator for Algorand. It checks that the signed transfer is valid and broadcasts it. It also covers the network fee, so neither the treasury nor the reader needs spare ALGO for a payout.

### 5.4 Evidence

These are real transfers on Algorand testnet, made with the code described here:

| Amount | Route | Transaction |
|---|---|---|
| 0.10 USDC | treasury → reader | `GQ7A4H53LA5NIKFWQLHR4SKPVVTFUZIKMR2Y2N6TC2YIKNHMWVXA` |
| 0.05 USDC | treasury → reader | `OMRVIPIXFPECBNWOCQVUU5EXGSKTGXUU2UQ5W74BFC2FZTCOPXSA` (confirmed in round 69804933) |

The second payout was timed from the first request (the one that returns 402) to the decoded `PAYMENT-RESPONSE`: **6.39 seconds**. That is a single measurement on testnet, including the round trip to the facilitator and block confirmation. It is not a guarantee, and it has not been benchmarked.

---

## 6. How the rating works

> **Status:** built and tested. It scores at upload in about 150 ms on a CPU. The starting weights are hand-tuned on sample pages and will be calibrated with real photos. The exact numbers are in the [yellow paper](yellow-paper.md).

### 6.1 Design goals

- **No large AI model, no GPU, no API key.** Scoring must run inside the ordinary API on free hosting.
- **Explainable.** Every point should trace back to something measured on the page.
- **Instant.** A page is scored while it uploads, with no queue and no server that has to wake up.
- **Honest about its limits.** What the machine cannot see, a person decides.

### 6.2 The pipeline

```
photo
  │  1. normalise: fix rotation (EXIF), resize, balance white on the paper
  ▼
  │  2. find the page: ignore the table or hand around it
  ▼
  │  3. find ink: compare each pixel with its local background, so shadows
  │     and uneven light are not mistaken for ink
  ▼
  │  4. measure features
  │       • ink coverage           how much of the page is marked
  │       • margin ink             ink outside the printed text block
  │       • ink colours            how many distinct pen colours appear
  │       • faint ink              light grey strokes, typical of pencil
  │       • underlines             long horizontal pen strokes under the print
  │       • spread                 how far across the page the marks reach
  │       • paper yellowing        warmth of the paper tone
  │       • print vs hand          printed lines repeat at a steady rhythm;
  │                                handwriting does not
  │       • photo quality          sharpness, exposure, glare
  ▼
  │  5. fingerprint: a perceptual hash, to spot photos of the same page
  ▼
  │  6. visual marks (0–10 each), weighted by upload type
  ▼
score (0–100) + flags + a per-feature breakdown for the reviewer
```

**Print vs hand** relies on rhythm. A block of printed text produces a row-by-row darkness profile with a steady, repeating beat, one peak per printed line. Handwriting breaks that rhythm: it wanders, slants and sits in the margins. Ink that lies outside the printed block, ink in colour, and ink that breaks the rhythm all count as evidence of a human hand.

**The perceptual hash** reduces a photo to a 64-bit fingerprint of its overall structure. Two photos of the same page, even from slightly different angles, produce fingerprints only a few bits apart. A distance of 6 bits or fewer marks a *possible duplicate*.

### 6.3 Marks and weights

The measured features roll up into a handful of visual marks:

| Mark | What it reflects |
|---|---|
| Handwriting | How much of the marking is human, not print. |
| Effort | How much meaningful marking there is. |
| Margins | Notes placed outside the printed text. |
| Visual character | Colours, doodles, diagrams, underlining systems. |
| Age & layers | Yellowed paper and several inks or hands. |
| Photo quality | Not a value mark: it scales confidence, so a blurry photo can't swing the score. |

Each upload type weighs the marks differently. Margin notes reward margins and handwriting (30% each). Inscriptions reward handwriting and age (35% each). Whole pages reward the amount of marking, which is capped at 30% so scribbling alone can't buy a high score. The weights are published in the yellow paper, so the score is never a mystery number.

### 6.4 Flags

The scorer never rejects anything on its own. It raises flags for the reviewer:

| Flag | Meaning |
|---|---|
| `no_handwriting` | No human marks found. |
| `printed_only` | Only printed text detected. |
| `low_confidence` | The measurements disagree or are borderline. |
| `poor_photo` | Blurry, too dark, or glare-heavy. |
| `possible_duplicate` | Very similar to an earlier upload. |

### 6.5 The human part: meaning

Pixels can show *that* someone wrote. They cannot show *what* they wrote. Arguing with the author, a fresh idea, a personal memory, a specific name or date: those need a reader.

So the reviewer has a **meaning adjustment from −20 to +20**, which sits next to the measured score. A dense page of nonsense scribbles can score well on effort, and the reviewer pulls it down. A single sharp line in the margin scores little on ink, and the reviewer lifts it. The final score is the measured score plus the meaning adjustment, kept between 0 and 100.

### 6.6 The learning loop

Every decision teaches the scorer:

1. On approval or rejection, slambook stores the page's measured features, its type, the measured score, the meaning adjustment and the final outcome as a **training example**.
2. A training script fits a small **ridge regression**, a linear model that resists overfitting, on standardised features. It learns which measurements best predict the scores the reviewers actually give.
3. The script writes a weights file. Once enough examples exist, the API uses the learned weights instead of the hand-tuned starting ones.

The model is tiny, a weighted sum of a dozen or so numbers, so training takes seconds on a laptop and needs no cloud notebook or GPU.

### 6.7 From score to money

```
reward (USDC) = final score × 0.01 × type multiplier

whole page ×1   ·   inscription ×1.2   ·   margin notes ×1.45
```

The calculation uses integer atomic units (USDC has 6 decimals) and rounds down, so there is no floating-point drift. For example, 82/100 on margin notes pays 82 × 0.01 × 1.45 = **1.189 USDC**. The per-point base rate is a configuration value.

### 6.8 Trade-offs, stated plainly

| Pro | Catch |
|---|---|
| Free and runs anywhere; no GPU, no API key | It cannot read: meaning is entirely the reviewer's call |
| Instant; no queue, no sleeping server | It rewards quantity: heavy scribbling scores high until a reviewer steps in, so effort's weight is capped |
| Explainable; every point traces to a measurement | Lighting can fool it: warm lamp light can look like aged paper, and shadows can look like ink |
| Deterministic; the same photo always gets the same score | Telling print from handwriting without a model is imperfect on messy pages |
| Private; photos never leave slambook's server | Cold start: the first weights are hand-tuned guesses until real reviews accumulate |
| Learns cheaply from every review | It learns one reviewer's taste if only one person reviews |

---

## 7. How it changed

Slambook began as a hackathon project at **Innofusion on 23 August**. The idea was solid; the execution had clear gaps.

### 7.1 Before and after

| Area | The first version | Now |
|---|---|---|
| Rating | One opaque number from a hosted language model. Text-only uploads even received a *random* score. | A published rubric. Measured marks with weights, flags and a per-feature breakdown, plus a human meaning adjustment. |
| Payment | A hand-rolled imitation of x402. A transaction id pasted into a header stood in for a payment, no facilitator was involved, and replays were not prevented. | The official x402 v2 SDK on both sides. The treasury signs a real payment, and the GoPlausible facilitator verifies and settles it on-chain. |
| Payout amount | A flat $0.01, whatever the score. | `score × 0.01 × type multiplier`, in exact atomic units. |
| "Demo mode" | Without a key, contributions were marked settled without any payment. | Removed. Nothing is marked paid without a settled transaction. |
| Review flow | Three manual steps: score, then a "term sheet", then approve. | One screen: adjust, then approve and pay. Keyboard shortcuts make a correct score one keystroke. |
| Network | A request body could choose mainnet. | Testnet only, fixed on the server. |
| Interface | A single 1,600-line component, heavy with jargon ("sovereign", "multi-agent", RFC numbers), with developer tools shown to readers and 8–10 clicks before the first upload. | Separate pages and components, short copy, one obvious action per screen, and a full dreamcore redesign. |

### 7.2 The scoring journey

The rating went through three stages:

1. **A hosted LLM API (Groq).** It was fast, but it needed a paid key and gave no explanation. It also scored text uploads at random.
2. **An open vision model in a free Hugging Face Space.** A model such as Qwen2.5-VL would transcribe the handwriting and rate each mark. It was promising, but a free CPU Space, or the team's own machine, could only run it slowly in a memory-saving mode. The Space also sleeps when idle, which leaves uploads waiting.
3. **A measured classifier (current).** Classical image measurement, plus a tiny learned model, plus a human judging meaning. It gives up the ability to read in exchange for being free, instant, explainable and always on.

The vision-model work is kept aside as a possible future upgrade, should compute become available.

---

## 8. Design doc

### 8.1 Product principles

Slambook is built for **ordinary readers and students** who own annotated books. Many are new to crypto wallets. The core promise is a single sentence: *get paid for your scribbles.* Four principles follow from it:

1. **One obvious next action on every screen.**
2. **Show status, don't explain it.** Progress tracks and amounts replace paragraphs.
3. **Every payout is verifiable.** Every payment links to its on-chain transaction.
4. **The reviewer's time is scarce.** When the score is right, review takes one keystroke.

Crypto vocabulary (wallet, USDC, x402, Algorand) is **shown proudly** and never hidden behind vague words. The payout is real, and the interface says so.

### 8.2 The path to dreamcore

The first interface used a warm "paper and ink" look: beige, serif and quiet, but buried in jargon. The redesign explored a loud **street-poster** direction, then settled on **dreamcore**: the soft, nostalgic, slightly uncanny visual language of pastel skies, clouds, old-game dialogue boxes and half-remembered places.

Dreamcore suits slambook because annotated books are *memories*. A margin note is a message from a past self. The interface treats each uploaded page as a memory floating in a sky.

The landing page, **"Sky descent"**, opens high in a pastel sky with a large headline, *your scribbles are worth something*. Below it, polaroid memories rise out of a bank of clouds, one showing a real-looking annotated page with its score turning into USDC.

### 8.3 The system

**Palette**

| Token | Colour | Use |
|---|---|---|
| sky | `#a8c8ee` | the world's background |
| lavender | `#cfc3f2` | the lower sky, soft surfaces |
| cloud | `#fbfbff` | panes, cards, polaroids |
| ink | `#2a2766` | all text; a deep indigo instead of black |
| dream | `#ff5fa8` | the one action colour: primary buttons, money |
| mint · peach | soft accents | success and warning tags |

**Type**

| Role | Face | Notes |
|---|---|---|
| Display | Pixelify Sans | Always lowercase. Its capitals read ambiguously (a capital C can look like an O), so lowercase keeps it legible. |
| Body and buttons | M PLUS Rounded 1c | Rounded, friendly and highly legible. |
| Whispers | Instrument Serif, italic | Small poetic asides set below headings: *you wrote in the margins once. remember?* |
| Handwriting | Nanum Pen Script | Captions and the notes inside illustrated pages. |

**Components**

- **RPG dialogue buttons:** thick ink borders, an inner ring, and a blinking triangle cursor on hover, like choosing an option in an old game.
- **Cloud panes:** soft white panels for working surfaces.
- **Polaroid memories:** each uploaded page is a slightly tilted polaroid with its title and status.
- **Star-constellation status track:** Reading → Review → Approved → Paid, drawn as stars joined by a thread.
- **Cloud-door upload:** an arched doorway you drop a photo into ("open the door").
- **Review desk:** the photo on the left; on the right, score steppers (±1, ±5), a slider, a live "pays X USDC" preview, and Approve & pay, Reject and Re-score. The keys A, R, ↑↓ and ←→ make it fast.

**Motion**

- Clouds drift slowly across the sky, and a soft light follows the pointer.
- Moving between pages cross-fades through a blur, like waking from one dream into another.
- An eye watches the reader's pointer and blinks; it stands in for scoring.
- Toasts type themselves out like game dialogue, and a paid page receives a rainbow seal.
- Everything honours the system **reduced-motion** setting.

### 8.4 Accessibility decisions

- Text on the pink action colour is dark ink, not white, which gives strong contrast.
- No body text smaller than a comfortable reading size. The old 9–10 px labels are gone.
- Every control is reachable by keyboard, and the review desk is designed for keyboard use.
- Status is never colour-only: each step is labelled in words.

---

## 9. Security, trust and privacy

- **Keys.** The treasury's key lives only on the server, in configuration, and belongs to a testnet-only wallet. Readers' keys never leave their wallets; slambook asks wallets to *sign*, and never holds keys.
- **Who can be paid.** Recipients and amounts come from the database, never from a request. The reward resource accepts only payments signed by the treasury, and only for the exact approved reward.
- **Sessions.** Wallet signatures are exchanged for HMAC-signed tokens that expire after 12 hours. The admin uses a separate password-based session.
- **Images.** Only the uploader and the reviewer can see a photo, and photos never leave slambook's server for scoring.
- **What is public.** Payouts are public on the blockchain, as every Algorand transaction is. Slambook stores the wallet address, the photos and their scores; nothing else about the reader.
- **Network.** Testnet only. Mainnet cannot be selected from a request.

---

## 10. Limitations and honest status

| Area | Status |
|---|---|
| x402 payouts | **Working on testnet.** Two real transfers were made, settled by the facilitator. |
| Payout safety | **Built and unit-tested:** locking, a unique settlement index and exact-amount checks. |
| Measured classifier | **Built and tested** (19 unit tests, including synthetic printed vs annotated pages). Starting weights are hand-tuned and still need real photos to calibrate. |
| Learning loop | **Designed.** It needs real reviews before the learned model takes over. |
| Full flow on the real database | **Not yet run end to end.** The interface was verified against a local mock API, and payouts against a test harness. |
| Deployment | **Not yet deployed.** |
| Chain | **Testnet only.** The treasury holds test USDC. |
| Review | **One reviewer.** The scorer will learn that person's taste. |
| Speed | **6.39 s**, request to receipt, measured once on testnet. |

---

## 11. Roadmap

1. **Calibrate the classifier** with real phone photos: blank pages, printed-only pages, light underlining, dense margins, inscriptions, faded pages and badly lit pages.
2. **Close the learning loop.** Collect reviews, retrain, and compare the learned weights with the hand-tuned ones.
3. **Deploy** the API and client, then run the full upload → review → pay flow on the live database.
4. **Multiple reviewers,** with agreement tracking, so the scorer learns a shared standard instead of one person's taste.
5. **Ethereum or Base,** through a second `PayoutProvider`. On EVM chains, x402 pays USDC with EIP-3009 signed transfers through a facilitator, so payouts need no custom contracts. Solidity becomes useful only for an on-chain treasury vault or on-chain provenance records for each page.
6. **Mainnet,** once these are in place:
   - a funded, separately secured treasury;
   - spending limits and monitoring;
   - abuse controls, such as duplicate-page and per-wallet limits;
   - legal review of paying users.

---

## 12. Glossary

| Term | Meaning |
|---|---|
| **x402** | An open protocol that gives HTTP status 402 a standard meaning: the server states a price, the client pays with a signed payment, and a facilitator settles it. |
| **Facilitator** | A service that verifies an x402 payment and settles it on-chain. Slambook uses GoPlausible, which also covers network fees. |
| **PAYMENT-REQUIRED / -SIGNATURE / -RESPONSE** | The three x402 v2 headers: what to pay, the signed payment, and the settlement receipt. |
| **USDC** | A dollar-backed stablecoin. On Algorand testnet it is asset 10458941. |
| **ASA** | Algorand Standard Asset, Algorand's native token standard. |
| **Opt-in** | A one-time Algorand transaction that lets an account hold a given asset. |
| **CAIP-2** | A standard way to name blockchains, e.g. `algorand:SGO1GKSzyE7IEPItTxCByw9x8FmnrCDe` for Algorand testnet. |
| **Atomic units** | The smallest unit of an asset. 1 USDC = 1,000,000 atomic units. |
| **Treasury** | Slambook's wallet that pays rewards. |
| **Lora** | An Algorand block explorer where receipts can be checked. |
| **pHash** | Perceptual hash: a fingerprint of an image's structure, used to find near-identical photos. |
| **Ridge regression** | A linear model with a penalty that keeps weights small, so it stays stable when training data is limited. |
| **Feature** | One measured number about a photo, such as ink coverage. |
| **Meaning adjustment** | The reviewer's −20 to +20 change for what a photo cannot show. |
| **Dreamcore** | The visual style of slambook's interface: pastel skies, clouds, game dialogue and nostalgia. |

---

## Appendix: where things live

| Concern | Location in the repository |
|---|---|
| Reward formula | `server/services/reward.ts` |
| Rubric and weights | `server/services/rubric.ts`; the measured classifier in `server/services/vision/`; retraining in `scripts/train-scorer.ts` |
| x402 reward resource | `server/x402/rewardResource.ts` |
| Treasury x402 client | `server/services/payout/algorandX402.ts` |
| Payout locking and settlement | `server/services/payout/index.ts` |
| Database schema | `server/db/schema.sql` |
| Review desk | `src/pages/AdminPage.tsx` |
| Dashboard and upload | `src/pages/DashboardPage.tsx` |
| Landing ("Sky descent") | `src/pages/HomePage.tsx` |
| Dreamcore tokens and components | `src/index.css`, `src/components/dream.tsx`, `src/components/ui.tsx` |
| Rubric reference | `docs/yellow-paper.md` |
| Product truth | `PRODUCT.md` |
| Testnet payout harness | `scripts/test-payout.ts` |
