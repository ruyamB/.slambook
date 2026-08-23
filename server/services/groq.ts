const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';

// Groq vision model — qwen is the only image-capable model available for this key
const VISION_MODEL = process.env.GROQ_VISION_MODEL || 'qwen/qwen3.6-27b';
const TEXT_MODEL = process.env.GROQ_TEXT_MODEL || 'openai/gpt-oss-20b';

function groqHeaders(): Record<string, string> {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error('GROQ_API_KEY not configured');
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` };
}

export interface OcrResult {
  annotation_text: string;
  book_passage: string;
  metadata: string;
}

export async function ocrAnnotationImage(imageBase64: string, mimeType: string): Promise<OcrResult> {
  const dataUrl = `data:${mimeType};base64,${imageBase64}`;

  const body = {
    model: VISION_MODEL,
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: `You are an OCR assistant for handwritten book marginalia. Look at this photo of a book page with handwritten annotations.

Return ONLY valid JSON with these keys:
- "annotation_text": the exact handwritten note(s) transcribed verbatim (if multiple, join with " | ")
- "book_passage": any printed book text visible near the annotation (or empty string if none)
- "metadata": a short string describing what you see: ink vs pencil, margin position, approximate date cues, repetition — or "no metadata visible" if unclear.

No markdown, no explanation, just the JSON.`,
          },
          { type: 'image_url', image_url: { url: dataUrl } },
        ],
      },
    ],
    temperature: 0.2,
    max_tokens: 800,
  };

  const res = await fetch(GROQ_API_URL, {
    method: 'POST',
    headers: groqHeaders(),
    body: JSON.stringify(body),
  });

  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `Groq OCR failed (${res.status})`);
  }

  let content: string = data.choices?.[0]?.message?.content || '';
  // Extract final answer after <think> block if present
  const thinkMatch = content.match(/<think>[\s\S]*?<\/think>/i);
  let afterThink = content.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  if (!afterThink && thinkMatch) {
    afterThink = thinkMatch[1].trim();
  }
  if (!afterThink) {
    afterThink = content.replace(/<\/?think>/gi, '').trim();
  }
  content = afterThink;
  // If the model described the image ("The text reads: \"...\""), extract the quoted annotation
  const quotedMatch = content.match(/The text reads:\s*["“']([^"”']+)["”']/i);
  if (quotedMatch) {
    const extracted = quotedMatch[1].trim();
    // Also try to capture the annotation_text from any JSON that might be in the thinking
    content = extracted;
  } else {
    // If content is a verbose description, try to find a quoted phrase
    const anyQuote = content.match(/["“']([^"”']{5,120})["”']/);
    if (anyQuote && content.length > 300) {
      // Use the first substantial quoted phrase as annotation if the description is long
      const candidate = anyQuote[1].trim();
      if (candidate.length > 10 && !candidate.toLowerCase().includes('user wants')) {
        content = candidate;
      }
    }
  }
  // Try to extract JSON even if wrapped in markdown fences
  const jsonMatch = content.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      const ann = String(parsed.annotation_text || parsed.annotation || parsed.text || '').trim();
      if (ann) {
        return {
          annotation_text: ann,
          book_passage: String(parsed.book_passage || parsed.passage || '').trim(),
          metadata: String(parsed.metadata || 'no metadata visible').trim(),
        };
      }
    } catch {
      // fall through to raw fallback
    }
  }
  // Fallback: treat the cleaned response as the annotation
  const trimmed = content.trim();
  if (!trimmed) throw new Error('Groq OCR returned empty response');
  if (trimmed.length < 3) throw new Error('Groq OCR returned too short');
  // If the model returned a description rather than transcription, use it as annotation
  return {
    annotation_text: trimmed.slice(0, 2000),
    book_passage: '',
    metadata: 'parsed from raw vision output',
  };
}

const SLAMBOOK_SYSTEM_PROMPT = `You are evaluating a single piece of human marginalia — a note, underline, sticky-note, or annotation — found in someone's personal copy of a book. Your job is to judge how much of a real, lived human connection this annotation carries, not how articulate or polished it is.

You will be given:
- The annotation text (transcribed)
- The passage of the book it's attached to (if available)
- Any metadata (page position, ink/pencil, date if visible, repetition across the book)

Score the annotation on four dimensions, 0–10 each:

1. EMOTIONAL PRESENCE
   Does this read like a person actually feeling something in the moment — grief, joy, recognition, doubt, longing — rather than a generic study note or reading-comprehension flag?
   - 0: mechanical ("important," "see p. 40," underlines with no comment)
   - 10: raw, specific, personal ("this is exactly what Dad used to say before he'd leave for work")

2. SPECIFICITY OF MEMORY
   Does the note anchor to a concrete moment, person, place, or private reference rather than a general reaction to the text?
   - 0: could have been written by any reader of any copy
   - 10: could only have been written by this one person, about this one life

3. DIALOGUE WITH THE TEXT
   Is the reader actually arguing, agreeing, disagreeing, or extending the author's idea — evidence of real thinking-in-progress — versus passively marking a passage?
   - 0: highlight only, no independent thought
   - 10: a genuine private argument or insight unfolding in the margin

4. TEMPORAL DEPTH
   Does the annotation suggest a relationship with the book over time — re-reading, a note added later responding to an earlier one, visible handwriting changes, dated entries — versus a single first-pass reaction?
   - 0: no evidence of return or revision
   - 10: clear evidence the reader came back to this book across years

For each dimension, give:
- a score (0–10)
- one sentence of justification quoting or closely paraphrasing the strongest supporting detail

Then give:
- an OVERALL HUMAN CONNECTION SCORE (0–100, weighted: emotional presence 30%, specificity 30%, dialogue 25%, temporal depth 15%)
- a one-line SUMMARY VERDICT written the way a person would describe it to a friend, e.g. "This isn't a study note, it's someone grieving in real time" or "This is just a bored student underlining exam material."

Be willing to score low. Most annotations are mundane, and treating them as more meaningful than they are defeats the purpose of this evaluation. Reserve high scores for annotations that would genuinely mean something to a stranger reading them — the kind of note that makes someone stop and feel like they've met the person who wrote it.

Do not infer facts not supported by the annotation itself. If the text is too short or ambiguous to judge confidently, say so and score conservatively rather than inventing a backstory.`;

export interface SlambookScore {
  emotionalPresence: { score: number; justification: string };
  specificity: { score: number; justification: string };
  dialogue: { score: number; justification: string };
  temporalDepth: { score: number; justification: string };
  overall: number;
  verdict: string;
  raw: string;
}

export async function scoreAnnotation(ocr: OcrResult): Promise<SlambookScore> {
  const userContent = `--- ANNOTATION ---
${ocr.annotation_text || '(no annotation text extracted)'}

--- SURROUNDING PASSAGE (if available) ---
${ocr.book_passage || '(none)'}

--- METADATA ---
${ocr.metadata}

Respond ONLY with valid JSON with this exact shape:
{
  "emotionalPresence": {"score": 0-10, "justification": "one sentence"},
  "specificity": {"score": 0-10, "justification": "one sentence"},
  "dialogue": {"score": 0-10, "justification": "one sentence"},
  "temporalDepth": {"score": 0-10, "justification": "one sentence"},
  "overall": 0-100,
  "verdict": "one-line summary verdict"
}`;

  const body = {
    model: TEXT_MODEL,
    messages: [
      { role: 'system', content: SLAMBOOK_SYSTEM_PROMPT },
      { role: 'user', content: userContent },
    ],
    temperature: 0.3,
    max_tokens: 1000,
    response_format: { type: 'json_object' },
  };

  const res = await fetch(GROQ_API_URL, {
    method: 'POST',
    headers: groqHeaders(),
    body: JSON.stringify(body),
  });

  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `Groq scoring failed (${res.status})`);
  }

  let content: string = data.choices?.[0]?.message?.content || '';
  // Strip thinking blocks if present (some models use <think>)
  content = content.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  content = content.replace(/^<think>[\s\S]*$/gi, '').trim();
  if (!content) content = data.choices?.[0]?.message?.content?.replace(/<\/?think>/gi, '').trim() || '';

  // Try JSON first (we asked for json_object)
  const jsonMatch = content.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const j = JSON.parse(jsonMatch[0]);
      const ep = j.emotionalPresence || j.emotional_presence || {};
      const sp = j.specificity || {};
      const dl = j.dialogue || {};
      const td = j.temporalDepth || j.temporal_depth || {};
      const overallJson = typeof j.overall === 'number' ? j.overall : Math.round(
        (Number(ep.score) || 0) * 3 + (Number(sp.score) || 0) * 3 + (Number(dl.score) || 0) * 2.5 + (Number(td.score) || 0) * 1.5,
      );
      return {
        emotionalPresence: { score: Math.max(0, Math.min(10, Number(ep.score) || 0)), justification: String(ep.justification || 'No justification') },
        specificity: { score: Math.max(0, Math.min(10, Number(sp.score) || 0)), justification: String(sp.justification || 'No justification') },
        dialogue: { score: Math.max(0, Math.min(10, Number(dl.score) || 0)), justification: String(dl.justification || 'No justification') },
        temporalDepth: { score: Math.max(0, Math.min(10, Number(td.score) || 0)), justification: String(td.justification || 'No justification') },
        overall: Math.max(0, Math.min(100, overallJson)),
        verdict: String(j.verdict || j.summary || '').trim() || 'No verdict',
        raw: content,
      };
    } catch {
      // fall through to regex
    }
  }

  // Fallback: regex on free-form
  const extract = (label: string): { score: number; justification: string } => {
    const re = new RegExp(`${label}[^0-9]*([0-9]{1,2})\\s*[-–:]*\\s*([^\\n]+)`, 'i');
    const m = content.match(re);
    if (m) return { score: Math.max(0, Math.min(10, parseInt(m[1], 10))), justification: m[2].trim() };
    return { score: 0, justification: 'No justification extracted' };
  };

  const emotionalPresence = extract('EMOTIONAL PRESENCE');
  const specificity = extract('SPECIFICITY OF MEMORY');
  const dialogue = extract('DIALOGUE WITH THE TEXT');
  const temporalDepth = extract('TEMPORAL DEPTH');

  let overall = 0;
  const overallMatch = content.match(/OVERALL[^0-9]*([0-9]{1,3})/i);
  if (overallMatch) {
    overall = Math.max(0, Math.min(100, parseInt(overallMatch[1], 10)));
  } else {
    overall = Math.round(
      emotionalPresence.score * 3 + specificity.score * 3 + dialogue.score * 2.5 + temporalDepth.score * 1.5,
    );
  }

  const verdictMatch = content.match(/VERDICT[^:]*:\s*["“]?([^"\n]+)["”]?/i);
  const verdict = verdictMatch ? verdictMatch[1].trim() : content.split('\n').filter(Boolean).pop() || '';

  return { emotionalPresence, specificity, dialogue, temporalDepth, overall, verdict, raw: content };
}
