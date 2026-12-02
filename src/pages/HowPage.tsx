import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DIMENSION_LABELS } from '@/types/slambook';

/** Weights per upload type, in percent (mirrors TYPE_WEIGHTS in server/services/rubric.ts). */
const WEIGHTS: Record<Exclude<keyof typeof DIMENSION_LABELS, 'photoQuality'>, [number, number, number]> = {
  handwriting: [30, 25, 35],
  margins: [30, 15, 10],
  effort: [20, 30, 10],
  visualCharacter: [10, 20, 10],
  temporalDepth: [10, 10, 35],
};
const MEASURES: Record<keyof typeof WEIGHTS, string> = {
  handwriting: 'Share of the page in your handwriting, not print',
  margins: 'Ink outside the printed block',
  effort: 'How much is marked, and how far it reaches',
  visualCharacter: 'Pen colours, underlines, doodles',
  temporalDepth: 'Paper age and layers of marking',
};

const STEPS = [
  ['Measure', 'Your photo is measured on our server in about a second. No AI model reads it.'],
  ['Quote', 'The treasury prices the page from its current balance and sets the amount aside.'],
  ['Decide', 'Clean pages within the limits are approved automatically. Everything else goes to a reviewer.'],
  ['Pay', 'The treasury pays your wallet over x402. The facilitator settles it on Algorand and pays the fee.'],
] as const;

export default function HowPage() {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' });
  }, [hash]);

  return (
    <div className="bg-canvas">
      <div className="mx-auto flex max-w-4xl flex-col gap-8 px-5 py-14 sm:px-8">
        <header className="max-w-2xl">
          <h1 className="display text-5xl">How it works</h1>
          <p className="mt-4 text-lg text-muted-foreground">From photo to USDC in four steps, usually in under fifteen seconds.</p>
        </header>

        <Card>
          <CardContent>
            <ol className="grid gap-6 sm:grid-cols-2">
              {STEPS.map(([title, body], i) => (
                <li key={title} className="flex gap-4">
                  <span className="num flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold text-accent-foreground">{i + 1}</span>
                  <div>
                    <h2 className="font-semibold">{title}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">{body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>What a page earns</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-4">
            <p className="num rounded-lg bg-canvas px-4 py-3 text-lg">
              score × 0.01 USDC × type × treasury health
            </p>
            <ul className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-3">
              <li><span className="num font-medium text-foreground">×1.45</span> margin notes</li>
              <li><span className="num font-medium text-foreground">×1.2</span> inscriptions</li>
              <li><span className="num font-medium text-foreground">×1</span> whole pages</li>
            </ul>
            <p className="text-sm text-muted-foreground">
              Treasury health runs from 0.25× when it is nearly empty to 2× when it is full. No page takes more than 3% of what is available, and any page with real handwriting earns at least 0.02 USDC while funds last.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>The six marks</CardTitle></CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Mark</TableHead>
                  <TableHead className="max-sm:hidden">Measures</TableHead>
                  <TableHead className="text-right">Notes</TableHead>
                  <TableHead className="text-right">Page</TableHead>
                  <TableHead className="text-right">Inscr.</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(Object.keys(WEIGHTS) as (keyof typeof WEIGHTS)[]).map((k) => (
                  <TableRow key={k}>
                    <TableCell className="font-medium">{DIMENSION_LABELS[k]}</TableCell>
                    <TableCell className="text-muted-foreground max-sm:hidden">{MEASURES[k]}</TableCell>
                    {WEIGHTS[k].map((w, i) => <TableCell key={i} className="num text-right">{w}%</TableCell>)}
                  </TableRow>
                ))}
                <TableRow>
                  <TableCell className="font-medium">{DIMENSION_LABELS.photoQuality}</TableCell>
                  <TableCell className="text-muted-foreground max-sm:hidden">Sharpness, exposure, glare</TableCell>
                  <TableCell colSpan={3} className="text-right text-muted-foreground">up to −15%</TableCell>
                </TableRow>
              </TableBody>
            </Table>
            <p className="mt-4 text-sm text-muted-foreground">
              Pixels can't tell whether a note is clever. When a page goes to review, a person adds up to ±20 points for meaning.
            </p>
          </CardContent>
        </Card>

        <Card id="privacy" className="scroll-mt-24">
          <CardHeader><CardTitle>Privacy</CardTitle></CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-2 text-sm text-muted-foreground">
              <li>We store your wallet address, your photos and their scores.</li>
              <li>Photos are measured on our server and seen only by reviewers. They are never public.</li>
              <li>Payouts are public on Algorand, like every transaction.</li>
              <li>We never hold your keys. Your wallet signs everything.</li>
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
