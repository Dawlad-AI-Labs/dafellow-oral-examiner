import { useEffect, useState } from 'react';
import { loadDocument, documentMap, resolveTarget } from '../engine/document';
import { sampleDeck } from '../fixtures';
import { SAMPLE_PROBES } from './sample-probes';

/** Dev probe: loads the sample deck and prints the text map and a few target resolutions. No keys, no network. */
export function DocProbe() {
  const [out, setOut] = useState('loading…');
  useEffect(() => {
    (async () => {
      const t0 = performance.now();
      const doc = await loadDocument({ id: 'sample', url: sampleDeck.url, name: sampleDeck.name });
      const t1 = performance.now();
      const res = SAMPLE_PROBES.map((p) => {
        const r = resolveTarget(doc, p.target, p.currentPage);
        const ok = !('error' in r) && r.page === p.page && r.text.includes(p.expect);
        return `${ok ? 'ok  ' : 'FAIL'} ${p.name}: ${JSON.stringify(p.target)} => ${JSON.stringify(r)}`;
      });
      setOut(`loaded ${doc.pages.length} pages in ${Math.round(t1 - t0)}ms\n\n${res.join('\n')}\n\n${documentMap(doc)}`);
    })().catch((e) => setOut('ERROR ' + e));
  }, []);
  return <pre id="probe" style={{ fontSize: 11, padding: 16, whiteSpace: 'pre-wrap' }}>{out}</pre>;
}
