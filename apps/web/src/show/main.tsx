import { render } from 'preact';
import { Frame } from '../harbour/Frame.tsx';
import '../harbour/look.css';
import { Show } from './Show.tsx';
import './show.css';

const root = document.getElementById('app');
if (root)
  render(
    <Frame page="home">
      <Show />
    </Frame>,
    root,
  );
