import { render, type JSX } from 'preact';
import { Frame } from '../harbour/Frame.tsx';
import '../harbour/look.css';
import './january.css';
import { Result } from './Result.tsx';
import { drop, progress, rows } from './state.ts';
import { Start } from './Start.tsx';

function Page(): JSX.Element {
  const p = progress.value;
  return (
    <Frame page="january">
      {rows.value.length > 0 ? <Result /> : <Start />}
      {p ? (
        <div class="working" role="status">
          {p.of > 0
            ? `${p.done.toLocaleString('en-US')} of ${p.of.toLocaleString('en-US')} products`
            : 'Reading the files'}
        </div>
      ) : null}
    </Frame>
  );
}
// Files can be dropped anywhere on the page.
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => {
  e.preventDefault();
  if (!(e.target as Element | null)?.closest?.('.drop') && e.dataTransfer?.files.length)
    void drop(e.dataTransfer.files);
});
const root = document.getElementById('app');
if (root) render(<Page />, root);
