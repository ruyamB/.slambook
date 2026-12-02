# Slambook yellow paper: how a scribble becomes a score, and a score becomes USDC

Every number here is the same number the code uses. Sources:
- `server/services/vision/features.ts` (what is measured)
- `server/services/vision/score.ts` (marks and flags)
- `server/services/rubric.ts` (weights and meaning)
- `server/services/reward.ts` (money)

## 1. Who scores

**No AI model reads the page.** A visual classifier measures the photo itself on Slambook's own server, in about 150 ms on a CPU, the moment it is uploaded. It turns those measurements into six marks from 0 to 10, each with a one-line reason a person can check.

Pixels can't tell whether a note is clever, so a **person** reads every page and adds a **meaning** adjustment of up to ±20. Nobody is paid until a person has approved.

## 2. What is measured

| Step | How |
|---|---|
| Normalise | Rotate by EXIF, shrink to ≤1000 px, white-balance on the paper's own colour |
| Find the page | Coarse 16 px grid; cells darker than 40% of the paper (a table, a hand) and their neighbours are excluded |
| Find ink | A pixel is ink when it is darker than its own blurred neighbourhood, so shadows don't count. It is then sorted into dark, faint (pencil-like) or coloured (saturation > 0.2) |
| Clean up | Faint pixels touching print are letter edges; weakly coloured pixels touching print are lens fringes; isolated faint specks are paper grain. All are dropped |
| Find the print | The densest band of dark ink, by rows and columns, is the printed text block |
| Print vs hand | Print has a regular line rhythm, measured as the autocorrelation of the row profile. Dark ink inside the block counts as handwriting only when that rhythm is weak |
| Paper age | Warmth of the paper colour before white balance |
| Photo quality | Sharpness (variance of the Laplacian), exposure, glare |
| Duplicates | 64-bit DCT perceptual hash |

Handwriting is coloured ink, faint ink, dark ink outside the printed block, and irregular dark ink inside it.

## 3. The six marks

A small floor (0.5% of the page) is subtracted first, because headings, page numbers and photo noise leave a little "hand ink" on any page.

| Mark | Measured from |
|---|---|
| Handwriting | Share of the page that is handwriting (full marks at 3%) |
| Amount of marking | Hand ink (full at 5%) and how far it spreads across the page |
| Margin notes | Ink outside the printed block (full at 2% of the margin area) |
| Colour & doodles | Pen colour families, underlines and spread |
| Age & layers | Paper warmth and how many kinds of marking (pencil, several pens) |
| Photo quality | Sharpness, exposure, glare. It scales confidence and is not a weight |

## 4. Weights by type

Each row sums to 100%. Effort is capped at 30%, so covering a page in scribble can't buy a high score on its own.

| Mark | Whole page | Margin notes | Inscription |
|---|---:|---:|---:|
| Handwriting | 25% | **30%** | **35%** |
| Amount of marking | **30%** | 20% | 10% |
| Margin notes | 15% | **30%** | 10% |
| Colour & doodles | 20% | 10% | 10% |
| Age & layers | 10% | 10% | **35%** |

## 5. The score

```
measured = round( Σ weight × mark × 10  ×  (0.85 + 0.15 × photoQuality/10) )   (0–100)
final    = clamp( measured (as the reviewer kept or corrected it) + meaning, 0, 100 )
meaning  = −20 … +20: talks back to the book, has an idea, sounds like a person, names real things
```

In practice a printed-only page measures 0–5, and the sample page with blue and red margin notes measures 61.

## 6. Flags (never auto-reject)

The reviewer sees these flags:
- `no_handwriting`
- `printed_only`
- `poor_photo` (photo quality below 45%)
- `low_confidence` (photo quality below 60%, or dark ink that looks half like print)
- `possible_duplicate` (a perceptual hash within Hamming distance 6 of an earlier upload)

An exact duplicate file (same SHA-256) is refused at upload.

## 7. How it learns

Every approval and rejection is stored as a training example: the measured inputs, the measured score, the final score and the meaning adjustment.

`npm run train:scorer` fits a ridge regression from the inputs to what the reviewer thought the photo was worth (final − meaning; rejections count as 0 at half weight). It runs in seconds on a laptop and needs no GPU or Colab. It only writes `scorer-weights.json` once there are at least 30 examples and 5-fold cross-validation shows it beats the current scorer. The marks stay as the readable breakdown either way.

## 8. Limits, plainly

- The classifier sees *that* someone wrote, not *what* they wrote. Meaning is a person's call.
- It rewards quantity. The effort cap and the reviewer are the guard.
- A warm lamp can look like aged paper, and faint pencil can vanish in a dark photo.
- Telling dark pen from print inside the text block is the weakest measurement. When it is unsure, the classifier raises `low_confidence` instead of guessing.
- The starting weights are hand-tuned on a few sample pages. They get better as real pages are reviewed.

## 9. The money

```
reward (USDC) = final score × 0.01 × type multiplier
multipliers:    whole page ×1   ·   inscription ×1.2   ·   margin notes ×1.45
```

The calculation uses integer atomic units (6 decimals) and rounds down. For example, 82/100 on margin notes pays 82 × 0.01 × 1.45 = **1.189 USDC**. The base rate is `REWARD_USDC_PER_POINT`.

## 10. The payment

When the reviewer approves, the treasury pays through **x402 v2**, acting as an HTTP client:
1. It requests the contribution's reward resource and gets back `402 Payment Required`, naming the contributor as `payTo` and the exact amount.
2. It signs an Algorand USDC transfer and retries with `PAYMENT-SIGNATURE`.
3. The GoPlausible facilitator verifies and settles it on-chain, paying the network fee.
4. The response carries `PAYMENT-RESPONSE` with the transaction id, which is stored as the receipt.

Each contribution can be paid only once: a lock in the database transaction plus a unique settlement index enforce this.

Measured on Algorand testnet (2 Dec 2026): 0.05 USDC, treasury → contributor, **6.39s** from the first request to the receipt. Tx `OMRVIPIXFPECBNWOCQVUU5EXGSKTGXUU2UQ5W74BFC2FZTCOPXSA`.
