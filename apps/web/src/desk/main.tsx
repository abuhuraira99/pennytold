import { render, type JSX } from 'preact';
import { Frame } from '../harbour/Frame.tsx';
import '../harbour/look.css';
import '../january/january.css';
import './desk.css';
import { ClientView } from './Client.tsx';
import { Clients, Door } from './Door.tsx';
import { addFiles, busy, enter, follow, listed, open, sampleAgency, start } from './state.ts';

function Desk(): JSX.Element {
  return (
    <Frame page="desk">
      {open.value ? (
        <ClientView key={open.value.visit} />
      ) : listed.value.length > 0 ? (
        <Clients />
      ) : (
        <Door />
      )}
      {busy.value ? (
        <div class="working" role="status">
          {busy.value}
        </div>
      ) : null}
    </Frame>
  );
}
addEventListener('popstate', () => void follow());
document.addEventListener('dragover', (ev) => ev.preventDefault());
document.addEventListener('drop', (ev) => {
  ev.preventDefault();
  if (open.value && ev.dataTransfer?.files.length) void addFiles(ev.dataTransfer.files);
});
const root = document.getElementById('app');
if (root)
  void start().then(async () => {
    render(<Desk />, root);
    const id = new URLSearchParams(location.search).get('sample');
    if (!id) return;
    await sampleAgency(id);
    await follow();
    if (!open.value) await enter(id);
  });
