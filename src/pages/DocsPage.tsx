import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck, Cpu, Layers,
  Code, FileText, Terminal, Copy, Check,
  Lock, Database, Activity,
  ArrowLeft, ArrowDown
} from 'lucide-react';

export function DocsPage() {
  const [copiedSection, setCopiedSection] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = "Slambook Protocol Architecture & Technical Specification";
  }, []);

  const copySnippet = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedSection(id);
    setTimeout(() => setCopiedSection(null), 2000);
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* ── Top Docs Header ────────────────────────────────────────────── */}
      <header className="sticky top-0 z-40 bg-background/95 backdrop-blur-md border-b border-border">
        <div className="max-w-[68rem] mx-auto px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link to="/" className="flex items-center gap-2 group text-muted-foreground hover:text-foreground transition-colors">
              <ArrowLeft className="w-4 h-4" />
              <span className="t-mono text-[11px] uppercase tracking-wide">Return to App</span>
            </Link>
            <span className="text-border">/</span>
            <div className="flex items-center gap-2">
              <FileText className="w-3.5 h-3.5 text-primary" />
              <span className="t-serif text-[14px] font-semibold text-foreground">Protocol Architecture Spec</span>
              <span className="t-mono text-[9px] px-1.5 py-0.5 rounded bg-primary/10 text-primary font-semibold uppercase">v1.4.0</span>
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-4 t-mono text-[11px] text-muted-foreground">
            <a href="#abstract" className="hover:text-foreground transition-colors">Abstract</a>
            <a href="#block-diagram" className="hover:text-foreground transition-colors">System Layers</a>
            <a href="#ingestion-workflow" className="hover:text-foreground transition-colors">Ingestion</a>
            <a href="#agent-consensus" className="hover:text-foreground transition-colors">Agents</a>
            <a href="#x402-protocol" className="hover:text-foreground transition-colors">X402</a>
          </div>
        </div>
      </header>

      {/* ── Article Content Body ───────────────────────────────────────── */}
      <main className="flex-grow py-16 px-6">
        <article className="max-w-[56rem] mx-auto space-y-16">

          {/* Document Header & Metadata */}
          <header className="border-b border-border pb-10 space-y-4">
            <div className="flex flex-wrap items-center gap-2 t-mono text-[10px] uppercase tracking-[0.15em] text-primary">
              <span>RFC-0402</span>
              <span>&middot;</span>
              <span>Standards Track Technical Memo</span>
              <span>&middot;</span>
              <span>Slambook Working Group</span>
            </div>

            <h1 className="t-serif text-3xl sm:text-4xl lg:text-[2.75rem] font-normal leading-[1.15] text-foreground">
              Slambook Technical Specification: Decentralized Physical Provenance, Agentic Validation &amp; Autonomous X402 Settlement
            </h1>

            <p className="text-[16px] leading-relaxed text-muted-foreground pt-2">
              A comprehensive architectural blueprint detailing how Project Slambook ingests physical book marginalia, validates linguistic density via multi-agent consensus, and establishes sovereign micro-settlement streams for human annotators.
            </p>

            <div className="pt-4 flex flex-wrap items-center justify-between gap-4 t-mono text-[11px] text-muted-foreground/80 border-t border-border/50">
              <div className="flex flex-wrap items-center gap-4">
                <span><strong>Authors:</strong> Slambook Protocol Team</span>
                <span><strong>Date:</strong> August 2026</span>
                <span><strong>Read Time:</strong> ~8 min</span>
              </div>
              <div className="flex items-center gap-1 text-primary">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Cryptographically Verified Spec</span>
              </div>
            </div>
          </header>

          {/* Quick Filter Navigation */}
          <div className="flex flex-wrap gap-2 p-3 rounded-sm bg-card/60 border border-border t-mono text-[11px]">
            <span className="text-muted-foreground self-center mr-2">Jump to Section:</span>
            {[
              { id: 'abstract', label: '1. Abstract' },
              { id: 'block-diagram', label: '2. System Block Diagram' },
              { id: 'ingestion-workflow', label: '3. Ingestion Workflow' },
              { id: 'agent-consensus', label: '4. Multi-Agent Audit' },
              { id: 'x402-protocol', label: '5. X402 Settlement' },
              { id: 'security-model', label: '6. Sovereign Security' },
              { id: 'schemas', label: '7. Wire Schemas' },
            ].map((s) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                className="px-2.5 py-1 rounded-sm bg-muted/60 text-foreground hover:bg-primary hover:text-primary-foreground transition-colors"
              >
                {s.label}
              </a>
            ))}
          </div>

          {/* ── Section 1: Abstract ────────────────────────────────────────── */}
          <section id="abstract" className="space-y-4">
            <h2 className="t-serif text-2xl font-medium text-foreground flex items-center gap-2.5">
              <span className="t-mono text-sm text-primary font-normal">01.</span>
              Executive Abstract &amp; Problem Statement
            </h2>
            <div className="space-y-4 text-[14px] leading-[1.8] text-muted-foreground">
              <p>
                Contemporary foundation model pre-training relies heavily on synthetic or scraped web text corpora, leading to linguistic homogeneity and diminishing returns from synthetic recursion. Meanwhile, millions of physical volumes containing invaluable handwritten marginalia, cross-generational commentary, and pressed ephemera are systematically discarded or unindexed during industrial optical scanning.
              </p>
              <p>
                <strong>Project Slambook</strong> solves this asymmetric data loss by establishing a decentralized ingestion mesh that bridges physical book provenance with AI model training. Through non-custodial wallet identity, autonomous multi-agent validation, and native HTTP 402 payment streams, Slambook treats human readers as compensated co-creators of sovereign cognitive datasets.
              </p>
            </div>

            <div className="p-4 rounded-sm border border-primary/20 bg-primary/5 text-[13px] leading-relaxed text-foreground">
              <strong className="text-primary font-mono text-[11px] uppercase block mb-1">Core Protocol Thesis</strong>
              &ldquo;The real semantic value of physical books lies in the margins—the intellectual friction between author and reader across decades. Slambook tokenizes and verifies this marginalia as primary training data.&rdquo;
            </div>
          </section>

          {/* ── Section 2: High-Level Architecture Block Diagram ─────────── */}
          <section id="block-diagram" className="space-y-6">
            <h2 className="t-serif text-2xl font-medium text-foreground flex items-center gap-2.5">
              <span className="t-mono text-sm text-primary font-normal">02.</span>
              High-Level System Architecture &amp; Layer Decomposition
            </h2>
            <p className="text-[14px] text-muted-foreground leading-relaxed">
              The Slambook protocol is structured into five vertically integrated, modular layers designed for high-throughput ingestion and autonomous machine settlement:
            </p>

            {/* Visual Architecture Block Diagram */}
            <div className="p-6 rounded-sm border border-border bg-card space-y-4 shadow-sm">
              <div className="flex items-center justify-between pb-3 border-b border-border">
                <span className="t-mono text-[11px] uppercase tracking-wider text-muted-foreground font-semibold flex items-center gap-2">
                  <Layers className="w-3.5 h-3.5 text-primary" />
                  System Layer Architecture Map
                </span>
                <span className="t-mono text-[10px] text-primary bg-primary/10 px-2 py-0.5 rounded">Algorand + HTTP/1.1 Compliant</span>
              </div>

              <div className="space-y-3">
                {/* Layer 5 */}
                <div className="p-4 rounded border border-border/80 bg-background flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-primary/50 transition-colors">
                  <div className="flex items-start gap-3">
                    <div className="w-7 h-7 rounded bg-primary/10 flex items-center justify-center text-primary shrink-0 mt-0.5">
                      <span className="t-mono text-[11px] font-bold">L5</span>
                    </div>
                    <div>
                      <h4 className="t-serif text-[15px] font-medium text-foreground">Settlement &amp; Ingestion Gateway</h4>
                      <p className="text-[12px] text-muted-foreground">HTTP 402 Payment Mesh &middot; Automated micro-settlement stream &middot; Model training vector API</p>
                    </div>
                  </div>
                  <span className="t-mono text-[10px] text-primary font-medium px-2 py-1 rounded bg-muted self-start md:self-auto">X402 Paywall Layer</span>
                </div>

                {/* Arrow */}
                <div className="flex justify-center text-muted-foreground/50">
                  <ArrowDown className="w-4 h-4" />
                </div>

                {/* Layer 4 */}
                <div className="p-4 rounded border border-border/80 bg-background flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-primary/50 transition-colors">
                  <div className="flex items-start gap-3">
                    <div className="w-7 h-7 rounded bg-primary/10 flex items-center justify-center text-primary shrink-0 mt-0.5">
                      <span className="t-mono text-[11px] font-bold">L4</span>
                    </div>
                    <div>
                      <h4 className="t-serif text-[15px] font-medium text-foreground">Programmable Term Sheets &amp; Provenance Ledger</h4>
                      <p className="text-[12px] text-muted-foreground">Algorithmic valuation engine &middot; Algorand pure proof-of-stake ledger &middot; Immutable SHA-256 metadata lock</p>
                    </div>
                  </div>
                  <span className="t-mono text-[10px] text-primary font-medium px-2 py-1 rounded bg-muted self-start md:self-auto">Consensus Ledger</span>
                </div>

                {/* Arrow */}
                <div className="flex justify-center text-muted-foreground/50">
                  <ArrowDown className="w-4 h-4" />
                </div>

                {/* Layer 3 */}
                <div className="p-4 rounded border border-border/80 bg-background flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-primary/50 transition-colors">
                  <div className="flex items-start gap-3">
                    <div className="w-7 h-7 rounded bg-primary/10 flex items-center justify-center text-primary shrink-0 mt-0.5">
                      <span className="t-mono text-[11px] font-bold">L3</span>
                    </div>
                    <div>
                      <h4 className="t-serif text-[15px] font-medium text-foreground">Agentic Validator Consensus Subnet</h4>
                      <p className="text-[12px] text-muted-foreground">Tri-model AI audit &middot; Linguistic density classifier &middot; Historical rarity scoring (0–100)</p>
                    </div>
                  </div>
                  <span className="t-mono text-[10px] text-primary font-medium px-2 py-1 rounded bg-muted self-start md:self-auto">AI Multi-Agent Mesh</span>
                </div>

                {/* Arrow */}
                <div className="flex justify-center text-muted-foreground/50">
                  <ArrowDown className="w-4 h-4" />
                </div>

                {/* Layer 2 */}
                <div className="p-4 rounded border border-border/80 bg-background flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-primary/50 transition-colors">
                  <div className="flex items-start gap-3">
                    <div className="w-7 h-7 rounded bg-primary/10 flex items-center justify-center text-primary shrink-0 mt-0.5">
                      <span className="t-mono text-[11px] font-bold">L2</span>
                    </div>
                    <div>
                      <h4 className="t-serif text-[15px] font-medium text-foreground">Cryptographic Identity &amp; Sovereign Keys</h4>
                      <p className="text-[12px] text-muted-foreground">Pera / Defly / Lute Wallets &middot; Ed25519 Cryptographic Proof &middot; Zero server-side key exposure</p>
                    </div>
                  </div>
                  <span className="t-mono text-[10px] text-primary font-medium px-2 py-1 rounded bg-muted self-start md:self-auto">Non-Custodial Identity</span>
                </div>

                {/* Arrow */}
                <div className="flex justify-center text-muted-foreground/50">
                  <ArrowDown className="w-4 h-4" />
                </div>

                {/* Layer 1 */}
                <div className="p-4 rounded border border-border/80 bg-background flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-primary/50 transition-colors">
                  <div className="flex items-start gap-3">
                    <div className="w-7 h-7 rounded bg-primary/10 flex items-center justify-center text-primary shrink-0 mt-0.5">
                      <span className="t-mono text-[11px] font-bold">L1</span>
                    </div>
                    <div>
                      <h4 className="t-serif text-[15px] font-medium text-foreground">Physical Artifact Ingestion Layer</h4>
                      <p className="text-[12px] text-muted-foreground">High-resolution optical scan &middot; Marginalia dual-layer separation &middot; Reader annotation metadata</p>
                    </div>
                  </div>
                  <span className="t-mono text-[10px] text-primary font-medium px-2 py-1 rounded bg-muted self-start md:self-auto">Physical Ingest</span>
                </div>
              </div>
            </div>
          </section>

          {/* ── Section 3: Ingestion & Marginalia Workflow ───────────────── */}
          <section id="ingestion-workflow" className="space-y-6">
            <h2 className="t-serif text-2xl font-medium text-foreground flex items-center gap-2.5">
              <span className="t-mono text-sm text-primary font-normal">03.</span>
              Physical Ingestion &amp; Marginalia Decomposition Workflow
            </h2>
            <p className="text-[14px] text-muted-foreground leading-relaxed">
              When a reader submits a physical volume, the Slambook Ingestion Pipeline disassembles the page image into dual semantic planes:
            </p>

            {/* Workflow Step Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-sm border border-border bg-card space-y-2">
                <div className="flex items-center gap-2 text-primary font-mono text-[11px] font-bold">
                  <span>STEP 01</span>
                  <span>&rarr;</span>
                  <span>Optical Normalization</span>
                </div>
                <h4 className="t-serif text-base font-medium text-foreground">Raw Physical Scan Capture</h4>
                <p className="text-[13px] text-muted-foreground leading-relaxed">
                  High-res image ingestion (pages, flyleaf notes, marginal pencil marks, dried botanicals). Calibrates ambient lighting and paper patina.
                </p>
              </div>

              <div className="p-4 rounded-sm border border-border bg-card space-y-2">
                <div className="flex items-center gap-2 text-primary font-mono text-[11px] font-bold">
                  <span>STEP 02</span>
                  <span>&rarr;</span>
                  <span>Plane Separation</span>
                </div>
                <h4 className="t-serif text-base font-medium text-foreground">Dual-Layer Computer Vision</h4>
                <p className="text-[13px] text-muted-foreground leading-relaxed">
                  Separates printed baseline typography from handwritten pencil/ink marginalia. Preserves coordinate mapping linking commentary to exact printed paragraphs.
                </p>
              </div>

              <div className="p-4 rounded-sm border border-border bg-card space-y-2">
                <div className="flex items-center gap-2 text-primary font-mono text-[11px] font-bold">
                  <span>STEP 03</span>
                  <span>&rarr;</span>
                  <span>Semantic Extraction</span>
                </div>
                <h4 className="t-serif text-base font-medium text-foreground">Contextual Transcription</h4>
                <p className="text-[13px] text-muted-foreground leading-relaxed">
                  Multi-modal OCR reconstructs handwriting, tone, reader sentiment, and chronological timestamps. Formats transcription into structured JSON-LD fragments.
                </p>
              </div>

              <div className="p-4 rounded-sm border border-border bg-card space-y-2">
                <div className="flex items-center gap-2 text-primary font-mono text-[11px] font-bold">
                  <span>STEP 04</span>
                  <span>&rarr;</span>
                  <span>Hash Commitment</span>
                </div>
                <h4 className="t-serif text-base font-medium text-foreground">Immutable Hash Lock</h4>
                <p className="text-[13px] text-muted-foreground leading-relaxed">
                  Computes SHA-256 fingerprint of artifact bundle, linking it to the contributor&rsquo;s non-custodial wallet address for validator consensus.
                </p>
              </div>
            </div>
          </section>

          {/* ── Section 4: Multi-Agent Consensus & Rarity Scoring ─────────── */}
          <section id="agent-consensus" className="space-y-6">
            <h2 className="t-serif text-2xl font-medium text-foreground flex items-center gap-2.5">
              <span className="t-mono text-sm text-primary font-normal">04.</span>
              Autonomous Multi-Agent Audit &amp; Rarity Consensus
            </h2>
            <p className="text-[14px] text-muted-foreground leading-relaxed">
              Submissions are not reviewed by human intermediaries. Instead, an autonomous triad of specialized AI validator agents independently evaluates each fragment before issuing programmatic term sheets:
            </p>

            {/* Tri-Agent Architecture Table */}
            <div className="border border-border rounded-sm overflow-hidden bg-card">
              <table className="w-full text-left text-[12px] border-collapse">
                <thead>
                  <tr className="bg-muted/80 border-b border-border t-mono text-[10px] uppercase text-foreground">
                    <th className="p-3.5">Validator Agent</th>
                    <th className="p-3.5">Audit Domain</th>
                    <th className="p-3.5">Evaluation Metric</th>
                    <th className="p-3.5">Weight</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  <tr>
                    <td className="p-3.5 font-medium text-foreground flex items-center gap-2">
                      <Cpu className="w-3.5 h-3.5 text-primary" />
                      Agent Alpha (Provenance)
                    </td>
                    <td className="p-3.5 text-muted-foreground">Edition verification, ISBN matching, publisher history</td>
                    <td className="p-3.5 t-mono text-primary font-semibold">Edition Scarcity (0–1.0)</td>
                    <td className="p-3.5 t-mono">30%</td>
                  </tr>
                  <tr>
                    <td className="p-3.5 font-medium text-foreground flex items-center gap-2">
                      <Cpu className="w-3.5 h-3.5 text-primary" />
                      Agent Beta (Density)
                    </td>
                    <td className="p-3.5 text-muted-foreground">Marginalia density, semantic novelty, intellectual friction</td>
                    <td className="p-3.5 t-mono text-primary font-semibold">Linguistic Entropy (0–1.0)</td>
                    <td className="p-3.5 t-mono">45%</td>
                  </tr>
                  <tr>
                    <td className="p-3.5 font-medium text-foreground flex items-center gap-2">
                      <Cpu className="w-3.5 h-3.5 text-primary" />
                      Agent Gamma (Valuation)
                    </td>
                    <td className="p-3.5 text-muted-foreground">Market demand in model pre-training, rarity curve calculation</td>
                    <td className="p-3.5 t-mono text-primary font-semibold">Token Multiplier (1.0x–1.5x)</td>
                    <td className="p-3.5 t-mono">25%</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Rarity Formula Callout */}
            <div className="p-4 rounded bg-muted/40 border border-border t-mono text-[12px] space-y-2">
              <p className="text-primary font-semibold uppercase text-[10px] tracking-wide">
                Consensus Rarity Score Formula
              </p>
              <p className="text-foreground font-mono">
                RarityScore = (0.30 &times; Scarcity) + (0.45 &times; Entropy) + (0.25 &times; HistoricalContext)
              </p>
              <p className="text-muted-foreground text-[11px]">
                Calculates final token issuance (60 to 100 base score) scaled by category multiplier: Marginalia (1.45x), Memory (1.20x), Raw Pages (1.0x).
              </p>
            </div>
          </section>

          {/* ── Section 5: HTTP 402 Settlement Mesh ──────────────────────── */}
          <section id="x402-protocol" className="space-y-6">
            <h2 className="t-serif text-2xl font-medium text-foreground flex items-center gap-2.5">
              <span className="t-mono text-sm text-primary font-normal">05.</span>
              HTTP 402 Payment-Required Autonomous Settlement Mesh
            </h2>
            <p className="text-[14px] text-muted-foreground leading-relaxed">
              When foundation model training pipelines query verified marginalia datasets, transactions are governed by the native <strong>HTTP 402 Payment Required</strong> protocol. No credit cards or centralized billing APIs are used.
            </p>

            {/* Sequence Diagram Box */}
            <div className="p-6 rounded-sm border border-border bg-card space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-border">
                <span className="t-mono text-[11px] uppercase tracking-wider text-muted-foreground font-semibold flex items-center gap-2">
                  <Activity className="w-3.5 h-3.5 text-primary" />
                  X402 Sequence Flow: Machine Ingestion &rarr; Reader Settlement
                </span>
                <span className="t-mono text-[10px] text-primary">Zero Intermediary Fees</span>
              </div>

              <div className="space-y-3 font-mono text-[11px]">
                <div className="p-3 rounded bg-background border border-border/70 flex items-start gap-3">
                  <span className="text-primary font-bold">1</span>
                  <div>
                    <p className="text-foreground">AI Training Client &rarr; Gateway: <span className="text-primary">GET /api/v1/vectors/SLAM-8K2F</span></p>
                    <p className="text-muted-foreground text-[10px]">Client requests high-density annotated dataset vector payload.</p>
                  </div>
                </div>

                <div className="p-3 rounded bg-background border border-border/70 flex items-start gap-3">
                  <span className="text-primary font-bold">2</span>
                  <div>
                    <p className="text-foreground">Gateway &rarr; AI Training Client: <span className="text-amber-500 font-bold">402 Payment Required</span></p>
                    <p className="text-muted-foreground text-[10px]">Returns payment parameters: recipient Algorand address, price (in ALGO/microAlgos), and nonce challenge.</p>
                  </div>
                </div>

                <div className="p-3 rounded bg-background border border-border/70 flex items-start gap-3">
                  <span className="text-primary font-bold">3</span>
                  <div>
                    <p className="text-foreground">AI Training Client &rarr; On-Chain Settle: <span className="text-primary">Execute Micro-Settlement</span></p>
                    <p className="text-muted-foreground text-[10px]">Signs cryptographic settlement on Algorand directly to contributor 58-character address.</p>
                  </div>
                </div>

                <div className="p-3 rounded bg-background border border-border/70 flex items-start gap-3">
                  <span className="text-primary font-bold">4</span>
                  <div>
                    <p className="text-foreground">Gateway &rarr; AI Training Client: <span className="text-emerald-500 font-bold">200 OK (Dataset Payload Delivered)</span></p>
                    <p className="text-muted-foreground text-[10px]">Validator node releases encrypted marginalia vectors for immediate model ingestion.</p>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* ── Section 6: Sovereign Security Model ───────────────────────── */}
          <section id="security-model" className="space-y-6">
            <h2 className="t-serif text-2xl font-medium text-foreground flex items-center gap-2.5">
              <span className="t-mono text-sm text-primary font-normal">06.</span>
              Sovereign Cryptographic Security &amp; Non-Custodial Identity
            </h2>
            <p className="text-[14px] text-muted-foreground leading-relaxed">
              Slambook enforces strict zero-trust non-custodial boundaries:
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-sm border border-border bg-card space-y-2">
                <div className="flex items-center gap-2 text-primary font-mono text-[11px] font-semibold">
                  <Lock className="w-4 h-4" />
                  Zero Server Keys
                </div>
                <p className="text-[12px] text-muted-foreground leading-relaxed">
                  Private keys, passphrases, and seed phrases are never transmitted, hashed, or stored on Slambook backend nodes.
                </p>
              </div>

              <div className="p-4 rounded-sm border border-border bg-card space-y-2">
                <div className="flex items-center gap-2 text-primary font-mono text-[11px] font-semibold">
                  <Code className="w-4 h-4" />
                  Ed25519 Signatures
                </div>
                <p className="text-[12px] text-muted-foreground leading-relaxed">
                  Authentication is proven through client-side Ed25519 signatures from Pera or Defly wallets over a server-issued, single-use, expiring nonce challenge.
                </p>
              </div>

              <div className="p-4 rounded-sm border border-border bg-card space-y-2">
                <div className="flex items-center gap-2 text-primary font-mono text-[11px] font-semibold">
                  <Database className="w-4 h-4" />
                  Local Isolation
                </div>
                <p className="text-[12px] text-muted-foreground leading-relaxed">
                  Contributions and session proofs are scoped to the user&rsquo;s unique 58-character public address within local browser storage.
                </p>
              </div>
            </div>
          </section>

          {/* ── Section 7: Wire Schemas & Specifications ─────────────────── */}
          <section id="schemas" className="space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="t-serif text-2xl font-medium text-foreground flex items-center gap-2.5">
                <span className="t-mono text-sm text-primary font-normal">07.</span>
                Technical Wire Formats &amp; Schemas
              </h2>
            </div>
            <p className="text-[14px] text-muted-foreground leading-relaxed">
              Reference schemas for integration into training orchestrators and validator nodes:
            </p>

            {/* Code Block 1: Term Sheet Schema */}
            <div className="rounded-sm border border-border overflow-hidden bg-card">
              <div className="p-3 bg-muted/60 border-b border-border flex items-center justify-between">
                <span className="t-mono text-[11px] text-foreground font-semibold flex items-center gap-2">
                  <Terminal className="w-3.5 h-3.5 text-primary" />
                  Slambook Term Sheet Protocol Payload (JSON)
                </span>
                <button
                  onClick={() => copySnippet(`{
  "protocol": "slambook/v1.4",
  "id": "ALGO-K92XLM",
  "artifact": {
    "title": "Meditations (Book IV Annotations)",
    "author": "Marcus Aurelius (ed. 1928)",
    "type": "marginalia",
    "annotation": "Pencil notes on mortality in left margin of page 84",
    "sha256": "8f4b2e1a90c5d7e34f8a12b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6"
  },
  "audit": {
    "validatorConsensus": "Term Sheet Issued",
    "rarityScore": 94,
    "linguisticEntropy": 0.88,
    "editionScarcity": 0.96,
    "tokensIssued": 136
  },
  "settlement": {
    "contributorAddress": "ALGORAND71C6MQO5XQJ3Y2A3B4C5D6E7F8G9H0J1K2L3M4N5O6P7Q8R9S0T1",
    "network": "Algorand Mainnet (mainnet-v1.0)",
    "protocol": "X402",
    "status": "X402 Settled",
    "timestamp": "2026-08-17T23:55:00Z"
  }
}`, 'termsheet')}
                  className="t-mono text-[10px] text-muted-foreground hover:text-foreground flex items-center gap-1"
                >
                  {copiedSection === 'termsheet' ? <Check className="w-3 h-3 text-primary" /> : <Copy className="w-3 h-3" />}
                  {copiedSection === 'termsheet' ? 'Copied' : 'Copy JSON'}
                </button>
              </div>
              <pre className="p-4 t-mono text-[11px] leading-relaxed text-muted-foreground overflow-x-auto bg-background/50">
{`{
  "protocol": "slambook/v1.4",
  "id": "ALGO-K92XLM",
  "artifact": {
    "title": "Meditations (Book IV Annotations)",
    "author": "Marcus Aurelius (ed. 1928)",
    "type": "marginalia",
    "annotation": "Pencil notes on mortality in left margin of page 84",
    "sha256": "8f4b2e1a90c5d7e34f8a12b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6"
  },
  "audit": {
    "validatorConsensus": "Term Sheet Issued",
    "rarityScore": 94,
    "linguisticEntropy": 0.88,
    "editionScarcity": 0.96,
    "tokensIssued": 136
  },
  "settlement": {
    "contributorAddress": "ALGORAND71C6MQO5XQJ3Y2A3B4C5D6E7F8G9H0J1K2L3M4N5O6P7Q8R9S0T1",
    "network": "Algorand Mainnet (mainnet-v1.0)",
    "protocol": "X402",
    "status": "X402 Settled",
    "timestamp": "2026-08-17T23:55:00Z"
  }
}`}
              </pre>
            </div>

            {/* Code Block 2: HTTP 402 Wire Format */}
            <div className="rounded-sm border border-border overflow-hidden bg-card">
              <div className="p-3 bg-muted/60 border-b border-border flex items-center justify-between">
                <span className="t-mono text-[11px] text-foreground font-semibold flex items-center gap-2">
                  <Terminal className="w-3.5 h-3.5 text-primary" />
                  HTTP 402 Wire Protocol Header Format
                </span>
                <button
                  onClick={() => copySnippet(`HTTP/1.1 402 Payment Required
Date: Mon, 17 Aug 2026 23:55:00 GMT
X-402-Version: 1.0
X-402-Recipient: ALGORAND71C6MQO5XQJ3Y2A3B4C5D6E7F8G9H0J1K2L3M4N5O6P7Q8R9S0T1
X-402-Network: algorand-mainnet
X-402-Amount-MicroAlgos: 500000
X-402-Resource-ID: SLAM-8K2F
X-402-Nonce: a9f8c7b6-1234-5678-90ab-cdef12345678`, 'http402')}
                  className="t-mono text-[10px] text-muted-foreground hover:text-foreground flex items-center gap-1"
                >
                  {copiedSection === 'http402' ? <Check className="w-3 h-3 text-primary" /> : <Copy className="w-3 h-3" />}
                  {copiedSection === 'http402' ? 'Copied' : 'Copy Headers'}
                </button>
              </div>
              <pre className="p-4 t-mono text-[11px] leading-relaxed text-muted-foreground overflow-x-auto bg-background/50">
{`HTTP/1.1 402 Payment Required
Date: Mon, 17 Aug 2026 23:55:00 GMT
X-402-Version: 1.0
X-402-Recipient: ALGORAND71C6MQO5XQJ3Y2A3B4C5D6E7F8G9H0J1K2L3M4N5O6P7Q8R9S0T1
X-402-Network: algorand-mainnet
X-402-Amount-MicroAlgos: 500000
X-402-Resource-ID: SLAM-8K2F
X-402-Nonce: a9f8c7b6-1234-5678-90ab-cdef12345678`}
              </pre>
            </div>
          </section>

          {/* ── Document Footer ────────────────────────────────────────── */}
          <footer className="pt-10 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-4 t-mono text-[11px] text-muted-foreground">
            <div>
              &copy; 2026 Slambook Working Group &middot; Open Architecture Specification
            </div>
            <div className="flex items-center gap-4">
              <a href="#abstract" className="hover:text-foreground transition-colors">&uarr; Back to Top</a>
              <Link to="/privacy" className="hover:text-foreground transition-colors">Privacy Policy</Link>
              <Link to="/" className="text-primary hover:underline">&larr; Launch Slambook App</Link>
            </div>
          </footer>

        </article>
      </main>
    </div>
  );
}
