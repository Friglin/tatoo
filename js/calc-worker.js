import { run } from './calc-ops.js';
const bufs = (v, s = new Set()) => { if (ArrayBuffer.isView(v)) s.add(v.buffer); else if (v && typeof v === 'object') Object.values(v).forEach(q => bufs(q, s)); return s; };
onmessage = async ({ data: { id, op, a } }) => { try { const r = run(op, a), out = r instanceof Promise ? await r : r; postMessage({ id, out }, [...bufs(out)]); } catch (e) { postMessage({ id, error: String(e && e.message || e) }); } };
