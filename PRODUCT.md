# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary: ordinary readers and students who own annotated books (textbooks, novels, inherited copies). Many are new to crypto wallets. Their job: photograph a page they scribbled on, see what it is worth, and get paid.

Secondary: the Slambook admin, who reviews each AI score, raises or lowers it, approves or rejects, and triggers the payout.

## Product Purpose

Slambook pays people for the handwriting they leave in books. A user uploads a photo of an annotated page. An open vision model scores it on a published rubric. An admin confirms the score, and the treasury pays score-based USDC to the user's wallet.

Success means a first-time reader goes from landing to a submitted page in under a minute without reading instructions, and later sees "Paid" with a real on-chain transaction.

## Positioning

Your scribbles are worth money. The payout is a real x402 payment on Algorand, not points, so it settles on-chain and anyone can verify it. Crypto terms (wallet, USDC, x402, Algorand) are a point of pride and stay visible; they are not hidden behind generic words.

## Operating Context

- Users take photos of book pages on their phones, often in poor light; mobile web is a first-class surface.
- Wallets: Pera, Defly, Lute, Kibisis, on Algorand testnet. A one-time USDC opt-in is needed before the first payout.
- Lifecycle: Scoring (about 30–90 s, open model on a free Hugging Face Space) → In review (admin) → Approved → Paying → Paid; or Rejected; or PayoutFailed (admin retries).
- Reward: approved score/100 × 0.01 USDC per point × type multiplier (pages ×1, marginalia ×1.45, memory ×1.2).

## Capabilities and Constraints

- Upload types: Pages (a whole annotated page), Marginalia (notes in the margins), Memory (inscriptions and keepsake notes).
- The scoring rubric rates 8 dimensions: dialogue with the text, insight, personal presence, specificity, temporal depth, visual character, effort, and legibility (legibility scales confidence).
- Testnet only for now. A move to an EVM chain (Ethereum/Base) is planned, so the UI must not hard-wire Algorand in ways that are hard to change.
- Images are at most 4 MB after client-side compression (Vercel limit).

## Brand Commitments

- Name: Slambook. The user judged the previous UI "AI sloppy" and asked for a full remake; the old cream-paper look is not binding.
- Voice: plain, short, confident. Prefer fewer words and more buttons. Crypto terms (USDC, x402, Algorand) are shown proudly.

## Evidence on Hand

There are no real testimonials, user counts or payout totals. Never fabricate them. Live totals may be shown only from the API.

## Product Principles

1. One obvious next action on every screen.
2. Show status, don't explain it: progress tracks and amounts instead of paragraphs.
3. Every payout must be verifiable: link to the on-chain transaction.
4. The admin's time is the scarce resource: review takes one keystroke when the AI is right.
