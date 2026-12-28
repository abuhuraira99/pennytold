import { render } from 'preact';
import { Frame } from '../harbour/Frame.tsx';
import '../harbour/look.css';

const root = document.getElementById('app');
if (root)
  render(
    <Frame page="desk">
      <h1>Not built yet</h1>
    </Frame>,
    root,
  );
