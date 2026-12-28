import { useSignal } from '@preact/signals';
import type { JSX } from 'preact';
import { drop, failed, files, sample } from './state.ts';

/** Where the files go. The whole page takes a drop, this is where it says so. */
export function DropBox(): JSX.Element {
  const over = useSignal(false);
  return (
    <div
      class={`sheet drop${over.value ? ' over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        over.value = true;
      }}
      onDragLeave={() => (over.value = false)}
      onDrop={(e) => {
        e.preventDefault();
        over.value = false;
        if (e.dataTransfer?.files.length) void drop(e.dataTransfer.files);
      }}
    >
      <h2>Check all your products</h2>
      <ol class="needs">
        <li>
          <b>Fee Preview</b>
          <span>Seller Central, Reports, Fulfilment. It has sizes, weights and prices.</span>
        </li>
        <li>
          <b>Inventory Health</b>
          <span>From the same place. It adds what you sell and how old your stock is.</span>
        </li>
        <li>
          <b>What your goods cost</b>
          <span>Any sheet with a SKU and a cost. Excel is fine.</span>
        </li>
      </ol>
      <div class="acts">
        <label class="btn">
          Choose files
          <input
            type="file"
            multiple
            class="hide"
            accept=".txt,.csv,.tsv,.xlsx"
            onChange={(e) => {
              const list = e.currentTarget.files;
              if (list?.length) void drop(list);
              e.currentTarget.value = '';
            }}
          />
        </label>
        <button type="button" class="btn quiet" onClick={() => void sample()}>
          Look at a sample shop
        </button>
      </div>
      <p class="small">Your files stay on this computer. The page has nowhere to send them.</p>
      {failed.value ? (
        <p class="problem" role="alert">
          {failed.value.name} couldn’t be read. {failed.value.why}.
        </p>
      ) : null}
      {files.value.length > 0 && files.value.every((f) => f.kind === 'unknown') ? (
        <p class="problem" role="alert">
          {files.value[0]?.name} isn’t one of these files. Its first columns are{' '}
          {(files.value[0]?.headers ?? []).slice(0, 4).join(', ')}.
        </p>
      ) : null}
    </div>
  );
}
