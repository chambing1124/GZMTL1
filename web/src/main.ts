import './styles/main.css';
import { App } from './app/App';

const app = new App(document.getElementById('gl') as HTMLCanvasElement, document.getElementById('ui') as HTMLElement);
app.boot().catch((e) => console.error('[gzl1] boot failed', e));
// handy for debugging in the console
(window as any).gzl1 = app;
