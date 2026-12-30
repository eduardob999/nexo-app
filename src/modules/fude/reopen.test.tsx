import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { FudeDoc } from './documents';
import type { FlowApi } from './Flow';

const seen = vi.hoisted(() => ({ api: undefined as FlowApi | undefined, writes: [] as unknown[][] }));
vi.mock('./Screen', () => ({ Homework: (p: { flowApi: FlowApi }) => { seen.api = p.flowApi; return null; } }));
vi.mock('firebase/firestore', async (real) => ({ ...(await real<typeof import('firebase/firestore')>()), doc: (_: unknown, ...path: string[]) => path.join('/'), deleteField: () => 'GONE', updateDoc: async (...a: unknown[]) => { seen.writes.push(a); } }));
import { FudeModule } from './index';

describe('Undo: not submitted', () => {
  it('opens the report, withdraws the archive and puts the card back', () => {
    const cards: string[] = [];
    renderToStaticMarkup(<FudeModule uid="u" host={{ reopenCard: (id) => { cards.push(id); } }} />);
    seen.api?.reopen({ id: 'fd1', cardId: 'n1' } as FudeDoc);
    seen.api?.reopen({ id: 'fd2' } as FudeDoc);
    expect(cards).toEqual(['n1']);
    expect(seen.writes[0]).toEqual(['users/u/documents/fd1', { 'flow.submittedAt': 'GONE', 'flow.final': 'GONE', archiveRequest: 'GONE' }]);
  });
});
